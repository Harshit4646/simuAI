from app.traffic.engine import build_road_graph, optimize_signal_timings, run_traffic_simulation
import app.traffic.engine as traffic_engine
from app.energy.engine import run_utility_simulation
from app.accessibility.engine import run_accessibility
from app.agents.agents import run_agents
from app.infrastructure.engine import analyze_infrastructure


def test_traffic_engine_moves_vehicles_and_reports_congestion():
    roads = [
        {"id": "r1", "from_intersection_id": "n1", "to_intersection_id": "n2",
         "status": "open", "length_meters": 500, "speed_limit_kmh": 40,
         "capacity_vph": 20, "is_one_way": False},
        {"id": "r2", "from_intersection_id": "n2", "to_intersection_id": "n3",
         "status": "open", "length_meters": 500, "speed_limit_kmh": 40,
         "capacity_vph": 20, "is_one_way": False},
    ]
    result = run_traffic_simulation({"roads": roads, "steps": 5, "vehicle_count": 100})
    assert result["summary"]["total_vehicles_processed"] > 0
    assert "congestion_ratio" in result["summary"]
    assert result["assumptions"]["model"] == "discrete-time-networkx-synthetic-demand"


def test_utility_engine_calculates_electricity_and_water():
    result = run_utility_simulation({
        "buildings": [{"id": "b1", "category": "residential", "estimated_occupants": 100,
                       "energy_profile": "standard", "zone_id": "z1"}],
        "utility_assets": [{"asset_type": "electricity_substation", "capacity_value": 1000},
                           {"asset_type": "water_reservoir", "capacity_value": 100000}],
        "hour_of_day": 18,
    })
    assert result["electricity"]["total_demand_kwh"] > 0
    assert result["water"]["total_demand_liters"] > 0


def test_power_station_capacity_uses_saved_mw_units():
    result = run_utility_simulation({
        "buildings": [{"id": "b1", "category": "residential", "estimated_occupants": 10,
                       "energy_profile": "standard", "zone_id": "z1"}],
        "utility_assets": [{"asset_type": "power_station", "capacity_value": 2, "capacity_unit": "MW"}],
        "hour_of_day": 18,
    })

    assert result["electricity"]["capacity_kwh"] == 2000
    assert result["electricity"]["overloaded"] is False


def test_accessibility_engine_uses_network_paths():
    result = run_accessibility({
        "roads": [{"from_intersection_id": "n1", "to_intersection_id": "n2",
                   "status": "open", "length_meters": 1000, "speed_limit_kmh": 50,
                   "is_one_way": False}],
        "facilities": [{"facility_type": "hospital", "status": "active", "nearest_intersection_id": "n2"}],
        "buildings": [{"estimated_occupants": 20}],
        "intersections": [{"id": "n1"}, {"id": "n2"}],
        "zones": [],
        "threshold_minutes": 15,
    })
    assert "facility_coverage" in result["summary"]
    assert result["assumptions"]["routing"] == "networkx-shortest-path"


def test_agent_coordinator_returns_ranked_recommendations():
    result = run_agents({
        "traffic": {"summary": {"congested_roads": ["r1"]}},
        "energy": {"electricity": {"overloaded": True, "total_demand_kwh": 1200, "capacity_kwh": 1000},
                   "water": {"overloaded": False}},
        "accessibility": {"summary": {"facility_coverage": {"hospital": {"coverage_pct": 40}}}},
        "infrastructure": {"summary": {"missing_facility_types": ["school"]}},
    })
    assert len(result["executions"]) == 6
    assert result["final_assessment"]["approval_required"] is True


def test_infrastructure_engine_detects_isolated_and_missing_assets():
    result = analyze_infrastructure({
        "intersections": [{"id": "n1"}, {"id": "n2"}],
        "roads": [{"from_intersection_id": "n1", "to_intersection_id": "n2",
                   "status": "open"}],
        "facilities": [{"facility_type": "park"}],
        "buildings": [],
    })
    assert result["summary"]["road_count"] == 1
    assert "hospital" in result["summary"]["missing_facility_types"]
    assert result["summary"]["isolated_intersections"] == 0


def test_traffic_graph_closes_roads_and_reports_disconnected_nodes():
    payload = {
        "intersections": [{"id": "n1"}, {"id": "n2"}, {"id": "n3"}],
        "roads": [
            {"id": "r1", "from_intersection_id": "n1", "to_intersection_id": "n2",
             "status": "open", "length_meters": 500, "speed_limit_kmh": 40,
             "capacity_vph": 100, "is_one_way": False, "lanes": 2},
        ],
        "closed_roads": ["r1"],
    }
    graph = build_road_graph(payload)
    assert graph.number_of_nodes() == 3
    assert graph.number_of_edges() == 0


