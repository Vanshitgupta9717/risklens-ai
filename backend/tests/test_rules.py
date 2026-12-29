import json
from decimal import Decimal
from pathlib import Path

import pytest

from app.risk_engine.rules import RuleConfig, analyze, score, severity
from app.schemas.transactions import TransactionInput
from app.services.demo import generate_demo


def transaction(**overrides):
    data = dict(
        transaction_id="TEST-1",
        invoice_number="INV-1",
        vendor_id="V-1",
        vendor_name="Fictional Supplier",
        department="Finance",
        amount="10000",
        currency="INR",
        invoice_date="2026-11-01",
        payment_date="2026-11-02",
        approval_status="approved",
        approved_by="manager",
        vendor_status="active",
        supporting_document="invoice.pdf",
        initiated_by="analyst",
    )
    return TransactionInput(**(data | overrides))


def check(rule_id, **overrides):
    tx = transaction(**overrides)
    return next(t for t in analyze([tx])[tx.transaction_id] if t.rule_id == rule_id)


def test_duplicate_normalization_and_punctuation():
    rows = [
        transaction(),
        transaction(transaction_id="TEST-2", vendor_id=" v -1 ", invoice_number=" inv-1 "),
        transaction(transaction_id="TEST-3", invoice_number="INV1"),
    ]
    results = analyze(rows)
    assert results["TEST-1"][0].result == "Exception identified"
    assert results["TEST-2"][0].evidence["match_type"] == "exact_normalized"
    assert results["TEST-3"][0].result == "Passed"


@pytest.mark.parametrize(
    "amount,status,approver,expected",
    [
        ("50000", "pending", None, "Passed"),
        ("50000.01", "pending", None, "Exception identified"),
        ("50001", "approved", "manager", "Passed"),
        ("50001", "approved", None, "Exception identified"),
        ("50001", "rejected", "manager", "Exception identified"),
    ],
)
def test_approval_boundary(amount, status, approver, expected):
    assert (
        check("APR", amount=amount, approval_status=status, approved_by=approver).result == expected
    )


@pytest.mark.parametrize("status", ["inactive", "blocked", "unapproved"])
def test_unauthorized_supplier(status):
    assert check("VEN", vendor_status=status).result == "Exception identified"


@pytest.mark.parametrize("document", [None, "", "missing", "No", " N/A ", "false"])
def test_missing_document(document):
    assert check("DOC", supporting_document=document).result == "Exception identified"


@pytest.mark.parametrize(
    "amount,expected", [("500000", "Passed"), ("500000.01", "Exception identified")]
)
def test_high_value_boundary(amount, expected):
    assert check("VAL", amount=amount).result == expected


def test_duties_and_missing_identity():
    assert check("SOD", initiated_by=" Manager ").result == "Exception identified"
    assert check("SOD", initiated_by=None).result == "Not evaluated"
    assert check("SOD", approved_by=None).result == "Not evaluated"
    assert check("SOD").result == "Passed"


def test_foreign_currency_thresholds_not_evaluated():
    assert (
        check("APR", amount="900000", currency="USD", approval_status="pending").result
        == "Not evaluated"
    )
    assert check("VAL", amount="900000", currency="EUR").result == "Not evaluated"


@pytest.mark.parametrize(
    "value,level",
    [
        (0, "None"),
        (1, "Low"),
        (24, "Low"),
        (25, "Medium"),
        (49, "Medium"),
        (50, "High"),
        (74, "High"),
        (75, "Critical"),
        (100, "Critical"),
    ],
)
def test_score_bands(value, level):
    assert severity(value) == level


def test_score_capped_and_threshold_config():
    tx = transaction(
        amount="800000",
        approval_status="pending",
        vendor_status="blocked",
        supporting_document=None,
        initiated_by="manager",
    )
    assert score(analyze([tx])[tx.transaction_id]) == 100
    tx = transaction(amount="100", approval_status="pending")
    results = analyze([tx], RuleConfig(Decimal("50"), Decimal("90")))
    assert score(results[tx.transaction_id]) == 40


def test_all_demo_rows_match_independent_ground_truth():
    rows, expected = generate_demo()
    fixture = json.loads((Path(__file__).parents[2] / "sample_data/ground_truth.json").read_text())
    assert expected == fixture
    assert len(rows) == 250
    assert generate_demo() == (rows, expected)
    results = analyze(rows)
    for tx in rows:
        assert (
            sorted(
                t.rule_id for t in results[tx.transaction_id] if t.result == "Exception identified"
            )
            == fixture["expected_rules"][tx.transaction_id]
        )
        assert sorted(
            t.rule_id for t in results[tx.transaction_id] if t.result == "Not evaluated"
        ) == fixture["not_evaluated"].get(tx.transaction_id, [])
