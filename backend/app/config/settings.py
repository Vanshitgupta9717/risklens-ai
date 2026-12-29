from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    environment: Literal["development", "test", "production"] = "development"
    database_url: str = "sqlite:///./data/risklens.db"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    seed_demo: bool = True
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_service_role_key: str = ""
    workspace_data_dir: str = "./data/workspaces"
    auth_audience: str = "authenticated"
    api_requests_per_minute: int = Field(default=120, ge=1, le=100000)
    ai_requests_per_minute: int = Field(default=10, ge=1, le=1000)
    ai_global_requests_per_minute: int = Field(default=60, ge=1, le=10000)
    max_upload_bytes: int = Field(default=5 * 1024 * 1024, ge=1, le=20 * 1024 * 1024)
    max_request_bytes: int = Field(default=6 * 1024 * 1024, ge=1024, le=21 * 1024 * 1024)
    max_json_bytes: int = Field(default=64 * 1024, ge=1024, le=1024 * 1024)

    @model_validator(mode="after")
    def validate_origins(self):
        for origin in self.cors_origins:
            url = urlsplit(origin)
            if (
                url.scheme not in {"http", "https"}
                or not url.hostname
                or url.username
                or url.password
                or url.path
                or url.query
                or url.fragment
            ):
                raise ValueError("CORS_ORIGINS must contain exact HTTP(S) origins without paths")
            if self.environment == "production" and (
                url.scheme != "https" or url.hostname in {"localhost", "127.0.0.1", "::1"}
            ):
                raise ValueError(
                    "Production CORS origins must be non-loopback HTTPS origins (or [])"
                )
        return self


settings = Settings()
