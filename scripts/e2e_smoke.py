"""End-to-end smoke test against a running docker compose stack.

Drives the real product loop:
  onboard an agent (API) -> agent traffic through the proxy -> sessions in Postgres
  -> worker fingerprints -> provider behaviour changes -> worker raises a drift alarm
  -> alarm, evidence pack and fingerprint are served by the API.

The LLM provider is a local fake (scripts/fake_provider.py) so no paid keys are
needed. It answers like OpenAI (gzip JSON, tool calls) and can be switched into a
"drifted" mode where the agent stops reading files before editing them.

Usage (stack started with the fake provider as upstream, see .github/workflows/e2e.yml):
    python scripts/e2e_smoke.py --api http://localhost:8000 --proxy http://localhost:8001 \
        --provider http://localhost:19999
"""

from __future__ import annotations

import argparse
import sys
import time
import uuid

import httpx

SEED_ORG = "00000000-0000-0000-0000-000000000001"


def step(msg: str) -> None:
    print(f"==> {msg}", flush=True)


def check(cond: bool, msg: str) -> None:
    if not cond:
        print(f"FAIL: {msg}", flush=True)
        sys.exit(1)
    print(f"    ok: {msg}", flush=True)


def run_agent_session(proxy: str, agent_id: str, calls: int = 3) -> None:
    """One agent run = several LLM calls sharing an X-Meridian-Session-Id."""
    session_id = f"run-{uuid.uuid4().hex[:10]}"
    with httpx.Client(timeout=30) as client:  # httpx sends Accept-Encoding: gzip like the SDKs
        for _ in range(calls):
            r = client.post(
                f"{proxy}/a/{agent_id}/openai/v1/chat/completions",
                headers={"Authorization": "Bearer sk-test-e2e-not-a-real-key", "X-Meridian-Session-Id": session_id},
                json={"model": "gpt-4o", "messages": [{"role": "user", "content": "fix the failing test"}]},
            )
            if r.status_code != 200:
                check(False, f"proxy call returned {r.status_code}: {r.text[:200]}")
            r.json()  # must decode (gzip regression)


def wait_for(desc: str, fn, timeout_s: float = 180, interval_s: float = 3):  # type: ignore[no-untyped-def]
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        value = fn()
        if value:
            return value
        time.sleep(interval_s)
    check(False, f"timed out waiting for {desc}")
    return None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:8000")
    ap.add_argument("--proxy", default="http://localhost:8001")
    ap.add_argument("--provider", default="http://localhost:19999")
    ap.add_argument("--runs", type=int, default=12)
    args = ap.parse_args()
    api = httpx.Client(base_url=args.api, timeout=30)

    step("health")
    check(api.get("/health").json().get("database") == "connected", "API connected to Postgres")
    check(httpx.get(f"{args.proxy}/health").status_code == 200, "proxy healthy")

    step("onboard a new agent through the control plane")
    httpx.post(f"{args.provider}/_drift/off")
    r = api.post("/v1/agents", json={"org_id": SEED_ORG, "name": f"e2e-{uuid.uuid4().hex[:6]}", "default_provider": "openai"})
    check(r.status_code == 201, f"agent created ({r.status_code} {r.text[:120]})")
    agent_id = r.json()["id"]
    check(r.json()["ingestion_token"].startswith("mrd_live_"), "ingestion token issued")

    step(f"{args.runs} healthy agent runs through the proxy")
    for _ in range(args.runs):
        run_agent_session(args.proxy, agent_id)
    sessions = wait_for(
        "sessions to be recorded",
        lambda: (lambda j: j if j.get("total", len(j.get("items", []))) >= args.runs * 3 else None)(
            api.get(f"/v1/agents/{agent_id}/sessions", params={"page_size": 100}).json()
        ),
        timeout_s=30,
    )
    check(sessions.get("total", 0) >= args.runs * 3, f"{sessions.get('total')} calls recorded in Postgres")
    detail = api.get(f"/v1/sessions/{sessions['items'][0]['id']}").json()
    check("jane@example.com" not in str(detail), "PII scrubbed from recorded cassette")
    check("sk-test-e2e" not in str(detail), "API key never stored")

    step("worker fingerprints the idle sessions")
    fp = wait_for(
        "baseline fingerprints",
        lambda: (lambda j: j if j.get("sample_count", 0) >= args.runs else None)(
            api.get(f"/v1/agents/{agent_id}/fingerprint").json()
        ),
    )
    check(fp["sample_count"] >= args.runs, f"fingerprint built from {fp['sample_count']} stitched runs")
    check(not api.get(f"/v1/agents/{agent_id}/alarms").json(), "no alarm while behaviour is stable")

    step("provider silently changes behaviour (agent stops reading before editing)")
    httpx.post(f"{args.provider}/_drift/on")
    for _ in range(args.runs):
        run_agent_session(args.proxy, agent_id)

    alarms = wait_for(
        "drift alarm",
        lambda: api.get(f"/v1/agents/{agent_id}/alarms").json() or None,
        timeout_s=240,
        interval_s=5,
    )
    alarm = alarms[0]
    check(alarm["severity"] in {"warning", "critical"}, f"alarm severity {alarm['severity']}")
    check(float(alarm["p_value"]) <= 0.05, f"p-value {alarm['p_value']}")
    check("file_reads_per_edit" in alarm["radar_diff"].get("drifted_axes", []), "file reads per edit flagged")
    print(f"    summary: {alarm['radar_diff'].get('summary')}")

    step("evidence pack is signed and downloadable")
    ev = api.get(f"/v1/alarms/{alarm['id']}/evidence-pack")
    check(ev.status_code == 200 and len(ev.json().get("hmac_sha256", "")) == 64, "HMAC-signed evidence pack")

    step("operator acknowledges the alarm")
    ack = api.patch(f"/v1/agents/{agent_id}/alarms/{alarm['id']}", json={"status": "acknowledged"})
    check(ack.status_code == 200, f"alarm acknowledged ({ack.status_code})")

    httpx.post(f"{args.provider}/_drift/off")
    print(f"\nE2E PASSED for agent {agent_id}")


if __name__ == "__main__":
    main()
