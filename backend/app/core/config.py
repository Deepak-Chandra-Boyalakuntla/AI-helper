from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "ResQNet AI"
    APP_ENV: str = "development"
    DEMO_MODE: bool = True
    SECRET_KEY: str = "resqnet-dev-secret-key-change-in-production-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173"

    DATABASE_URL: str = "sqlite:///./resqnet.db"

    LLM_PROVIDER: str = "none"
    LLM_API_KEY: str = ""
    LLM_MODEL: str = "gpt-4o-mini"
    LLM_BASE_URL: str = "https://api.openai.com/v1"

    WHATSAPP_VERIFY_TOKEN: str = "resqnet_verify_token_demo"
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_API_VERSION: str = "v21.0"

    STT_PROVIDER: str = "browser_fallback"
    OPENAI_API_KEY: str = ""
    TRANSLATION_PROVIDER: str = "local_hybrid"

    ENABLE_EXTERNAL_FEEDS: bool = False
    OPEN_METEO_BASE_URL: str = "https://api.open-meteo.com/v1"
    USGS_EARTHQUAKE_FEED_URL: str = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def has_llm_key(self) -> bool:
        return bool(self.LLM_API_KEY.strip())

    @property
    def has_whatsapp_credentials(self) -> bool:
        return bool(self.WHATSAPP_ACCESS_TOKEN.strip() and self.WHATSAPP_PHONE_NUMBER_ID.strip())


@lru_cache()
def get_settings() -> Settings:
    return Settings()