def test_traffic_graph_uses_road_class_speed_caps_and_excludes_pedestrian_links():
    graph = build_road_graph({
        "roads": [
            {"id": "highway", "from_intersection_id": "a", "to_intersection_id": "b",
             "status": "open", "road_class": "highway", "speed_limit_kmh": 160,
             "capacity_vph": 1000, "lanes": 4, "is_one_way": True},
            {"id": "residential", "from_intersection_id": "b", "to_intersection_id": "c",
             "status": "open", "road_class": "residential", "speed_limit_kmh": 80,
             "capacity_vph": 400, "lanes": 2, "is_one_way": False},
            {"id": "pedestrian", "from_intersection_id": "c", "to_intersection_id": "d",
             "status": "open", "road_class": "pedestrian", "speed_limit_kmh": 10,
             "capacity_vph": 300, "lanes": 1, "is_one_way": False},
        ],
    })

    assert graph["a"]["b"]["speed"] == 130
    assert graph["b"]["c"]["speed"] == 40
    assert graph.has_edge("b", "a") is False
    assert graph.has_edge("c", "d") is False


def test_accessibility_reports_coverage_for_colleges_and_bus_stations():
    result = run_accessibility({
        "roads": [{"from_intersection_id": "a", "to_intersection_id": "b",
                   "status": "open", "length_meters": 100, "speed_limit_kmh": 30}],
        "facilities": [
            {"facility_type": "college", "status": "active", "nearest_intersection_id": "b"},
            {"facility_type": "bus_station", "status": "active", "nearest_intersection_id": "b"},
        ],
        "buildings": [{"estimated_occupants": 20}],
        "intersections": [{"id": "a"}, {"id": "b"}],
        "zones": [],
    })

    coverage = result["summary"]["facility_coverage"]
    assert coverage["college"]["facility_count"] == 1
    assert coverage["bus_station"]["facility_count"] == 1


def test_traffic_engine_vehicle_movement_metrics_and_timeline():
    result = run_traffic_simulation({
        "intersections": [{"id": "n1"}, {"id": "n2"}],
        "roads": [
            {"id": "r1", "from_intersection_id": "n1", "to_intersection_id": "n2",
             "status": "open", "length_meters": 500, "speed_limit_kmh": 40,
             "capacity_vph": 100, "is_one_way": False, "lanes": 2},
        ],
        "traffic_signals": [],
        "duration_minutes": 5,
        "vehicle_count": 50,
        "traffic_profile": "peak_hour",
    })
    assert result["summary"]["synthetic_vehicle_demand"] > 50
    assert result["summary"]["total_vehicles_processed"] > 0
    assert len(result["detailed"]["timeline"]) > 0
    assert "average_speed_kmh" in result["summary"]


def test_explainable_signal_optimizer_changes_timings():
    optimized = optimize_signal_timings(
        [{"intersection_id": "n1", "cycle_seconds": 90, "green_ns_seconds": 40,
          "green_ew_seconds": 40, "yellow_seconds": 5}],
        {"n1": {"volume": 400, "queue_vehicles": 20}},
    )
    assert optimized[0]["baseline"]["cycle_seconds"] == 90
    assert optimized[0]["optimized"]["cycle_seconds"] == 90
    assert optimized[0]["method"] == "queue-and-volume-balanced-rule"


def test_traffic_simulation_passes_intersection_traffic_to_signal_optimizer(monkeypatch):
    observed_usage = {}
    original_optimizer = traffic_engine.optimize_signal_timings

    def observe_usage(signals, usage):
        observed_usage.update(usage)
        return original_optimizer(signals, usage)

    monkeypatch.setattr(traffic_engine, "optimize_signal_timings", observe_usage)
    result = run_traffic_simulation({
        "intersections": [{"id": "n1"}, {"id": "n2"}],
        "roads": [
            {"id": "r1", "from_intersection_id": "n1", "to_intersection_id": "n2",
             "status": "open", "length_meters": 500, "speed_limit_kmh": 40,
             "capacity_vph": 20, "is_one_way": False, "lanes": 1},
        ],
        "traffic_signals": [{"intersection_id": "n1", "cycle_seconds": 90}],
        "duration_minutes": 5,
        "vehicle_count": 100,
    })

    assert observed_usage["n1"]["volume"] > 0
    assert observed_usage["n2"]["volume"] > 0
    assert result["signal_optimization"][0]["optimized"] != result["signal_optimization"][0]["baseline"]
