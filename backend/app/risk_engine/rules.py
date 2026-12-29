"""Pure deterministic rules: no database, HTTP, or LLM dependencies."""

from collections import Counter
from dataclasses import dataclass
from decimal import Decimal

from app.schemas.transactions import TransactionInput


@dataclass(frozen=True)
class RuleDefinition:
    id: str
    title: str
    weight: int
    policy: str
    action: str
    control_type: str
    risk: str


RULES = (
    RuleDefinition(
        "DUP",
        "Duplicate invoice",
        35,
        "Financial Controls Policy §2",
        "Compare invoice originals and payment records before releasing further payments.",
        "Detective",
        "The same invoice may be paid more than once.",
    ),
    RuleDefinition(
        "APR",
        "Missing approval",
        30,
        "Invoice Approval Policy §2",
        "Obtain documented management approval and verify the approver's authority.",
        "Preventive",
        "Purchases may lack authorized management oversight.",
    ),
    RuleDefinition(
        "VEN",
        "Unauthorized supplier",
        40,
        "Vendor Management Policy §2",
        "Verify supplier eligibility with procurement before further processing.",
        "Preventive",
        "Payments may be made to an ineligible supplier.",
    ),
    RuleDefinition(
        "DOC",
        "Missing documentation",
        15,
        "Procurement Policy §2",
        "Obtain and verify the invoice and supporting evidence.",
        "Preventive",
        "The business purpose of an expenditure may not be substantiated.",
    ),
    RuleDefinition(
        "VAL",
        "High-value review",
        10,
        "Financial Controls Policy §3",
        "Perform enhanced review of the purchase rationale, contract, and approval trail.",
        "Detective",
        "Material transactions warrant additional scrutiny; value alone is not misconduct.",
    ),
    RuleDefinition(
        "SOD",
        "Segregation of duties",
        30,
        "Segregation of Duties Policy §2",
        "Arrange independent approval by an authorized person other than the initiator.",
        "Preventive",
        "Self-approval weakens independent oversight.",
    ),
)


@dataclass(frozen=True)
class RuleConfig:
    approval_threshold: Decimal = Decimal("50000")
    enhanced_threshold: Decimal = Decimal("500000")
    currency: str = "INR"


@dataclass(frozen=True)
class TestResult:
    rule_id: str
    result: str
    reason: str
    evidence: dict


def normalize(value: str) -> str:
    """Ignore case and whitespace, but preserve meaningful punctuation."""
    return "".join(value.casefold().split())


def severity(score: int) -> str:
    return (
        "None"
        if score == 0
        else "Low"
        if score < 25
        else "Medium"
        if score < 50
        else "High"
        if score < 75
        else "Critical"
    )


def evaluate(tx: TransactionInput, duplicates: Counter, config: RuleConfig) -> list[TestResult]:
    tests: list[TestResult] = []

    def record(rule: str, failed: bool, reason: str, evidence: dict, evaluated: bool = True):
        tests.append(
            TestResult(
                rule,
                "Not evaluated"
                if not evaluated
                else "Exception identified"
                if failed
                else "Passed",
                reason,
                evidence,
            )
        )

    key = (normalize(tx.vendor_id), normalize(tx.invoice_number))
    record(
        "DUP",
        duplicates[key] > 1,
        "Exact normalized vendor and invoice match"
        if duplicates[key] > 1
        else "No matching vendor/invoice pair",
        {
            "match_type": "exact_normalized",
            "vendor_key": key[0],
            "invoice_key": key[1],
            "group_size": duplicates[key],
        },
    )
    in_scope = tx.currency == config.currency
    approval_missing = tx.approval_status != "approved" or not tx.approved_by
    record(
        "APR",
        tx.amount > config.approval_threshold and approval_missing,
        "Management approval required above threshold"
        if in_scope
        else "No threshold configured for this currency",
        {
            "amount": str(tx.amount),
            "currency": tx.currency,
            "threshold": str(config.approval_threshold),
            "threshold_currency": config.currency,
            "approval_status": tx.approval_status,
            "approved_by": tx.approved_by,
        },
        in_scope,
    )
    record(
        "VEN",
        tx.vendor_status != "active",
        f"Supplier status is {tx.vendor_status}",
        {"vendor_id": tx.vendor_id, "vendor_status": tx.vendor_status},
    )
    has_document = bool(
        tx.supporting_document
        and normalize(tx.supporting_document) not in {"no", "none", "false", "n/a", "missing"}
    )
    record(
        "DOC",
        not has_document,
        "Supporting document reference present"
        if has_document
        else "Supporting document reference missing",
        {"supporting_document": tx.supporting_document},
    )
    record(
        "VAL",
        tx.amount > config.enhanced_threshold,
        "Enhanced review threshold" if in_scope else "No threshold configured for this currency",
        {
            "amount": str(tx.amount),
            "currency": tx.currency,
            "threshold": str(config.enhanced_threshold),
            "threshold_currency": config.currency,
        },
        in_scope,
    )
    identities = bool(tx.initiated_by and tx.approved_by)
    same_person = identities and normalize(tx.initiated_by or "") == normalize(tx.approved_by or "")
    record(
        "SOD",
        same_person,
        "Initiator and approver must be different people"
        if identities
        else "Initiator or approver unavailable",
        {"initiated_by": tx.initiated_by, "approved_by": tx.approved_by},
        identities,
    )
    return tests


def analyze(
    transactions: list[TransactionInput], config: RuleConfig = RuleConfig()
) -> dict[str, list[TestResult]]:
    duplicates = Counter(
        (normalize(tx.vendor_id), normalize(tx.invoice_number)) for tx in transactions
    )
    return {tx.transaction_id: evaluate(tx, duplicates, config) for tx in transactions}


def score(tests: list[TestResult], weights: dict[str, int] | None = None) -> int:
    weights = weights or {rule.id: rule.weight for rule in RULES}
    return min(100, sum(weights[t.rule_id] for t in tests if t.result == "Exception identified"))
