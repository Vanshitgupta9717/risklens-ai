"""Trusted identity boundary. Never accept workspace IDs or roles from request data."""

import logging
from dataclasses import dataclass
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import ClientOptions, create_client

from app.config.settings import settings

log = logging.getLogger("risklens.security")
bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Identity:
    subject: str
    role: str = "owner"


@lru_cache(maxsize=1)
def signing_keys():
    return jwt.PyJWKClient(
        settings.supabase_url.rstrip("/") + "/auth/v1/.well-known/jwks.json", lifespan=300
    )


def auth_client(admin=False):
    key = settings.supabase_service_role_key if admin else settings.supabase_publishable_key
    if not settings.supabase_url or not key:
        raise HTTPException(503, "Authentication is not configured")
    return create_client(
        settings.supabase_url,
        key,
        options=ClientOptions(auto_refresh_token=False, persist_session=False),
    )


def current_identity(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if not credentials:
        raise HTTPException(401, "Authentication required", headers={"WWW-Authenticate": "Bearer"})
    if not settings.supabase_url:
        raise HTTPException(503, "Authentication is not configured")
    try:
        token = credentials.credentials
        key = signing_keys().get_signing_key_from_jwt(token)
        claims = jwt.decode(
            token,
            key.key,
            algorithms=["ES256", "RS256"],
            issuer=settings.supabase_url.rstrip("/") + "/auth/v1",
            audience=settings.auth_audience,
            options={"require": ["exp", "iat", "sub", "iss", "aud"]},
        )
        subject = str(UUID(claims["sub"]))
        # Checks disabled/deleted users and obtains current, admin-managed metadata.
        user = auth_client().auth.get_user(token).user
        if not user or user.id != subject or user.is_anonymous:
            raise ValueError("Invalid subject")
        if (
            any(f.status == "verified" for f in (user.factors or []))
            and claims.get("aal") != "aal2"
        ):
            raise HTTPException(403, "Authenticator verification required")
        role = (user.app_metadata or {}).get("workspace_role", "owner")
        if role not in {"owner", "analyst", "reviewer", "viewer"}:
            raise ValueError("Invalid role")
        log.info("authentication.verified", extra={"subject": subject})
        return Identity(subject, role)
    except HTTPException:
        raise
    except Exception:
        log.info("authentication.rejected")
        raise HTTPException(
            401, "Invalid or expired session", headers={"WWW-Authenticate": "Bearer"}
        ) from None


def permission_for(method: str, path: str):
    if method in {"GET", "HEAD"}:
        return "read"
    if path.startswith("/api/risks/") and path.endswith("/status"):
        return "review"
    if path.startswith("/api/controls/") or path == "/api/demo/reset":
        return "manage"
    return "write"


PERMISSIONS = {
    "owner": {"read", "write", "review", "manage"},
    "analyst": {"read", "write", "review"},
    "reviewer": {"read", "review"},
    "viewer": {"read"},
}


def authorize(request: Request, identity: Identity = Depends(current_identity)):
    if permission_for(request.method, request.url.path) not in PERMISSIONS[identity.role]:
        log.info("authorization.denied", extra={"subject": identity.subject, "role": identity.role})
        raise HTTPException(403, "Your role does not permit this action")
    from app.rate_limit import allow_request

    is_ai = (
        request.url.path == "/api/chat"
        or request.url.path.endswith("/index")
        or request.url.path == "/api/policies/upload"
    )
    quota = settings.ai_requests_per_minute if is_ai else settings.api_requests_per_minute
    if not allow_request(identity.subject + (":ai" if is_ai else ":api"), quota):
        raise HTTPException(
            429, "Too many requests. Try again shortly.", headers={"Retry-After": "60"}
        )
    if is_ai and not allow_request("global:ai", settings.ai_global_requests_per_minute):
        raise HTTPException(429, "AI service is busy. Try again shortly.", headers={"Retry-After": "60"})
    return identity
