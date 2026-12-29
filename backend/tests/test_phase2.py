import csv
import io
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Barrier

import pytest
from sqlalchemy import delete, func, inspect, select, text
from sqlalchemy.exc import IntegrityError

from app.database.migrations import migrate_schema
from app.database.session import make_engine
from app.models.entities import AuditEvent, ControlTest, RiskFinding, Transaction
from app.services.analysis import insert_transactions, run_analysis
from app.services.analytics import charts, summary
from app.services.imports import CSVValidationError, parse_csv
from tests.test_imports import csv_bytes
from tests.test_rules import transaction


def test_empty_dataset_has_no_invented_rates(db_factory):
    with db_factory() as db:
        db.execute(delete(Transaction))
        db.commit()
        run_analysis(db)
        result = summary(db)
        assert result["total_transactions"] == 0
        assert result["control_pass_rate"] is None
        assert (
            result["total_value"] == result["flagged_value"] == result["duplicate_exposure"] == {}
        )
        assert result["active_findings"] == result["unresolved_findings"] == 0
        chart = charts(db)
        assert chart["trends"] == chart["departments"] == chart["categories"] == []
        assert all(item["value"] == 0 for item in chart["severity"])
        assert len(chart["heatmap"]) == 25
        assert sum(item["count"] for item in chart["heatmap"]) == 0


def test_precise_currency_totals_and_duplicate_excess(db_factory):
    rows = [
        transaction(transaction_id=f"T-{i}", amount=amount, currency=currency)
        for i, (amount, currency) in enumerate(
            [("10.01", "INR"), ("20.02", "INR"), ("30.03", "INR"), ("0.10", "USD"), ("0.20", "USD")]
        )
    ]
    with db_factory() as db:
        db.execute(delete(Transaction))
        insert_transactions(db, rows)
        run_analysis(db)
        result = summary(db)
        assert result["total_value"] == {"INR": "60.06", "USD": "0.30"}
        assert result["flagged_value"] == result["total_value"]
        assert result["duplicate_exposure"] == {"INR": "30.03", "USD": "0.10"}
        assert result["not_evaluated"] == 4
        assert result["control_tests"] == 26
        assert result["control_pass_rate"] == 80.8
        assert all(row["total_value"] == row["flagged_value"] for row in charts(db)["departments"])


def test_monthly_gaps_and_distinct_transaction_vs_finding_counts(db_factory):
    with db_factory() as db:
        db.execute(delete(Transaction))
        rows = [
            transaction(
                invoice_date="2025-12-01",
                payment_date=None,
                vendor_status="blocked",
                supporting_document=None,
            ),
            transaction(
                transaction_id="TEST-2",
                invoice_number="UNIQUE",
                invoice_date="2026-02-01",
                payment_date=None,
            ),
        ]
        insert_transactions(db, rows)
        run_analysis(db)
        assert charts(db)["trends"] == [
            {"month": "2025-12", "transactions": 1, "exceptions": 1, "findings": 2},
            {"month": "2026-01", "transactions": 0, "exceptions": 0, "findings": 0},
            {"month": "2026-02", "transactions": 1, "exceptions": 0, "findings": 0},
        ]


def test_dashboard_reconciles_to_stored_data(client):
    txs = client.get("/api/transactions?page_size=250").json()["items"]
    result = client.get("/api/dashboard/summary").json()
    chart = client.get("/api/dashboard/charts").json()
    assert Decimal(result["total_value"]["INR"]) == sum(Decimal(tx["amount"]) for tx in txs)
    assert Decimal(result["flagged_value"]["INR"]) == sum(
        Decimal(tx["amount"]) for tx in txs if tx["risk_score"] > 0
    )
    assert sum(item["value"] for item in chart["severity"]) == result["total_transactions"]
    assert sum(item["transactions"] for item in chart["trends"]) == result["total_transactions"]
    assert sum(item["findings"] for item in chart["trends"]) == result["active_findings"]
    assert sum(item["exceptions"] for item in chart["trends"]) == result["flagged_transactions"]
    assert sum(item["value"] for item in chart["categories"]) == result["active_findings"]
    assert sum(Decimal(item["total_value"]) for item in chart["departments"]) == Decimal(
        result["total_value"]["INR"]
    )


