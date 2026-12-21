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
    # Optional regex for extra browser origins, e.g. per-PR preview deploys whose
    # hostnames are not known in advance (^https://meridian-web-pr-\d+.*\.onrender\.com$).
    cors_origin_regex: str | None = os.environ.get("CORS_ORIGIN_REGEX") or None
    vault_master_key: str | None = os.environ.get("MERIDIAN_VAULT_MASTER_KEY")
    evidence_signing_key: str | None = os.environ.get("MERIDIAN_EVIDENCE_SIGNING_KEY")
    stripe_secret_key: str | None = os.environ.get("STRIPE_SECRET_KEY")
    stripe_webhook_secret: str | None = os.environ.get("STRIPE_WEBHOOK_SECRET")
    environment: str = os.environ.get("MERIDIAN_ENV", "development")
    log_level: str = os.environ.get("LOG_LEVEL", "INFO")
    # Base URL used for links in alert notifications (Slack/PagerDuty/webhooks).
    web_base_url: str = os.environ.get("MERIDIAN_WEB_BASE_URL", "https://app.meridian.dev")

    @property
    def is_production(self) -> bool:
        return self.environment.strip().lower() in {"production", "prod"}


# Values shipped in docker-compose.yml / .env.example. They are public, so a
# deployment that still uses them has no secret at all.
PLACEHOLDER_SECRETS = frozenset(
    {
        "dev-only-32-byte-base64-key-change-me",
        "dev-evidence-signing-key-change-me",
        "meridian-dev-vault-key",
        "meridian-dev-signing-key",
        "meridian-dev-evidence-key",
        "whsec_replace_me",
        "whsec_dev_secret",
        "sk_test_replace_me",
    }
)


def is_placeholder_secret(value: str | None) -> bool:
    return not value or value.strip() in PLACEHOLDER_SECRETS


def validate_production_config(cfg: ApiConfig) -> None:
    """Refuse to start in production with missing or publicly known secrets."""
    if not cfg.is_production:
        return
    problems: list[str] = []
    if is_placeholder_secret(cfg.vault_master_key):
        problems.append("MERIDIAN_VAULT_MASTER_KEY")
    elif len(cfg.vault_master_key or "") < 32:
        problems.append("MERIDIAN_VAULT_MASTER_KEY (must be at least 32 characters)")
    if is_placeholder_secret(cfg.evidence_signing_key):
        problems.append("MERIDIAN_EVIDENCE_SIGNING_KEY")
    if cfg.stripe_secret_key and is_placeholder_secret(cfg.stripe_secret_key):
        problems.append("STRIPE_SECRET_KEY")
    if cfg.stripe_secret_key and is_placeholder_secret(cfg.stripe_webhook_secret):
        problems.append("STRIPE_WEBHOOK_SECRET")
    if problems:
        raise RuntimeError(
            "Refusing to start with MERIDIAN_ENV=production: set real values for "
            + ", ".join(problems)
        )
