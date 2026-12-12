"""Async fire-and-forget tee recorder (never blocks live proxy responses)."""

from __future__ import annotations

import asyncio
import logging
from collections import deque
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Protocol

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


# Strong references to in-flight tee tasks. asyncio only keeps weak references to
# tasks, so an unreferenced fire-and-forget task can be garbage-collected mid-write.
_PENDING: set[asyncio.Task[None]] = set()
# Upper bound on queued tee writes. If the database is slow or unreachable, captures
# beyond this are dropped (and counted) instead of growing proxy memory without limit.
MAX_PENDING_RECORDS = 1000
_dropped = 0


def pending_record_count() -> int:
    return len(_PENDING)


def dropped_record_count() -> int:
    return _dropped


def schedule_task(make_coro: Callable[[], Awaitable[None]]) -> asyncio.Task[None] | None:
    """Run out-of-band work in a tracked, bounded background task.

    Errors are swallowed and logged so the proxy stays fail-open. Returns None when
    the backlog is full and the work was dropped.
    """
    global _dropped
    if len(_PENDING) >= MAX_PENDING_RECORDS:
        _dropped += 1
        if _dropped == 1 or _dropped % 100 == 0:
            logger.warning(
                "Tee backlog full (%d pending); dropped %d captures so far (fail-open).",
                len(_PENDING),
                _dropped,
            )
        return None

    async def _safe() -> None:
        try:
            await make_coro()
        except Exception as exc:
            logger.warning("Async tee recording failed (ignored, fail-open): %s", type(exc).__name__)

    task = asyncio.create_task(_safe())
    _PENDING.add(task)
    task.add_done_callback(_PENDING.discard)
    return task


def schedule_record(
    sink: ExchangeSink, exchange: RecordedExchange
) -> asyncio.Task[None] | None:
    """Schedule recording in the background; swallow errors so proxy remains fail-open."""
    return schedule_task(lambda: sink.record(exchange))
