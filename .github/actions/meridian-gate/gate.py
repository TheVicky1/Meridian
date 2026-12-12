"""Meridian Statistical CI Gate runner for GitHub Actions."""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


def load_candidate_config(config_path: str) -> dict[str, Any]:
    path = Path(config_path)
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def call_ci_gate(
    *,
    meridian_url: str,
    api_key: str,
    agent_id: str,
    pr_sha: str,
    candidate_config: dict[str, Any],
) -> tuple[int, dict[str, Any]]:
    url = f"{meridian_url.rstrip('/')}/v1/ci/gate"
    body = json.dumps(
        {
            "agent_id": agent_id,
            "pr_sha": pr_sha,
            "candidate_config": candidate_config,
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8")
        try:
            data = json.loads(raw)
        except json.JSONDecodeError:
            data = {"status": "ERROR", "markdown_summary": raw}
        return exc.code, data


def post_pr_comment(
    *,
    github_token: str,
    repo: str,
    pr_number: int,
    markdown_body: str,
    api_base: str = "https://api.github.com",
) -> None:
    url = f"{api_base.rstrip('/')}/repos/{repo}/issues/{pr_number}/comments"
    payload = json.dumps({"body": markdown_body}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {github_token}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=15):
        pass


def main() -> int:
    meridian_url = os.environ.get("MERIDIAN_URL", "https://api.meridian.dev")
    api_key = os.environ.get("MERIDIAN_API_KEY", "")
    agent_id = os.environ.get("MERIDIAN_AGENT_ID", "")
    config_path = os.environ.get("MERIDIAN_CONFIG_PATH", ".meridian/agent.json")
    pr_sha = os.environ.get("GITHUB_SHA", "local-sha")

    candidate_config = load_candidate_config(config_path)
    status_code, data = call_ci_gate(
        meridian_url=meridian_url,
        api_key=api_key,
        agent_id=agent_id,
        pr_sha=pr_sha,
        candidate_config=candidate_config,
    )
    verdict = str(data.get("status", "ERROR"))
    summary = str(data.get("markdown_summary") or f"Meridian CI Gate verdict: {verdict}")
    print(summary)

    github_output = os.environ.get("GITHUB_OUTPUT")
    if github_output:
        with open(github_output, "a", encoding="utf-8") as fh:
            fh.write(f"verdict={verdict}\n")

    github_token = os.environ.get("GITHUB_TOKEN", "")
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    event_path = os.environ.get("GITHUB_EVENT_PATH", "")
    if github_token and repo and event_path and Path(event_path).exists():
        event = json.loads(Path(event_path).read_text(encoding="utf-8"))
        pr_num = (event.get("pull_request") or {}).get("number")
        if pr_num:
            post_pr_comment(
                github_token=github_token,
                repo=repo,
                pr_number=int(pr_num),
                markdown_body=summary,
            )

    return 0 if status_code == 200 else 1


if __name__ == "__main__":
    sys.exit(main())
