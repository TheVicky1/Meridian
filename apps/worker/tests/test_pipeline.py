"""Live detection loop: recorded sessions -> fingerprints -> drift alarms."""

import json
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text

from cassette_schema import OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.drift.statistics import detect_drift, vectors_to_matrix
from meridian_worker import pipeline
from meridian_worker.pipeline import detect_drift_for_agents, fingerprint_pending_sessions

AGENT = "6b160a8d-da36-4aaa-bc65-3d32b9d75b12"
NOW = datetime(2026, 12, 12, 12, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def _reset_worker_state():
    pipeline._SENTINELS.clear()
    pipeline._FAILED_GROUPS.clear()
    yield
    pipeline._SENTINELS.clear()
    pipeline._FAILED_GROUPS.clear()


@pytest.fixture
def engine(tmp_path):
    eng = create_engine(f"sqlite+pysqlite:///{tmp_path / 'pipeline.db'}")
    with eng.begin() as conn:
        conn.execute(text(
            "CREATE TABLE sessions (id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, external_session_id TEXT,"
            " stack_snapshot TEXT, cassette TEXT NOT NULL, is_golden BOOLEAN NOT NULL DEFAULT 0,"
            " expires_at TEXT, created_at TEXT NOT NULL)"
        ))
        conn.execute(text(
            "CREATE TABLE fingerprints (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, agent_id TEXT NOT NULL,"
            " vector TEXT NOT NULL, rule_violations TEXT NOT NULL DEFAULT '[]',"
            " created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        ))
        conn.execute(text(
            "CREATE TABLE behaviour_rules (id TEXT PRIMARY KEY, agent_id TEXT, name TEXT, rule_spec TEXT, status TEXT)"
        ))
        conn.execute(text(
            "CREATE TABLE drift_alarms (id TEXT PRIMARY KEY, agent_id TEXT, severity TEXT, confidence_pct REAL,"
            " p_value REAL, e_value REAL, radar_diff TEXT, bisect_attribution TEXT, evidence_pack TEXT,"
            " status TEXT, started_at TEXT)"
        ))
        conn.execute(
            text("INSERT INTO behaviour_rules VALUES ('r1', :a, 'Read before edit', :spec, 'active')"),
            {"a": AGENT, "spec": json.dumps({"type": "precedes", "first": "read_file", "second": "edit_file"})},
        )
    return eng


def _cassette(session_id: str, tools: list[str], thinking: int = 400) -> OpenCassetteV1:
    return OpenCassetteV1(
        session_id=session_id,
        agent_id=AGENT,
        stack_snapshot=StackSnapshot(model_id="gpt-4o", provider=Provider.OPENAI),
        steps=[
            Step(
                step_index=0,
                role=StepRole.ASSISTANT,
                content="working",
                thinking_tokens=thinking,
                tool_calls=[ToolCall(id=f"c{i}", name=t, arguments={}) for i, t in enumerate(tools)],
            )
        ],
    )


def _insert(engine, ext_id: str, cassette: OpenCassetteV1, created_at: datetime, golden: bool = False) -> str:
    sid = str(uuid4())
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO sessions (id, agent_id, external_session_id, cassette, is_golden, created_at)"
                " VALUES (:id, :a, :e, :c, :g, :t)"
            ),
            {"id": sid, "a": AGENT, "e": ext_id, "c": cassette.model_dump_json(), "g": golden, "t": created_at.isoformat()},
        )
    return sid


def test_proxy_calls_of_one_session_are_stitched_after_idle(engine) -> None:
    t0 = NOW - timedelta(minutes=10)
    # Three LLM calls of one agent run, recorded by the proxy as three rows.
    _insert(engine, "run-1", _cassette("run-1", ["read_file"]), t0)
    _insert(engine, "run-1", _cassette("run-1", ["read_file"]), t0 + timedelta(seconds=5))
    _insert(engine, "run-1", _cassette("run-1", ["edit_file"]), t0 + timedelta(seconds=9))
    # A run that is still active (last call 30 s ago) must wait.
    _insert(engine, "run-2", _cassette("run-2", ["edit_file"]), NOW - timedelta(seconds=30))

    assert fingerprint_pending_sessions(engine, idle_seconds=120, now=NOW) == 1
    with engine.connect() as conn:
        rows = conn.execute(text("SELECT vector, rule_violations FROM fingerprints")).all()
    assert len(rows) == 1
    vector = json.loads(rows[0][0])
    assert vector["tool_sequence"] == ["read_file", "read_file", "edit_file"]
    assert vector["files_read_before_edit"] == 2
    assert json.loads(rows[0][1]) == []

    # Idempotent: nothing new until run-2 goes idle; then its rule violation is recorded.
    assert fingerprint_pending_sessions(engine, idle_seconds=120, now=NOW) == 0
    assert fingerprint_pending_sessions(engine, idle_seconds=120, now=NOW + timedelta(minutes=5)) == 1
    with engine.connect() as conn:
        violations = [json.loads(r[0]) for r in conn.execute(text("SELECT rule_violations FROM fingerprints")).all()]
    assert any(v and v[0]["rule"] == "Read before edit" for v in violations)


def test_drift_alarm_raised_once_for_a_real_behaviour_change(engine) -> None:
    start = NOW - timedelta(hours=20)
    for i in range(12):  # healthy baseline: reads before every edit
        _insert(engine, f"base-{i}", _cassette(f"base-{i}", ["read_file"] * (3 + i % 2) + ["edit_file", "run_tests"], 800 + i * 10), start + timedelta(minutes=i))
    for i in range(12):  # drifted: edits blind, thinks less, skips tests
        _insert(engine, f"cur-{i}", _cassette(f"cur-{i}", ["edit_file"], 120 + i), NOW - timedelta(hours=2, minutes=-i))

    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW) == 24
    assert detect_drift_for_agents(engine, now=NOW, n_permutations=200) == 1

    with engine.connect() as conn:
        alarm = conn.execute(text("SELECT severity, p_value, radar_diff, evidence_pack, status FROM drift_alarms")).one()
    radar = json.loads(alarm[2])
    assert alarm[0] in {"warning", "critical"}
    assert alarm[1] <= 0.05
    assert alarm[4] == "open"
    assert "file_reads_per_edit" in radar["drifted_axes"]
    assert radar["summary"].startswith("Behaviour drift:")
    assert json.loads(alarm[3])["statistics"]["p_value"] == alarm[1]

    # Cooldown: the next scheduled run does not duplicate the open alarm.
    assert detect_drift_for_agents(engine, now=NOW + timedelta(minutes=15), n_permutations=200) == 0
    # Acknowledging an ongoing drift does not re-page on the next run either.
    with engine.begin() as conn:
        conn.execute(text("UPDATE drift_alarms SET status = 'acknowledged'"))
    assert detect_drift_for_agents(engine, now=NOW + timedelta(minutes=30), n_permutations=200) == 0
    # Once resolved, a drift that is still present raises a new alarm.
    with engine.begin() as conn:
        conn.execute(text("UPDATE drift_alarms SET status = 'resolved'"))
    assert detect_drift_for_agents(engine, now=NOW + timedelta(minutes=45), n_permutations=200) == 1


