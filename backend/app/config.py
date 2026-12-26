"""Application configuration loaded from environment variables."""

from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_ENV_FILE,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "Saffron & Ember API"
    app_env: str = "development"
    debug: bool = False
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"

    # CORS
    allowed_origins: str = (
        "http://localhost:5500,http://127.0.0.1:5500,"
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:8080,http://127.0.0.1:8080"
    )

    # Supabase credentials (never hardcode secrets; supplied via .env / host env)
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "product-images"

    # Server-authoritative order pricing rules
    currency_code: str = "INR"
    currency_symbol: str = "₹"
    tax_rate: Decimal = Field(default=Decimal("0.05"), ge=Decimal("0"), le=Decimal("1"))
    delivery_fee: Decimal = Field(default=Decimal("49.00"), ge=Decimal("0"))
    free_delivery_threshold: Decimal = Field(default=Decimal("499.00"), ge=Decimal("0"))
    max_item_quantity: int = Field(default=25, ge=1, le=50)

    # Image upload limits
    max_image_size_bytes: int = 5 * 1024 * 1024  # 5 MB

    @field_validator("supabase_url", mode="before")
    @classmethod
    def strip_trailing_slash(cls, v: str) -> str:
        return (v or "").strip().rstrip("/")

    @property
    def cors_origins(self) -> List[str]:
        raw_origins = [
            o.strip().strip('"').strip("'").rstrip("/")
            for o in self.allowed_origins.split(",")
            if o.strip().strip('"').strip("'")
        ]
        # Ensure the official production Netlify frontend and local dev origins
        # are always allowed even if ALLOWED_ORIGINS on Render is unset or stale.
        required_origins = [
            "https://saffron-ember-food-ordering.netlify.app",
            "http://127.0.0.1:5500",
            "http://localhost:5500",
        ]
        seen = set()
        origins: List[str] = []
        for origin in [*raw_origins, *required_origins]:
            if origin and origin not in seen:
                seen.add(origin)
                origins.append(origin)
        return origins

    @property
    def supabase_configured(self) -> bool:
        def _is_real(val: str) -> bool:
            if not val:
                return False
            upper = val.upper()
            return not ("YOUR_PROJECT_REF" in upper or "YOUR_SUPABASE_" in upper)

        return (
            _is_real(self.supabase_url)
            and _is_real(self.supabase_publishable_key)
            and _is_real(self.supabase_service_role_key)
        )

    @property
    def supabase_public_configured(self) -> bool:
        if not self.supabase_url or not self.supabase_publishable_key:
            return False
        return (
            "YOUR_PROJECT_REF" not in self.supabase_url.upper()
            and "YOUR_SUPABASE_" not in self.supabase_publishable_key.upper()
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