def test_partial_reviews_human_heatmap_and_notes(client, db_factory):
    finding = client.get("/api/risks?limit=1").json()["items"][0]
    url = f"/api/risks/{finding['finding_id']}/status"
    assert (
        client.patch(
            url, json={"assigned_reviewer": "Demo analyst", "likelihood": 3, "impact": 4}
        ).status_code
        == 200
    )
    review = client.patch(url, json={"note": "Reviewed original synthetic evidence."}).json()
    assert review["assigned_reviewer"] == "Demo analyst"
    assert review["review_status"] == "Open"
    assert review["likelihood"] == 3 and review["impact"] == 4
    assert review["notes"][0]["author"] == "11111111-1111-4111-8111-111111111111"
    assert review["notes"][0]["created_at"].endswith("Z")
    assert review["updated_at"].endswith("Z")
    chart = client.get("/api/dashboard/charts").json()
    assert chart["unassessed_findings"] == 89
    assert (
        next(c for c in chart["heatmap"] if c["likelihood"] == 3 and c["impact"] == 4)["count"] == 1
    )
    # Reanalysis never overwrites a reviewer's assessment.
    client.post("/api/risks/analyze")
    assert client.get(url.removesuffix("/status")).json()["likelihood"] == 3
    client.patch(url, json={"review_status": "False Positive"})
    result = client.get("/api/dashboard/summary").json()
    assert result["unresolved_findings"] == 89
    assert result["review_status_counts"]["False Positive"] == 1
    assert result["active_findings"] == 90  # Still observed by the deterministic rule.
    assert client.get("/api/risks?unresolved=true").json()["total"] == 89
    assert client.get("/api/risks?assigned_reviewer=Demo%20analyst").json()["total"] == 1
    client.patch(url, json={"impact": None, "assigned_reviewer": None})
    assert client.get("/api/dashboard/charts").json()["unassessed_findings"] == 90
    with db_factory() as db:
        events = list(db.scalars(select(AuditEvent).where(AuditEvent.action == "finding.reviewed")))
        assert events[-1].details["after"] == {"impact": None, "assigned_reviewer": None}


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"note": " "},
        {"likelihood": 0},
        {"impact": 6},
        {"impact": True},
        {"impact": 2.5},
        {"review_status": None},
        {"review_status": "Fraud"},
        {"assigned_reviewer": " "},
        {"unknown": "x"},
        {"note": "x" * 4001},
    ],
)
def test_invalid_reviews_rejected(client, payload):
    finding = client.get("/api/risks?limit=1").json()["items"][0]
    assert (
        client.patch(f"/api/risks/{finding['finding_id']}/status", json=payload).status_code == 422
    )


def test_risk_filters_and_pagination(client):
    response = client.get("/api/risks?rule_id=DUP&severity=Medium&transaction_id=TXN-001").json()
    assert response["total"] == 1
    assert client.get("/api/risks?q=duplicate").json()["total"] == 12
    assert client.get("/api/risks?q=%25").json()["total"] == 0
    first = client.get("/api/risks?limit=7&offset=0").json()
    second = client.get("/api/risks?limit=7&offset=7").json()
    assert first["total"] == second["total"] == 90
    assert {r["finding_id"] for r in first["items"]}.isdisjoint(
        r["finding_id"] for r in second["items"]
    )
    assert client.get("/api/risks?rule_id=invalid").status_code == 422
    assert client.get("/api/transactions?approval_status=invalid").status_code == 422
    assert client.get("/api/transactions?currency=USD").json()["total"] == 0


def test_analysis_is_idempotent(client, db_factory):
    before = client.get("/api/risks?limit=1000").json()
    for _ in range(2):
        assert client.post("/api/risks/analyze").json() == {
            "transactions": 250,
            "active_findings": 90,
        }
    after = client.get("/api/risks?limit=1000").json()
    assert {f["finding_id"] for f in before["items"]} == {f["finding_id"] for f in after["items"]}
    with db_factory() as db:
        assert db.scalar(select(func.count()).select_from(ControlTest)) == 1500
        assert db.scalar(select(func.count()).select_from(RiskFinding)) == 90


