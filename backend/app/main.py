import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError
from starlette.concurrency import run_in_threadpool

from app.api.account import router as account_router
from app.api.ai_routes import router as ai_router
from app.api.routes import router
from app.config.settings import settings
from app.request_limits import RequestLimits

logger = logging.getLogger("risklens")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Legacy shared database is never mounted into authenticated workspaces.
    yield


app = FastAPI(
    title="RiskLens AI",
    version="0.3.0",
    description="Phase 3: deterministic risk review and policy-grounded AI. Configurable LangChain embeddings, FAISS retrieval and LangGraph explanations. Educational synthetic data only; no autonomous transaction approval.",
    lifespan=lifespan,
)
app.include_router(router)
app.include_router(ai_router)
app.include_router(account_router)


@app.exception_handler(OperationalError)
async def database_error(request: Request, error: OperationalError):
    if "locked" in str(error.orig).lower():
        return JSONResponse(
            status_code=503,
            headers={"Retry-After": "2"},
            content={"detail": "Another workspace update is in progress. Retry shortly."},
        )
    return await unexpected_error(request, error)


@app.exception_handler(Exception)
async def unexpected_error(request: Request, error: Exception):
    logger.error("Unhandled request error (%s)", type(error).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected error occurred. Check backend logs and retry."},
    )


@app.middleware("http")
async def security_headers(request: Request, call_next):
    from app.rate_limit import allow_request

    key = request.client.host if request.client else "unknown"
    is_ai = (
        request.url.path == "/api/chat"
        or request.url.path.endswith("/index")
        or request.url.path == "/api/policies/upload"
    )
    limit = settings.ai_requests_per_minute if is_ai else settings.api_requests_per_minute
    allowed = True
    if request.method != "OPTIONS" and request.url.path.startswith("/api/"):
        try:
            allowed = await run_in_threadpool(
                allow_request, key + (":ai" if is_ai else ":api"), limit
            )
        except Exception:
            return JSONResponse(
                status_code=503,
                content={"detail": "Request protection temporarily unavailable"},
                headers={"Retry-After": "5"},
            )
    if not allowed:
        return JSONResponse(
            status_code=429,
            content={"detail": "Too many requests. Try again shortly."},
            headers={"Retry-After": "60"},
        )
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, private"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/healthz", response_model=dict[str, str], tags=["Operations"])
async def liveness():
    """Process liveness only: no authentication, database or AI provider calls."""
    return {"status": "ok", "version": app.version}


app.add_middleware(RequestLimits)
# Outside request limits/rate limiting so browsers can read rejection responses.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["Retry-After", "Content-Disposition"],
    max_age=600,
)
