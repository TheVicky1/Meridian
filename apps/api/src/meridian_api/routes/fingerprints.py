"""8-Axis Behaviour Fingerprint & Behaviour Rules REST endpoints."""

from __future__ import annotations

import json
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.engine import Engine

from meridian_api.auth import require_roles

router = APIRouter(prefix="/v1/agents/{agent_id}", tags=["fingerprint", "rules"])

RADAR_AXES = (
    "file_reads_per_edit",
    "thinking_length",
    "tests_run_before_done",
    "checks_before_write_actions",
    "steps_per_task",
    "cost_per_task",
    "refusal_rate",
    "latency",
)


class Radar8AxisPayload(BaseModel):
    file_reads_per_edit: float = 1.0
    thinking_length: float = 1.0
    tests_run_before_done: float = 1.0
    checks_before_write_actions: float = 1.0
    steps_per_task: float = 1.0
    cost_per_task: float = 1.0
    refusal_rate: float = 1.0
    latency: float = 1.0


class RuleViolationSummary(BaseModel):
    total_violations: int
    by_rule: dict[str, int]
    recent_session_ids: list[str]


class FingerprintSummaryResponse(BaseModel):
    agent_id: str
    sample_count: int
    golden_set_count: int
    radar_8_axis: Radar8AxisPayload
    baseline_radar_8_axis: Radar8AxisPayload
    rule_violations: RuleViolationSummary


class BehaviourRuleResponse(BaseModel):
    id: str
    agent_id: str
    name: str
    rule_spec: dict[str, Any]
    source: str
    status: str
    created_at: str | None


class CreateBehaviourRuleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=160)
    rule_spec: dict[str, Any]


class UpdateBehaviourRuleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["suggested", "active", "disabled"] | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    rule_spec: dict[str, Any] | None = None


_RULE_REQUIRED_KEYS = {
    "precedes": ("first", "second"),
    "domain_allowlist": ("tool", "domain"),
    "min_reads_before_edit": (),
}


def _validate_rule_spec(spec: dict[str, Any]) -> None:
    """Reject specs the worker's rule evaluator cannot run (it is applied to live traffic)."""
    rule_type = spec.get("type")
    if rule_type not in _RULE_REQUIRED_KEYS:
        raise HTTPException(
            status_code=422,
            detail="rule_spec.type must be one of: precedes, domain_allowlist, min_reads_before_edit.",
        )
    missing = [k for k in _RULE_REQUIRED_KEYS[rule_type] if not str(spec.get(k) or "").strip()]
    if missing:
        raise HTTPException(
            status_code=422,
            detail=f"rule_spec for '{rule_type}' requires: {', '.join(missing)}.",
        )


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


def _parse_json(value: Any, default: Any) -> Any:
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        return json.loads(value)
    return default


def _ensure_agent_exists(conn: Any, agent_id: str, is_pg: bool) -> None:
    id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    exists = conn.execute(
        text(f"SELECT 1 FROM agents WHERE id = {id_expr}"),
        {"agent_id": agent_id},
    ).scalar()
    if not exists:
        raise HTTPException(status_code=404, detail="Agent not found.")


# Raw ActionFingerprintVector field behind each radar axis. Same mapping as the worker's
# drift engine (apps/worker/.../drift/statistics.py vectors_to_matrix), so the dashboard
# shows the same shift that raised the alarm.
_RAW_FEATURE = {
    "file_reads_per_edit": "files_read_before_edit",
    "thinking_length": "thinking_tokens",
    "tests_run_before_done": "tests_run_before_done",
    "checks_before_write_actions": "checks_before_write_actions",
    "steps_per_task": "step_count",
    "cost_per_task": "cost_usd",
    "refusal_rate": "refusal_flag",
    "latency": "latency_ms",
}


def _raw_axes(vec: dict[str, Any]) -> dict[str, float] | None:
    if not all(field in vec for field in _RAW_FEATURE.values()):
        return None
    out: dict[str, float] = {}
    for axis, field in _RAW_FEATURE.items():
        value = vec.get(field)
        if isinstance(value, bool):
            out[axis] = 1.0 if value else 0.0
        elif isinstance(value, (int, float)):
            out[axis] = float(value)
        else:
            out[axis] = 0.0
    return out


def _average_radar(vectors: list[dict[str, Any]]) -> Radar8AxisPayload:
    """Average pre-normalised radars (legacy vectors that carry a `radar` dict)."""
    if not vectors:
        return Radar8AxisPayload()
    totals: dict[str, float] = {axis: 0.0 for axis in RADAR_AXES}
    counts: dict[str, int] = {axis: 0 for axis in RADAR_AXES}
    for vec in vectors:
        radar = vec.get("radar")
        if not isinstance(radar, dict):
            continue
        for axis in RADAR_AXES:
            val = radar.get(axis)
            if isinstance(val, (int, float)):
                totals[axis] += float(val)
                counts[axis] += 1
    averaged = {
        axis: round(totals[axis] / counts[axis], 4) if counts[axis] > 0 else 1.0
        for axis in RADAR_AXES
    }
    return Radar8AxisPayload(**averaged)


