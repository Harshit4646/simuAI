from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.api.health import router as health_router
from app.api.geospatial import router as geospatial_router
from app.api.simulations import router as simulations_router


def create_app() -> FastAPI:
    """Create and configure the FastAPI simulation service application."""
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Graph traffic, energy/water, accessibility, geospatial, and multi-agent simulation engines for SimuCity AI.",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.cors_origin, "http://localhost:5000", "http://localhost:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(health_router)
    application.include_router(geospatial_router)
    application.include_router(simulations_router)

    @application.get("/", tags=["root"])
    async def root() -> dict:
        return {
            "service": settings.app_name,
            "version": settings.app_version,
            "status": "running",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    return application


app = create_app()
