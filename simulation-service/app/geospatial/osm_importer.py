from time import sleep
from typing import Any, Callable
import osmnx as ox
from app.config import settings


MAX_BBOX_SPAN_DEG = 0.02  # ~2.2 km max span to keep Overpass requests bounded
MAX_IMPORTED_BUILDINGS = 1000
OVERPASS_ENDPOINTS = (
    "https://overpass-api.de/api",
    "https://overpass.kumi.systems/api",
    "https://overpass.private.coffee/api",
)
OSM_REQUEST_TIMEOUT_SECONDS = 45
OSM_REQUEST_ATTEMPTS = 2


class OsmImportError(RuntimeError):
    pass


def _call_with_overpass_retry(operation: Callable[[], Any]) -> Any:
    last_error: Exception | None = None
    for endpoint_index, endpoint in enumerate(OVERPASS_ENDPOINTS):
        ox.settings.overpass_url = f"{endpoint}/"
        ox.settings.requests_timeout = OSM_REQUEST_TIMEOUT_SECONDS
        for attempt in range(OSM_REQUEST_ATTEMPTS):
            try:
                return operation()
            except (TimeoutError, ConnectionError, OSError) as exc:
                last_error = exc
            except Exception as exc:
                text = str(exc).lower()
                if any(marker in text for marker in ("timeout", "timed out", "gateway", "502", "503", "504", "429", "banned")):
                    last_error = exc
                else:
                    raise OsmImportError(f"Malformed or unsupported OSM response: {exc}") from exc
            if attempt + 1 < OSM_REQUEST_ATTEMPTS:
                sleep(0.25 * (2 ** attempt))
        if endpoint_index + 1 < len(OVERPASS_ENDPOINTS):
            sleep(0.5 * (2 ** endpoint_index))
    endpoint_names = ", ".join(OVERPASS_ENDPOINTS)
    raise OsmImportError(
        f"OpenStreetMap/Overpass is temporarily unavailable after retrying {len(OVERPASS_ENDPOINTS)} endpoints "
        f"({endpoint_names}). Last error: {last_error}"
    )


def _present(value: Any) -> bool:
    if value is None:
        return False
    try:
        return value == value and str(value).lower() != "nan"
    except (TypeError, ValueError):
        return False


def _building_category(tags: dict[str, Any]) -> str:
    use = str(tags.get("building:use", tags.get("building", ""))).lower()
    if any(value in use for value in ("industrial", "warehouse", "factory", "manufacture")):
        return "industrial"
    if any(value in use for value in ("commercial", "retail", "office", "supermarket")):
        return "commercial"
    if any(value in use for value in ("school", "university", "hospital", "civic", "government", "public")):
        return "public"
    return "residential"


def _positive_number(value: Any) -> float | None:
    if not _present(value):
        return None
    try:
        number = float(str(value).strip().lower().removesuffix("meters").removesuffix("meter").removesuffix("m").strip())
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def _footprint_geometry(geometry: Any) -> dict[str, Any]:
    def rings(polygon: Any) -> list[list[list[float]]]:
        return [
            [[float(coordinate[0]), float(coordinate[1])] for coordinate in ring.coords]
            for ring in (polygon.exterior, *polygon.interiors)
        ]

    if geometry.geom_type == "Polygon":
        return {"type": "Polygon", "coordinates": rings(geometry)}
    return {"type": "MultiPolygon", "coordinates": [rings(polygon) for polygon in geometry.geoms]}


def validate_bbox(north: float, south: float, east: float, west: float) -> None:
    if not (-90 <= south < north <= 90):
        raise ValueError("Invalid latitude bounds: must satisfy -90 <= south < north <= 90")
    if not (-180 <= west < east <= 180):
        raise ValueError("Invalid longitude bounds: must satisfy -180 <= west < east <= 180")
    if (north - south) > MAX_BBOX_SPAN_DEG or (east - west) > MAX_BBOX_SPAN_DEG:
        raise ValueError(
            f"Requested bounding box exceeds maximum allowed span of {MAX_BBOX_SPAN_DEG} degrees (~5.5 km)."
        )


