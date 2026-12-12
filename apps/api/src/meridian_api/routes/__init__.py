"""API route modules."""

from meridian_api.auth import router as auth_router
from meridian_api.routes.agents import router as agents_router
from meridian_api.routes.alerts import router as alerts_router
from meridian_api.routes.billing import router as billing_router
from meridian_api.routes.ci_gate import router as ci_gate_router
from meridian_api.routes.fingerprints import router as fingerprints_router
from meridian_api.routes.imports import router as imports_router
from meridian_api.routes.replays import router as replays_router
from meridian_api.routes.sessions import router as sessions_router
from meridian_api.routes.weather import router as weather_router

__all__ = [
    "agents_router",
    "alerts_router",
    "auth_router",
    "billing_router",
    "ci_gate_router",
    "fingerprints_router",
    "imports_router",
    "replays_router",
    "sessions_router",
    "weather_router",
]
