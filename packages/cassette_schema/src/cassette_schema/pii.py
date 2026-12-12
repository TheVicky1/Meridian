"""Session-scoped consistent PII and secret tokenizer shared by the proxy and the worker (A3 Privacy-Safe Capture)."""

from __future__ import annotations

import re
from typing import Any

_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("API_KEY", re.compile(r"\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,})\b")),
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    ("CARD", re.compile(r"\b(?:\d[ -]*?){13,16}\b")),
    ("PHONE", re.compile(r"(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b")),
]


def _luhn_valid(raw: str) -> bool:
    """Return True only if digits pass Luhn checksum (avoids scrubbing 13-digit timestamps)."""
    digits = [int(ch) for ch in raw if ch.isdigit()]
    if not (13 <= len(digits) <= 16):
        return False
    checksum = 0
    for idx, d in enumerate(reversed(digits)):
        if idx % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        checksum += d
    return checksum % 10 == 0


class SessionPiiScrubber:
    """Replaces PII/secrets with deterministic per-session tokens (e.g. <<EMAIL_1>>)."""

    def __init__(self) -> None:
        self._map: dict[str, str] = {}
        self._counters: dict[str, int] = {}

    def _token_for(self, kind: str, raw: str) -> str:
        if raw in self._map:
            return self._map[raw]
        idx = self._counters.get(kind, 0) + 1
        self._counters[kind] = idx
        token = f"<<{kind}_{idx}>>"
        if kind == "EMAIL" and "@" in raw:
            # Keep the domain: the mailbox is personal data, the domain is what
            # domain_allowlist behaviour rules check (e.g. "only mail @corp.com").
            token = f"{token}@{raw.rsplit('@', 1)[1].lower()}"
        self._map[raw] = token
        return token

    def scrub_text(self, text: str) -> str:
        """Scrub PII/secrets in a string while keeping referential consistency."""
        out = text
        for kind, pattern in _PATTERNS:
            if kind == "CARD":
                out = pattern.sub(
                    lambda m: self._token_for("CARD", m.group(0))
                    if _luhn_valid(m.group(0))
                    else m.group(0),
                    out,
                )
            else:
                out = pattern.sub(lambda m, k=kind: self._token_for(k, m.group(0)), out)
        return out

    def scrub_value(self, value: Any) -> Any:
        """Recursively scrub strings inside dicts, lists, and primitives."""
        if isinstance(value, str):
            return self.scrub_text(value)
        if isinstance(value, list):
            return [self.scrub_value(item) for item in value]
        if isinstance(value, dict):
            return {k: self.scrub_value(v) for k, v in value.items()}
        return value
