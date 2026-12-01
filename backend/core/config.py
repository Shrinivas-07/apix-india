"""Centralized runtime settings loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import List

from dotenv import load_dotenv

load_dotenv()


@dataclass(frozen=True)
class Settings:
    app_name: str = "FareSync APIx — India Aviation Intelligence"
    version: str = "3.0.0"

    supabase_url: str = os.getenv("SUPABASE_URL", "").strip()
    supabase_anon_key: str = os.getenv("SUPABASE_KEY", "").strip()
    supabase_service_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()

    # Optional external API upgrades (platform runs 100% free without these)
    amadeus_client_id: str = os.getenv("AMADEUS_CLIENT_ID", "").strip()
    amadeus_client_secret: str = os.getenv("AMADEUS_CLIENT_SECRET", "").strip()
    data_gov_in_api_key: str = os.getenv("DATA_GOV_IN_API_KEY", "").strip()
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "").strip()

    # API & Security
    cors_origins: List[str] = field(
        default_factory=lambda: [
            o.strip()
            for o in os.getenv("CORS_ORIGINS", "*").split(",")
            if o.strip()
        ]
    )
    rate_limit_per_min: int = int(os.getenv("RATE_LIMIT_PER_MIN", "120"))
    cache_ttl_seconds: int = int(os.getenv("CACHE_TTL_SECONDS", "300"))
    enable_live_scraper: bool = (
        os.getenv("ENABLE_LIVE_SCRAPER", "false").lower() == "true"
    )
    admin_api_keys: List[str] = field(
        default_factory=lambda: [
            k.strip() for k in os.getenv("APIX_API_KEYS", "").split(",") if k.strip()
        ]
    )

    @property
    def active_supabase_key(self) -> str:
        """Uses service_role key when available (ETL/CI), falls back to anon key."""
        return self.supabase_service_key or self.supabase_anon_key

    @property
    def use_supabase(self) -> bool:
        return bool(
            self.supabase_url
            and self.active_supabase_key
            and "your_supabase" not in self.supabase_url
        )

    @property
    def amadeus_enabled(self) -> bool:
        return bool(self.amadeus_client_id and self.amadeus_client_secret)


settings = Settings()
