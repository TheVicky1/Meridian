"""5-Rung Mock Ladder (D3), Write-Safety Guard (D4), and Stateful Mock Overlay."""

from __future__ import annotations

import json
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from cassette_schema import OpenCassetteV1, StepRole, ToolCall

_EQUIVALENT_TOOLS: dict[str, str] = {
    "fetch_order": "get_order",
    "check_order": "get_order",
    "view_file": "read_file",
    "cat_file": "read_file",
    "patch_file": "edit_file",
}


def _canonical_tool(name: str) -> str:
    return _EQUIVALENT_TOOLS.get(name.strip().lower(), name.strip().lower())


class LiveWriteBlockedError(RuntimeError):
    """Raised if live execution is ever attempted for a mutating tool during replay."""


@dataclass(frozen=True)
class MockResolution:
    """Result of resolving a tool call through the 5-Rung Mock Ladder."""

    rung: int
    rung_name: str
    fidelity_weight: float
    output: Any
    halted: bool = False


def _canonical_args(args: dict[str, Any]) -> str:
    return json.dumps(args, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _normalized_args(args: dict[str, Any]) -> str:
    norm = {
        str(k).strip().lower(): str(v).strip().lower() if isinstance(v, str) else v
        for k, v in args.items()
    }
    return json.dumps(norm, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _token_similarity(a: dict[str, Any], b: dict[str, Any]) -> float:
    ta = set(json.dumps(a, sort_keys=True).lower().replace('"', " ").split())
    tb = set(json.dumps(b, sort_keys=True).lower().replace('"', " ").split())
    if not ta and not tb:
        return 1.0
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


@dataclass
class StatefulMockOverlay:
    """Ephemeral session overlay tracking blocked mutating writes for subsequent reads."""

    records: dict[str, dict[str, Any]] = field(default_factory=dict)

    def apply_write(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        key = str(
            arguments.get("id")
            or arguments.get("order_id")
            or arguments.get("ticket_id")
            or arguments.get("path")
            or tool_name
        )
        entry = self.records.setdefault(key, {})
        for k, v in arguments.items():
            entry[k] = v
        entry["_last_mutation"] = tool_name
        return {"mocked_write": True, "key": key, "state": dict(entry)}

    def lookup_read(self, arguments: dict[str, Any]) -> dict[str, Any] | None:
        key = str(
            arguments.get("id")
            or arguments.get("order_id")
            or arguments.get("ticket_id")
            or arguments.get("path")
            or ""
        )
        if key and key in self.records:
            return dict(self.records[key])
        return None


class MockLadder:
    """Resolves tool calls safely across 5 ranked rungs without calling live mutating tools."""

    def __init__(
        self,
        cassette: OpenCassetteV1,
        *,
        nearest_archive: list[tuple[str, dict[str, Any], Any]] | None = None,
    ) -> None:
        self.exact_index: dict[tuple[str, str], Any] = {}
        self.norm_index: dict[tuple[str, str], Any] = {}
        self.archive_by_tool: dict[str, list[tuple[dict[str, Any], Any]]] = defaultdict(list)
        for rec_name, rec_args, rec_out in nearest_archive or []:
            self.archive_by_tool[rec_name].append((rec_args, rec_out))
        self.overlay = StatefulMockOverlay()

        # Index tool call -> tool output pairs from the recorded cassette
        call_lookup: dict[str, ToolCall] = {}
        for step in cassette.steps:
            for tc in step.tool_calls:
                call_lookup[tc.id] = tc
            if step.role == StepRole.TOOL and step.tool_call_id in call_lookup:
                tc = call_lookup[step.tool_call_id]
                self.exact_index[(tc.name, _canonical_args(tc.arguments))] = step.output
                self.norm_index[(_canonical_tool(tc.name), _normalized_args(tc.arguments))] = step.output
                self.archive_by_tool[tc.name].append((tc.arguments, step.output))

    def guard_no_live_write(self, tool_call: ToolCall) -> None:
        """Write-Safety Guard: unconditionally block live execution of mutating tools."""
        if tool_call.is_mutating:
            raise LiveWriteBlockedError(
                f"Write-Safety Guard blocked live execution of mutating tool '{tool_call.name}'."
            )

    def resolve(self, tool_call: ToolCall) -> MockResolution:
        """Resolve tool call via Rung 1 (Exact) -> 2 (Norm) -> 3 (Nearest) -> 4 (Sim) -> 5 (Stop)."""
        # Rung 1: Exact match (1.0)
        exact_key = (tool_call.name, _canonical_args(tool_call.arguments))
        if exact_key in self.exact_index:
            if tool_call.is_mutating:
                self.overlay.apply_write(tool_call.name, tool_call.arguments)
            return MockResolution(1, "exact", 1.0, self.exact_index[exact_key])

        # Rung 2: Normalized match (0.9) — normalizes args and equivalent tool names
        norm_key = (_canonical_tool(tool_call.name), _normalized_args(tool_call.arguments))
        if norm_key in self.norm_index:
            if tool_call.is_mutating:
                self.overlay.apply_write(tool_call.name, tool_call.arguments)
            return MockResolution(2, "normalized", 0.9, self.norm_index[norm_key])

        # Rung 3: Nearest similar recording (0.75) — indexed by tool name
        best_sim = 0.0
        best_out: Any = None
        for rec_args, rec_out in self.archive_by_tool.get(tool_call.name, []):
            sim = _token_similarity(tool_call.arguments, rec_args)
            if sim > best_sim:
                best_sim = sim
                best_out = rec_out
        if best_sim >= 0.4:
            if tool_call.is_mutating:
                self.overlay.apply_write(tool_call.name, tool_call.arguments)
            return MockResolution(3, "nearest", 0.75, best_out)

        # Rung 4: Constrained state-based simulation (0.5)
        if tool_call.is_mutating:
            sim_out = self.overlay.apply_write(tool_call.name, tool_call.arguments)
            return MockResolution(4, "simulated_state", 0.5, sim_out)
        overlay_hit = self.overlay.lookup_read(tool_call.arguments)
        if overlay_hit is not None:
            return MockResolution(4, "simulated_state", 0.5, overlay_hit)

        # Rung 5: Stop (0.0)
        return MockResolution(
            5,
            "stop",
            0.0,
            {"error": "incomplete_mock", "tool": tool_call.name},
            halted=True,
        )
