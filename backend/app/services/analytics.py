"""Dataset analytics in SQL. Financial totals never combine unlike currencies."""

from collections import defaultdict

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models.entities import ControlTest, RiskFinding, Transaction

REVIEW_STATUSES = ("Open", "Under Review", "Confirmed Exception", "False Positive", "Resolved")
UNRESOLVED_STATUSES = ("Open", "Under Review", "Confirmed Exception")


def amount_string(minor: int) -> str:
    return f"{minor // 100}.{minor % 100:02}"


def money_by_currency(db: Session, condition=None) -> dict[str, str]:
    query = select(Transaction.currency, func.sum(Transaction.amount_minor)).group_by(
        Transaction.currency
    )
    if condition is not None:
        query = query.where(condition)
    return {currency: amount_string(minor) for currency, minor in db.execute(query)}


def summary(db: Session) -> dict:
    total, flagged, high = db.execute(
        select(
            func.count(),
            func.sum(case((Transaction.risk_score > 0, 1), else_=0)),
            func.sum(case((Transaction.risk_score >= 50, 1), else_=0)),
        ).select_from(Transaction)
    ).one()
    tests = dict(
        db.execute(select(ControlTest.result, func.count()).group_by(ControlTest.result)).all()
    )
    tested = tests.get("Passed", 0) + tests.get("Exception identified", 0)
    # Potential excess, not confirmed loss. Reserve the largest member as the
    # possible legitimate invoice; every other amount remains subject to review.
    groups = db.execute(
        select(
            Transaction.currency,
            func.sum(Transaction.amount_minor),
            func.max(Transaction.amount_minor),
        )
        .group_by(Transaction.vendor_key, Transaction.invoice_key, Transaction.currency)
        .having(func.count() > 1)
    )
    exposure: dict[str, int] = defaultdict(int)
    for currency, total_minor, largest in groups:
        exposure[currency] += total_minor - largest
    statuses = dict(
        db.execute(
            select(RiskFinding.review_status, func.count())
            .where(RiskFinding.active)
            .group_by(RiskFinding.review_status)
        ).all()
    )
    return dict(
        total_transactions=total,
        total_value=money_by_currency(db),
        flagged_value=money_by_currency(db, Transaction.risk_score > 0),
        flagged_transactions=flagged or 0,
        high_risk_transactions=high or 0,
        duplicate_exposure={key: amount_string(value) for key, value in exposure.items()},
        control_pass_rate=round(100 * tests.get("Passed", 0) / tested, 1) if tested else None,
        control_tests=tested,
        not_evaluated=tests.get("Not evaluated", 0),
        active_findings=sum(statuses.values()),
        review_status_counts={status: statuses.get(status, 0) for status in REVIEW_STATUSES},
        unresolved_findings=sum(statuses.get(status, 0) for status in UNRESOLVED_STATUSES),
    )


def monthly_trends(db: Session) -> list[dict]:
    month = func.strftime("%Y-%m", Transaction.invoice_date)
    rows = db.execute(
        select(month, func.count(), func.sum(case((Transaction.risk_score > 0, 1), else_=0)))
        .group_by(month)
        .order_by(month)
    ).all()
    if not rows:
        return []
    finding_counts = dict(
        db.execute(
            select(month, func.count())
            .join(RiskFinding, Transaction.transaction_id == RiskFinding.transaction_id)
            .where(RiskFinding.active)
            .group_by(month)
        ).all()
    )
    values = {key: (total, flagged) for key, total, flagged in rows}
    year, number = map(int, rows[0][0].split("-"))
    end = rows[-1][0]
    result = []
    while (key := f"{year:04}-{number:02}") <= end:
        total, flagged = values.get(key, (0, 0))
        result.append(
            {
                "month": key,
                "transactions": total,
                "exceptions": flagged,
                "findings": finding_counts.get(key, 0),
            }
        )
        year, number = (year + 1, 1) if number == 12 else (year, number + 1)
    return result


def charts(db: Session) -> dict:
    counts = dict(
        db.execute(select(Transaction.severity, func.count()).group_by(Transaction.severity)).all()
    )
    categories = db.execute(
        select(RiskFinding.category, func.count())
        .where(RiskFinding.active)
        .group_by(RiskFinding.category)
        .order_by(RiskFinding.category)
    ).all()
    departments = db.execute(
        select(
            Transaction.department,
            Transaction.currency,
            func.sum(Transaction.amount_minor),
            func.sum(case((Transaction.risk_score > 0, Transaction.amount_minor), else_=0)),
            func.count(),
            func.sum(case((Transaction.risk_score > 0, 1), else_=0)),
        )
        .group_by(Transaction.department, Transaction.currency)
        .order_by(Transaction.department, Transaction.currency)
    ).all()
    assessed = {
        (likelihood, impact): count
        for likelihood, impact, count in db.execute(
            select(RiskFinding.likelihood, RiskFinding.impact, func.count())
            .where(
                RiskFinding.active,
                RiskFinding.likelihood.is_not(None),
                RiskFinding.impact.is_not(None),
            )
            .group_by(RiskFinding.likelihood, RiskFinding.impact)
        )
    }
    unassessed = (
        db.scalar(
            select(func.count())
            .select_from(RiskFinding)
            .where(
                RiskFinding.active,
                (RiskFinding.likelihood.is_(None) | RiskFinding.impact.is_(None)),
            )
        )
        or 0
    )
    return {
        "severity": [
            {"name": level, "value": counts.get(level, 0)}
            for level in ["None", "Low", "Medium", "High", "Critical"]
        ],
        "trends": monthly_trends(db),
        "categories": [{"name": name, "value": count} for name, count in categories],
        "departments": [
            {
                "name": name,
                "currency": currency,
                "value": minor / 100,
                "total_value": amount_string(minor),
                "flagged_value": amount_string(flagged_minor),
                "transactions": total,
                "flagged_transactions": flagged,
            }
            for name, currency, minor, flagged_minor, total, flagged in departments
        ],
        "heatmap": [
            {
                "likelihood": likelihood,
                "impact": impact,
                "count": assessed.get((likelihood, impact), 0),
            }
            for likelihood in range(1, 6)
            for impact in range(1, 6)
        ],
        "unassessed_findings": unassessed,
        "heatmap_basis": "Human-assessed ordinal likelihood and impact (1–5), not model probabilities. Active findings without both ratings are excluded and counted separately.",
    }
