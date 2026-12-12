"""Runtime configuration for Meridian Control Plane API."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


def _parse_cors_origins(raw: str | None) -> list[str]:
    if not raw:
        return ["http://localhost:3000", "http://127.0.0.1:3000"]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@dataclass(frozen=True)
class ApiConfig:
    """Environment-driven settings for apps/api."""

    database_url: str = os.environ.get(
        "DATABASE_URL", "postgresql+psycopg://meridian:meridian@localhost:5432/meridian"
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _parse_cors_origins(os.environ.get("CORS_ORIGINS"))
    )
    vault_master_key: str | None = os.environ.get("MERIDIAN_VAULT_MASTER_KEY")
    evidence_signing_key: str | None = os.environ.get("MERIDIAN_EVIDENCE_SIGNING_KEY")
    stripe_secret_key: str | None = os.environ.get("STRIPE_SECRET_KEY")
    stripe_webhook_secret: str | None = os.environ.get("STRIPE_WEBHOOK_SECRET")
    environment: str = os.environ.get("MERIDIAN_ENV", "development")
    log_level: str = os.environ.get("LOG_LEVEL", "INFO")

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in {"production", "prod"}
