from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.config.settings import settings
from app.database.session import get_db
from app.main import app
from app.security import Identity, current_identity

A = "11111111-1111-4111-8111-111111111111"
B = "22222222-2222-4222-8222-222222222222"


@pytest.mark.parametrize(
    "path",
    [
        "/api/transactions",
        "/api/risks",
        "/api/controls",
        "/api/policies",
        "/api/reports/export",
        "/api/chat/history?conversation_id=" + A,
        "/api/ai/status",
        "/api/health",
    ],
)
def test_missing_authentication(client, path):
    app.dependency_overrides.pop(current_identity)
    assert client.get(path).status_code == 401


def test_real_token_validation(monkeypatch):
    import app.security as security

    private = ec.generate_private_key(ec.SECP256R1())
    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(
        security,
        "signing_keys",
        lambda: SimpleNamespace(
            get_signing_key_from_jwt=lambda token: SimpleNamespace(key=private.public_key())
        ),
    )
    monkeypatch.setattr(
        security,
        "auth_client",
        lambda: SimpleNamespace(
            auth=SimpleNamespace(
                get_user=lambda token: SimpleNamespace(
                    user=SimpleNamespace(id=A, is_anonymous=False, app_metadata={}, factors=[])
                )
            )
        ),
    )
    now = datetime.now(UTC)
    claims = dict(
        sub=A,
        iss="https://example.supabase.co/auth/v1",
        aud="authenticated",
        iat=now,
        exp=now + timedelta(minutes=5),
    )
    with TestClient(app) as client:
        token = jwt.encode(claims, private, algorithm="ES256")
        assert (
            client.get("/api/health", headers={"Authorization": "Bearer " + token}).status_code
            == 200
        )
        for mutation in [
            {"exp": now - timedelta(seconds=1)},
            {"iss": "https://attacker.example/auth/v1"},
            {"aud": "anon"},
            {"sub": B},
            {"sub": "../../escape"},
        ]:
            bad = jwt.encode({**claims, **mutation}, private, algorithm="ES256")
            assert (
                client.get("/api/health", headers={"Authorization": "Bearer " + bad}).status_code
                == 401
            )
        other = ec.generate_private_key(ec.SECP256R1())
        forged = jwt.encode(claims, other, algorithm="ES256")
        assert (
            client.get("/api/health", headers={"Authorization": "Bearer " + forged}).status_code
            == 401
        )
        assert (
            client.get("/api/health", headers={"Authorization": "Bearer nonsense"}).status_code
            == 401
        )


@pytest.mark.parametrize(
    "role,path,method,expected",
    [
        ("viewer", "/api/transactions", "get", 200),
        ("viewer", "/api/demo/reset", "post", 403),
        ("reviewer", "/api/risks/no-such-id/status", "patch", 404),
        ("reviewer", "/api/risks/analyze", "post", 403),
        ("analyst", "/api/demo/reset", "post", 403),
        ("analyst", "/api/risks/analyze", "post", 200),
        ("owner", "/api/demo/reset", "post", 200),
    ],
)
def test_backend_permissions(client, role, path, method, expected):
    app.dependency_overrides[current_identity] = lambda: Identity(A, role)
    kwargs = {"json": {"review_status": "Open"}} if method == "patch" else {}
    assert getattr(client, method)(path, **kwargs).status_code == expected


