"""Billing, Stripe webhooks, entitlements, and EU AI Act audit_logs endpoints."""

from __future__ import annotations

import json
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import UUID

import httpx

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import text
from sqlalchemy.engine import Engine

from meridian_api.audit import record_audit_log
from meridian_api.auth import require_roles
from meridian_api.config import is_placeholder_secret
from meridian_api.billing import PLAN_LIMITS, create_stripe_checkout_session, verify_stripe_signature

router = APIRouter(tags=["billing", "audit"])


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_id: str
    # Enterprise is custom-priced (Contact Sales). Self-serve checkout is Pro only; the
    # old code priced anything that was not "pro" at $0 and granted Enterprise limits.
    plan: Literal["pro"] = "pro"
    # Default to the configured dashboard (MERIDIAN_WEB_BASE_URL) when omitted.
    success_url: str | None = None
    cancel_url: str | None = None


class PortalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_id: str
    return_url: str = "https://app.meridian.dev/billing"


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


def _allowed_redirect_hosts(cfg: Any) -> set[str]:
    hosts = {urlparse(cfg.web_base_url).hostname or ""}
    hosts.update(urlparse(origin).hostname or "" for origin in cfg.cors_origins)
    return {h.lower() for h in hosts if h}


def _check_redirect(url: str, cfg: Any, field: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or (parsed.hostname or "").lower() not in _allowed_redirect_hosts(cfg):
        raise HTTPException(
            status_code=422,
            detail=f"{field} must point at the Meridian dashboard (MERIDIAN_WEB_BASE_URL or CORS_ORIGINS).",
        )


def _is_uuid(value: str) -> bool:
    try:
        UUID(value)
    except (ValueError, TypeError):
        return False
    return True


@router.post("/v1/billing/checkout")
async def billing_checkout(payload: CheckoutRequest, request: Request) -> dict[str, str]:
    """Create a Stripe Checkout Session for Pro ($99/mo) or Enterprise."""
    require_roles(request, ("Engineer", "Security Admin"))
    cfg = request.app.state.config
    base = cfg.web_base_url.rstrip("/")
    success_url = payload.success_url or f"{base}/billing?status=success"
    cancel_url = payload.cancel_url or f"{base}/billing?status=cancelled"
    _check_redirect(success_url, cfg, "success_url")
    _check_redirect(cancel_url, cfg, "cancel_url")
    engine: Engine = request.app.state.engine
    org_expr = "CAST(:org_id AS uuid)" if _is_pg(engine) else ":org_id"
    with engine.connect() as conn:
        exists = conn.execute(
            text(f"SELECT 1 FROM organizations WHERE id = {org_expr}"),
            {"org_id": payload.org_id},
        ).scalar()
    if not exists:
        raise HTTPException(status_code=404, detail="Organization not found.")
    transport = getattr(request.app.state, "stripe_transport", None)
    try:
        return await create_stripe_checkout_session(
            stripe_secret_key=cfg.stripe_secret_key,
            org_id=payload.org_id,
            plan=payload.plan,
            success_url=success_url,
            cancel_url=cancel_url,
            transport=transport,
        )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Stripe checkout could not be created. Check STRIPE_SECRET_KEY.",
        ) from exc


@router.post("/v1/billing/portal")
def billing_portal(payload: PortalRequest, request: Request) -> dict[str, str]:
    """Return a Stripe Customer Portal URL for managing subscriptions."""
    require_roles(request, ("Engineer", "Security Admin"))
    return {
        "org_id": payload.org_id,
        "portal_url": f"https://billing.stripe.com/p/session/portal_{payload.org_id[:8]}",
    }


