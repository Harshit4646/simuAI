from __future__ import annotations

import networkx as nx

ROAD_SPEED_CAPS_KMH = {
    "highway": 130,
    "arterial": 80,
    "secondary": 60,
    "residential": 40,
    "service": 25,
}


def build_road_graph(payload: dict) -> nx.DiGraph:
    roads = payload.get("roads", [])
    closed = {str(value) for value in payload.get("closed_roads", [])}
    graph = nx.DiGraph()
    for intersection in payload.get("intersections", []):
        graph.add_node(str(intersection["id"]))
    for road in roads:
        if road.get("status") != "open" or str(road["id"]) in closed:
            continue
        road_class = str(road.get("road_class", "secondary"))
        if road_class == "pedestrian":
            continue
        from_id = str(road.get("from_intersection_id"))
        to_id = str(road.get("to_intersection_id"))
        if not from_id or not to_id or from_id == "None" or to_id == "None":
            continue
        length = max(float(road.get("length_meters", 100)), 1)
        lanes = max(int(road.get("lanes", 2)), 1)
        speed = max(5, min(
            float(road.get("speed_limit_kmh", 50)),
            ROAD_SPEED_CAPS_KMH.get(road_class, 60),
        ))
        capacity = max(float(road.get("capacity_vph", 600 * lanes)), 1)
        graph.add_edge(
            from_id,
            to_id,
            id=str(road["id"]),
            capacity=capacity,
            length=length,
            speed=speed,
            lanes=lanes,
            road_class=road_class,
            travel_seconds=length / (speed * 1000 / 3600),
            vehicles=0,
        )
        if not road.get("is_one_way", False):
            graph.add_edge(
                to_id,
                from_id,
                id=str(road["id"]),
                capacity=capacity,
                length=length,
                speed=speed,
                lanes=lanes,
                road_class=road_class,
                travel_seconds=length / (speed * 1000 / 3600),
                vehicles=0,
            )
    return graph


def optimize_signal_timings(signals: list[dict], road_usage: dict[str, dict]) -> list[dict]:
    optimized = []
    for signal in signals:
        cycle = max(20, min(300, int(signal.get("cycle_seconds", 90))))
        volumes = [
            float(road_usage.get(str(signal.get("intersection_id")), {}).get("volume", 0)),
            float(road_usage.get(str(signal.get("intersection_id")), {}).get("queue_vehicles", 0)),
        ]
        queue_pressure = min(1.0, volumes[1] / 20)
        volume_pressure = min(1.0, volumes[0] / 500)
        green_ns = max(5, int(round(cycle * (0.5 + (queue_pressure - volume_pressure) * 0.12))))
        green_ns = min(cycle - 12, green_ns)
        green_ew = max(5, cycle - green_ns - int(signal.get("yellow_seconds", 5)))
        if green_ew < 5:
            green_ew = 5
            green_ns = cycle - green_ew - int(signal.get("yellow_seconds", 5))
        optimized.append({
            "intersection_id": str(signal.get("intersection_id")),
            "baseline": {
                "cycle_seconds": cycle,
                "green_ns_seconds": int(signal.get("green_ns_seconds", 40)),
                "green_ew_seconds": int(signal.get("green_ew_seconds", 40)),
                "yellow_seconds": int(signal.get("yellow_seconds", 5)),
            },
            "optimized": {
                "cycle_seconds": cycle,
                "green_ns_seconds": green_ns,
                "green_ew_seconds": green_ew,
                "yellow_seconds": int(signal.get("yellow_seconds", 5)),
            },
            "method": "queue-and-volume-balanced-rule",
        })
    return optimized


