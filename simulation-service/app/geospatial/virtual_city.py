import math
import random
from typing import Any
from app.config import settings


def _offset_lng(lng: float, meters_x: float, lat: float) -> float:
    return lng + (meters_x / (111_320.0 * math.cos(math.radians(lat))))


def _offset_lat(lat: float, meters_y: float) -> float:
    return lat + (meters_y / 110_540.0)


def generate_virtual_city(config: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministically generate a connected virtual city with zones,
    intersections, roads, buildings, and public facilities.
    """
    seed = config.get("seed")
    rng = random.Random(seed) if seed is not None else random.Random()

    center_lat = float(config.get("center_lat", 28.6139))
    center_lng = float(config.get("center_lng", 77.2090))
    width_km = float(config.get("width_km", 4.0))
    height_km = float(config.get("height_km", 4.0))
    grid_size = int(config.get("road_density", 5))  # grid_size x grid_size intersections
    grid_size = max(3, min(grid_size, 12))

    num_zones = max(2, min(int(config.get("num_zones", 4)), 12))
    num_buildings = max(5, min(int(config.get("num_buildings", 40)), 300))
    facility_counts = config.get("facilities") or {
        "hospital": 2,
        "school": 3,
        "park": 2,
        "fire_station": 1,
        "police_station": 1,
    }

    width_m = width_km * 1000.0
    height_m = height_km * 1000.0
    half_w = width_m / 2.0
    half_h = height_m / 2.0

    # City boundary polygon (WGS84)
    min_lng = _offset_lng(center_lng, -half_w, center_lat)
    max_lng = _offset_lng(center_lng, half_w, center_lat)
    min_lat = _offset_lat(center_lat, -half_h)
    max_lat = _offset_lat(center_lat, half_h)

    boundary = {
        "type": "Polygon",
        "coordinates": [[
            [min_lng, min_lat],
            [max_lng, min_lat],
            [max_lng, max_lat],
            [min_lng, max_lat],
            [min_lng, min_lat],
        ]],
    }

    # 1. Intersections (connected grid)
    intersections: list[dict[str, Any]] = []
    node_grid: list[list[int]] = []
    step_x = width_m / (grid_size - 1)
    step_y = height_m / (grid_size - 1)

    for row in range(grid_size):
        row_indices: list[int] = []
        for col in range(grid_size):
            mx = -half_w + col * step_x
            my = -half_h + row * step_y
            lat = _offset_lat(center_lat, my)
            lng = _offset_lng(center_lng, mx, center_lat)
            is_arterial = (row % 2 == 0 and col % 2 == 0)
            idx = len(intersections)
            intersections.append({
                "index": idx,
                "name": f"I-{row + 1}-{col + 1}",
                "intersection_type": "signalized" if is_arterial else "standard",
                "has_signal": is_arterial,
                "lng": round(lng, 6),
                "lat": round(lat, 6),
            })
            row_indices.append(idx)
        node_grid.append(row_indices)

    # 2. Roads (horizontal & vertical edges connecting adjacent intersections)
    roads: list[dict[str, Any]] = []
    for row in range(grid_size):
        for col in range(grid_size):
            u = node_grid[row][col]
            u_node = intersections[u]
            if col + 1 < grid_size:
                v = node_grid[row][col + 1]
                v_node = intersections[v]
                is_arterial = (row == grid_size // 2 or row % 2 == 0)
                roads.append({
                    "from_index": u,
                    "to_index": v,
                    "name": f"Avenue {row + 1}-{col + 1}",
                    "road_class": "arterial" if is_arterial else "secondary",
                    "lanes": 4 if is_arterial else 2,
                    "speed_limit_kmh": 60 if is_arterial else 40,
                    "capacity_vph": 2400 if is_arterial else 1200,
                    "length_meters": round(step_x, 2),
                    "is_one_way": False,
                    "coordinates": [[u_node["lng"], u_node["lat"]], [v_node["lng"], v_node["lat"]]],
                })
            if row + 1 < grid_size:
                v = node_grid[row + 1][col]
                v_node = intersections[v]
                is_arterial = (col == grid_size // 2 or col % 2 == 0)
                roads.append({
                    "from_index": u,
                    "to_index": v,
                    "name": f"Street {col + 1}-{row + 1}",
                    "road_class": "arterial" if is_arterial else "secondary",
                    "lanes": 4 if is_arterial else 2,
                    "speed_limit_kmh": 60 if is_arterial else 40,
                    "capacity_vph": 2400 if is_arterial else 1200,
                    "length_meters": round(step_y, 2),
                    "is_one_way": False,
                    "coordinates": [[u_node["lng"], u_node["lat"]], [v_node["lng"], v_node["lat"]]],
                })

    # 3. City Zones (partitioned quadrants/strips)
    zone_types_cycle = ["residential", "commercial", "industrial", "residential", "mixed", "green"]
    zones: list[dict[str, Any]] = []
    cols_z = 2 if num_zones <= 4 else 3
    rows_z = math.ceil(num_zones / cols_z)
    zw = (max_lng - min_lng) / cols_z
    zh = (max_lat - min_lat) / rows_z

    for z_idx in range(num_zones):
        r = z_idx // cols_z
        c = z_idx % cols_z
        z_min_lng = min_lng + c * zw
        z_max_lng = z_min_lng + zw
        z_min_lat = min_lat + r * zh
        z_max_lat = z_min_lat + zh
        z_type = zone_types_cycle[z_idx % len(zone_types_cycle)]
        pop = rng.randint(1500, 6000) if z_type in ("residential", "mixed") else rng.randint(200, 1200)
        zones.append({
            "index": z_idx,
            "name": f"{z_type.capitalize()} Zone {z_idx + 1}",
            "zone_type": z_type,
            "population_estimate": pop,
            "density_level": rng.choice(["low", "medium", "high"]),
            "coordinates": [[
                [round(z_min_lng, 6), round(z_min_lat, 6)],
                [round(z_max_lng, 6), round(z_min_lat, 6)],
                [round(z_max_lng, 6), round(z_max_lat, 6)],
                [round(z_min_lng, 6), round(z_max_lat, 6)],
                [round(z_min_lng, 6), round(z_min_lat, 6)],
            ]],
            "bounds": (z_min_lng, z_min_lat, z_max_lng, z_max_lat),
        })

    # 4. Buildings placed inside zones
    buildings: list[dict[str, Any]] = []
    for b_idx in range(num_buildings):
        zone = zones[b_idx % len(zones)]
        z_min_lng, z_min_lat, z_max_lng, z_max_lat = zone["bounds"]
        pad_lng = (z_max_lng - z_min_lng) * 0.1
        pad_lat = (z_max_lat - z_min_lat) * 0.1
        b_lng = rng.uniform(z_min_lng + pad_lng, z_max_lng - pad_lng)
        b_lat = rng.uniform(z_min_lat + pad_lat, z_max_lat - pad_lat)

        cat = zone["zone_type"] if zone["zone_type"] in ("residential", "commercial", "industrial", "mixed") else "public"
        floors = rng.randint(2, 12) if cat in ("commercial", "mixed") else rng.randint(1, 6)
        height_m = round(floors * settings.building_floor_height_meters, 1)
        occupants = floors * rng.randint(8, 25)
        half_width_m = rng.uniform(8.0, 24.0)
        half_depth_m = rng.uniform(10.0, 30.0)
        angle = rng.uniform(0.0, math.tau)
        footprint_ring = []
        for x, y in (
            (-half_width_m, -half_depth_m),
            (half_width_m, -half_depth_m),
            (half_width_m, half_depth_m),
            (-half_width_m, half_depth_m),
            (-half_width_m, -half_depth_m),
        ):
            rotated_x = x * math.cos(angle) - y * math.sin(angle)
            rotated_y = x * math.sin(angle) + y * math.cos(angle)
            footprint_ring.append([
                round(_offset_lng(b_lng, rotated_x, b_lat), 6),
                round(_offset_lat(b_lat, rotated_y), 6),
            ])

        buildings.append({
            "zone_index": zone["index"],
            "name": f"Building {b_idx + 1}",
            "category": cat,
            "floors": floors,
            "height_meters": height_m,
            "height_is_estimated": True,
            "footprint_is_estimated": True,
            "estimated_occupants": occupants,
            "energy_profile": "industrial" if cat == "industrial" else ("high" if cat == "commercial" else "standard"),
            "lng": round(b_lng, 6),
            "lat": round(b_lat, 6),
            "footprint": {"type": "Polygon", "coordinates": [footprint_ring]},
        })

    # 5. Facilities snapped near intersections
    facilities: list[dict[str, Any]] = []
    for f_type, count in facility_counts.items():
        for i in range(max(0, int(count))):
            node = rng.choice(intersections)
            facilities.append({
                "nearest_intersection_index": node["index"],
                "name": f"{f_type.replace('_', ' ').title()} {i + 1}",
                "facility_type": f_type,
                "capacity": 250 if f_type == "hospital" else 400,
                "service_radius_meters": 2500 if f_type == "hospital" else 1500,
                "lng": round(node["lng"] + rng.uniform(-0.0003, 0.0003), 6),
                "lat": round(node["lat"] + rng.uniform(-0.0003, 0.0003), 6),
            })

    total_pop = sum(z["population_estimate"] for z in zones)
    for z in zones:
        z.pop("bounds", None)

    return {
        "center_lat": center_lat,
        "center_lng": center_lng,
        "area_sq_km": round(width_km * height_km, 2),
        "estimated_population": total_pop,
        "boundary": boundary,
        "zones": zones,
        "intersections": intersections,
        "roads": roads,
        "buildings": buildings,
        "facilities": facilities,
    }
