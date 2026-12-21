"""Tests for Control Plane API healthcheck, DB connectivity, CORS, and JSON logging."""

import json
import logging

import httpx
import pytest
from sqlalchemy import create_engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig
from meridian_api.logging_setup import JsonLogFormatter


@pytest.mark.asyncio
async def test_health_returns_200_when_db_connected() -> None:
    engine = create_engine("sqlite+pysqlite:///:memory:")
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        resp = await client.get("/health")

    assert resp.status_code == 200
    assert "x-request-id" in resp.headers
    assert resp.json() == {
        "status": "ok",
        "service": "meridian-api",
        "database": "connected",
    }


@pytest.mark.asyncio
async def test_health_returns_503_when_db_unreachable() -> None:
    engine = create_engine("postgresql+psycopg://bad:bad@127.0.0.1:59999/nope", connect_args={"connect_timeout": 1})
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        resp = await client.get("/health")

    assert resp.status_code == 503
    assert resp.json()["database"] == "unreachable"


def test_json_log_formatter_emits_valid_json() -> None:
    formatter = JsonLogFormatter()
    record = logging.LogRecord(
        name="meridian.api",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="http_request",
        args=(),
        exc_info=None,
    )
    record.method = "GET"
    record.path = "/health"
    record.status_code = 200
    record.duration_ms = 1.23

    parsed = json.loads(formatter.format(record))
    assert parsed["method"] == "GET"
    assert parsed["status_code"] == 200


def test_managed_postgres_urls_use_psycopg3() -> None:
    from meridian_api.db import psycopg_url

    assert psycopg_url("postgresql://u:p@dpg-x-a/meridian") == "postgresql+psycopg://u:p@dpg-x-a/meridian"
    assert psycopg_url("postgres://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"
    assert psycopg_url("postgresql+psycopg://u@h/db") == "postgresql+psycopg://u@h/db"
    assert psycopg_url("sqlite+pysqlite:///x.db") == "sqlite+pysqlite:///x.db"