def import_osm_area(north: float, south: float, east: float, west: float) -> dict[str, Any]:
    """
    Import bounded OpenStreetMap roads, intersections, buildings, and facilities
    using OSMnx while respecting usage limits and attribution.
    """
    validate_bbox(north, south, east, west)

    # OSMnx v2 expects bbox=(west, south, east, north)
    bbox = (west, south, east, north)
    graph = _call_with_overpass_retry(
        lambda: ox.graph_from_bbox(bbox=bbox, network_type="drive", simplify=True)
    )

    intersections: list[dict[str, Any]] = []
    node_id_to_index: dict[Any, int] = {}

    for node_id, data in graph.nodes(data=True):
        idx = len(intersections)
        node_id_to_index[node_id] = idx
        intersections.append({
            "index": idx,
            "external_node_id": str(node_id),
            "name": f"OSM-{node_id}",
            "intersection_type": "signalized" if data.get("highway") == "traffic_signals" else "standard",
            "has_signal": data.get("highway") == "traffic_signals",
            "lng": round(float(data["x"]), 6),
            "lat": round(float(data["y"]), 6),
        })

    roads: list[dict[str, Any]] = []
    for u, v, _key, data in graph.edges(keys=True, data=True):
        if u not in node_id_to_index or v not in node_id_to_index:
            continue
        u_node = intersections[node_id_to_index[u]]
        v_node = intersections[node_id_to_index[v]]
        coords = (
            [[round(float(x), 6), round(float(y), 6)] for x, y in data["geometry"].coords]
            if "geometry" in data
            else [[u_node["lng"], u_node["lat"]], [v_node["lng"], v_node["lat"]]]
        )
        name_val = data.get("name")
        road_name = name_val[0] if isinstance(name_val, list) else (name_val or "Unnamed Road")
        roads.append({
            "from_index": node_id_to_index[u],
            "to_index": node_id_to_index[v],
            "external_way_id": str(data.get("osmid", "")),
            "name": str(road_name)[:140],
            "road_class": "arterial" if data.get("highway") in ("primary", "trunk") else "secondary",
            "lanes": 2,
            "speed_limit_kmh": 50,
            "capacity_vph": 1200,
            "length_meters": max(1.0, round(float(data.get("length", 50.0)), 2)),
            "is_one_way": bool(data.get("oneway", False)),
            "coordinates": coords,
        })

    # Fetch buildings and facilities together to keep the bounded OSM query count low.
    features = _call_with_overpass_retry(
        lambda: ox.features_from_bbox(
            bbox=bbox,
            tags={"building": True, "amenity": ["hospital", "school", "fire_station", "police"]},
        )
    )

    buildings: list[dict[str, Any]] = []
    facilities: list[dict[str, Any]] = []
    for _, row in features.iterrows():
        geom = row.geometry
        if geom is None or geom.is_empty:
            continue

        building_type = row.get("building")
        if _present(building_type) and len(buildings) < MAX_IMPORTED_BUILDINGS:
            if geom.geom_type in ("MultiPolygon", "Polygon"):
                footprint = _footprint_geometry(geom)
            elif geom.geom_type == "Point":
                footprint = None
            else:
                continue
            centroid = geom.centroid
            tags = row.to_dict()
            levels = _positive_number(tags.get("building:levels"))
            floors = max(1, round(levels)) if levels is not None else None
            tagged_height = _positive_number(tags.get("height"))
            height = tagged_height if tagged_height is not None else (
                round(floors * settings.building_floor_height_meters, 1) if floors is not None else None
            )
            buildings.append({
                "name": str(tags.get("name"))[:150] if _present(tags.get("name")) else None,
                "category": _building_category(tags),
                "floors": floors,
                "height_meters": height,
                "height_is_estimated": tagged_height is None,
                "footprint_is_estimated": footprint is None,
                "estimated_occupants": 20,
                "energy_profile": "industrial" if _building_category(tags) == "industrial" else "standard",
                "lng": round(float(centroid.x), 6),
                "lat": round(float(centroid.y), 6),
                "footprint": footprint,
            })

        amenity = row.get("amenity")
        if _present(amenity) and len(facilities) < 50:
            f_type = "police_station" if amenity == "police" else str(amenity)
            if f_type in ("hospital", "school", "fire_station", "police_station"):
                centroid = geom.centroid
                name = row.get("name")
                facilities.append({
                    "name": str(name)[:140] if _present(name) else f"OSM {f_type.title()}",
                    "facility_type": f_type,
                    "capacity": 200,
                    "service_radius_meters": 2000,
                    "lng": round(float(centroid.x), 6),
                    "lat": round(float(centroid.y), 6),
                })

    center_lat = round((north + south) / 2.0, 6)
    center_lng = round((east + west) / 2.0, 6)
    boundary = {
        "type": "Polygon",
        "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
    }

    return {
        "center_lat": center_lat,
        "center_lng": center_lng,
        "area_sq_km": round(abs(north - south) * 111.0 * abs(east - west) * 111.0, 2),
        "estimated_population": len(roads) * 35,
        "osm_attribution": "© OpenStreetMap contributors (ODbL)",
        "boundary": boundary,
        "zones": [],
        "intersections": intersections[:500],
        "roads": roads[:1000],
        "buildings": buildings,
        "facilities": facilities,
    }
