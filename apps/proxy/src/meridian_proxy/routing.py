"""Layer 5 inline routing: Circuit Breaker & deterministic Canary Rollout."""

from __future__ import annotations

import asyncio
import hashlib
import logging
from dataclasses import dataclass
from typing import Protocol

from cassette_schema import Provider

logger = logging.getLogger("meridian.proxy.routing")


@dataclass(frozen=True)
class RouteDecision:
    """Resolved upstream target for an incoming proxy request."""

    provider: Provider
    model_override: str | None = None
    upstream_base_url: str | None = None
    reason: str = "default"


@dataclass(frozen=True)
class AgentRoutingPolicy:
    """Per-agent Layer 5 routing state."""

    circuit_breaker_enabled: bool = False
    circuit_breaker_state: str = "CLOSED"
    fallback_provider: Provider | None = None
    fallback_model: str | None = None
    fallback_base_url: str | None = None
    canary_rollout_pct: int = 0
    canary_provider: Provider | None = None
    canary_model: str | None = None
    canary_base_url: str | None = None


class PolicyLookup(Protocol):
    """Async policy provider interface."""

    async def get_policy(self, agent_id: str) -> AgentRoutingPolicy | None: ...


class NullPolicyLookup:
    """Default no-op policy lookup."""

    async def get_policy(self, agent_id: str) -> AgentRoutingPolicy | None:
        return None


def _deterministic_bucket(session_id: str) -> int:
    digest = hashlib.sha256(session_id.encode("utf-8")).digest()
    return int.from_bytes(digest[:2], "big") % 100


async def resolve_route(
    *,
    agent_id: str,
    default_provider: Provider,
    session_id: str | None,
    policy_lookup: PolicyLookup,
    timeout_s: float = 0.02,
) -> RouteDecision:
    """Resolve upstream route with strict fail-open timeout."""
    try:
        policy = await asyncio.wait_for(policy_lookup.get_policy(agent_id), timeout=timeout_s)
    except Exception as exc:
        logger.warning("Routing lookup failed (fail-open to %s): %s", default_provider.value, exc)
        return RouteDecision(provider=default_provider, reason="fail_open_default")

    if policy is None:
        return RouteDecision(provider=default_provider, reason="default")

    if policy.circuit_breaker_enabled and policy.circuit_breaker_state == "TRIPPED":
        return RouteDecision(
            provider=policy.fallback_provider or default_provider,
            model_override=policy.fallback_model,
            upstream_base_url=policy.fallback_base_url,
            reason="circuit_breaker_tripped",
        )

    if policy.canary_rollout_pct > 0 and session_id:
        if _deterministic_bucket(session_id) < policy.canary_rollout_pct:
            return RouteDecision(
                provider=policy.canary_provider or default_provider,
                model_override=policy.canary_model,
                upstream_base_url=policy.canary_base_url,
                reason="canary_rollout",
            )

    return RouteDecision(provider=default_provider, reason="default")
