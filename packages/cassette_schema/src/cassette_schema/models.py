"""Core Pydantic v2 models for Meridian Open Cassette v1.0 and Action Fingerprints."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

MUTATING_TOOL_PATTERN = re.compile(
    r"(refund|charge|pay|email|send|delete|drop|remove|write|edit|update|create|post|put|patch)",
    re.IGNORECASE,
)


class Provider(str, Enum):
    """Supported upstream LLM providers and routing platforms."""

    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    GEMINI = "gemini"
    BEDROCK = "bedrock"
    VERTEX = "vertex"
    OPENROUTER = "openrouter"


class StepRole(str, Enum):
    """Message/execution role within a recorded session step."""

    SYSTEM = "system"
    USER = "user"
    ASSISTANT = "assistant"
    TOOL = "tool"


class StackSnapshot(BaseModel):
    """Immutable capture of the model, provider, settings, and harness hashes."""

    model_config = ConfigDict(extra="allow", frozen=True)

    model_id: str = Field(..., min_length=1, description="Provider model identifier")
    provider: Provider
    region: str | None = Field(default=None, description="Cloud/API region if known")
    api_version: str | None = Field(default=None, description="Provider API version header")
    system_fingerprint: str | None = Field(
        default=None, description="Provider-returned backend fingerprint"
    )
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    reasoning_effort: Literal["low", "medium", "high", "max"] | str | None = None
    system_prompt_hash: str | None = Field(
        default=None, description="SHA-256 hash of system prompt"
    )
    tool_schema_hash: str | None = Field(
        default=None, description="SHA-256 hash of canonicalized tool definitions"
    )
    sdk_harness_version: str | None = Field(
        default=None, description="Client SDK or agent harness version"
    )
    attachment_hashes: list[str] = Field(
        default_factory=list,
        description="SHA-256 hashes of multimodal attachments (images/PDFs)",
    )


class ToolCall(BaseModel):
    """A single tool invocation emitted by an assistant step."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    arguments: dict[str, Any] = Field(default_factory=dict)
    is_mutating: bool | None = Field(
        default=None,
        description="Whether this tool mutates external state (Write-Safety Guard).",
    )

    @model_validator(mode="after")
    def infer_mutating_if_unset(self) -> ToolCall:
        """Default is_mutating conservatively using tool name heuristics."""
        if self.is_mutating is None:
            self.is_mutating = bool(MUTATING_TOOL_PATTERN.search(self.name))
        return self


class Step(BaseModel):
    """A single chronological turn or tool execution inside an agent session."""

    model_config = ConfigDict(extra="forbid")

    step_index: int = Field(..., ge=0)
    role: StepRole
    content: str | None = None
    thinking_tokens: int = Field(default=0, ge=0)
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    cache_read_tokens: int = Field(default=0, ge=0)
    cache_write_tokens: int = Field(default=0, ge=0)
    tool_calls: list[ToolCall] = Field(default_factory=list)
    tool_call_id: str | None = None
    name: str | None = None
    output: Any = None
    stop_reason: str | None = None
    error: str | None = None
    timestamp_ms: int = Field(default=0, ge=0)
    latency_ms: int = Field(default=0, ge=0)
    cost_usd: float = Field(default=0.0, ge=0.0)

    @model_validator(mode="after")
    def validate_tool_role_fields(self) -> Step:
        """Ensure tool response steps identify the tool call they answer."""
        if self.role == StepRole.TOOL and not (self.tool_call_id or self.name):
            raise ValueError("Tool steps must provide at least 'tool_call_id' or 'name'.")
        return self


class OpenCassetteV1(BaseModel):
    """Portable Open Cassette v1.0 recording of a complete agent session."""

    model_config = ConfigDict(extra="forbid")

    cassette_version: Literal["1.0"] = "1.0"
    session_id: str = Field(..., min_length=1)
    agent_id: str = Field(..., min_length=1)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    stack_snapshot: StackSnapshot
    steps: list[Step] = Field(..., min_length=1)
    otel_trace_id: str | None = Field(default=None, min_length=16, max_length=64)

    @model_validator(mode="after")
    def validate_step_ordering(self) -> OpenCassetteV1:
        """Verify step_index values are strictly non-decreasing."""
        indices = [s.step_index for s in self.steps]
        if indices != sorted(indices):
            raise ValueError("Cassette steps must be ordered by non-decreasing step_index.")
        return self


class Radar8Axis(BaseModel):
    """Normalized 8-axis behaviour radar (1.0 = baseline mean)."""

    model_config = ConfigDict(extra="forbid")

    file_reads_per_edit: float = Field(..., ge=0.0)
    thinking_length: float = Field(..., ge=0.0)
    tests_run_before_done: float = Field(..., ge=0.0)
    checks_before_write_actions: float = Field(..., ge=0.0)
    steps_per_task: float = Field(..., ge=0.0)
    cost_per_task: float = Field(..., ge=0.0)
    refusal_rate: float = Field(..., ge=0.0)
    latency: float = Field(..., ge=0.0)


class ActionFingerprintVector(BaseModel):
    """Numeric action profile extracted from an OpenCassetteV1 session."""

    model_config = ConfigDict(extra="forbid")

    step_count: int = Field(..., ge=0)
    tool_call_count: int = Field(..., ge=0)
    unique_tools_used: int = Field(..., ge=0)
    tool_sequence: list[str] = Field(default_factory=list)
    read_before_write_ratio: float = Field(default=0.0, ge=0.0)
    files_read_before_edit: int = Field(default=0, ge=0)
    tests_run_before_done: int = Field(default=0, ge=0)
    checks_before_write_actions: int = Field(default=0, ge=0)
    thinking_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    refusal_flag: bool = False
    clarifying_question_flag: bool = False
    retry_count: int = Field(default=0, ge=0)
    error_count: int = Field(default=0, ge=0)
    stop_reason: str | None = None
    latency_ms: int = Field(default=0, ge=0)
    cost_usd: float = Field(default=0.0, ge=0.0)
    radar: Radar8Axis | None = None
