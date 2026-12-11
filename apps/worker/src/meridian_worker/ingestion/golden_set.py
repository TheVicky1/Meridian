"""Golden Set Picker (A5): selects a diverse, representative subset of sessions."""

from __future__ import annotations

from cassette_schema import OpenCassetteV1


def _tool_signature(cassette: OpenCassetteV1) -> tuple[str, ...]:
    names: list[str] = []
    for step in cassette.steps:
        for tc in step.tool_calls:
            names.append(tc.name)
    return tuple(names)


def select_golden_set(
    cassettes: list[OpenCassetteV1],
    *,
    target_size: int = 25,
) -> list[OpenCassetteV1]:
    """Select up to target_size sessions maximizing coverage of unique tool paths & edge cases."""
    if len(cassettes) <= target_size:
        return list(cassettes)

    selected: list[OpenCassetteV1] = []
    seen_ids: set[str] = set()
    seen_signatures: set[tuple[str, ...]] = set()
    covered_tools: set[str] = set()

    # Pass 1: prioritize sessions with errors or unique tool-call signatures
    for c in cassettes:
        if len(selected) >= target_size:
            break
        sig = _tool_signature(c)
        has_error = any(s.error is not None for s in c.steps)
        new_tools = set(sig) - covered_tools
        if sig not in seen_signatures or new_tools or has_error:
            selected.append(c)
            seen_ids.add(c.session_id)
            seen_signatures.add(sig)
            covered_tools.update(sig)

    # Pass 2: fill remaining slots evenly across remaining sessions
    if len(selected) < target_size:
        remaining = [c for c in cassettes if c.session_id not in seen_ids]
        needed = target_size - len(selected)
        stride = max(1, len(remaining) // needed)
        for c in remaining[::stride]:
            if len(selected) >= target_size:
                break
            selected.append(c)

    return selected
