import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config.settings import Settings, settings
from app.main import app
from app.request_limits import RequestLimits


def test_liveness_does_not_touch_rate_store(monkeypatch):
    from app import rate_limit

    monkeypatch.setattr(
        rate_limit, "allow_request", lambda *args: pytest.fail("liveness accessed database")
    )
    with TestClient(app) as client:
        assert client.get("/healthz").json() == {"status": "ok", "version": "0.3.0"}


@pytest.mark.parametrize("origin", ["*", "http://localhost:3000", "https://example.test/path"])
def test_production_rejects_unsafe_origins(origin):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, environment="production", cors_origins=[origin])


def test_production_can_disable_browser_access():
    assert Settings(_env_file=None, environment="production", cors_origins=[]).cors_origins == []


def test_limits_before_json_or_multipart_parser():
    with TestClient(app) as client:
        assert (
            client.post("/api/chat", content=b"x" * (settings.max_json_bytes + 1)).status_code
            == 413
        )
        assert (
            client.post(
                "/api/policies/upload",
                headers={"Content-Length": str(settings.max_request_bytes + 1)},
            ).status_code
            == 413
        )


def test_chunked_body_limit_without_content_length(monkeypatch):
    monkeypatch.setattr(settings, "max_json_bytes", 4)
    messages = iter(
        [
            {"type": "http.request", "body": b"123", "more_body": True},
            {"type": "http.request", "body": b"45", "more_body": False},
        ]
    )
    output = []

    async def receive():
        return next(messages)

    async def send(message):
        output.append(message)

    async def downstream(*args):
        pytest.fail("Oversized body reached the parser")

    asyncio.run(
        RequestLimits(downstream)(
            {"type": "http", "path": "/api/chat", "headers": []}, receive, send
        )
    )
    assert output[0]["status"] == 413
    assert "limit" in json.loads(output[1]["body"])["detail"]


def test_cors_applies_to_limits_and_preflight(monkeypatch):
    monkeypatch.setattr(settings, "api_requests_per_minute", 1)
    origin = settings.cors_origins[0]
    with TestClient(app) as client:
        for _ in range(2):
            assert (
                client.options(
                    "/api/chat", headers={"Origin": origin, "Access-Control-Request-Method": "POST"}
                ).status_code
                == 200
            )
        response = client.post(
            "/api/chat", content=b"x" * (settings.max_json_bytes + 1), headers={"Origin": origin}
        )
        assert response.headers["access-control-allow-origin"] == origin
        assert response.status_code == 413


def test_ai_global_quota(client, monkeypatch):
    monkeypatch.setattr(settings, "ai_global_requests_per_minute", 1)
    assert client.post("/api/chat", json={"question": "Approval policy?"}).status_code == 200
    response = client.post("/api/chat", json={"question": "Approval policy?"})
    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_public_demo_matches_synthetic_generator(db_factory):
    from pathlib import Path

    from sqlalchemy import select

    from app.models.entities import Transaction
    from app.services.analytics import summary

    public = json.loads(
        (Path(__file__).resolve().parents[2] / "frontend/lib/demo.json").read_text()
    )
    with db_factory() as db:
        assert public["summary"] == summary(db)
        for row in public["transactions"]:
            transaction = db.scalar(
                select(Transaction).where(Transaction.transaction_id == row["id"])
            )
            assert row["vendor"] == transaction.vendor_name
            assert row["amount"] == str(transaction.amount)


def test_ai_capacity_releases_slots_after_failure():
    from fastapi import HTTPException

    from app.api.ai_routes import ai_capacity

    first, second = ai_capacity(), ai_capacity()
    next(first)
    next(second)
    try:
        with pytest.raises(HTTPException) as error:
            next(ai_capacity())
        assert error.value.status_code == 429
    finally:
        first.close()
        second.close()
    available = ai_capacity()
    next(available)
    available.close()
