"""Live detection loop: recorded sessions -> fingerprints -> drift alarms.

The proxy writes one `sessions` row per LLM call. This module is what turns those
rows into the data the dashboard reads:

1. `fingerprint_pending_sessions` groups rows that share an external session id
   (the agent's X-Meridian-Session-Id), waits until the session has been idle for a
   while, stitches the calls into one cassette, extracts the Action Fingerprint,
   evaluates the agent's active behaviour rules and writes a `fingerprints` row.
2. `detect_drift_for_agents` compares each agent's recent fingerprints with its
   baseline (golden sessions, else its earliest sessions) using the calibrated
   statistics in `drift.statistics`, and writes a `drift_alarms` row when the
   change is significant.

Both functions are idempotent and safe to run on a schedule.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.engine import Engine

from cassette_schema import ActionFingerprintVector, OpenCassetteV1, Step

from meridian_worker.drift.statistics import (
    AXES,
    EValueSentinel,
    calibrate_noise_floor,
    detect_drift,
    energy_distance,
    vectors_to_matrix,
)
from meridian_worker.fingerprint import evaluate_rules, extract_fingerprint

logger = logging.getLogger("meridian.worker.pipeline")

# A session is fingerprinted once no new call has arrived for this long.
DEFAULT_SESSION_IDLE_S = 120
MIN_BASELINE = 5
MIN_CURRENT = 5
BASELINE_SIZE = 30
CURRENT_SIZE = 30
CURRENT_WINDOW = timedelta(hours=24)
# A session that failed to fingerprint is retried after this long instead of every
# cycle, so a few bad sessions cannot fill every batch and stall all agents.
FAILED_RETRY_AFTER = timedelta(hours=1)

# Sequential e-value wealth per agent (AGENTS.md invariant 5). One permutation run can
# contribute at most e = 0.5 * sqrt(n_permutations + 1), so evidence has to accumulate
# across runs before the e-value path fires. Held in worker memory; reset on alarm.
_SENTINELS: dict[str, EValueSentinel] = {}
_FAILED_GROUPS: dict[tuple[str, str], datetime] = {}

# An unresolved (open or acknowledged) alarm suppresses new alarms for the same agent
# for this long, so acknowledging an ongoing drift does not immediately re-page.
ALARM_COOLDOWN = timedelta(hours=6)


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


def _json(value: Any) -> Any:
    return json.loads(value) if isinstance(value, (str, bytes)) else value


def _utc(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    parsed = datetime.fromisoformat(str(value))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def stitch_rows(cassettes: list[OpenCassetteV1]) -> OpenCassetteV1:
    """Merge the per-call cassettes of one session (in call order) into one cassette."""
    first = cassettes[0]
    if len(cassettes) == 1:
        return first
    steps: list[Step] = []
    for cas in cassettes:
        for step in cas.steps:
            steps.append(step.model_copy(update={"step_index": len(steps)}))
    return first.model_copy(update={"steps": steps, "stack_snapshot": cassettes[-1].stack_snapshot})


def fingerprint_pending_sessions(
    engine: Engine,
    *,
    idle_seconds: int = DEFAULT_SESSION_IDLE_S,
    batch_size: int = 200,
    now: datetime | None = None,
) -> int:
    """Fingerprint sessions that have gone idle and have no fingerprint yet.

    Returns the number of fingerprints written.
    """
    current_time = now or datetime.now(timezone.utc)
    cutoff = current_time - timedelta(seconds=idle_seconds)
    is_pg = _is_pg(engine)
    session_key = "COALESCE(s.external_session_id, CAST(s.id AS TEXT))"
    session_key2 = "COALESCE(s2.external_session_id, CAST(s2.id AS TEXT))"

    for key, failed_at in list(_FAILED_GROUPS.items()):
        if failed_at <= current_time - FAILED_RETRY_AFTER:
            del _FAILED_GROUPS[key]

    # A row is pending until a fingerprint of the same session key was written at or
    # after it. A session id that keeps receiving calls later (a long-lived conversation,
    # or an agent that pauses past the idle window) therefore yields a new segment.
    with engine.connect() as conn:
        groups = conn.execute(
            text(
                f"""
                SELECT s.agent_id AS agent_id, {session_key} AS session_key,
                       max(s.created_at) AS last_at
                FROM sessions s
                WHERE NOT EXISTS (
                    SELECT 1 FROM fingerprints f
                    JOIN sessions s2 ON s2.id = f.session_id
                    WHERE s2.agent_id = s.agent_id AND {session_key2} = {session_key}
                      AND f.created_at >= s.created_at
                )
                GROUP BY s.agent_id, {session_key}
                ORDER BY max(s.created_at)
                LIMIT :batch
                """
            ),
            {"batch": batch_size + len(_FAILED_GROUPS)},
        ).mappings().all()

    written = 0
    rules_cache: dict[str, list[dict[str, Any]]] = {}
    for group in groups:
        if _utc(group["last_at"]) > cutoff:
            continue  # session may still be running
        agent_id = str(group["agent_id"])
        key = (agent_id, str(group["session_key"]))
        if key in _FAILED_GROUPS:
            continue
        try:
            written += _fingerprint_group(
                engine, agent_id, key[1], rules_cache, is_pg, current_time
            )
        except Exception as exc:
            # One malformed cassette must not stop the loop for every other agent.
            _FAILED_GROUPS[key] = current_time
            logger.warning(
                "Fingerprinting failed for agent %s session %s (retry in 1 h): %s",
                agent_id,
                key[1],
                type(exc).__name__,
            )
    if written:
        logger.info("Fingerprinted %d sessions.", written)
    return written


def _agent_rules(conn: Any, agent_id: str, is_pg: bool) -> list[dict[str, Any]]:
    ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    rows = conn.execute(
        text(
            f"SELECT name, rule_spec FROM behaviour_rules WHERE agent_id = {ag_expr} AND status = 'active'"
        ),
        {"agent_id": agent_id},
    ).mappings().all()
    return [{"name": r["name"], "rule_spec": _json(r["rule_spec"])} for r in rows]


def _fingerprint_group(
    engine: Engine,
    agent_id: str,
    session_key: str,
    rules_cache: dict[str, list[dict[str, Any]]],
    is_pg: bool,
    current_time: datetime,
) -> int:
    ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    vec_expr = "CAST(:vector AS jsonb)" if is_pg else ":vector"
    viol_expr = "CAST(:violations AS jsonb)" if is_pg else ":violations"
    sid_expr = "CAST(:session_id AS uuid)" if is_pg else ":session_id"
    id_expr = "CAST(:id AS uuid)" if is_pg else ":id"

    with engine.begin() as conn:
        rows = conn.execute(
            text(
                f"""
                SELECT s.id, s.cassette FROM sessions s
                WHERE s.agent_id = {ag_expr}
                  AND COALESCE(s.external_session_id, CAST(s.id AS TEXT)) = :session_key
                  AND NOT EXISTS (
                    SELECT 1 FROM fingerprints f
                    JOIN sessions s2 ON s2.id = f.session_id
                    WHERE s2.agent_id = s.agent_id
                      AND COALESCE(s2.external_session_id, CAST(s2.id AS TEXT)) = :session_key
                      AND f.created_at >= s.created_at
                  )
                ORDER BY s.created_at, s.id
                """
            ),
            {"agent_id": agent_id, "session_key": session_key},
        ).mappings().all()
        if not rows:
            return 0
        cassette = stitch_rows([OpenCassetteV1.model_validate(_json(r["cassette"])) for r in rows])
        vector = extract_fingerprint(cassette)
        if agent_id not in rules_cache:
            rules_cache[agent_id] = _agent_rules(conn, agent_id, is_pg)
        violations = evaluate_rules(cassette, rules_cache[agent_id])
        conn.execute(
            text(
                f"""
                INSERT INTO fingerprints (id, session_id, agent_id, vector, rule_violations, created_at)
                VALUES ({id_expr}, {sid_expr}, {ag_expr}, {vec_expr}, {viol_expr}, :created_at)
                """
            ),
            {
                "created_at": current_time if is_pg else current_time.isoformat(),
                "id": str(uuid4()),
                "session_id": str(rows[0]["id"]),
                "agent_id": agent_id,
                "vector": vector.model_dump_json(),
                "violations": json.dumps(violations),
            },
        )
    return 1


def _load_vectors(conn: Any, sql: str, params: dict[str, Any]) -> list[tuple[str, datetime, ActionFingerprintVector]]:
    out = []
    for r in conn.execute(text(sql), params).mappings().all():
        out.append((str(r["session_id"]), _utc(r["created_at"]), ActionFingerprintVector.model_validate(_json(r["vector"]))))
    return out


def _noise_floor_runs(vectors: list[ActionFingerprintVector]) -> list[list[ActionFingerprintVector]]:
    """Split the baseline into interleaved runs so the noise floor measures baseline vs itself."""
    k = 3 if len(vectors) >= 9 else 2
    return [vectors[i::k] for i in range(k)]


def _radar_summary(drifted_axes: list[str], radar: dict[str, float]) -> str:
    if not drifted_axes:
        return "Statistically significant behaviour change against the calibrated baseline."
    parts = []
    for axis in drifted_axes[:3]:
        ratio = radar.get(axis, 1.0)
        direction = "up" if ratio >= 1.0 else "down"
        parts.append(f"{axis.replace('_', ' ')} {direction} {abs(ratio - 1.0) * 100:.0f}%")
    return "Behaviour drift: " + "; ".join(parts) + " versus baseline."


def detect_drift_for_agents(
    engine: Engine,
    *,
    now: datetime | None = None,
    n_permutations: int = 500,
) -> int:
    """Run the drift test for every agent with enough data. Returns alarms written."""
    current_time = now or datetime.now(timezone.utc)
    is_pg = _is_pg(engine)
    with engine.connect() as conn:
        agent_ids = [str(r[0]) for r in conn.execute(text("SELECT DISTINCT agent_id FROM fingerprints")).all()]

    written = 0
    for agent_id in agent_ids:
        try:
            written += _detect_for_agent(engine, agent_id, current_time, is_pg, n_permutations)
        except Exception:
            logger.exception("Drift detection failed for agent %s", agent_id)
    if written:
        logger.info("Raised %d drift alarms.", written)
    return written


def _detect_for_agent(
    engine: Engine,
    agent_id: str,
    current_time: datetime,
    is_pg: bool,
    n_permutations: int,
) -> int:
    ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    base_sql = f"""
        SELECT f.session_id, s.created_at, f.vector
        FROM fingerprints f JOIN sessions s ON s.id = f.session_id
        WHERE f.agent_id = {ag_expr} {{extra}}
        ORDER BY s.created_at {{order}}, f.id
        LIMIT :limit
    """
    with engine.connect() as conn:
        recent_alarm = conn.execute(
            text(
                f"SELECT max(started_at) FROM drift_alarms WHERE agent_id = {ag_expr} "
                "AND status IN ('open', 'acknowledged')"
            ),
            {"agent_id": agent_id},
        ).scalar()
        if recent_alarm is not None and _utc(recent_alarm) > current_time - ALARM_COOLDOWN:
            return 0

        golden = _load_vectors(
            conn,
            base_sql.format(extra="AND s.is_golden", order="ASC"),
            {"agent_id": agent_id, "limit": BASELINE_SIZE},
        )
        if len(golden) >= MIN_BASELINE:
            baseline = golden
        else:
            # No golden set yet: the agent's earliest sessions are the baseline, but never
            # more than half of its history so recent sessions remain to compare against.
            total = int(
                conn.execute(
                    text(f"SELECT count(*) FROM fingerprints WHERE agent_id = {ag_expr}"),
                    {"agent_id": agent_id},
                ).scalar()
                or 0
            )
            baseline = _load_vectors(
                conn,
                base_sql.format(extra="", order="ASC"),
                {"agent_id": agent_id, "limit": min(BASELINE_SIZE, total // 2)},
            )
        baseline_ids = {sid for sid, _, _ in baseline}
        window_start = current_time - CURRENT_WINDOW
        current = [
            row
            for row in _load_vectors(
                conn,
                base_sql.format(extra="", order="DESC"),
                {"agent_id": agent_id, "limit": CURRENT_SIZE + len(baseline_ids)},
            )
            if row[0] not in baseline_ids and row[1] >= window_start
        ][:CURRENT_SIZE]

    if len(baseline) < MIN_BASELINE or len(current) < MIN_CURRENT:
        return 0

    base_vecs = [v for _, _, v in baseline]
    cur_vecs = [v for _, _, v in current]
    noise = calibrate_noise_floor(_noise_floor_runs(base_vecs))
    sentinel = _SENTINELS.setdefault(agent_id, EValueSentinel())
    verdict = detect_drift(
        baseline=base_vecs,
        current=cur_vecs,
        noise_floor=noise,
        sentinel=sentinel,
        n_permutations=n_permutations,
    )
    if not verdict.drifted:
        return 0
    sentinel.reset_baseline()  # evidence restarts after an alarm is raised

    radar = verdict.radar_diff.model_dump()
    observed = energy_distance(vectors_to_matrix(base_vecs), vectors_to_matrix(cur_vecs))
    summary = _radar_summary(verdict.drifted_axes, radar)
    radar_diff = {
        **radar,
        "summary": summary,
        "drifted_axes": verdict.drifted_axes,
        "deltas": {axis: round(radar[axis] - 1.0, 4) for axis in AXES if axis in verdict.drifted_axes},
        "noise_floor": noise.p95_distance,
        "observed_shift": round(observed, 6),
        "baseline_sessions": len(base_vecs),
        "current_sessions": len(cur_vecs),
    }
    evidence_pack = {
        "evidence_version": "1.0",
        "agent_id": agent_id,
        "generated_by": "meridian-worker",
        "statistics": {
            "confidence_pct": verdict.confidence_pct,
            "p_value": verdict.p_value,
            "e_value": verdict.e_value,
            "energy_stat": verdict.energy_stat,
            "noise_floor_p95": noise.p95_distance,
        },
        "plain_english_report": summary,
        "sample_cassette_ids": [sid for sid, _, _ in current[:5]],
        "baseline_cassette_ids": [sid for sid, _, _ in baseline[:5]],
    }
    id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
    radar_expr = "CAST(:radar AS jsonb)" if is_pg else ":radar"
    ev_expr = "CAST(:evidence AS jsonb)" if is_pg else ":evidence"
    with engine.begin() as conn:
        conn.execute(
            text(
                f"""
                INSERT INTO drift_alarms
                    (id, agent_id, severity, confidence_pct, p_value, e_value, radar_diff, evidence_pack, status, started_at)
                VALUES ({id_expr}, {ag_expr}, :severity, :confidence, :p_value, :e_value,
                        {radar_expr}, {ev_expr}, 'open', :started_at)
                """
            ),
            {
                "id": str(uuid4()),
                "agent_id": agent_id,
                "severity": verdict.severity,
                "confidence": round(min(verdict.confidence_pct, 999.99), 2),
                "p_value": verdict.p_value,
                "e_value": verdict.e_value,
                "radar": json.dumps(radar_diff),
                "evidence": json.dumps(evidence_pack),
                "started_at": current_time if is_pg else current_time.isoformat(),
            },
        )
    logger.warning(
        "Drift alarm for agent %s: severity=%s p=%.4f axes=%s",
        agent_id,
        verdict.severity,
        verdict.p_value,
        ",".join(verdict.drifted_axes),
    )
    return 1
