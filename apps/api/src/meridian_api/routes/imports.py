"""Trace importer REST endpoint (POST /v1/imports/{source})."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.engine import Engine

from meridian_api.auth import require_roles

from cassette_schema import (
    OpenCassetteV1,
    Provider,
    StackSnapshot,
    Step,
    StepRole,
    ToolCall,
    otel_span_to_cassette,
)

router = APIRouter(prefix="/v1/imports", tags=["imports"])

ImportSource = Literal["langfuse", "langsmith", "braintrust", "phoenix", "kitaru", "otel"]


class ImportTraceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agent_id: str = Field(..., min_length=1)
    payload: dict[str, Any]


class ImportTraceResponse(BaseModel):
    session_uuid: str
    external_session_id: str
    source: ImportSource
    step_count: int


def _convert_trace_to_cassette(
    *, source: ImportSource, agent_id: str, payload: dict[str, Any]
) -> OpenCassetteV1:
    """Convert external trace payload into OpenCassetteV1 (delegates to meridian_worker if installed)."""
    try:
        from meridian_worker.ingestion import import_trace

        return import_trace(source=source, agent_id=agent_id, payload=payload)
    except ImportError:
        pass

    if source == "otel":
        return otel_span_to_cassette(
            session_id=str(payload.get("session_id", payload.get("trace_id", f"otel_{uuid4().hex[:8]}"))),
            agent_id=agent_id,
            attributes=payload.get("attributes") or {},
            messages=payload.get("messages") or [{"role": "user", "content": ""}],
            trace_id=payload.get("trace_id"),
        )

    session_id = str(payload.get("id") or payload.get("session_id") or f"{source}_{uuid4().hex[:8]}")
    model_id = str(payload.get("model") or (payload.get("metadata") or {}).get("model") or "unknown")
    raw_provider = str(payload.get("provider") or (payload.get("metadata") or {}).get("provider") or "openai").lower()
    provider = Provider(raw_provider) if raw_provider in Provider._value2member_map_ else Provider.OPENAI

    raw_msgs = payload.get("messages") or [
        {"role": "user", "content": str(payload.get("input", ""))},
        {"role": "assistant", "content": str(payload.get("output", ""))},
    ]
    steps = [
        Step(
            step_index=i,
            role=StepRole(str(m.get("role", "user")).lower())
            if str(m.get("role", "user")).lower() in StepRole._value2member_map_
            else StepRole.USER,
            content=m.get("content"),
            tool_calls=[
                ToolCall(
                    id=str(tc.get("id", f"tc_{i}_{j}")),
                    name=str(tc["name"]),
                    arguments=tc.get("arguments") or {},
                )
                for j, tc in enumerate(m.get("tool_calls") or [])
            ],
        )
        for i, m in enumerate(raw_msgs)
    ]
    return OpenCassetteV1(
        session_id=session_id,
        agent_id=agent_id,
        stack_snapshot=StackSnapshot(model_id=model_id, provider=provider),
        steps=steps,
    )


@router.post("/{source}", response_model=ImportTraceResponse, status_code=status.HTTP_201_CREATED)
def import_external_trace(
    source: ImportSource,
    body: ImportTraceRequest,
    request: Request,
) -> ImportTraceResponse:
    """Import a trace from Langfuse, LangSmith, Braintrust, Phoenix, Kitaru, or OTel."""
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = engine.dialect.name == "postgresql"
    ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
    snap_expr = "CAST(:snap AS jsonb)" if is_pg else ":snap"
    cas_expr = "CAST(:cassette AS jsonb)" if is_pg else ":cassette"

    with engine.begin() as conn:
        row = conn.execute(
            text(
                f"""
                SELECT a.id, o.retention_days
                FROM agents a
                JOIN organizations o ON o.id = a.org_id
                WHERE a.id = {ag_expr}
                """
            ),
            {"agent_id": body.agent_id},
        ).mappings().first()
        if not row:
            raise HTTPException(status_code=404, detail="Agent not found.")

        cassette = _convert_trace_to_cassette(
            source=source, agent_id=body.agent_id, payload=body.payload
        )
        session_uuid = str(uuid4())
        expires_dt = datetime.now(timezone.utc) + timedelta(days=int(row["retention_days"]))
        expires_val: datetime | str = expires_dt if is_pg else expires_dt.isoformat()

        conn.execute(
            text(
                f"""
                INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, expires_at)
                VALUES ({id_expr}, {ag_expr}, :ext_id, {snap_expr}, {cas_expr}, false, :expires_at)
                """
            ),
            {
                "id": session_uuid,
                "agent_id": body.agent_id,
                "ext_id": cassette.session_id,
                "snap": cassette.stack_snapshot.model_dump_json(),
                "cassette": cassette.model_dump_json(),
                "expires_at": expires_val,
            },
        )

    return ImportTraceResponse(
        session_uuid=session_uuid,
        external_session_id=cassette.session_id,
        source=source,
        step_count=len(cassette.steps),
    )