def test_upload_duplicate_against_existing_invoice_reanalyzes_both(client):
    tx = transaction(vendor_id="v-001", invoice_number="inv-dup-00").model_dump(mode="json")
    assert (
        client.post(
            "/api/transactions/upload",
            files={"file": ("synthetic.csv", csv_bytes([tx]), "text/csv")},
        ).status_code
        == 201
    )
    detail = client.get("/api/transactions/TXN-001").json()
    finding = next(f for f in detail["findings"] if f["rule_id"] == "DUP")
    assert finding["evidence"]["group_size"] == 3
    assert client.get("/api/transactions/TEST-1").json()["transaction"]["risk_score"] == 35


def test_concurrent_duplicate_imports_have_one_winner(client):
    content = csv_bytes([transaction().model_dump(mode="json")])
    barrier = Barrier(2)

    def upload():
        barrier.wait()
        return client.post(
            "/api/transactions/upload", files={"file": ("synthetic.csv", content, "text/csv")}
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: upload(), range(2)))
    assert sorted(results) == [201, 422]
    assert client.get("/api/dashboard/summary").json()["total_transactions"] == 251


def test_failed_analysis_rolls_back_import(client, monkeypatch):
    import app.api.routes as routes

    def fail(_):
        raise RuntimeError("Injected analysis failure")

    monkeypatch.setattr(routes, "run_analysis", fail)
    response = client.post(
        "/api/transactions/upload",
        files={
            "file": (
                "synthetic.csv",
                csv_bytes([transaction().model_dump(mode="json")]),
                "text/csv",
            )
        },
    )
    assert response.status_code == 500
    assert "Injected" not in response.text
    assert client.get("/api/transactions/TEST-1").status_code == 404
    assert client.get("/api/dashboard/summary").json()["total_transactions"] == 250


def test_csv_bom_optional_column_and_quoted_fields():
    row = transaction(vendor_name='Fictional, "Supplier"').model_dump(mode="json")
    row.pop("initiated_by")
    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=list(row))
    writer.writeheader()
    writer.writerow(row)
    parsed = parse_csv(b"\xef\xbb\xbf" + stream.getvalue().encode())
    assert parsed[0].vendor_name == 'Fictional, "Supplier"'
    assert parsed[0].initiated_by is None


def test_csv_structural_errors():
    valid = csv_bytes([transaction().model_dump(mode="json")])
    header = valid.splitlines()[0]
    for bad in [
        header + b",amount\n",
        header + b",unexpected\n",
        valid + b'"unterminated',
        valid + b"\x00",
        header + b"\nwrong,column,count\n",
    ]:
        with pytest.raises(CSVValidationError):
            parse_csv(bad)


def test_csv_row_limit():
    rows = [transaction(transaction_id=f"R-{i}").model_dump(mode="json") for i in range(10001)]
    with pytest.raises(CSVValidationError) as error:
        parse_csv(csv_bytes(rows))
    assert error.value.errors[0]["row"] == 10002


def test_additive_migration_preserves_existing_records(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'legacy.db'}")
    with engine.begin() as connection:
        connection.execute(
            text("CREATE TABLE risk_findings (finding_id TEXT PRIMARY KEY, review_status TEXT)")
        )
        connection.execute(text("INSERT INTO risk_findings VALUES ('R-1', 'Under Review')"))
    migrate_schema(engine)
    migrate_schema(engine)
    assert {c["name"] for c in inspect(engine).get_columns("risk_findings")} >= {
        "likelihood",
        "impact",
    }
    with engine.connect() as connection:
        assert connection.execute(
            text("SELECT review_status, likelihood, impact FROM risk_findings")
        ).one() == ("Under Review", None, None)
        with pytest.raises(IntegrityError):
            connection.execute(text("UPDATE risk_findings SET likelihood=6"))
    engine.dispose()


def test_openapi_contracts(client):
    schema = client.get("/openapi.json").json()
    assert schema["info"]["version"] == "0.3.0"
    for path, method, code, model in [
        ("/api/transactions/upload", "post", "201", "UploadOut"),
        ("/api/risks/analyze", "post", "200", "AnalysisOut"),
        ("/api/dashboard/charts", "get", "200", "ChartsOut"),
    ]:
        assert schema["paths"][path][method]["responses"][code]["content"]["application/json"][
            "schema"
        ]["$ref"].endswith(model)