def run_traffic_simulation(payload: dict) -> dict:
    roads = payload.get("roads", [])
    intersections = payload.get("intersections", [])
    signals = payload.get("traffic_signals", payload.get("signals", []))
    duration = min(360, max(1, int(payload.get("duration_minutes", payload.get("steps", 30)))))
    demand = max(0, int(payload.get("vehicle_count", payload.get("traffic_demand", 240))))
    demand_multiplier = max(0.1, float(payload.get("demand_multiplier", 1.0)))
    profile = str(payload.get("traffic_profile", "normal")).lower()
    profile_multiplier = {
        "normal": 1.0,
        "peak_hour": 1.65,
        "road_closure": 1.15,
        "increased_demand": 1.4,
    }.get(profile, 1.0)
    total_demand = int(demand * demand_multiplier * profile_multiplier)
    graph = build_road_graph(payload)
    nodes = list(graph.nodes)

    if not nodes or not graph.edges:
        summary = {
            "duration_minutes": duration,
            "synthetic_vehicle_demand": total_demand,
            "total_vehicles_processed": 0,
            "average_travel_time_s": 0,
            "average_waiting_time_s": 0,
            "average_speed_kmh": 0,
            "road_utilization": 0,
            "congestion_ratio": 0,
            "congested_roads": [],
        }
        return {
            "summary": summary,
            "detailed": {"road_metrics": [], "timeline": [], "disconnected_intersections": intersections},
            "spatial_overlays": {"congested_road_ids": []},
            "signal_optimization": optimize_signal_timings(signals, {}),
            "assumptions": {
                "model": "discrete-time-networkx-synthetic-demand",
                "data_type": "synthetic",
                "duration_minutes": duration,
                "vehicle_count": total_demand,
                "traffic_profile": profile,
            },
        }

    road_state: dict[str, dict] = {}
    timeline = []
    total_processed = 0
    total_travel = 0.0
    total_wait = 0.0
    total_distance = 0.0
    vehicles_in_system = 0

    per_step = max(1, total_demand // duration)
    remainder = total_demand - per_step * duration

    for minute in range(duration):
        generated = per_step + (1 if minute < remainder else 0)
        origin_index_base = minute * 17
        for vehicle in range(generated):
            origin = nodes[(origin_index_base + vehicle * 13) % len(nodes)]
            destination = nodes[(minute * 7 + vehicle * 29 + 1) % len(nodes)]
            if origin == destination:
                continue
            try:
                path = nx.shortest_path(graph, origin, destination, weight="travel_seconds")
            except (nx.NodeNotFound, nx.NetworkXNoPath):
                continue

            vehicle_travel = 0.0
            vehicle_distance = 0.0
            vehicle_wait = 0.0
            completed_path = True
            for start, end in zip(path, path[1:]):
                edge = graph[start][end]
                edge["vehicles"] += 1
                utilization = edge["vehicles"] / edge["capacity"]
                delay = edge["travel_seconds"] * max(0.0, utilization - 0.75) * 1.8
                if end in {str(signal.get("intersection_id")) for signal in signals if signal.get("status") != "offline"}:
                    delay += edge["travel_seconds"] * 0.08
                vehicle_travel += edge["travel_seconds"] + delay
                vehicle_wait += delay
                vehicle_distance += edge["length"]

                state = road_state.setdefault(edge["id"], {
                    "road_id": edge["id"],
                    "volume": 0,
                    "peak_utilization": 0.0,
                    "queue_vehicles": 0,
                    "current_wait_s": 0.0,
                    "length_meters": edge["length"],
                    "speed_limit_kmh": edge["speed"],
                    "capacity_vph": edge["capacity"],
                })
                state["volume"] += 1
                state["peak_utilization"] = max(state["peak_utilization"], utilization)
                state["queue_vehicles"] = max(0, int(round(max(0.0, utilization - 0.75) * edge["lanes"] * 8)))
                state["current_wait_s"] = max(state["current_wait_s"], delay)
            if completed_path:
                total_processed += 1
                vehicles_in_system += 1
                total_travel += vehicle_travel
                total_wait += vehicle_wait
                total_distance += vehicle_distance

        if minute % max(1, duration // 12) == 0 or minute == duration - 1:
            active_total = sum(max(1, edge["vehicles"]) for *_, edge in graph.edges(data=True))
            capacity_total = sum(edge["capacity"] for *_, edge in graph.edges(data=True))
            timeline.append({
                "minute": minute + 1,
                "vehicle_volume": generated,
                "active_vehicles": active_total,
                "utilization": round(active_total / max(capacity_total, 1), 4),
            })

    road_metrics = []
    congested = []
    for state in road_state.values():
        utilization = min(1.0, state["volume"] / max(state["capacity_vph"] * max(duration / 60, 1), 1))
        effective_utilization = max(utilization, state["peak_utilization"])
        speed_factor = max(0.25, 1 - effective_utilization * 0.72)
        avg_speed = state["speed_limit_kmh"] * speed_factor
        is_congested = effective_utilization >= 0.85
        if is_congested:
            congested.append(state["road_id"])
        state.update({
            "utilization": round(effective_utilization, 4),
            "average_speed_kmh": round(avg_speed, 2),
            "congested": is_congested,
            "queue_length_meters": round(state["queue_vehicles"] * 7.5, 1),
            "estimated_travel_time_s": round(state["length_meters"] / max(avg_speed * 1000 / 3600, 0.1), 2),
        })
        road_metrics.append(state)

    disconnected = []
    if nodes:
        connected = set()
        for component in nx.weakly_connected_components(graph):
            if len(component) > 1:
                connected.update(component)
        disconnected = sorted(set(nodes) - connected)

    average_travel = total_travel / total_processed if total_processed else 0
    average_wait = total_wait / total_processed if total_processed else 0
    average_speed = (total_distance / 1000) / (total_travel / 3600) if total_travel else 0
    utilization_values = [metric["utilization"] for metric in road_metrics]
    metrics_by_road = {metric["road_id"]: metric for metric in road_metrics}
    roads_by_intersection: dict[str, set[str]] = {}
    for start, end, edge in graph.edges(data=True):
        road_id = edge["id"]
        roads_by_intersection.setdefault(str(start), set()).add(road_id)
        roads_by_intersection.setdefault(str(end), set()).add(road_id)
    intersection_usage = {
        intersection_id: {
            "volume": sum(metrics_by_road.get(road_id, {}).get("volume", 0) for road_id in road_ids),
            "queue_vehicles": sum(
                metrics_by_road.get(road_id, {}).get("queue_vehicles", 0) for road_id in road_ids
            ),
        }
        for intersection_id, road_ids in roads_by_intersection.items()
    }
    summary = {
        "duration_minutes": duration,
        "synthetic_vehicle_demand": total_demand,
        "total_vehicles_processed": total_processed,
        "average_travel_time_s": round(average_travel, 2),
        "average_waiting_time_s": round(average_wait, 2),
        "average_speed_kmh": round(average_speed, 2),
        "road_utilization": round(sum(utilization_values) / len(utilization_values), 4) if utilization_values else 0,
        "congestion_ratio": round(len(congested) / len(road_metrics), 4) if road_metrics else 0,
        "congested_roads": congested,
        "disconnected_intersection_count": len(disconnected),
        "traffic_profile": profile,
    }
    return {
        "summary": summary,
        "detailed": {
            "road_metrics": road_metrics,
            "timeline": timeline,
            "disconnected_intersections": disconnected,
            "vehicle_routes_processed": total_processed,
        },
        "spatial_overlays": {"congested_road_ids": congested},
        "signal_optimization": optimize_signal_timings(signals, intersection_usage),
        "assumptions": {
            "model": "discrete-time-networkx-synthetic-demand",
            "data_type": "synthetic",
            "duration_minutes": duration,
            "vehicle_count": total_demand,
            "traffic_profile": profile,
            "travel_time": "free-flow edge time plus modeled congestion and signal delay",
            "not_real_world_validation": True,
        },
    }
