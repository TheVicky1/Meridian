"""Alerting channels, drift alarms read/dispatch, and on-demand Workload Canary trigger."""

from __future__ import annotations

import json
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.engine import Engine

from meridian_api.alerts_dispatcher import (
    AlarmNotification,
    build_alarm_summary,
    build_bisect_summary,
    dispatch_to_channel,
    validate_webhook_url,
)
from meridian_api.auth import require_roles

router = APIRouter(prefix="/v1/agents/{agent_id}", tags=["alerts", "canary"])

DEFAULT_WEB_BASE_URL = "https://app.meridian.dev"


class CreateAlertChannelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    channel_type: Literal["slack", "pagerduty", "linear", "jira", "email", "webhook"]
    target_url: str = Field(..., min_length=8)
    routing_key: str | None = None
    signing_secret: str | None = None
    enabled: bool = True


class AlertChannelResponse(BaseModel):
    id: str
    agent_id: str
    channel_type: str
    target_url: str
    enabled: bool
    has_signing_secret: bool


class DriftAlarmResponse(BaseModel):
    id: str
    agent_id: str
    severity: str
    confidence_pct: float
    p_value: float
    e_value: float
    radar_diff: dict[str, Any]
    bisect_attribution: dict[str, Any] | None
    evidence_pack: dict[str, Any]
    status: str
    started_at: str


class UpdateAlarmStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["open", "acknowledged", "resolved"]


class DeprecationItem(BaseModel):
    model_id: str
    provider: str
    retirement_date: str
    recommended_replacement: str
    affected_sessions: int
    severity: Literal["warning", "critical"]


class CanaryRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    estimated_cost_usd: float = Field(default=0.05, gt=0.0, le=50.0)


class CanaryRunResponse(BaseModel):
    status: str
    agent_id: str
    estimated_cost_usd: float
    remaining_daily_budget_usd: float


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


def _parse_json(value: Any, default: Any = None) -> Any:
    if value is None:
        return default
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        return json.loads(value)
    return default


def _ensure_alert_channels_table(conn: Any, is_pg: bool) -> None:
    # On PostgreSQL the table is created by Alembic revision 20261212_0002. Creating it
    # at request time raced on concurrent first requests, needed CREATE privilege for
    # the app role and broke `alembic downgrade`. SQLite (tests/local) still self-creates.
    if is_pg:
        return
    else:
        conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS alert_channels (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    channel_type TEXT NOT NULL,
                    target_url TEXT NOT NULL,
                    config TEXT NOT NULL DEFAULT '{}',
                    enabled BOOLEAN NOT NULL DEFAULT 1,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )


def _get_agent_with_plan(
    conn: Any, agent_id: str, is_pg: bool, *, lock: bool = False
) -> dict[str, Any]:
    """Load the agent + org plan. With lock=True (PostgreSQL) the agent row is held
    FOR UPDATE until commit, so concurrent requests cannot all pass a spend/limit check
    that is read before the insert."""
    id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    lock_clause = "FOR UPDATE OF a" if (lock and is_pg) else ""
    row = conn.execute(
        text(
            f"""
            SELECT a.id, a.org_id, a.name, a.max_daily_canary_spend_usd, o.plan
            FROM agents a
            JOIN organizations o ON o.id = a.org_id
            WHERE a.id = {id_expr}
            {lock_clause}
            """
        ),
        {"agent_id": agent_id},
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Agent not found.")
    return dict(row)


def _require_paid_plan(plan: str, feature: str) -> None:
    if plan == "free":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "error": "plan_upgrade_required",
                "plan": plan,
                "feature": feature,
                "message": "Upgrade to Pro ($99/mo) or Enterprise to enable 24/7 drift alerting and canaries.",
            },
        )


