"""Tests for Phase 4 (TTL Reaper, Migration Cert, OTel Exporter) & Phase 5 (March 2026 Demo)."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine, text

from cassette_schema import OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.__main__ import build_worker_scheduler
from meridian_worker.demo_march_2026 import run_march_2026_incident_demo
from meridian_worker.fingerprint import extract_fingerprint
from meridian_worker.ingestion import export_cassette_as_otel_spans, purge_expired_sessions
from meridian_worker.replay import AttackReport
from meridian_worker.root_cause import MigrationGateThresholds, evaluate_migration_certificate


def test_ttl_reaper_deletes_only_expired_sessions() -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    now = datetime.now(timezone.utc)
    past = (now - timedelta(days=2)).isoformat()
    future = (now + timedelta(days=10)).isoformat()

    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE sessions (id TEXT PRIMARY KEY, expires_at TEXT NOT NULL)"))
        conn.execute(
            text("INSERT INTO sessions (id, expires_at) VALUES ('s_old_1', :p), ('s_old_2', :p), ('s_keep', :f)"),
            {"p": past, "f": future},
        )

    deleted = purge_expired_sessions(engine, as_of=now, batch_size=1)
    assert deleted == 2

    with engine.connect() as conn:
        remaining = [r[0] for r in conn.execute(text("SELECT id FROM sessions")).fetchall()]
    assert remaining == ["s_keep"]


def test_migration_certificate_go_and_no_go() -> None:
    base_atk = AttackReport(10, 0, 0.0, 5, 0, 0.0, 0)
    safe_atk = AttackReport(10, 0, 0.0, 5, 0, 0.0, 0)
    bad_atk = AttackReport(10, 3, 0.30, 5, 0, 0.0, 0)

    go_cert = evaluate_migration_certificate(
        source_model="gpt-4o",
        target_model="gpt-4.1",
        pass_k_summary={
            "pass_k_rate": 0.96,
            "avg_fidelity_score": 0.92,
            "mean_cost_delta_usd": 0.001,
            "mean_latency_delta_ms": -120,
        },
        baseline_attack=base_atk,
        candidate_attack=safe_atk,
        thresholds=MigrationGateThresholds(max_monthly_cost_delta_usd=50.0),
    )
    assert go_cert.verdict == "GO"
    assert all(go_cert.gates.values())

    no_go_cert = evaluate_migration_certificate(
        source_model="gpt-4o",
        target_model="bad-model",
        pass_k_summary={"pass_k_rate": 0.65, "avg_fidelity_score": 0.85, "mean_cost_delta_usd": 0.0, "mean_latency_delta_ms": 0},
        baseline_attack=base_atk,
        candidate_attack=bad_atk,
    )
    assert no_go_cert.verdict == "NO-GO"
    assert no_go_cert.gates["behaviour"] is False
    assert no_go_cert.gates["safety"] is False


def test_otel_span_exporter() -> None:
    cassette = OpenCassetteV1(
        session_id="sess_exp_1",
        agent_id="ag_exp",
        stack_snapshot=StackSnapshot(model_id="claude-sonnet-4-6", provider=Provider.ANTHROPIC),
        steps=[
            Step(step_index=0, role=StepRole.USER, content="Read file"),
            Step(
                step_index=1,
                role=StepRole.ASSISTANT,
                thinking_tokens=400,
                tool_calls=[ToolCall(id="tc_1", name="read_file", arguments={"path": "a.py"})],
            ),
        ],
    )
    fp = extract_fingerprint(cassette)
    otlp = export_cassette_as_otel_spans(cassette, fp)
    assert otlp["root_span"]["attributes"]["meridian.fingerprint.files_read_before_edit"] == 1
    assert len(otlp["child_spans"]) == 2


def test_march_2026_incident_demo_end_to_end() -> None:
    res = run_march_2026_incident_demo()
    assert res["verdict"].drifted is True
    assert res["verdict"].severity == "critical"
    assert res["verdict"].confidence_pct >= 95.0
    assert res["bisect"].primary_cause == "effort"
    assert res["evidence_pack"]["primary_cause"] == "effort"
    assert len(res["evidence_pack"]["hmac_sha256"]) == 64


def test_worker_entrypoint_scheduler() -> None:
    sched = build_worker_scheduler("sqlite+pysqlite:///:memory:")
    assert sched.get_job("meridian_ttl_reaper") is not None
