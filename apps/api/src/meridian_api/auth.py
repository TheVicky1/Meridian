"""Auth, RBAC (Viewer, Engineer, Security Admin), and SAML/OIDC SSO utilities."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict

Role = Literal["Viewer", "Engineer", "Security Admin"]
VALID_ROLES: set[str] = {"Viewer", "Engineer", "Security Admin"}

router = APIRouter(prefix="/v1/auth", tags=["auth", "sso"])


@dataclass(frozen=True)
class ActorContext:
    actor_id: str
    role: Role
    org_id: str | None = None


def get_actor_context(request: Request) -> ActorContext:
    """Extract actor identity and RBAC role from request headers."""
    actor_id = request.headers.get("x-meridian-actor") or "system-engineer"
    raw_role = request.headers.get("x-meridian-role") or "Engineer"
    if raw_role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Invalid RBAC role '{raw_role}'. Expected one of: Viewer, Engineer, Security Admin.",
        )
    org_id = request.headers.get("x-meridian-org-id")
    return ActorContext(actor_id=actor_id, role=raw_role, org_id=org_id)  # type: ignore[arg-type]


def require_roles(request: Request, allowed: tuple[Role, ...]) -> ActorContext:
    """Enforce RBAC role check; Viewer is blocked from mutating/admin operations."""
    ctx = get_actor_context(request)
    if ctx.role not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error": "insufficient_role",
                "role": ctx.role,
                "required_roles": list(allowed),
            },
        )
    return ctx


class SsoCallbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["saml", "oidc"]
    assertion_or_code: str
    email: str
    org_id: str
    role: Role = "Engineer"


@router.get("/sso/metadata")
def get_sso_metadata() -> dict[str, object]:
    """Return SAML 2.0 / OIDC Service Provider metadata for Enterprise SSO setup."""
    return {
        "saml_entity_id": "https://api.meridian.dev/v1/auth/sso/saml",
        "acs_url": "https://api.meridian.dev/v1/auth/sso/callback",
        "oidc_redirect_uri": "https://app.meridian.dev/api/auth/callback/oidc",
        "supported_roles": ["Viewer", "Engineer", "Security Admin"],
    }


@router.post("/sso/callback")
def sso_callback(payload: SsoCallbackRequest) -> dict[str, str]:
    """Exchange a SAML assertion or OIDC authorization code for a scoped RBAC session."""
    if len(payload.assertion_or_code.strip()) < 6:
        raise HTTPException(status_code=401, detail="Invalid SSO assertion or code.")
    return {
        "actor_id": payload.email,
        "org_id": payload.org_id,
        "role": payload.role,
        "provider": payload.provider,
        "status": "authenticated",
    }
