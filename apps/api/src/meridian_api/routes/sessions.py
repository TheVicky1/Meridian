"""Sessions list and OpenCassetteV1 detail endpoints."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.engine import Engine

router = APIRouter(tags=["sessions"])


class SessionSummary(BaseModel):
    id: str
    agent_id: str
    external_session_id: str | None
    stack_snapshot: dict[str, Any]
    is_golden: bool
    created_at: str | None
    expires_at: str
    # Derived from the cassette so a list can show what the session was about without
    # fetching every detail: the first user message, step count, summed latency and cost.
    title: str | None = None
    step_count: int = 0
    duration_ms: int = 0
    cost_usd: float = 0.0


class PaginatedSessionsResponse(BaseModel):
    items: list[SessionSummary]
    total: int
    page: int
    page_size: int
    has_next: bool


class SessionDetailResponse(BaseModel):
    id: str
    agent_id: str
    external_session_id: str | None
    stack_snapshot: dict[str, Any]
    cassette: dict[str, Any]
    is_golden: bool
    created_at: str | None
    expires_at: str


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


def _parse_json(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        parsed = json.loads(value)
        if isinstance(parsed, dict):
            return parsed
    return {}


def _summarize_cassette(cassette: dict[str, Any]) -> dict[str, Any]:
    steps = cassette.get("steps") if isinstance(cassette, dict) else None
    if not isinstance(steps, list):
        steps = []
    title: str | None = None
    duration_ms = 0.0
    cost = 0.0
    for step in steps:
        if not isinstance(step, dict):
            continue
        if title is None and step.get("role") == "user":
            content = step.get("content")
            if isinstance(content, str) and content.strip():
                first_line = content.strip().splitlines()[0]
                title = first_line[:160]
        latency = step.get("latency_ms")
        if isinstance(latency, (int, float)):
            duration_ms += latency
        step_cost = step.get("cost_usd")
        if isinstance(step_cost, (int, float)):
            cost += step_cost
    return {
        "title": title,
        "step_count": len(steps),
        "duration_ms": int(round(duration_ms)),
        "cost_usd": round(cost, 6),
    }


def _ensure_agent_exists(conn: Any, agent_id: str, is_pg: bool) -> None:
    id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    exists = conn.execute(
        text(f"SELECT 1 FROM agents WHERE id = {id_expr}"),
        {"agent_id": agent_id},
    ).scalar()
    if not exists:
        raise HTTPException(status_code=404, detail="Agent not found.")


@router.get("/v1/agents/{agent_id}/sessions", response_model=PaginatedSessionsResponse)
def list_agent_sessions(
    agent_id: str,
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    is_golden: bool | None = Query(default=None),
    since_hours: int | None = Query(default=None, ge=1, le=24 * 365),
) -> PaginatedSessionsResponse:
    """Return paginated recorded sessions for an agent."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    offset = (page - 1) * page_size

    where_clauses = [f"agent_id = {id_expr}"]
    params: dict[str, Any] = {"agent_id": agent_id, "limit": page_size, "offset": offset}
    if is_golden is not None:
        where_clauses.append("is_golden = :is_golden")
        params["is_golden"] = is_golden
    if since_hours is not None:
        since = datetime.now(timezone.utc) - timedelta(hours=since_hours)
        if is_pg:
            where_clauses.append("created_at >= :since")
            params["since"] = since
        else:
            # SQLite keeps timestamps as text in mixed ISO forms; datetime() normalises both sides.
            where_clauses.append("datetime(created_at) >= datetime(:since)")
            params["since"] = since.isoformat()
    where_sql = " AND ".join(where_clauses)

    with engine.connect() as conn:
        _ensure_agent_exists(conn, agent_id, is_pg)

        total = int(
            conn.execute(
                text(f"SELECT count(*) FROM sessions WHERE {where_sql}"),
                params,
            ).scalar()
            or 0
        )

        rows = conn.execute(
            text(
                f"""
                SELECT id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, created_at, expires_at
                FROM sessions
                WHERE {where_sql}
                ORDER BY created_at DESC, id DESC
                LIMIT :limit OFFSET :offset
                """
            ),
            params,
        ).mappings().all()

    items = [
        SessionSummary(
            id=str(row["id"]),
            agent_id=str(row["agent_id"]),
            external_session_id=row["external_session_id"],
            stack_snapshot=_parse_json(row["stack_snapshot"]),
            is_golden=bool(row["is_golden"]),
            created_at=str(row["created_at"]) if row["created_at"] is not None else None,
            expires_at=str(row["expires_at"]),
            **_summarize_cassette(_parse_json(row["cassette"])),
        )
        for row in rows
    ]

    return PaginatedSessionsResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        has_next=(offset + len(items)) < total,
    )


@router.get("/v1/sessions/{session_id}", response_model=SessionDetailResponse)
def get_session_detail(session_id: str, request: Request) -> SessionDetailResponse:
    """Return full OpenCassetteV1 steps and metadata for a recorded session."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    id_expr = "CAST(:session_id AS uuid)" if is_pg else ":session_id"

    with engine.connect() as conn:
        row = conn.execute(
            text(
                f"""
                SELECT id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, created_at, expires_at
                FROM sessions
                WHERE id = {id_expr}
                """
            ),
            {"session_id": session_id},
        ).mappings().first()

    if not row:
        raise HTTPException(status_code=404, detail="Session not found.")

    return SessionDetailResponse(
        id=str(row["id"]),
        agent_id=str(row["agent_id"]),
        external_session_id=row["external_session_id"],
        stack_snapshot=_parse_json(row["stack_snapshot"]),
        cassette=_parse_json(row["cassette"]),
        is_golden=bool(row["is_golden"]),
        created_at=str(row["created_at"]) if row["created_at"] is not None else None,
        expires_at=str(row["expires_at"]),
    )
