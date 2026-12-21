"""Fill a local Meridian stack with realistic data for the Explorer dashboard.

Everything goes through the real product path: agents are created with the control-plane
API, their traffic goes through the proxy to the fake provider (scripts/fake_provider.py),
the worker fingerprints it and raises a real drift alarm, and the remaining records
(rules, replays, a circuit breaker, a migration certificate, an alert channel and a
provider key) are created with the same API calls the dashboard makes.

Usage (stack started with infra/e2e/compose.e2e.yml so the proxy talks to the fake provider):
    python scripts/fake_provider.py &
    python scripts/demo_explorer.py --api http://localhost:8000 --proxy http://localhost:8001 \
        --provider http://localhost:19999
"""

from __future__ import annotations

import argparse
import random
import sys
import time
import uuid

import httpx

SEED_ORG = "00000000-0000-0000-0000-000000000001"
SEED_AGENT = "00000000-0000-0000-0000-00000000c0de"

AGENTS = {
    "refund-bot-prod": ("openai", "gpt-4o", [
        "Customer wants a refund for order #41287",
        "Refund request: damaged headphones, order #41302",
        "Is order #41190 eligible for a partial refund?",
        "Customer asks why refund for #41255 is still pending",
    ]),
    "claims-intake": ("openai", "gpt-4o", [
        "Classify claim CLM-88213, water damage",
        "Classify claim CLM-88240, windscreen crack",
        "Extract policy number from claim CLM-88251",
        "Classify claim CLM-88262, theft from vehicle",
    ]),
    "support-triage": ("gemini", "gemini-2.5-pro", [
        "Route ticket: login loop on iOS 18",
        "Route ticket: invoice PDF is blank",
        "Route ticket: SSO error for acme.okta.com",
    ]),
    "docs-agent": ("anthropic", "claude-haiku-4-5", [
        "Update API reference for /v2/runs",
        "Write changelog entry for 2.14.0",
        "Fix broken links in the quickstart",
    ]),
}
CODE_FIXER_TASKS = [
    "Fix the failing test in auth/session.py",
    "Add retry with backoff to webhook sender",
    "Remove the deprecated datetime.utcnow calls",
]


def log(msg: str) -> None:
    print(f"==> {msg}", flush=True)


def call(proxy: str, agent_id: str, provider: str, model: str, task: str, session: str) -> None:
    headers = {"X-Meridian-Session-Id": session}
    with httpx.Client(timeout=30) as c:
        if provider == "anthropic":
            r = c.post(
                f"{proxy}/a/{agent_id}/anthropic/v1/messages",
                headers={**headers, "x-api-key": "sk-ant-demo-not-a-real-key", "anthropic-version": "2023-06-01"},
                json={"model": model, "max_tokens": 512, "messages": [{"role": "user", "content": task}]},
            )
        elif provider == "gemini":
            r = c.post(
                f"{proxy}/a/{agent_id}/gemini/v1beta/models/{model}:generateContent",
                headers={**headers, "x-goog-api-key": "AIza-demo-not-a-real-key"},
                json={"contents": [{"role": "user", "parts": [{"text": task}]}]},
            )
        else:
            r = c.post(
                f"{proxy}/a/{agent_id}/openai/v1/chat/completions",
                headers={**headers, "Authorization": "Bearer sk-demo-not-a-real-key"},
                json={"model": model, "messages": [{"role": "user", "content": task}]},
            )
        r.raise_for_status()


