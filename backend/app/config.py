from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = ""
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    backend_cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    history_retention_days: int = 30
    upload_dir: str = "uploads"  # compose mounts a volume at /data/uploads
    cookie_secure: bool = False  # set true when the app is served over HTTPS

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.backend_cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
