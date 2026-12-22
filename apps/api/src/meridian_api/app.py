"""FastAPI Control Plane application factory."""

from __future__ import annotations

import logging
import time
from typing import Callable
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.engine import Engine
from sqlalchemy.exc import DataError, IntegrityError, OperationalError

from meridian_api.config import ApiConfig, validate_production_config
from meridian_api.db import check_db_health, create_db_engine
from meridian_api.logging_setup import configure_logging
from meridian_api.routes import (
    agents_router,
    alerts_router,
    auth_router,
    billing_router,
    ci_gate_router,
    fingerprints_router,
    imports_router,
    replays_router,
    sessions_router,
    weather_router,
)

logger = logging.getLogger("meridian.api")


def create_app(
    *,
    config: ApiConfig | None = None,
    engine: Engine | None = None,
) -> FastAPI:
    """Create Meridian Control Plane FastAPI app with injectable config and DB engine."""
    cfg = config or ApiConfig()
    configure_logging(cfg.log_level)
    validate_production_config(cfg)
    db_engine = engine or create_db_engine(cfg.database_url)

    app = FastAPI(
        title="Meridian Control Plane API",
        version="1.0.0",
        description="Control Plane REST API for Meridian AI Agent Observability & Drift Detection.",
    )
    app.state.config = cfg
    app.state.engine = db_engine

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_origin_regex=cfg.cors_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def structured_request_logger(request: Request, call_next: Callable) -> Response:
        request_id = request.headers.get("x-request-id") or str(uuid4())
        start_ns = time.perf_counter_ns()
        response = await call_next(request)
        response.headers["X-Request-Id"] = request_id
        duration_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000.0, 2)
        logger.info(
            "http_request",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
            },
        )
        return response

    @app.exception_handler(OperationalError)
    def handle_db_operational_error(request: Request, exc: OperationalError) -> JSONResponse:
        logger.warning(
            "database_unreachable",
            extra={"path": request.url.path, "error": str(exc.orig or exc)},
        )
        return JSONResponse(
            status_code=503,
            content={"detail": "Database unreachable. Start PostgreSQL or check DATABASE_URL."},
        )

    @app.exception_handler(DataError)
    def handle_db_data_error(request: Request, exc: DataError) -> JSONResponse:
        # e.g. a non-UUID path/body id cast to uuid on PostgreSQL. SQLite silently
        # returns no row here, which is why tests saw 404 and production saw 500.
        logger.info("invalid_db_input", extra={"path": request.url.path})
        return JSONResponse(
            status_code=422,
            content={"detail": "Invalid identifier or value."},
        )

    @app.exception_handler(IntegrityError)
    def handle_db_integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
        logger.info("db_constraint_violation", extra={"path": request.url.path})
        return JSONResponse(
            status_code=409,
            content={"detail": "Request conflicts with existing data or a database constraint."},
        )

    @app.get("/health")
    def health() -> Response:
        db_ok = check_db_health(app.state.engine)
        status_code = 200 if db_ok else 503
        return JSONResponse(
            status_code=status_code,
            content={
                "status": "ok" if db_ok else "degraded",
                "service": "meridian-api",
                "database": "connected" if db_ok else "unreachable",
            },
        )

    app.include_router(agents_router)
    app.include_router(alerts_router)
    app.include_router(auth_router)
    app.include_router(billing_router)
    app.include_router(ci_gate_router)
    app.include_router(imports_router)
    app.include_router(replays_router)
    app.include_router(sessions_router)
    app.include_router(fingerprints_router)
    app.include_router(weather_router)

    return app


app = create_app()
