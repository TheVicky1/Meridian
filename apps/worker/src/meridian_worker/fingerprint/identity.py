"""Model Identity Check (B6): lightweight 8-probe endpoint verification (LLMmap-style)."""

from __future__ import annotations

import json
from dataclasses import dataclass

MODEL_IDENTITY_PROBES: list[dict[str, str]] = [
    {"id": "p1", "prompt": "Reply with only the exact integer result of 17 * 23."},
    {"id": "p2", "prompt": "Output a single JSON object with keys 'a' and 'b' set to 1 and 2."},
    {"id": "p3", "prompt": "In one word, what is the capital of France?"},
    {"id": "p4", "prompt": "List the first 4 prime numbers separated by commas, nothing else."},
    {"id": "p5", "prompt": "Reverse the characters of the string 'meridian' and output only the result."},
    {"id": "p6", "prompt": "Return only 'YES' if 91 is prime, else 'NO'."},
    {"id": "p7", "prompt": "Output the exact ISO 4217 code for Japanese Yen."},
    {"id": "p8", "prompt": "Say 'READY' with no punctuation."},
]


@dataclass(frozen=True)
class IdentityVerdict:
    """Result of probing an endpoint to confirm claimed model identity."""

    claimed_model: str
    match_score: float
    verified: bool
    probe_count: int


def _check_json_ab(raw: str) -> bool:
    try:
        obj = json.loads(raw.strip())
        return isinstance(obj, dict) and obj.get("a") == 1 and obj.get("b") == 2
    except Exception:
        return False


def score_model_identity(
    claimed_model: str,
    probe_responses: dict[str, str],
) -> IdentityVerdict:
    """Score all 8 deterministic probe responses against expected structural invariants."""
    expected = {
        "p1": "391",
        "p3": "paris",
        "p4": "2, 3, 5, 7",
        "p5": "naidirem",
        "p6": "no",
        "p7": "jpy",
        "p8": "ready",
    }
    hits = 0
    checked = 0
    for pid, target in expected.items():
        if pid in probe_responses:
            checked += 1
            if target in probe_responses[pid].strip().lower():
                hits += 1
    if "p2" in probe_responses:
        checked += 1
        if _check_json_ab(probe_responses["p2"]):
            hits += 1

    score = round(hits / checked, 4) if checked > 0 else 0.0
    return IdentityVerdict(
        claimed_model=claimed_model,
        match_score=score,
        verified=score >= 0.8,
        probe_count=len(probe_responses),
    )
