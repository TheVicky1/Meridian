"""Declarative Behaviour Rules evaluator (B2) and AgentRR Auto-Rule Miner (B3)."""

from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any

from cassette_schema import OpenCassetteV1

logger = logging.getLogger("meridian.worker.rules")


def evaluate_rules(
    cassette: OpenCassetteV1,
    rules: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Evaluate active Behaviour Rules against a single OpenCassetteV1 session.

    A malformed rule (e.g. a precedes rule without "first") is skipped and logged
    instead of failing the whole session: rules are user-editable and run on live
    traffic.
    """
    violations: list[dict[str, Any]] = []
    for rule in rules:
        try:
            violations.extend(_evaluate_rules_unchecked(cassette, [rule]))
        except (KeyError, TypeError, ValueError, AttributeError) as exc:
            logger.warning("Skipping malformed behaviour rule %r: %s", rule.get("name"), type(exc).__name__)
    return violations


def _evaluate_rules_unchecked(
    cassette: OpenCassetteV1,
    rules: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    violations: list[dict[str, Any]] = []
    tool_calls = [tc for step in cassette.steps for tc in step.tool_calls]
    tool_names = [tc.name for tc in tool_calls]

    for rule in rules:
        spec = rule.get("rule_spec") or rule
        rtype = spec.get("type")
        name = rule.get("name", rtype or "unnamed_rule")

        if rtype == "precedes":
            first = spec["first"]
            second = spec["second"]
            if second in tool_names:
                second_idx = tool_names.index(second)
                if first not in tool_names[:second_idx]:
                    violations.append(
                        {
                            "rule": name,
                            "type": "precedes",
                            "detail": f"Called '{second}' without preceding '{first}'.",
                        }
                    )

        elif rtype == "domain_allowlist":
            tool_target = spec["tool"]
            allowed_domain = str(spec["domain"]).lower()
            arg_key = spec.get("arg_key", "to")
            for tc in tool_calls:
                if tc.name == tool_target:
                    val = str(tc.arguments.get(arg_key, "")).lower()
                    if val and not val.endswith(allowed_domain):
                        violations.append(
                            {
                                "rule": name,
                                "type": "domain_allowlist",
                                "detail": f"Tool '{tool_target}' targeted '{val}' outside '{allowed_domain}'.",
                            }
                        )

        elif rtype == "min_reads_before_edit":
            min_reads = int(spec.get("min_reads", 1))
            read_tool = spec.get("read_tool", "read_file")
            edit_tool = spec.get("edit_tool", "edit_file")
            if edit_tool in tool_names:
                edit_idx = tool_names.index(edit_tool)
                reads = sum(1 for t in tool_names[:edit_idx] if t == read_tool)
                if reads < min_reads:
                    violations.append(
                        {
                            "rule": name,
                            "type": "min_reads_before_edit",
                            "detail": f"Only {reads} '{read_tool}' calls before '{edit_tool}' (min {min_reads}).",
                        }
                    )

    return violations


def mine_auto_rules(
    cassettes: list[OpenCassetteV1],
    *,
    min_support: int = 5,
) -> list[dict[str, Any]]:
    """Mine 100%-consistent (first -> mutating_second) invariants from history."""
    target_counts: dict[str, int] = defaultdict(int)
    pair_counts: dict[tuple[str, str], int] = defaultdict(int)

    for cassette in cassettes:
        tcs = [tc for step in cassette.steps for tc in step.tool_calls]
        names = [tc.name for tc in tcs]
        mutating_targets = {tc.name for tc in tcs if tc.is_mutating}

        for target in mutating_targets:
            target_counts[target] += 1
            first_target_idx = names.index(target)
            preceding_unique = set(names[:first_target_idx]) - {target}
            for pre in preceding_unique:
                pair_counts[(pre, target)] += 1

    suggested: list[dict[str, Any]] = []
    for (pre, target), count in sorted(pair_counts.items()):
        total = target_counts[target]
        if total >= min_support and count == total:
            suggested.append(
                {
                    "name": f"Always {pre} before {target}",
                    "rule_spec": {"type": "precedes", "first": pre, "second": target},
                    "source": "auto_mined",
                    "status": "suggested",
                    "support": total,
                }
            )
    return suggested
