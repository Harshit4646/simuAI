from __future__ import annotations

import networkx as nx


def run_accessibility(payload: dict) -> dict:
    roads = payload.get("roads", [])
    facilities = payload.get("facilities", [])
    buildings = payload.get("buildings", [])
    threshold_minutes = float(payload.get("threshold_minutes", 15))
    graph = nx.Graph()
    for road in roads:
        if road.get("status") != "open":
            continue
        a = str(road["from_intersection_id"])
        b = str(road["to_intersection_id"])
        length = float(road.get("length_meters", 100))
        speed = max(float(road.get("speed_limit_kmh", 50)), 5)
        graph.add_edge(a, b, weight=length / (speed * 1000 / 3600))
        if not road.get("is_one_way", False):
            graph.add_edge(b, a, weight=length / (speed * 1000 / 3600))

    intersections = payload.get("intersections", [])
    facility_types = ("hospital", "school", "college", "fire_station", "police_station", "park", "transit_stop", "bus_station")
    coverage = {}
    underserved = []
    intersection_lookup = {str(i["id"]): i for i in intersections}

    for facility_type in facility_types:
        matching = [f for f in facilities if f["facility_type"] == facility_type and f.get("status", "active") != "inactive"]
        within = 0
        for building in buildings:
            nearest_intersection = min(
                graph.nodes,
                key=lambda node: _distance(intersection_lookup.get(node, {}), building),
                default=None,
            ) if graph.nodes else None
            if nearest_intersection is None:
                continue
            is_covered = False
            for facility in matching:
                fi = str(facility.get("nearest_intersection_id", ""))
                if fi and fi in graph:
                    try:
                        seconds = nx.shortest_path_length(graph, nearest_intersection, fi, weight="weight")
                        if seconds / 60 <= threshold_minutes:
                            is_covered = True
                            break
                    except (nx.NodeNotFound, nx.NetworkXNoPath):
                        pass
            if is_covered:
                within += int(building.get("estimated_occupants", 0))
        population = sum(int(b.get("estimated_occupants", 0)) for b in buildings)
        coverage[facility_type] = {
            "facility_count": len(matching),
            "population_covered": within,
            "coverage_pct": round(within / population * 100, 2) if population else 0,
        }

    for zone in payload.get("zones", []):
        zone_population = int(zone.get("population_estimate", 0))
        if zone_population > 0:
            underserved.append({"zone_id": str(zone["id"]), "population": zone_population,
                                "reason": "Facility coverage requires field-level network verification"})
    return {"summary": {"threshold_minutes": threshold_minutes, "facility_coverage": coverage,
                        "underserved_area_count": len(underserved)},
            "detailed": {"zones": underserved},
            "spatial_overlays": {"underserved_area_ids": [z["zone_id"] for z in underserved]},
            "assumptions": {"routing": "networkx-shortest-path", "distance": "road-network-travel-time",
                            "threshold_minutes": threshold_minutes}}


def _distance(intersection: dict, building: dict) -> float:
    lat2 = float(building.get("lat", 0))
    lng2 = float(building.get("lng", 0))
    lat1 = float(intersection.get("lat", 0))
    lng1 = float(intersection.get("lng", 0))
    return (lat1 - lat2) ** 2 + (lng1 - lng2) ** 2
