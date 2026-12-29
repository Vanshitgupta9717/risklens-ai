from io import BytesIO

from pypdf import PdfReader
from sqlalchemy import delete, func, select

from app.models.entities import AuditEvent, RiskFinding, Transaction


def read_report(response):
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert "no-store" in response.headers["cache-control"]
    assert response.content.startswith(b"%PDF-")
    reader = PdfReader(BytesIO(response.content))
    assert reader.metadata.title == "RiskLens AI - Transaction screening assessment"
    assert all(f"Page {i + 1}" in page.extract_text() for i, page in enumerate(reader.pages))
    return reader, "\n".join(page.extract_text() for page in reader.pages)


def test_summary_export_reconciles_and_does_not_mutate(client, db_factory):
    with db_factory() as db:
        events = db.scalar(select(func.count()).select_from(AuditEvent))
    reader, content = read_report(client.get("/api/reports/assessment.pdf"))
    assert len(reader.pages) >= 2
    assert "Executive summary" in content
    assert "250" in content and "1468" in content
    assert "INR 498,000.00" in content
    assert "Controls & human review" in content
    assert "No monetary threshold" in content
    assert "Finding evidence & review notes" not in content
    with db_factory() as db:
        assert db.scalar(select(func.count()).select_from(AuditEvent)) == events
    assert client.get("/api/reports/assessment.pdf?scope=invalid").status_code == 422


def test_detailed_export_all_active_findings_and_safe_long_notes(client):
    findings = client.get("/api/risks?limit=1000").json()["items"]
    finding = findings[0]
    note = "<b>Literal evidence & review</b> " + "Review details. " * 200 + "END-OF-NOTE"
    assert (
        client.patch(
            f"/api/risks/{finding['finding_id']}/status",
            json={
                "assigned_reviewer": "José <reviewer>",
                "note": note,
                "likelihood": 3,
                "impact": 4,
                "review_status": "Under Review",
            },
        ).status_code
        == 200
    )
    reader, content = read_report(client.get("/api/reports/assessment.pdf?scope=detailed"))
    assert len(reader.pages) > 3
    assert "Detailed assessment" in content
    assert "José <reviewer>" in content
    assert "<b>Literal evidence & review</b>" in content
    assert "END-OF-NOTE" in content
    assert "Likelihood: 3 | Impact: 4" in content
    for finding in findings:
        assert finding["finding_id"] in content
        assert finding["transaction_id"] in content


def test_empty_report_uses_not_evaluated_and_inactive_findings_are_excluded(client, db_factory):
    with db_factory() as db:
        db.execute(delete(Transaction))
        db.commit()
    _, content = read_report(client.get("/api/reports/assessment.pdf?scope=detailed"))
    assert "Not evaluated" in content
    assert "No active findings in this dataset." in content
    assert "100.0%" not in content


def test_inactive_findings_excluded_and_foreign_currencies_separate(client, db_factory):
    with db_factory() as db:
        finding = db.scalar(select(RiskFinding))
        finding.active = False
        finding_id = finding.finding_id
        tx = db.get(Transaction, "TXN-250")
        tx.currency = "USD"
        tx.amount_minor = 123456
        db.commit()
    _, content = read_report(client.get("/api/reports/assessment.pdf?scope=detailed"))
    assert finding_id not in content
    assert "USD 1,234.56" in content
    assert "INR" in content
