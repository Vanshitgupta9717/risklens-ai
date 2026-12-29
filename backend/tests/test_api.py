from tests.test_imports import csv_bytes
from tests.test_rules import transaction


def test_health_and_seeded_metrics(client):
    assert client.get("/api/health").json()["ai_available"] is False
    summary = client.get("/api/dashboard/summary").json()
    assert summary["total_transactions"] == 250
    assert summary["flagged_transactions"] == 82
    assert summary["high_risk_transactions"] == 4
    assert summary["active_findings"] == 90
    assert summary["not_evaluated"] == 32
    assert summary["control_tests"] == 1468
    assert summary["duplicate_exposure"] == {"INR": "498000.00"}
    assert len(client.get("/api/dashboard/charts").json()["trends"]) == 5


def test_transaction_filters_pagination_and_detail(client):
    response = client.get("/api/transactions?severity=Critical&page_size=1").json()
    assert response["total"] == 2
    assert len(response["items"]) == 1
    detail = client.get("/api/transactions/TXN-001").json()
    assert detail["transaction"]["risk_score"] == 100
    assert len(detail["findings"]) == 4
    assert len(detail["tests"]) == 6
    assert client.get("/api/transactions/UNKNOWN").status_code == 404
    assert client.get("/api/transactions?page=0").status_code == 422
    assert client.get("/api/transactions?sort=invalid").status_code == 422
    assert client.get("/api/transactions?q=%25").json()["total"] == 0


def test_review_survives_analysis_and_inactivation(client):
    finding = next(
        f
        for f in client.get("/api/transactions/TXN-013").json()["findings"]
        if f["rule_id"] == "APR"
    )
    path = f"/api/risks/{finding['finding_id']}"
    response = client.patch(
        path + "/status",
        json={
            "review_status": "Under Review",
            "assigned_reviewer": "Demo analyst",
            "note": "Requested approval evidence.",
        },
    )
    assert response.status_code == 200
    client.post("/api/risks/analyze")
    response = client.get(path).json()
    assert response["review_status"] == "Under Review"
    assert response["notes"][0]["text"] == "Requested approval evidence."
    assert client.patch("/api/controls/APR", json={"threshold": 100000}).status_code == 200
    assert client.get(path).json()["active"] is False
    client.patch("/api/controls/APR", json={"threshold": 50000})
    assert client.get(path).json()["review_status"] == "Under Review"
    assert client.patch(path + "/status", json={"review_status": "Approved"}).status_code == 422


def test_import_atomicity_and_cross_currency(client):
    valid = transaction().model_dump(mode="json")
    invalid = valid | {"transaction_id": "TEST-2", "amount": "no"}
    response = client.post(
        "/api/transactions/upload",
        files={"file": ("test.csv", csv_bytes([valid, invalid]), "text/csv")},
    )
    assert response.status_code == 422
    assert client.get("/api/transactions/TEST-1").status_code == 404
    valid["currency"] = "USD"
    response = client.post(
        "/api/transactions/upload", files={"file": ("test.csv", csv_bytes([valid]), "text/csv")}
    )
    assert response.status_code == 201
    assert client.get("/api/dashboard/summary").json()["total_value"]["USD"] == "10000.00"
    assert (
        client.post(
            "/api/transactions/upload", files={"file": ("test.csv", csv_bytes([valid]), "text/csv")}
        ).status_code
        == 422
    )
    assert (
        client.post("/api/transactions/upload", files={"file": ("test.exe", b"hi")}).status_code
        == 415
    )
    assert (
        client.post(
            "/api/transactions/upload", files={"file": ("test.csv", b"x" * (5 * 1024 * 1024 + 1))}
        ).status_code
        == 413
    )


def test_controls_policies_exports_and_reset(client):
    assert len(client.get("/api/controls").json()) == 6
    assert len(client.get("/api/policies").json()) == 5
    assert client.get("/api/policies/procurement").json()["indexing_status"] == "Indexed"
    assert client.patch("/api/controls/APR", json={"threshold": 500000}).status_code == 422
    assert client.patch("/api/controls/DUP", json={"threshold": 10}).status_code == 422
    assert client.patch("/api/controls/VAL", json={"threshold": 0}).status_code == 422
    assert client.get("/api/reports/export").headers["content-type"].startswith("text/csv")
    assert len(client.get("/api/sample.csv").text.splitlines()) == 251
    client.patch("/api/controls/APR", json={"threshold": 100000})
    assert client.post("/api/demo/reset").status_code == 200
    assert client.get("/api/dashboard/summary").json()["flagged_transactions"] == 82


def test_csv_formula_escaping(client):
    row = transaction(vendor_name='=HYPERLINK("malicious")').model_dump(mode="json")
    client.post(
        "/api/transactions/upload", files={"file": ("test.csv", csv_bytes([row]), "text/csv")}
    )
    assert "'=HYPERLINK" in client.get("/api/reports/export?kind=transactions").text
