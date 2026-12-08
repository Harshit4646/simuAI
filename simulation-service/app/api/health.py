from datetime import datetime, timezone
import importlib.util
from fastapi import APIRouter

from app.config import settings

router = APIRouter(tags=["health"])


def _module_available(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


@router.get("/health")
async def health_check() -> dict:
    """Health check endpoint verifying service readiness and scientific dependencies."""
    engines = {
        "networkx": _module_available("networkx"),
        "numpy": _module_available("numpy"),
        "pandas": _module_available("pandas"),
        "scipy": _module_available("scipy"),
        "ortools": _module_available("ortools"),
        "geopandas": _module_available("geopandas"),
        "osmnx": _module_available("osmnx"),
    }
    return {
        "status": "ok",
        "service": "simulation-service",
        "version": settings.app_version,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "llm_provider": settings.llm_provider,
        "engines": engines,
    }