def run(proxy: str, agent_id: str, provider: str, model: str, tasks: list[str], n: int, calls: int = 2) -> None:
    for i in range(n):
        session = f"run-{uuid.uuid4().hex[:10]}"
        task = tasks[i % len(tasks)]
        for _ in range(calls):
            call(proxy, agent_id, provider, model, task, session)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:8000")
    ap.add_argument("--proxy", default="http://localhost:8001")
    ap.add_argument("--provider", default="http://localhost:19999")
    ap.add_argument("--runs", type=int, default=12)
    args = ap.parse_args()
    random.seed(7)
    engineer = {"X-Meridian-Role": "Engineer", "X-Meridian-Actor": "r.mehta@acme.dev"}
    admin = {"X-Meridian-Role": "Security Admin", "X-Meridian-Actor": "sec@acme.dev"}
    api = httpx.Client(base_url=args.api, timeout=30, headers=engineer)

    if api.get("/health").json().get("database") != "connected":
        sys.exit("API is not connected to its database")
    httpx.post(f"{args.provider}/_drift/off")

    log("agents")
    existing = {a["name"]: a["id"] for a in api.get("/v1/agents", params={"org_id": SEED_ORG}).json()}
    ids = {"code-fixer-v2": SEED_AGENT}
    for name, (provider, _, _) in AGENTS.items():
        if name in existing:
            ids[name] = existing[name]
            continue
        r = api.post("/v1/agents", json={"org_id": SEED_ORG, "name": name, "default_provider": provider})
        if r.status_code != 201:
            sys.exit(f"could not create {name}: {r.status_code} {r.text}")
        ids[name] = r.json()["id"]
        print(f"    {name} {ids[name]}")

    log("healthy traffic through the proxy")
    run(args.proxy, SEED_AGENT, "openai", "gpt-4o", CODE_FIXER_TASKS, 4)
    for name, (provider, model, tasks) in AGENTS.items():
        run(args.proxy, ids[name], provider, model, tasks, args.runs)

    log("a rule the drift will break")
    rules = api.get(f"/v1/agents/{ids['refund-bot-prod']}/rules").json()
    if not any(r["name"] == "Read before edit" for r in rules):
        rule = api.post(
            f"/v1/agents/{ids['refund-bot-prod']}/rules",
            json={"name": "Read before edit", "rule_spec": {"type": "precedes", "first": "read_file", "second": "edit_file"}},
        ).json()
        api.patch(f"/v1/agents/{ids['refund-bot-prod']}/rules/{rule['id']}", json={"status": "active"})
    api.post(
        f"/v1/agents/{ids['refund-bot-prod']}/rules",
        json={"name": "List before read", "rule_spec": {"type": "precedes", "first": "list_dir", "second": "read_file"}},
    )

    log("waiting for baseline fingerprints")
    deadline = time.time() + 180
    while time.time() < deadline:
        fp = api.get(f"/v1/agents/{ids['refund-bot-prod']}/fingerprint").json()
        if fp.get("sample_count", 0) >= args.runs:
            break
        time.sleep(3)

    log("provider silently changes behaviour for refund-bot-prod")
    httpx.post(f"{args.provider}/_drift/on")
    run(args.proxy, ids["refund-bot-prod"], "openai", "gpt-4o", AGENTS["refund-bot-prod"][2], args.runs)
    httpx.post(f"{args.provider}/_drift/off")
    deadline = time.time() + 240
    alarm = None
    while time.time() < deadline and not alarm:
        alarms = api.get(f"/v1/agents/{ids['refund-bot-prod']}/alarms").json()
        alarm = alarms[0] if alarms else None
        if not alarm:
            time.sleep(5)
    print(f"    alarm: {alarm['id'] if alarm else 'none yet'}")

    log("circuit breaker on claims-intake")
    api.post(
        f"/v1/agents/{ids['claims-intake']}/circuit-breaker",
        json={"circuit_breaker_enabled": True, "fallback_route": "openai/gpt-5.2", "canary_rollout_pct": 5, "circuit_breaker_state": "TRIPPED"},
    )
    for name in ("refund-bot-prod", "support-triage", "docs-agent"):
        provider = AGENTS[name][0]
        fallback = {"openai": "openai/gpt-5.2", "gemini": "gemini/gemini-2.5-flash", "anthropic": "anthropic/claude-sonnet-4-6"}[provider]
        api.post(f"/v1/agents/{ids[name]}/circuit-breaker", json={"circuit_breaker_enabled": True, "fallback_route": fallback, "canary_rollout_pct": 5})

    log("replays")
    for name, mode, cfg, k in [
        ("refund-bot-prod", "step_locked", {"provider": "openai", "model_id": "gpt-5.2", "reasoning_effort": "high", "temperature": 0.2}, 5),
        ("claims-intake", "what_if_grid", {"provider": "openai", "model_id": "gpt-5.2", "reasoning_effort": "medium", "temperature": 0.0}, 3),
        ("code-fixer-v2", "free_run", {"provider": "anthropic", "model_id": "claude-sonnet-4-6", "reasoning_effort": "high"}, 1),
    ]:
        r = api.post(f"/v1/agents/{ids[name]}/replays", json={"mode": mode, "candidate_config": cfg, "repeat_n": k})
        print(f"    {name} {mode}: {r.status_code}")

    log("migration certificate for claims-intake")
    api.post(
        f"/v1/agents/{ids['claims-intake']}/migration-certificate",
        json={"source_model": "gpt-4o", "target_model": "gpt-5.2", "pass_k_rate": 0.94, "hijack_delta": -0.02, "cost_delta_pct": -12.0, "latency_delta_ms": -180},
    )

    log("alert channel + provider key")
    api.post(
        f"/v1/agents/{ids['refund-bot-prod']}/alerts/channels",
        json={"channel_type": "slack", "target_url": "https://hooks.slack.com/services/T0DEMO/B0DEMO/demo"},
    )
    httpx.post(
        f"{args.api}/v1/agents/{ids['refund-bot-prod']}/keys",
        headers={**admin, "Content-Type": "application/json"},
        json={"provider": "openai", "api_key": "sk-demo-0000000000000000000000004f2a"},
    )
    print("\ndone")


if __name__ == "__main__":
    main()
