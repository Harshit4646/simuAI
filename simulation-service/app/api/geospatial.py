from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.geospatial.osm_importer import OsmImportError, import_osm_area
from app.geospatial.virtual_city import generate_virtual_city

router = APIRouter(prefix="/geospatial", tags=["geospatial"])


class VirtualCityRequest(BaseModel):
    center_lat: float = Field(default=28.6139, ge=-90, le=90)
    center_lng: float = Field(default=77.2090, ge=-180, le=180)
    width_km: float = Field(default=4.0, gt=0.5, le=20.0)
    height_km: float = Field(default=4.0, gt=0.5, le=20.0)
    road_density: int = Field(default=5, ge=3, le=12)
    num_zones: int = Field(default=4, ge=2, le=12)
    num_buildings: int = Field(default=40, ge=5, le=300)
    seed: int | None = None
    facilities: dict[str, int] | None = None


class OsmImportRequest(BaseModel):
    north: float = Field(..., ge=-90, le=90)
    south: float = Field(..., ge=-90, le=90)
    east: float = Field(..., ge=-180, le=180)
    west: float = Field(..., ge=-180, le=180)


@router.post("/generate-virtual")
async def generate_virtual(req: VirtualCityRequest) -> dict:
    return generate_virtual_city(req.model_dump())


@router.post("/import-osm")
async def import_osm(req: OsmImportRequest) -> dict:
    try:
        return import_osm_area(req.north, req.south, req.east, req.west)
    except OsmImportError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OSM import failed: {exc}") from exc
