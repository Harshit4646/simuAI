from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.traffic.engine import run_traffic_simulation
from app.energy.engine import run_utility_simulation
from app.accessibility.engine import run_accessibility
from app.infrastructure.engine import analyze_infrastructure
from app.agents.agents import run_agents

router = APIRouter(prefix="/simulations", tags=["simulations"])


class TrafficRequest(BaseModel):
    roads: list[dict] = Field(default_factory=list)
    intersections: list[dict] = Field(default_factory=list)
    traffic_signals: list[dict] = Field(default_factory=list)
    steps: int = 30
    duration_minutes: int = Field(default=30, ge=1, le=360)
    vehicle_count: int = 240
    traffic_demand: int = Field(default=240, ge=0)
    demand_multiplier: float = Field(default=1.0, ge=0.1, le=10)
    traffic_profile: str = Field(default="normal", pattern="^(normal|peak_hour|road_closure|increased_demand)$")
    closed_roads: list[str] = Field(default_factory=list)


class UtilityRequest(BaseModel):
    buildings: list[dict] = Field(default_factory=list)
    utility_assets: list[dict] = Field(default_factory=list)
    hour_of_day: int = 18


class AccessibilityRequest(BaseModel):
    roads: list[dict] = Field(default_factory=list)
    facilities: list[dict] = Field(default_factory=list)
    buildings: list[dict] = Field(default_factory=list)
    intersections: list[dict] = Field(default_factory=list)
    zones: list[dict] = Field(default_factory=list)
    threshold_minutes: float = 15


class InfrastructureRequest(BaseModel):
    roads: list[dict] = Field(default_factory=list)
    facilities: list[dict] = Field(default_factory=list)
    buildings: list[dict] = Field(default_factory=list)
    intersections: list[dict] = Field(default_factory=list)


class AgentRequest(BaseModel):
    traffic: dict = Field(default_factory=dict)
    energy: dict = Field(default_factory=dict)
    accessibility: dict = Field(default_factory=dict)
    infrastructure: dict = Field(default_factory=dict)


@router.post("/traffic")
async def traffic(request: TrafficRequest) -> dict:
    return run_traffic_simulation(request.model_dump())


@router.post("/energy")
async def energy(request: UtilityRequest) -> dict:
    return run_utility_simulation(request.model_dump())


@router.post("/accessibility")
async def accessibility(request: AccessibilityRequest) -> dict:
    return run_accessibility(request.model_dump())


@router.post("/infrastructure")
async def infrastructure(request: InfrastructureRequest) -> dict:
    return analyze_infrastructure(request.model_dump())


@router.post("/agents")
async def agents(request: AgentRequest) -> dict:
    return run_agents(request.model_dump())