def test_no_alarm_without_change_or_enough_data(engine) -> None:
    start = NOW - timedelta(hours=20)
    for i in range(3):
        _insert(engine, f"few-{i}", _cassette(f"few-{i}", ["read_file", "edit_file"]), start + timedelta(minutes=i))
    fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW)
    assert detect_drift_for_agents(engine, now=NOW) == 0

    for i in range(20):
        tools = ["read_file"] * (2 + i % 3) + ["edit_file"]
        when = start + timedelta(minutes=10 + i) if i < 10 else NOW - timedelta(hours=1, minutes=-i)
        _insert(engine, f"same-{i}", _cassette(f"same-{i}", tools, 500 + (i % 4) * 20), when)
    fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW)
    assert detect_drift_for_agents(engine, now=NOW, n_permutations=200) == 0


def test_detect_drift_handles_empty_and_tiny_samples() -> None:
    assert vectors_to_matrix([]).shape == (0, 8)
    verdict = detect_drift(baseline=[], current=[])
    assert verdict.drifted is False and verdict.severity == "none"


def test_bad_session_is_backed_off_and_does_not_stall_others(engine) -> None:
    with engine.begin() as conn:
        conn.execute(
            text("INSERT INTO sessions (id, agent_id, external_session_id, cassette, is_golden, created_at)"
                 " VALUES ('bad', :a, 'broken', '{not json', 0, :t)"),
            {"a": AGENT, "t": (NOW - timedelta(minutes=30)).isoformat()},
        )
    _insert(engine, "good", _cassette("good", ["read_file", "edit_file"]), NOW - timedelta(minutes=10))

    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW, batch_size=1) == 0
    # The broken session is parked, so the next run (same batch size) reaches the good one.
    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW, batch_size=1) == 1
    assert (AGENT, "broken") in pipeline._FAILED_GROUPS
    # Retried only after the back-off window.
    fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW + timedelta(hours=2))
    assert pipeline._FAILED_GROUPS[(AGENT, "broken")] == NOW + timedelta(hours=2)


def test_malformed_rule_is_skipped_not_fatal(engine) -> None:
    with engine.begin() as conn:
        conn.execute(
            text("INSERT INTO behaviour_rules VALUES ('r2', :a, 'broken rule', :spec, 'active')"),
            {"a": AGENT, "spec": json.dumps({"type": "precedes"})},
        )
    _insert(engine, "s", _cassette("s", ["edit_file"]), NOW - timedelta(minutes=10))
    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW) == 1
    with engine.connect() as conn:
        violations = json.loads(conn.execute(text("SELECT rule_violations FROM fingerprints")).scalar())
    assert [v["rule"] for v in violations] == ["Read before edit"]


def test_reused_session_id_gets_a_new_segment(engine) -> None:
    _insert(engine, "conv-1", _cassette("conv-1", ["read_file", "edit_file"]), NOW - timedelta(hours=3))
    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW - timedelta(hours=2)) == 1
    # Same conversation id continues later: only the new calls form the next fingerprint.
    _insert(engine, "conv-1", _cassette("conv-1", ["edit_file"]), NOW - timedelta(minutes=30))
    _insert(engine, "conv-1", _cassette("conv-1", ["edit_file"]), NOW - timedelta(minutes=29))
    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW) == 1
    assert fingerprint_pending_sessions(engine, idle_seconds=60, now=NOW + timedelta(minutes=5)) == 0
    with engine.connect() as conn:
        seqs = [json.loads(r[0])["tool_sequence"] for r in conn.execute(text("SELECT vector FROM fingerprints ORDER BY created_at"))]
    assert seqs == [["read_file", "edit_file"], ["edit_file", "edit_file"]]


def test_e_value_wealth_accumulates_across_runs() -> None:
    from meridian_worker.drift.statistics import EValueSentinel

    sentinel = EValueSentinel()
    _, fired_once = sentinel.update(0.002)  # best single permutation run ~ e=11.2
    assert not fired_once
    wealth, fired_twice = sentinel.update(0.002)
    assert fired_twice and wealth >= 20
