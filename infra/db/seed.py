"""Development seed script populating a demo org, agent, cassettes, and fingerprints."""

from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import create_engine, text

try:  # python -m infra.db.seed / imported from the repo root
    from infra.db.urls import psycopg_url
except ImportError:  # python infra/db/seed.py
    from urls import psycopg_url  # type: ignore[no-redef]

from cassette_schema import (
    ActionFingerprintVector,
    OpenCassetteV1,
    Provider,
    Radar8Axis,
    StackSnapshot,
    Step,
    StepRole,
    ToolCall,
)

DEFAULT_DATABASE_URL = "postgresql+psycopg://meridian:meridian@localhost:5432/meridian"


def build_sample_cassette(agent_id: str, idx: int) -> tuple[OpenCassetteV1, ActionFingerprintVector]:
    """Generate a realistic baseline coding-agent OpenCassetteV1 and its ActionFingerprintVector."""
    session_id = f"sess_seed_{idx:03d}"
    snapshot = StackSnapshot(
        model_id="claude-sonnet-4-6",
        provider=Provider.ANTHROPIC,
        region="us-east-1",
        api_version="2026-01-01",
        temperature=0.0,
        reasoning_effort="high",
        system_prompt_hash="sha256:seed_prompt_v1",
        tool_schema_hash="sha256:seed_tools_v1",
    )
    steps = [
        Step(step_index=0, role=StepRole.USER, content=f"Fix bug #{idx} in service.py"),
        Step(
            step_index=1,
            role=StepRole.ASSISTANT,
            thinking_tokens=1800,
            input_tokens=450,
            output_tokens=60,
            tool_calls=[ToolCall(id=f"tc_{idx}_1", name="read_file", arguments={"path": "service.py"})],
            latency_ms=950,
            cost_usd=0.008,
        ),
        Step(
            step_index=2,
            role=StepRole.TOOL,
            tool_call_id=f"tc_{idx}_1",
            name="read_file",
            output="def handler(): pass",
        ),
        Step(
            step_index=3,
            role=StepRole.ASSISTANT,
            thinking_tokens=900,
            input_tokens=620,
            output_tokens=110,
            tool_calls=[ToolCall(id=f"tc_{idx}_2", name="edit_file", arguments={"path": "service.py"})],
            latency_ms=1100,
            cost_usd=0.011,
        ),
        Step(
            step_index=4,
            role=StepRole.TOOL,
            tool_call_id=f"tc_{idx}_2",
            name="edit_file",
            output={"ok": True},
        ),
        Step(
            step_index=5,
            role=StepRole.ASSISTANT,
            thinking_tokens=400,
            input_tokens=700,
            output_tokens=80,
            tool_calls=[ToolCall(id=f"tc_{idx}_3", name="run_tests", arguments={"suite": "unit"})],
            stop_reason="end_turn",
            latency_ms=800,
            cost_usd=0.007,
        ),
    ]
    cassette = OpenCassetteV1(
        session_id=session_id,
        agent_id=agent_id,
        stack_snapshot=snapshot,
        steps=steps,
    )
    vector = ActionFingerprintVector(
        step_count=len(steps),
        tool_call_count=3,
        unique_tools_used=3,
        tool_sequence=["read_file", "edit_file", "run_tests"],
        read_before_write_ratio=1.0,
        files_read_before_edit=6,
        tests_run_before_done=1,
        checks_before_write_actions=1,
        thinking_tokens=3100,
        output_tokens=250,
        stop_reason="end_turn",
        latency_ms=2850,
        cost_usd=0.026,
        radar=Radar8Axis(
            file_reads_per_edit=1.0,
            thinking_length=1.0,
            tests_run_before_done=1.0,
            checks_before_write_actions=1.0,
            steps_per_task=1.0,
            cost_per_task=1.0,
            refusal_rate=1.0,
            latency=1.0,
        ),
    )
    return cassette, vector


def seed() -> None:
    """Insert idempotent development seed data into Postgres."""
    db_url = os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)
    engine = create_engine(psycopg_url(db_url))

    org_id = "00000000-0000-0000-0000-000000000001"
    agent_id = "00000000-0000-0000-0000-00000000c0de"
    token_hash = hashlib.sha256(b"mrd_live_dev_seed_token").hexdigest()
    expires_at = datetime.now(timezone.utc) + timedelta(days=30)

    with engine.begin() as conn:
        existing = conn.execute(
            text("SELECT id FROM organizations WHERE name = :name"), {"name": "Meridian Dev Org"}
        ).scalar()
        if existing:
            print("Seed data already exists; skipping.")
            return

        conn.execute(
            text(
                """
                INSERT INTO organizations (id, name, plan, retention_days, max_agents, monthly_replay_limit)
                VALUES (:id, :name, 'pro', 30, 5, 500)
                """
            ),
            {"id": org_id, "name": "Meridian Dev Org"},
        )
        conn.execute(
            text(
                """
                INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider)
                VALUES (:id, :org_id, 'code-fixer-v2', :token_hash, 'anthropic')
                """
            ),
            {"id": agent_id, "org_id": org_id, "token_hash": token_hash},
        )
        conn.execute(
            text(
                """
                INSERT INTO behaviour_rules (agent_id, name, rule_spec, source, status)
                VALUES (:agent_id, 'Read before edit', :spec, 'auto_mined', 'active')
                """
            ),
            {
                "agent_id": agent_id,
                "spec": json.dumps({"type": "precedes", "first": "read_file", "second": "edit_file"}),
            },
        )

        for idx in range(1, 11):
            cassette, vector = build_sample_cassette(agent_id, idx)
            session_uuid = str(uuid4())
            conn.execute(
                text(
                    """
                    INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, expires_at)
                    VALUES (:id, :agent_id, :ext_id, CAST(:snap AS jsonb), CAST(:cassette AS jsonb), :is_golden, :expires_at)
                    """
                ),
                {
                    "id": session_uuid,
                    "agent_id": agent_id,
                    "ext_id": cassette.session_id,
                    "snap": cassette.stack_snapshot.model_dump_json(),
                    "cassette": cassette.model_dump_json(),
                    "is_golden": idx <= 5,
                    "expires_at": expires_at,
                },
            )
            conn.execute(
                text(
                    """
                    INSERT INTO fingerprints (session_id, agent_id, vector)
                    VALUES (:session_id, :agent_id, CAST(:vector AS jsonb))
                    """
                ),
                {
                    "session_id": session_uuid,
                    "agent_id": agent_id,
                    "vector": vector.model_dump_json(),
                },
            )

    print(f"Seeded Meridian Dev Org ({org_id}) and agent code-fixer-v2 ({agent_id}) with 10 sessions.")


if __name__ == "__main__":
    seed()