@router.post("/alerts/channels", response_model=AlertChannelResponse, status_code=status.HTTP_201_CREATED)
def create_alert_channel(
    agent_id: str,
    payload: CreateAlertChannelRequest,
    request: Request,
) -> AlertChannelResponse:
    """Configure a notification channel (Slack, PagerDuty, Linear/Jira, Email, Webhook) for an agent."""
    require_roles(request, ("Engineer", "Security Admin"))
    try:
        validated_url = validate_webhook_url(payload.target_url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    channel_id = str(uuid4())
    config_dict: dict[str, Any] = {}
    if payload.routing_key:
        config_dict["routing_key"] = payload.routing_key
    if payload.signing_secret:
        config_dict["signing_secret"] = payload.signing_secret

    with engine.begin() as conn:
        agent_row = _get_agent_with_plan(conn, agent_id, is_pg)
        _require_paid_plan(str(agent_row["plan"]), "automated_drift_alerting")
        _ensure_alert_channels_table(conn, is_pg)

        id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
        agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
        cfg_expr = "CAST(:config AS jsonb)" if is_pg else ":config"

        conn.execute(
            text(
                f"""
                INSERT INTO alert_channels (id, agent_id, channel_type, target_url, config, enabled)
                VALUES ({id_expr}, {agent_expr}, :channel_type, :target_url, {cfg_expr}, :enabled)
                """
            ),
            {
                "id": channel_id,
                "agent_id": agent_id,
                "channel_type": payload.channel_type,
                "target_url": validated_url,
                "config": json.dumps(config_dict),
                "enabled": payload.enabled,
            },
        )

    return AlertChannelResponse(
        id=channel_id,
        agent_id=agent_id,
        channel_type=payload.channel_type,
        target_url=validated_url,
        enabled=payload.enabled,
        has_signing_secret=bool(payload.signing_secret),
    )


@router.get("/alerts/channels", response_model=list[AlertChannelResponse])
def list_alert_channels(agent_id: str, request: Request) -> list[AlertChannelResponse]:
    """List configured alert channels for an agent without exposing secrets."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"

    with engine.begin() as conn:
        _get_agent_with_plan(conn, agent_id, is_pg)
        _ensure_alert_channels_table(conn, is_pg)
        rows = conn.execute(
            text(
                f"""
                SELECT id, agent_id, channel_type, target_url, config, enabled
                FROM alert_channels
                WHERE agent_id = {agent_expr}
                ORDER BY created_at DESC
                """
            ),
            {"agent_id": agent_id},
        ).mappings().all()

    results: list[AlertChannelResponse] = []
    for row in rows:
        cfg = _parse_json(row["config"], {})
        results.append(
            AlertChannelResponse(
                id=str(row["id"]),
                agent_id=str(row["agent_id"]),
                channel_type=row["channel_type"],
                target_url=row["target_url"],
                enabled=bool(row["enabled"]),
                has_signing_secret=bool(cfg.get("signing_secret")),
            )
        )
    return results


@router.get("/alarms", response_model=list[DriftAlarmResponse])
def list_agent_alarms(agent_id: str, request: Request) -> list[DriftAlarmResponse]:
    """List drift alarms for an agent ordered by most recent."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"

    with engine.connect() as conn:
        _get_agent_with_plan(conn, agent_id, is_pg)
        rows = conn.execute(
            text(
                f"""
                SELECT id, agent_id, severity, confidence_pct, p_value, e_value,
                       radar_diff, bisect_attribution, evidence_pack, status, started_at
                FROM drift_alarms
                WHERE agent_id = {agent_expr}
                ORDER BY started_at DESC
                """
            ),
            {"agent_id": agent_id},
        ).mappings().all()

    return [
        DriftAlarmResponse(
            id=str(r["id"]),
            agent_id=str(r["agent_id"]),
            severity=r["severity"],
            confidence_pct=float(r["confidence_pct"]),
            p_value=float(r["p_value"]),
            e_value=float(r["e_value"]),
            radar_diff=_parse_json(r["radar_diff"], {}),
            bisect_attribution=_parse_json(r["bisect_attribution"], None),
            evidence_pack=_parse_json(r["evidence_pack"], {}),
            status=r["status"],
            started_at=str(r["started_at"]),
        )
        for r in rows
    ]


@router.patch("/alarms/{alarm_id}", response_model=DriftAlarmResponse)
def update_alarm_status(
    agent_id: str,
    alarm_id: str,
    payload: UpdateAlarmStatusRequest,
    request: Request,
) -> DriftAlarmResponse:
    """Acknowledge or resolve a drift alarm."""
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    alarm_expr = "CAST(:alarm_id AS uuid)" if is_pg else ":alarm_id"

    with engine.begin() as conn:
        _get_agent_with_plan(conn, agent_id, is_pg)
        exists = conn.execute(
            text(f"SELECT 1 FROM drift_alarms WHERE id = {alarm_expr} AND agent_id = {agent_expr}"),
            {"alarm_id": alarm_id, "agent_id": agent_id},
        ).scalar()
        if not exists:
            raise HTTPException(status_code=404, detail="Drift alarm not found.")

        conn.execute(
            text(
                f"UPDATE drift_alarms SET status = :status WHERE id = {alarm_expr} AND agent_id = {agent_expr}"
            ),
            {"status": payload.status, "alarm_id": alarm_id, "agent_id": agent_id},
        )
        r = conn.execute(
            text(
                f"""
                SELECT id, agent_id, severity, confidence_pct, p_value, e_value,
                       radar_diff, bisect_attribution, evidence_pack, status, started_at
                FROM drift_alarms
                WHERE id = {alarm_expr}
                """
            ),
            {"alarm_id": alarm_id},
        ).mappings().one()

    return DriftAlarmResponse(
        id=str(r["id"]),
        agent_id=str(r["agent_id"]),
        severity=r["severity"],
        confidence_pct=float(r["confidence_pct"]),
        p_value=float(r["p_value"]),
        e_value=float(r["e_value"]),
        radar_diff=_parse_json(r["radar_diff"], {}),
        bisect_attribution=_parse_json(r["bisect_attribution"], None),
        evidence_pack=_parse_json(r["evidence_pack"], {}),
        status=r["status"],
        started_at=str(r["started_at"]),
    )


_KNOWN_DEPRECATIONS: list[dict[str, str]] = [
    {
        "model_id": "gpt-4o",
        "provider": "openai",
        "retirement_date": "2026-01-14",
        "recommended_replacement": "gpt-5.2",
        "severity": "critical",
    },
    {
        "model_id": "gpt-4.1",
        "provider": "openai",
        "retirement_date": "2026-01-14",
        "recommended_replacement": "gpt-5.2",
        "severity": "critical",
    },
    {
        "model_id": "claude-opus-4-5",
        "provider": "anthropic",
        "retirement_date": "2026-01-22",
        "recommended_replacement": "claude-sonnet-4-6",
        "severity": "warning",
    },
]


@router.get("/deprecations", response_model=list[DeprecationItem])
def get_agent_deprecations(agent_id: str, request: Request) -> list[DeprecationItem]:
    """Return retiring models cross-referenced against the agent's recorded sessions."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    model_counts: dict[str, int] = {}

    with engine.connect() as conn:
        _get_agent_with_plan(conn, agent_id, is_pg)
        try:
            rows = conn.execute(
                text(f"SELECT stack_snapshot FROM sessions WHERE agent_id = {agent_expr}"),
                {"agent_id": agent_id},
            ).mappings().all()
            for r in rows:
                snap = _parse_json(r["stack_snapshot"], {})
                mid = str(snap.get("model_id") or "")
                if mid:
                    model_counts[mid] = model_counts.get(mid, 0) + 1
        except Exception:
            model_counts = {}

    return [
        DeprecationItem(
            model_id=item["model_id"],
            provider=item["provider"],
            retirement_date=item["retirement_date"],
            recommended_replacement=item["recommended_replacement"],
            affected_sessions=model_counts.get(item["model_id"], 0),
            severity=item["severity"],  # type: ignore[arg-type]
        )
        for item in _KNOWN_DEPRECATIONS
    ]


@router.post("/alarms/{alarm_id}/dispatch")
async def dispatch_alarm_notifications(
    agent_id: str,
    alarm_id: str,
    request: Request,
    web_base_url: str | None = None,
) -> dict[str, Any]:
    """Dispatch a drift alarm to all enabled notification channels."""
    # Evidence links in Slack/PagerDuty/webhooks always use the configured dashboard URL.
    # A caller-supplied base URL would let anyone put a phishing link into customer alerts.
    del web_base_url
    web_base_url = request.app.state.config.web_base_url or DEFAULT_WEB_BASE_URL
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    alarm_expr = "CAST(:alarm_id AS uuid)" if is_pg else ":alarm_id"

    with engine.begin() as conn:
        agent_row = _get_agent_with_plan(conn, agent_id, is_pg)
        _ensure_alert_channels_table(conn, is_pg)
        alarm_row = conn.execute(
            text(
                f"""
                SELECT id, severity, confidence_pct, radar_diff, bisect_attribution
                FROM drift_alarms
                WHERE id = {alarm_expr} AND agent_id = {agent_expr}
                """
            ),
            {"alarm_id": alarm_id, "agent_id": agent_id},
        ).mappings().first()
        if not alarm_row:
            raise HTTPException(status_code=404, detail="Drift alarm not found.")

        channels = conn.execute(
            text(
                f"""
                SELECT id, channel_type, target_url, config
                FROM alert_channels
                WHERE agent_id = {agent_expr} AND enabled = :enabled
                """
            ),
            {"agent_id": agent_id, "enabled": True},
        ).mappings().all()

    radar_diff = _parse_json(alarm_row["radar_diff"], {})
    bisect_attr = _parse_json(alarm_row["bisect_attribution"], None)
    notification = AlarmNotification(
        alarm_id=str(alarm_row["id"]),
        agent_id=agent_id,
        agent_name=str(agent_row["name"]),
        severity=str(alarm_row["severity"]),
        confidence_pct=float(alarm_row["confidence_pct"]),
        summary=build_alarm_summary(radar_diff),
        bisect_summary=build_bisect_summary(bisect_attr),
        evidence_url=f"{web_base_url.rstrip('/')}/alarms?alarm_id={alarm_id}",
    )

    transport = getattr(request.app.state, "alert_transport", None)
    deliveries: list[dict[str, Any]] = []
    for ch in channels:
        cfg = _parse_json(ch["config"], {})
        result = await dispatch_to_channel(
            channel_type=str(ch["channel_type"]),
            target_url=str(ch["target_url"]),
            config=cfg,
            alarm=notification,
            transport=transport,
        )
        deliveries.append({"channel_id": str(ch["id"]), **result})

    return {"alarm_id": alarm_id, "dispatched_count": len(deliveries), "deliveries": deliveries}


@router.post("/canary/run", response_model=CanaryRunResponse, status_code=status.HTTP_202_ACCEPTED)
def trigger_workload_canary(
    agent_id: str,
    payload: CanaryRunRequest,
    request: Request,
) -> CanaryRunResponse:
    """Trigger an on-demand Workload Canary run, enforcing plan entitlement and daily spend cap."""
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"
    ledger_expr = "CAST(:id AS uuid)" if is_pg else ":id"

    with engine.begin() as conn:
        agent_row = _get_agent_with_plan(conn, agent_id, is_pg, lock=True)
        _require_paid_plan(str(agent_row["plan"]), "workload_canary")

        cap = float(agent_row["max_daily_canary_spend_usd"])
        date_filter = "recorded_at >= date_trunc('day', now())" if is_pg else "date(recorded_at) = date('now')"
        spent_today = float(
            conn.execute(
                text(
                    f"""
                    SELECT COALESCE(SUM(amount), 0)
                    FROM usage_ledger
                    WHERE agent_id = {agent_expr}
                      AND usage_type = 'canary_spend'
                      AND {date_filter}
                    """
                ),
                {"agent_id": agent_id},
            ).scalar()
            or 0.0
        )

        if spent_today + payload.estimated_cost_usd > cap:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": "daily_canary_budget_exceeded",
                    "spent_today_usd": round(spent_today, 4),
                    "max_daily_canary_spend_usd": cap,
                },
            )

        conn.execute(
            text(
                f"""
                INSERT INTO usage_ledger (id, org_id, agent_id, usage_type, amount)
                VALUES ({ledger_expr}, {org_expr}, {agent_expr}, 'canary_spend', :amount)
                """
            ),
            {
                "id": str(uuid4()),
                "org_id": str(agent_row["org_id"]),
                "agent_id": agent_id,
                "amount": payload.estimated_cost_usd,
            },
        )

    remaining = round(max(0.0, cap - (spent_today + payload.estimated_cost_usd)), 4)
    return CanaryRunResponse(
        status="queued",
        agent_id=agent_id,
        estimated_cost_usd=payload.estimated_cost_usd,
        remaining_daily_budget_usd=remaining,
    )
