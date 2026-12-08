from __future__ import annotations

import networkx as nx


def analyze_infrastructure(payload: dict) -> dict:
    intersections = payload.get("intersections", [])
    roads = payload.get("roads", [])
    facilities = payload.get("facilities", [])
    buildings = payload.get("buildings", [])
    graph = nx.Graph()
    used = set()
    for road in roads:
        if road.get("status") == "open":
            a, b = str(road["from_intersection_id"]), str(road["to_intersection_id"])
            graph.add_edge(a, b)
            used.update((a, b))
    for intersection in intersections:
        graph.add_node(str(intersection["id"]))

    disconnected = []
    if graph.nodes:
        for component in nx.connected_components(graph):
            if len(component) > 1:
                disconnected.append(sorted(component))
    isolated = sorted(set(str(i["id"]) for i in intersections) - used)
    facility_types = {f["facility_type"] for f in facilities}
    missing = [t for t in ("hospital", "school", "fire_station", "police_station", "park")
               if t not in facility_types]
    return {"summary": {"road_count": len(roads), "intersection_count": len(intersections),
                        "building_count": len(buildings), "facility_count": len(facilities),
                        "isolated_intersections": len(isolated), "missing_facility_types": missing,
                        "connected_components": len(disconnected)},
            "detailed": {"isolated_intersection_ids": isolated,
                         "missing_facility_types": missing,
                         "components": disconnected},
            "spatial_overlays": {"isolated_intersection_ids": isolated}}