@router.post("/v1/billing/webhook")
async def stripe_webhook(request: Request) -> dict[str, Any]:
    """Verify Stripe-Signature and update organization entitlements + audit_logs."""
    raw_body = await request.body()
    sig_header = request.headers.get("stripe-signature")
    cfg = request.app.state.config
    webhook_secret = cfg.stripe_webhook_secret
    if is_placeholder_secret(webhook_secret):
        # No secret (or the public placeholder) means signatures prove nothing: anyone
        # could sign an event that upgrades an org. Refuse in every environment.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Stripe webhooks are not configured (set STRIPE_WEBHOOK_SECRET).",
        )

    if not verify_stripe_signature(raw_body, sig_header, webhook_secret):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid Stripe signature.")

    event = json.loads(raw_body.decode("utf-8"))
    event_type = str(event.get("type") or "")
    obj = (event.get("data") or {}).get("object") or {}
    metadata = obj.get("metadata") or {}
    org_id = str(metadata.get("org_id") or obj.get("client_reference_id") or "")
    customer_id = obj.get("customer") if isinstance(obj.get("customer"), str) else None

    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"

    if not org_id and customer_id:
        # Subscription and invoice events do not carry checkout metadata. Map them back
        # through the customer id saved on checkout.session.completed.
        with engine.connect() as conn:
            found = conn.execute(
                text("SELECT id FROM organizations WHERE stripe_customer_id = :cid"),
                {"cid": customer_id},
            ).scalar()
        org_id = str(found) if found else ""

    if not org_id:
        return {"received": True, "ignored": True, "reason": "missing_org_id"}
    if not _is_uuid(org_id):
        # Acknowledge (2xx) so Stripe does not retry an event we can never apply.
        return {"received": True, "ignored": True, "reason": "invalid_org_id"}

    target_plan: str | None = None
    if event_type == "checkout.session.completed":
        # Never trust a client-chosen plan beyond what self-serve checkout sells.
        target_plan = "pro"
    elif event_type == "customer.subscription.updated":
        sub_status = str(obj.get("status") or "active").lower()
        if sub_status in {"active", "trialing"}:
            target_plan = "pro"
        elif sub_status in {"canceled", "unpaid", "past_due", "incomplete_expired"}:
            target_plan = "free"
    elif event_type in {"customer.subscription.deleted", "invoice.payment_failed"}:
        target_plan = "free"

    if target_plan is None or target_plan not in PLAN_LIMITS:
        return {"received": True, "event_type": event_type, "updated": False}

    limits = PLAN_LIMITS[target_plan]

    with engine.begin() as conn:
        current = conn.execute(
            text(f"SELECT plan FROM organizations WHERE id = {org_expr}"),
            {"org_id": org_id},
        ).scalar()
        if current is None:
            return {"received": True, "ignored": True, "reason": "unknown_org"}
        if current == "enterprise":
            # Enterprise contracts are managed by sales. A Stripe event (for example a
            # leftover Pro subscription being cancelled) must not change the plan.
            return {"received": True, "event_type": event_type, "updated": False}

        if event_type == "checkout.session.completed":
            conn.execute(
                text(
                    f"""
                    UPDATE organizations
                    SET stripe_customer_id = COALESCE(:cid, stripe_customer_id),
                        stripe_subscription_id = COALESCE(:sid, stripe_subscription_id)
                    WHERE id = {org_expr}
                    """
                ),
                {
                    "org_id": org_id,
                    "cid": customer_id,
                    "sid": obj.get("subscription") if isinstance(obj.get("subscription"), str) else None,
                },
            )

        conn.execute(
            text(
                f"""
                UPDATE organizations
                SET plan = :plan,
                    max_agents = :max_agents,
                    retention_days = :retention_days,
                    monthly_replay_limit = :monthly_replay_limit
                WHERE id = {org_expr}
                """
            ),
            {
                "org_id": org_id,
                "plan": limits.plan,
                "max_agents": limits.max_agents,
                "retention_days": limits.retention_days,
                "monthly_replay_limit": limits.monthly_replay_limit,
            },
        )
        record_audit_log(
            conn,
            is_pg=is_pg,
            org_id=org_id,
            actor_id="stripe-webhook",
            action=f"billing.{event_type}",
            target_id=org_id,
            metadata={
                "plan": limits.plan,
                "max_agents": limits.max_agents,
                "retention_days": limits.retention_days,
                "monthly_replay_limit": limits.monthly_replay_limit,
            },
        )

    return {
        "received": True,
        "event_type": event_type,
        "org_id": org_id,
        "plan": limits.plan,
    }


@router.get("/v1/orgs")
def list_orgs(request: Request) -> list[dict[str, Any]]:
    """List organizations for onboarding and workspace selection."""
    engine: Engine = request.app.state.engine
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT id, name, plan, retention_days, max_agents, monthly_replay_limit FROM organizations ORDER BY created_at ASC"
            )
        ).mappings().all()
    return [
        {
            "org_id": str(r["id"]),
            "name": r["name"],
            "plan": r["plan"],
            "retention_days": int(r["retention_days"]),
            "max_agents": int(r["max_agents"]),
            "monthly_replay_limit": int(r["monthly_replay_limit"]),
        }
        for r in rows
    ]


@router.get("/v1/orgs/{org_id}/entitlements")
def get_org_entitlements(org_id: str, request: Request) -> dict[str, Any]:
    """Return current plan and entitlement limits for an organization."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"

    with engine.connect() as conn:
        row = conn.execute(
            text(
                f"""
                SELECT id, name, plan, retention_days, max_agents, monthly_replay_limit
                FROM organizations
                WHERE id = {org_expr}
                """
            ),
            {"org_id": org_id},
        ).mappings().first()

    if not row:
        raise HTTPException(status_code=404, detail="Organization not found.")

    return {
        "org_id": str(row["id"]),
        "name": row["name"],
        "plan": row["plan"],
        "retention_days": int(row["retention_days"]),
        "max_agents": int(row["max_agents"]),
        "monthly_replay_limit": int(row["monthly_replay_limit"]),
    }


@router.get("/v1/orgs/{org_id}/audit-logs")
def list_org_audit_logs(org_id: str, request: Request) -> list[dict[str, Any]]:
    """Return EU AI Act immutable audit trail for an organization."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"

    with engine.connect() as conn:
        rows = conn.execute(
            text(
                f"""
                SELECT id, org_id, actor_id, action, target_id, metadata, created_at
                FROM audit_logs
                WHERE org_id = {org_expr}
                ORDER BY created_at DESC
                LIMIT 100
                """
            ),
            {"org_id": org_id},
        ).mappings().all()

    return [
        {
            "id": str(r["id"]),
            "org_id": str(r["org_id"]),
            "actor_id": r["actor_id"],
            "action": r["action"],
            "target_id": r["target_id"],
            "metadata": json.loads(r["metadata"]) if isinstance(r["metadata"], str) else r["metadata"],
            "created_at": str(r["created_at"]),
        }
        for r in rows
    ]
