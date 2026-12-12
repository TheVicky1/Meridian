"""Stripe Billing ($0 / $99 / Custom), Entitlements, and Signed Webhook verification."""

from __future__ import annotations

import hashlib
import hmac
import time
from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class PlanLimits:
    plan: str
    max_agents: int
    retention_days: int
    monthly_replay_limit: int


PLAN_LIMITS: dict[str, PlanLimits] = {
    "free": PlanLimits(plan="free", max_agents=1, retention_days=7, monthly_replay_limit=0),
    "pro": PlanLimits(plan="pro", max_agents=5, retention_days=30, monthly_replay_limit=500),
    "enterprise": PlanLimits(
        plan="enterprise", max_agents=999999, retention_days=365, monthly_replay_limit=999999
    ),
}


def verify_stripe_signature(
    raw_body: bytes,
    signature_header: str | None,
    webhook_secret: str,
    *,
    tolerance_seconds: int = 300,
) -> bool:
    """Verify Stripe-Signature header (t=...,v1=...) using HMAC-SHA256."""
    if not signature_header or not webhook_secret:
        return False

    parts: dict[str, str] = {}
    for item in signature_header.split(","):
        if "=" in item:
            k, v = item.strip().split("=", 1)
            parts[k] = v

    timestamp_str = parts.get("t")
    v1_sig = parts.get("v1")
    if not timestamp_str or not v1_sig:
        return False

    try:
        timestamp = int(timestamp_str)
    except ValueError:
        return False

    if abs(int(time.time()) - timestamp) > tolerance_seconds:
        return False

    signed_payload = f"{timestamp_str}.".encode("utf-8") + raw_body
    expected = hmac.new(
        webhook_secret.encode("utf-8"), signed_payload, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, v1_sig)


async def create_stripe_checkout_session(
    *,
    stripe_secret_key: str | None,
    org_id: str,
    plan: str,
    success_url: str,
    cancel_url: str,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, str]:
    """Create a Stripe Checkout Session for Pro ($99/mo) or return preview URL when unconfigured."""
    if not stripe_secret_key:
        return {
            "session_id": f"cs_test_{org_id[:8]}",
            "checkout_url": f"https://checkout.stripe.com/c/pay/cs_test_{org_id[:8]}?plan={plan}",
        }

    if plan != "pro":
        raise ValueError("Only the Pro plan is sold through self-serve checkout.")
    price_amount = "9900"
    async with httpx.AsyncClient(transport=transport, timeout=10.0) as client:
        resp = await client.post(
            "https://api.stripe.com/v1/checkout/sessions",
            auth=(stripe_secret_key, ""),
            data={
                "mode": "subscription",
                "success_url": success_url,
                "cancel_url": cancel_url,
                "client_reference_id": org_id,
                "metadata[org_id]": org_id,
                "metadata[plan]": plan,
                # Subscription/invoice events carry the subscription's metadata, not the
                # checkout session's, so cancellations can be mapped back to the org.
                "subscription_data[metadata][org_id]": org_id,
                "subscription_data[metadata][plan]": plan,
                "line_items[0][price_data][currency]": "usd",
                "line_items[0][price_data][unit_amount]": price_amount,
                "line_items[0][price_data][recurring][interval]": "month",
                "line_items[0][price_data][product_data][name]": f"Meridian {plan.title()} Plan",
                "line_items[0][quantity]": "1",
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return {"session_id": str(data["id"]), "checkout_url": str(data["url"])}
