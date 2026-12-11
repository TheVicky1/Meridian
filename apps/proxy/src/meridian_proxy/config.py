"""Configuration for the Meridian fail-open proxy."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class ProxyConfig:
    """Runtime settings for upstream provider routing and fail-open timeouts."""

    openai_base_url: str = os.environ.get("MERIDIAN_OPENAI_UPSTREAM", "https://api.openai.com/v1")
    anthropic_base_url: str = os.environ.get(
        "MERIDIAN_ANTHROPIC_UPSTREAM", "https://api.anthropic.com/v1"
    )
    gemini_base_url: str = os.environ.get(
        "MERIDIAN_GEMINI_UPSTREAM", "https://generativelanguage.googleapis.com/v1beta"
    )
    upstream_timeout_s: float = float(os.environ.get("MERIDIAN_UPSTREAM_TIMEOUT_S", "120.0"))
    routing_lookup_timeout_s: float = float(
        os.environ.get("MERIDIAN_ROUTING_LOOKUP_TIMEOUT_S", "0.02")
    )
    max_capture_bytes: int = int(os.environ.get("MERIDIAN_MAX_CAPTURE_BYTES", str(2 * 1024 * 1024)))
