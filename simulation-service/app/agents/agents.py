from __future__ import annotations

from time import perf_counter


def _execution(agent: str, output: dict, started: float) -> dict:
    return {"agent_key": agent, "status": "completed", "duration_ms": int((perf_counter() - started) * 1000),
            "structured_output": output}


def traffic_agent(results: dict) -> dict:
    started = perf_counter()
    traffic = results.get("traffic", {}).get("summary", {})
    congested = traffic.get("congested_roads", [])
    output = {"findings": [f"{len(congested)} road(s) exceed 85% estimated utilization"] if congested else ["No severe congestion detected"],
              "recommendations": [{"title": "Adjust traffic signal timing",
                                   "rationale": "Prioritize approaches with measured high utilization.",
                                   "priority_rank": 1 if congested else 3,
                                   "category": "traffic",
                                   "proposed_action": {"action": "tune_signals", "road_ids": congested[:5]}}]}
    return _execution("traffic_agent", output, started)


def infrastructure_agent(results: dict) -> dict:
    started = perf_counter()
    infra = results.get("infrastructure", {}).get("summary", {})
    missing = infra.get("missing_facility_types", [])
    output = {"findings": [f"Missing facility types: {', '.join(missing)}"] if missing else ["Core facility types are represented"],
              "recommendations": [{"title": f"Assess {kind} provision",
                                   "rationale": "The facility type is absent from the available city inventory.",
                                   "priority_rank": i + 1,
                                   "category": "infrastructure",
                                   "proposed_action": {"action": "add_facility", "facility_type": kind}}
                                  for i, kind in enumerate(missing[:3])]}
    return _execution("infrastructure_agent", output, started)


def energy_agent(results: dict) -> dict:
    started = perf_counter()
    electricity = results.get("energy", {}).get("electricity", {})
    water = results.get("energy", {}).get("water", {})
    overloaded = bool(electricity.get("overloaded")) or bool(water.get("overloaded"))
    recs = []
    if electricity.get("overloaded"):
        recs.append({"title": "Increase electricity substation capacity", "rationale": "Estimated demand exceeds available capacity.",
                     "priority_rank": 1, "category": "energy",
                     "proposed_action": {"action": "increase_electricity_capacity",
                                         "gap_kwh": round(electricity["total_demand_kwh"] - electricity["capacity_kwh"], 2)}})
    if water.get("overloaded"):
        recs.append({"title": "Increase water supply capacity", "rationale": "Estimated water demand exceeds modeled supply.",
                     "priority_rank": 2, "category": "water",
                     "proposed_action": {"action": "increase_water_capacity",
                                         "gap_liters": water["supply_gap_liters"]}})
    output = {"findings": ["A utility capacity overload was detected" if overloaded else "No utility capacity overload detected"],
              "recommendations": recs}
    return _execution("energy_agent", output, started)


def accessibility_agent(results: dict) -> dict:
    started = perf_counter()
    coverage = results.get("accessibility", {}).get("summary", {}).get("facility_coverage", {})
    underserved = [kind for kind, value in coverage.items() if value.get("coverage_pct", 100) < 80]
    output = {"findings": [f"Low road-network coverage for: {', '.join(underserved)}"] if underserved else ["Facility coverage meets 80% threshold in modeled areas"],
              "recommendations": [{"title": f"Evaluate new {kind} location",
                                   "rationale": "Coverage is below the configurable 80% reference threshold.",
                                   "priority_rank": i + 1,
                                   "category": "accessibility",
                                   "proposed_action": {"action": "candidate_facility_location", "facility_type": kind}}
                                  for i, kind in enumerate(underserved[:5])]}
    return _execution("accessibility_agent", output, started)


def optimization_agent(results: dict, prior_agents: list[dict]) -> dict:
    started = perf_counter()
    recommendations = []
    for execution in prior_agents:
        recommendations.extend(execution["structured_output"].get("recommendations", []))
    ranked = sorted(recommendations, key=lambda r: (r.get("priority_rank", 99), r.get("category", "")))
    for index, recommendation in enumerate(ranked, 1):
        recommendation["overall_rank"] = index
    output = {"findings": [f"{len(ranked)} measurable interventions ranked across {len(prior_agents)} specialist agents"],
              "recommendations": ranked,
              "objective": "reduce congestion, utility overload, and facility coverage gaps"}
    return _execution("optimization_agent", output, started)


def coordinator_agent(specialists: list[dict], optimization: dict) -> dict:
    started = perf_counter()
    all_recommendations = optimization["structured_output"].get("recommendations", [])
    categories = sorted({r["category"] for r in all_recommendations})
    output = {"assessment": "Integrated review of traffic, infrastructure, utility, and accessibility simulation outputs.",
              "findings": [f"{len(specialists)} specialist agent findings combined",
                           f"Recommendation categories: {', '.join(categories)}" if categories else "No recommendations required"],
              "recommendations": all_recommendations,
              "conflicts": [],
              "approval_required": True}
    return _execution("coordinator_agent", output, started)


def run_agents(results: dict) -> dict:
    specialists = [
        traffic_agent(results),
        infrastructure_agent(results),
        energy_agent(results),
        accessibility_agent(results),
    ]
    optimization = optimization_agent(results, specialists)
    coordinator = coordinator_agent(specialists, optimization)
    return {"executions": specialists + [optimization, coordinator],
            "recommendations": coordinator["structured_output"]["recommendations"],
            "final_assessment": coordinator["structured_output"]}
