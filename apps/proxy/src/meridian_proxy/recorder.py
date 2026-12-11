"""Async fire-and-forget tee recorder (never blocks live proxy responses)."""

from __future__ import annotations

import asyncio
import logging
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Protocol

from cassette_schema import Provider, StackSnapshot

logger = logging.getLogger("meridian.proxy.recorder")


@dataclass
class RecordedExchange:
    """Sanitized in-memory exchange handed off to out-of-band ingestion."""

    agent_id: str
    external_session_id: str | None
    otel_trace_id: str | None
    provider: Provider
    stack_snapshot: StackSnapshot
    request_body: dict[str, Any]
    assistant_content: str
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    thinking_tokens: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0
    stop_reason: str | None = None
    latency_ms: int = 0
    error: str | None = None


class ExchangeSink(Protocol):
    """Out-of-band sink interface (e.g. Postgres queue or in-memory test buffer)."""

    async def record(self, exchange: RecordedExchange) -> None: ...


class InMemoryExchangeSink:
    """Bounded async sink for local development and tests (prevents unbounded RAM growth)."""

    def __init__(self, *, max_items: int = 10_000) -> None:
        self.items: deque[RecordedExchange] = deque(maxlen=max_items)

    async def record(self, exchange: RecordedExchange) -> None:
        self.items.append(exchange)


def schedule_record(sink: ExchangeSink, exchange: RecordedExchange) -> asyncio.Task[None]:
    """Schedule recording in the background; swallow errors so proxy remains fail-open."""

    async def _safe_record() -> None:
        try:
            await sink.record(exchange)
        except Exception as exc:
            logger.warning("Async tee recording failed (ignored, fail-open): %s", exc)

    return asyncio.create_task(_safe_record())
