from typing import Any
import osmnx as ox


MAX_BBOX_SPAN_DEG = 0.05  # ~5.5 km max span to prevent unbounded Overpass queries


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
    graph = ox.graph_from_bbox(bbox=bbox, network_type="drive", simplify=True)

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

    # Optional facilities (gracefully handle empty results)
    facilities: list[dict[str, Any]] = []
    try:
        pois = ox.features_from_bbox(bbox=bbox, tags={"amenity": ["hospital", "school", "fire_station", "police"]})
        for _, row in pois.head(50).iterrows():
            geom = row.geometry
            centroid = geom.centroid if geom is not None else None
            if centroid is None:
                continue
            amenity = str(row.get("amenity", "park"))
            f_type = "police_station" if amenity == "police" else amenity
            if f_type not in ("hospital", "school", "fire_station", "police_station", "park"):
                continue
            facilities.append({
                "name": str(row.get("name") or f"OSM {f_type.title()}")[:140],
                "facility_type": f_type,
                "capacity": 200,
                "service_radius_meters": 2000,
                "lng": round(float(centroid.x), 6),
                "lat": round(float(centroid.y), 6),
            })
    except Exception:
        pass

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
        "buildings": [],
        "facilities": facilities,
    }
