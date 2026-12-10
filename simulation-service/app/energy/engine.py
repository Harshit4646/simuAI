from __future__ import annotations

ENERGY_BY_CATEGORY_KWH = {
    "residential": 2.5,
    "commercial": 8.0,
    "industrial": 14.0,
    "public": 6.0,
    "mixed": 5.0,
}
WATER_BY_CATEGORY_LITERS = {
    "residential": 135,
    "commercial": 75,
    "industrial": 220,
    "public": 90,
    "mixed": 110,
}


def run_utility_simulation(payload: dict) -> dict:
    buildings = payload.get("buildings", [])
    hour = int(payload.get("hour_of_day", 18))
    time_factor = 1.25 if 17 <= hour <= 21 else (0.75 if 0 <= hour <= 5 else 1.0)
    electricity_demand = 0.0
    water_demand = 0.0
    building_details = []
    zones = {}

    for building in buildings:
        category = str(building.get("category", "residential"))
        occupants = int(building.get("estimated_occupants", 20))
        profile_factor = {"low": 0.75, "standard": 1.0, "high": 1.35, "industrial": 1.6}.get(
            str(building.get("energy_profile", "standard")), 1.0)
        electric = occupants * ENERGY_BY_CATEGORY_KWH.get(category, 5.0) * profile_factor * time_factor
        water = occupants * WATER_BY_CATEGORY_LITERS.get(category, 110)
        electricity_demand += electric
        water_demand += water
        zone = str(building.get("zone_id", "unassigned"))
        zone_totals = zones.setdefault(zone, {"electricity_kwh": 0.0, "water_liters": 0.0})
        zone_totals["electricity_kwh"] += electric
        zone_totals["water_liters"] += water
        building_details.append({"building_id": str(building["id"]), "electricity_kwh": round(electric, 2),
                                 "water_liters": round(water, 2)})

    electricity_assets = [
        asset for asset in payload.get("utility_assets", [])
        if asset["asset_type"] in ("electricity_substation", "power_station", "solar_plant")
    ]
    water_assets = [a for a in payload.get("utility_assets", []) if a["asset_type"] in ("water_treatment", "water_reservoir", "pump_station")]
    electricity_capacity = sum(
        float(asset["capacity_value"]) * (1000 if asset.get("capacity_unit") == "MW" else 1)
        for asset in electricity_assets
    ) if electricity_assets else max(electricity_demand * 1.25, 1000)
    water_capacity = sum(float(a["capacity_value"]) for a in water_assets) if water_assets else max(water_demand * 1.25, 100000)
    electricity_util = electricity_demand / max(electricity_capacity, 1)
    water_util = water_demand / max(water_capacity, 1)
    return {
        "electricity": {"total_demand_kwh": round(electricity_demand, 2),
                        "capacity_kwh": round(electricity_capacity, 2),
                        "capacity_utilization": round(electricity_util, 4),
                        "overloaded": electricity_util > 1.0,
                        "building_details": building_details},
        "water": {"total_demand_liters": round(water_demand, 2),
                  "capacity_liters": round(water_capacity, 2),
                  "capacity_utilization": round(water_util, 4),
                  "supply_gap_liters": round(max(0, water_demand - water_capacity), 2),
                  "overloaded": water_util > 1.0},
        "zones": {zone: {"electricity_kwh": round(v["electricity_kwh"], 2),
                         "water_liters": round(v["water_liters"], 2)} for zone, v in zones.items()},
        "assumptions": {"hour_of_day": hour, "estimated_occupants": True,
                        "electricity_profile_units": "kWh", "water_profile_units": "liters/day",
                        "time_factor": time_factor},
    }