def _radar_pair(
    baseline: list[dict[str, Any]], latest: list[dict[str, Any]]
) -> tuple[Radar8AxisPayload, Radar8AxisPayload]:
    """Return (latest, baseline) radars where 1.0 is the baseline mean.

    The worker stores raw per-session features with `radar: null`, so normalise the latest
    window's means against the baseline window's means exactly like the worker does
    (compute_radar_8_axis). A window can mix both kinds (seeded or older vectors that carry a
    `radar` dict next to the worker's raw ones): when both windows have raw vectors, only
    those are compared, so legacy rows neither dilute the means nor force a flat 1.0 radar.
    Otherwise fall back to averaging the legacy `radar` dicts.
    """
    base_raw = [r for r in (_raw_axes(v) for v in baseline) if r is not None]
    cur_raw = [r for r in (_raw_axes(v) for v in latest) if r is not None]
    if not base_raw or not cur_raw:
        return _average_radar(latest), _average_radar(baseline)

    normalised: dict[str, float] = {}
    for axis in RADAR_AXES:
        base_mean = sum(r[axis] for r in base_raw) / len(base_raw)
        cur_mean = sum(r[axis] for r in cur_raw) / len(cur_raw)
        if base_mean > 1e-9:
            value = cur_mean / base_mean
        elif cur_mean > 1e-9:
            value = cur_mean + 1.0
        else:
            value = 1.0
        normalised[axis] = round(value, 4)
    return Radar8AxisPayload(**normalised), Radar8AxisPayload()


@router.get("/fingerprint", response_model=FingerprintSummaryResponse)
def get_agent_fingerprint(
    agent_id: str,
    request: Request,
    window: int = Query(10, ge=1, le=200),
) -> FingerprintSummaryResponse:
    """Return baseline vs. latest 8-axis radar, rule violation summary, and golden set count."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"

    with engine.connect() as conn:
        _ensure_agent_exists(conn, agent_id, is_pg)

        golden_count = int(
            conn.execute(
                text(f"SELECT count(*) FROM sessions WHERE agent_id = {id_expr} AND is_golden = :golden"),
                {"agent_id": agent_id, "golden": True},
            ).scalar()
            or 0
        )

        rows = conn.execute(
            text(
                f"""
                SELECT session_id, vector, rule_violations, created_at
                FROM fingerprints
                WHERE agent_id = {id_expr}
                ORDER BY created_at ASC, id ASC
                """
            ),
            {"agent_id": agent_id},
        ).mappings().all()

    vectors = [_parse_json(r["vector"], {}) for r in rows]
    sample_count = len(vectors)
    baseline_slice = vectors[:window]
    latest_slice = vectors[-window:] if sample_count > 0 else []

    by_rule: dict[str, int] = {}
    recent_violating_sessions: list[str] = []
    total_violations = 0
    for r in reversed(rows):
        violations = _parse_json(r["rule_violations"], [])
        if isinstance(violations, list) and violations:
            sid = str(r["session_id"])
            if sid not in recent_violating_sessions and len(recent_violating_sessions) < 10:
                recent_violating_sessions.append(sid)
            for v in violations:
                total_violations += 1
                # The worker writes {"rule": name, ...}; older rows used "rule_name".
                rule_name = (v.get("rule_name") or v.get("rule")) if isinstance(v, dict) else str(v)
                key = str(rule_name or "unknown_rule")
                by_rule[key] = by_rule.get(key, 0) + 1

    latest_radar, baseline_radar = _radar_pair(baseline_slice, latest_slice)
    return FingerprintSummaryResponse(
        agent_id=agent_id,
        sample_count=sample_count,
        golden_set_count=golden_count,
        radar_8_axis=latest_radar,
        baseline_radar_8_axis=baseline_radar,
        rule_violations=RuleViolationSummary(
            total_violations=total_violations,
            by_rule=by_rule,
            recent_session_ids=recent_violating_sessions,
        ),
    )


@router.get("/rules", response_model=list[BehaviourRuleResponse])
def list_agent_rules(
    agent_id: str,
    request: Request,
    status_filter: Literal["suggested", "active", "disabled"] | None = Query(default=None, alias="status"),
) -> list[BehaviourRuleResponse]:
    """List behaviour rules (manual and auto_mined) for an agent."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"

    where_sql = f"agent_id = {id_expr}"
    params: dict[str, Any] = {"agent_id": agent_id}
    if status_filter is not None:
        where_sql += " AND status = :status"
        params["status"] = status_filter

    with engine.connect() as conn:
        _ensure_agent_exists(conn, agent_id, is_pg)
        rows = conn.execute(
            text(
                f"""
                SELECT id, agent_id, name, rule_spec, source, status, created_at
                FROM behaviour_rules
                WHERE {where_sql}
                ORDER BY created_at DESC, id DESC
                """
            ),
            params,
        ).mappings().all()

    return [
        BehaviourRuleResponse(
            id=str(row["id"]),
            agent_id=str(row["agent_id"]),
            name=row["name"],
            rule_spec=_parse_json(row["rule_spec"], {}),
            source=row["source"],
            status=row["status"],
            created_at=str(row["created_at"]) if row["created_at"] is not None else None,
        )
        for row in rows
    ]


