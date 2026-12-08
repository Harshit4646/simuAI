from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration for the SimuCity AI Python Simulation Service."""

    app_name: str = "SimuCity AI Simulation Service"
    app_version: str = "0.1.0"
    simulation_service_port: int = 8000
    database_url: str = "postgresql://postgres:postgres@localhost:5432/simucity_ai"
    simulation_timeout_ms: int = 30000
    building_floor_height_meters: float = Field(default=3.4, gt=0)
    llm_provider: str = "none"
    llm_api_key: str = ""
    llm_model: str = ""
    cors_origin: str = "http://localhost:5000"

    model_config = SettingsConfigDict(
        env_file="../.env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
