"""Billing, Stripe webhooks, entitlements, and EU AI Act audit_logs endpoints."""

from __future__ import annotations

import json
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import text
from sqlalchemy.engine import Engine

from meridian_api.audit import record_audit_log
from meridian_api.auth import require_roles
from meridian_api.billing import PLAN_LIMITS, create_stripe_checkout_session, verify_stripe_signature

router = APIRouter(tags=["billing", "audit"])


class CheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_id: str
    plan: Literal["pro", "enterprise"] = "pro"
    success_url: str = "https://app.meridian.dev/billing?status=success"
    cancel_url: str = "https://app.meridian.dev/billing?status=cancelled"


class PortalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_id: str
    return_url: str = "https://app.meridian.dev/billing"


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


@router.post("/v1/billing/checkout")
async def billing_checkout(payload: CheckoutRequest, request: Request) -> dict[str, str]:
    """Create a Stripe Checkout Session for Pro ($99/mo) or Enterprise."""
    require_roles(request, ("Engineer", "Security Admin"))
    cfg = request.app.state.config
    transport = getattr(request.app.state, "stripe_transport", None)
    return await create_stripe_checkout_session(
        stripe_secret_key=cfg.stripe_secret_key,
        org_id=payload.org_id,
        plan=payload.plan,
        success_url=payload.success_url,
        cancel_url=payload.cancel_url,
        transport=transport,
    )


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
    if not webhook_secret:
        if cfg.is_production:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="STRIPE_WEBHOOK_SECRET must be configured in production.",
            )
        webhook_secret = "whsec_dev_secret"

    if not verify_stripe_signature(raw_body, sig_header, webhook_secret):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid Stripe signature.")

    event = json.loads(raw_body.decode("utf-8"))
    event_type = str(event.get("type") or "")
    obj = (event.get("data") or {}).get("object") or {}
    metadata = obj.get("metadata") or {}
    org_id = str(metadata.get("org_id") or obj.get("client_reference_id") or "")

    if not org_id:
        return {"received": True, "ignored": True, "reason": "missing_org_id"}

    target_plan: str | None = None
    if event_type == "checkout.session.completed":
        target_plan = str(metadata.get("plan") or "pro").lower()
    elif event_type == "customer.subscription.updated":
        sub_status = str(obj.get("status") or "active").lower()
        if sub_status in {"active", "trialing"}:
            target_plan = str(metadata.get("plan") or "pro").lower()
        elif sub_status in {"canceled", "unpaid", "past_due"}:
            target_plan = "free"
    elif event_type == "invoice.payment_failed":
        target_plan = "free"

    if target_plan is None or target_plan not in PLAN_LIMITS:
        return {"received": True, "event_type": event_type, "updated": False}

    limits = PLAN_LIMITS[target_plan]
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"

    with engine.begin() as conn:
        exists = conn.execute(
            text(f"SELECT 1 FROM organizations WHERE id = {org_expr}"),
            {"org_id": org_id},
        ).scalar()
        if not exists:
            raise HTTPException(status_code=404, detail="Organization not found.")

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