@router.post("/rules", response_model=BehaviourRuleResponse, status_code=status.HTTP_201_CREATED)
def create_agent_rule(
    agent_id: str,
    payload: CreateBehaviourRuleRequest,
    request: Request,
) -> BehaviourRuleResponse:
    """Create a manual behaviour rule (e.g. precedes, domain_allowlist, min_reads_before_edit)."""
    require_roles(request, ("Engineer", "Security Admin"))
    _validate_rule_spec(payload.rule_spec)

    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    rule_expr = "CAST(:id AS uuid)" if is_pg else ":id"
    spec_expr = "CAST(:rule_spec AS jsonb)" if is_pg else ":rule_spec"
    rule_id = str(uuid4())

    with engine.begin() as conn:
        _ensure_agent_exists(conn, agent_id, is_pg)
        conn.execute(
            text(
                f"""
                INSERT INTO behaviour_rules (id, agent_id, name, rule_spec, source, status)
                VALUES ({rule_expr}, {agent_expr}, :name, {spec_expr}, 'manual', 'active')
                """
            ),
            {
                "id": rule_id,
                "agent_id": agent_id,
                "name": payload.name,
                "rule_spec": json.dumps(payload.rule_spec),
            },
        )
        row = conn.execute(
            text(
                f"SELECT id, agent_id, name, rule_spec, source, status, created_at FROM behaviour_rules WHERE id = {rule_expr}"
            ),
            {"id": rule_id},
        ).mappings().one()

    return BehaviourRuleResponse(
        id=str(row["id"]),
        agent_id=str(row["agent_id"]),
        name=row["name"],
        rule_spec=_parse_json(row["rule_spec"], {}),
        source=row["source"],
        status=row["status"],
        created_at=str(row["created_at"]) if row["created_at"] is not None else None,
    )


@router.patch("/rules/{rule_id}", response_model=BehaviourRuleResponse)
def update_agent_rule(
    agent_id: str,
    rule_id: str,
    payload: UpdateBehaviourRuleRequest,
    request: Request,
) -> BehaviourRuleResponse:
    """Approve (active), disable (disabled), or edit an existing behaviour rule."""
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    agent_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    rule_expr = "CAST(:rule_id AS uuid)" if is_pg else ":rule_id"

    updates: list[str] = []
    params: dict[str, Any] = {"agent_id": agent_id, "rule_id": rule_id}
    if payload.status is not None:
        updates.append("status = :status")
        params["status"] = payload.status
    if payload.name is not None:
        updates.append("name = :name")
        params["name"] = payload.name
    if payload.rule_spec is not None:
        _validate_rule_spec(payload.rule_spec)
        spec_expr = "CAST(:rule_spec AS jsonb)" if is_pg else ":rule_spec"
        updates.append(f"rule_spec = {spec_expr}")
        params["rule_spec"] = json.dumps(payload.rule_spec)

    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided to update.")

    with engine.begin() as conn:
        _ensure_agent_exists(conn, agent_id, is_pg)
        existing = conn.execute(
            text(f"SELECT 1 FROM behaviour_rules WHERE id = {rule_expr} AND agent_id = {agent_expr}"),
            {"rule_id": rule_id, "agent_id": agent_id},
        ).scalar()
        if not existing:
            raise HTTPException(status_code=404, detail="Behaviour rule not found.")

        conn.execute(
            text(
                f"""
                UPDATE behaviour_rules
                SET {", ".join(updates)}
                WHERE id = {rule_expr} AND agent_id = {agent_expr}
                """
            ),
            params,
        )
        row = conn.execute(
            text(
                f"SELECT id, agent_id, name, rule_spec, source, status, created_at FROM behaviour_rules WHERE id = {rule_expr}"
            ),
            {"rule_id": rule_id},
        ).mappings().one()

    return BehaviourRuleResponse(
        id=str(row["id"]),
        agent_id=str(row["agent_id"]),
        name=row["name"],
        rule_spec=_parse_json(row["rule_spec"], {}),
        source=row["source"],
        status=row["status"],
        created_at=str(row["created_at"]) if row["created_at"] is not None else None,
    )