def test_workspace_isolation_all_data_and_exports(client):
    app.dependency_overrides.pop(get_db)
    app.dependency_overrides[current_identity] = lambda: Identity(A)
    assert client.get("/api/transactions").json()["total"] == 0
    assert client.post("/api/demo/reset").status_code == 200
    upload = client.post(
        "/api/policies/upload",
        files={"file": ("secret.txt", b"Alpha private policy evidence.", "text/plain")},
    )
    assert upload.status_code == 201, upload.text
    document_id = upload.json()["document_id"]
    conversation = str(uuid4())
    assert (
        client.post(
            "/api/chat", json={"question": "What policies apply?", "conversation_id": conversation}
        ).status_code
        == 200
    )
    finding = client.get("/api/risks").json()["items"][0]["finding_id"]
    app.dependency_overrides[current_identity] = lambda: Identity(B)
    assert client.get("/api/transactions").json()["total"] == 0
    assert client.get("/api/transactions/TXN-001").status_code == 404
    assert client.get(f"/api/risks/{finding}").status_code == 404
    assert client.patch(
        f"/api/risks/{finding}/status", json={"review_status": "Closed"}
    ).status_code in {404, 422}
    assert client.get(f"/api/policies/{document_id}").status_code == 404
    assert client.delete(f"/api/policies/{document_id}").status_code == 404
    assert client.post(f"/api/policies/{document_id}/index").status_code == 404
    assert client.get(f"/api/chat/history?conversation_id={conversation}").json() == []
    assert "TXN-001" not in client.get("/api/reports/export?kind=transactions").text
    assert client.get("/api/dashboard/summary").json()["total_transactions"] == 0
    assert client.post("/api/demo/reset").status_code == 200
    assert client.delete(f"/api/policies/{document_id}").status_code == 404
    app.dependency_overrides[current_identity] = lambda: Identity(A)
    assert client.get(f"/api/policies/{document_id}").status_code == 200
    assert len(client.get(f"/api/chat/history?conversation_id={conversation}").json()) == 1
    assert client.get("/api/transactions").json()["total"] == 250


def test_rate_limit_is_persistent_and_bounded(monkeypatch, client):
    monkeypatch.setattr(settings, "api_requests_per_minute", 2)
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/health").status_code == 200
    response = client.get("/api/health")
    assert response.status_code == 429
    assert response.headers["retry-after"] == "60"


def test_guest_cannot_reset_or_upload(client):
    app.dependency_overrides.pop(current_identity)
    assert client.post("/api/demo/reset").status_code == 401
    assert client.post("/api/chat", json={"question": "Hello"}).status_code == 401
    assert (
        client.post("/api/policies/upload", files={"file": ("x.txt", b"hello")}).status_code == 401
    )


def test_cache_and_cors(client):
    response = client.get("/api/transactions", headers={"Origin": "https://attacker.example"})
    assert response.headers["cache-control"] == "no-store, private"
    assert "access-control-allow-origin" not in response.headers


def test_deletion_is_scoped_and_requires_confirmation(client, monkeypatch):
    from app.api import account

    deleted = []
    monkeypatch.setattr(
        account,
        "auth_client",
        lambda admin=False: SimpleNamespace(
            auth=SimpleNamespace(
                admin=SimpleNamespace(delete_user=lambda subject: deleted.append(subject))
            )
        ),
    )
    app.dependency_overrides.pop(get_db)
    for subject in [A, B]:
        app.dependency_overrides[current_identity] = lambda subject=subject: Identity(subject)
        assert client.post("/api/demo/reset").status_code == 200
    app.dependency_overrides[current_identity] = lambda: Identity(A)
    assert client.request("DELETE", "/api/account", json={"confirmation": "no"}).status_code == 422
    assert deleted == []
    assert (
        client.request("DELETE", "/api/account", json={"confirmation": "DELETE"}).status_code == 204
    )
    assert deleted == [A]
    app.dependency_overrides[current_identity] = lambda: Identity(B)
    assert client.get("/api/transactions").json()["total"] == 250


def test_deletion_provider_failure_rolls_back_workspace(client, monkeypatch):
    from app.api import account

    def fail(_):
        raise RuntimeError("simulated provider failure")

    monkeypatch.setattr(
        account,
        "auth_client",
        lambda admin=False: SimpleNamespace(
            auth=SimpleNamespace(admin=SimpleNamespace(delete_user=fail))
        ),
    )
    assert (
        client.request("DELETE", "/api/account", json={"confirmation": "DELETE"}).status_code == 503
    )
    assert client.get("/api/transactions").json()["total"] == 250


def test_frontend_role_and_workspace_parameters_cannot_elevate_access(client):
    app.dependency_overrides[current_identity] = lambda: Identity(A, "viewer")
    assert (
        client.post(
            "/api/demo/reset", json={"role": "owner", "user_id": B, "workspace_id": B}
        ).status_code
        == 403
    )
