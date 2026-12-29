from decimal import Decimal
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.entities import AuditEvent, ControlTest, InternalControl, RiskFinding, Transaction
from app.risk_engine.rules import RULES, RuleConfig, analyze, normalize, score, severity
from app.schemas.transactions import TransactionInput


def insert_transactions(db: Session, rows: list[TransactionInput]) -> None:
    for tx in rows:
        values = tx.model_dump(exclude={"amount"})
        db.add(
            Transaction(
                **values,
                amount_minor=int(tx.amount * 100),
                vendor_key=normalize(tx.vendor_id),
                invoice_key=normalize(tx.invoice_number),
            )
        )
    db.flush()


def seed_controls(db: Session) -> None:
    for rule in RULES:
        if not db.get(InternalControl, rule.id):
            threshold = 5000000 if rule.id == "APR" else 50000000 if rule.id == "VAL" else None
            db.add(
                InternalControl(
                    control_id=rule.id,
                    title=rule.title,
                    business_process="Procure to pay",
                    risk_description=rule.risk,
                    objective=rule.action,
                    description=rule.title,
                    control_type=rule.control_type,
                    testing_procedure=f"Evaluate {rule.title.lower()} against transaction evidence; see documented rule specification.",
                    weight=rule.weight,
                    threshold_minor=threshold,
                    currency="INR" if threshold else None,
                    policy_reference=rule.policy,
                    recommended_action=rule.action,
                )
            )
    db.flush()


def run_analysis(db: Session) -> dict:
    controls = {c.control_id: c for c in db.scalars(select(InternalControl))}
    config = RuleConfig(
        Decimal(controls["APR"].threshold_minor) / 100,
        Decimal(controls["VAL"].threshold_minor) / 100,
    )
    transactions = list(db.scalars(select(Transaction)))
    inputs = [
        TransactionInput.model_validate(
            {field: getattr(tx, field) for field in TransactionInput.model_fields}
        )
        for tx in transactions
    ]
    results = analyze(inputs, config)
    existing = {
        (finding.transaction_id, finding.rule_id): finding
        for finding in db.scalars(select(RiskFinding))
    }
    for finding in existing.values():
        finding.active = False
    db.execute(delete(ControlTest))
    exceptions = 0
    for tx in transactions:
        tx.risk_score = score(
            results[tx.transaction_id], {key: control.weight for key, control in controls.items()}
        )
        tx.severity = severity(tx.risk_score)
        for test in results[tx.transaction_id]:
            db.add(
                ControlTest(
                    transaction_id=tx.transaction_id,
                    control_id=test.rule_id,
                    result=test.result,
                    reason=test.reason,
                )
            )
            if test.result != "Exception identified":
                continue
            exceptions += 1
            control = controls[test.rule_id]
            finding = existing.get((tx.transaction_id, test.rule_id))
            if not finding:
                finding = RiskFinding(
                    finding_id="RSK-"
                    + uuid5(NAMESPACE_URL, tx.transaction_id + ":" + test.rule_id).hex[:12].upper(),
                    transaction_id=tx.transaction_id,
                    rule_id=test.rule_id,
                )
                db.add(finding)
            finding.active = True
            finding.category = control.title
            finding.description = test.reason
            finding.evidence = test.evidence
            finding.severity = severity(control.weight)
            finding.risk_score = control.weight
            finding.policy_reference = control.policy_reference
            finding.recommended_action = control.recommended_action
    db.add(
        AuditEvent(
            action="analysis.completed",
            details={"transactions": len(transactions), "active_findings": exceptions},
        )
    )
    db.flush()
    return {"transactions": len(transactions), "active_findings": exceptions}
