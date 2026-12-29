import csv
import io
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.config.settings import settings
from app.database.session import get_db, get_write_db
from app.models.entities import (
    AuditEvent,
    ControlTest,
    InternalControl,
    PolicyDocument,
    ReviewNote,
    RiskFinding,
    Transaction,
    now,
)
from app.schemas.responses import (
    AnalysisOut,
    ChartsOut,
    ControlOut,
    ControlResultOut,
    FindingOut,
    FindingPage,
    HealthOut,
    PolicyOut,
    SummaryOut,
    TransactionDetail,
    UploadOut,
)
from app.schemas.transactions import (
    ApprovalStatus,
    ControlUpdate,
    ReviewStatus,
    ReviewUpdate,
    Severity,
    TransactionInput,
    TransactionOut,
    TransactionPage,
)
from app.security import Identity, authorize, current_identity
from app.services.analysis import insert_transactions, run_analysis
from app.services.analytics import UNRESOLVED_STATUSES, charts, summary
from app.services.demo import generate_demo
from app.services.imports import CSVValidationError, parse_csv

router = APIRouter(prefix="/api", dependencies=[Depends(authorize)])
DB = Annotated[Session, Depends(get_db)]
WriteDB = Annotated[Session, Depends(get_write_db)]


def get_or_404(db: Session, model, key):
    entity = db.get(model, key)
    if entity is None:
        raise HTTPException(404, "Record not found")
    return entity


@router.get("/health", response_model=HealthOut)
def health():
    return {"status": "ok", "version": "0.3.0", "phase": "AI integration", "ai_available": False}


@router.get("/transactions", response_model=TransactionPage)
def transactions(
    db: DB,
    q: str = Query("", max_length=200),
    severity: Severity | None = None,
    department: str | None = None,
    vendor: str | None = None,
    approval_status: ApprovalStatus | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=250),
    sort: Literal["risk_score", "amount", "invoice_date", "transaction_id"] = "risk_score",
    direction: Literal["asc", "desc"] = "desc",
    currency: Literal["INR", "USD", "EUR", "GBP"] | None = None,
):
    query = select(Transaction)
    if q:
        query = query.where(
            or_(
                *(
                    column.icontains(q, autoescape=True)
                    for column in [
                        Transaction.transaction_id,
                        Transaction.vendor_name,
                        Transaction.invoice_number,
                    ]
                )
            )
        )
    for value, column in [
        (severity, Transaction.severity),
        (department, Transaction.department),
        (vendor, Transaction.vendor_id),
        (approval_status, Transaction.approval_status),
        (currency, Transaction.currency),
    ]:
        if value:
            query = query.where(column == value)
    count = db.scalar(select(func.count()).select_from(query.subquery()))
    column = Transaction.amount_minor if sort == "amount" else getattr(Transaction, sort)
    query = (
        query.order_by(
            column.desc() if direction == "desc" else column.asc(), Transaction.transaction_id
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return {"items": list(db.scalars(query)), "total": count, "page": page, "page_size": page_size}


@router.post("/transactions/upload", status_code=201, response_model=UploadOut)
def upload_transactions(db: WriteDB, file: UploadFile):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(415, "Only .csv files are accepted")
    try:
        content = file.file.read(settings.max_upload_bytes + 1)
    finally:
        file.file.close()
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(413, f"CSV exceeds the {settings.max_upload_bytes:,}-byte upload limit")
    try:
        rows = parse_csv(content, set(db.scalars(select(Transaction.transaction_id))))
        insert_transactions(db, rows)
        result = run_analysis(db)
        db.add(AuditEvent(action="transactions.uploaded", details={"rows": len(rows)}))
        db.commit()
    except CSVValidationError as error:
        raise HTTPException(
            422,
            {
                "message": "No rows were imported. Fix the errors and try again.",
                "errors": error.errors,
            },
        ) from error
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            409, "A transaction ID already exists; no rows were imported"
        ) from error
    return {"imported": len(rows), **result}


@router.get("/transactions/{transaction_id}", response_model=TransactionDetail)
def transaction_detail(transaction_id: str, db: DB):
    tx = get_or_404(db, Transaction, transaction_id)
    return {"transaction": tx, "findings": [f for f in tx.findings if f.active], "tests": tx.tests}


@router.post("/risks/analyze", response_model=AnalysisOut)
def analyze_risks(db: WriteDB):
    result = run_analysis(db)
    db.commit()
    return result


@router.get("/risks", response_model=FindingPage)
def risks(
    db: DB,
    status: ReviewStatus | None = None,
    rule_id: Literal["DUP", "APR", "VEN", "DOC", "VAL", "SOD"] | None = None,
    severity: Severity | None = None,
    transaction_id: str | None = Query(None, max_length=80),
    assigned_reviewer: str | None = Query(None, max_length=100),
    q: str = Query("", max_length=200),
    unresolved: bool = False,
    active: bool | None = True,
    limit: int = Query(250, ge=1, le=1000),
    offset: int = Query(0, ge=0),
):
    query = select(RiskFinding).options(selectinload(RiskFinding.notes))
    if active is not None:
        query = query.where(RiskFinding.active == active)
    if unresolved:
        query = query.where(RiskFinding.review_status.in_(UNRESOLVED_STATUSES))
    for value, column in [
        (severity, RiskFinding.severity),
        (transaction_id, RiskFinding.transaction_id),
        (assigned_reviewer, RiskFinding.assigned_reviewer),
    ]:
        if value:
            query = query.where(column == value)
    if q:
        query = query.where(
            or_(
                RiskFinding.finding_id.icontains(q, autoescape=True),
                RiskFinding.category.icontains(q, autoescape=True),
                RiskFinding.transaction_id.icontains(q, autoescape=True),
            )
        )
    if status:
        query = query.where(RiskFinding.review_status == status)
    if rule_id:
        query = query.where(RiskFinding.rule_id == rule_id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    return {
        "items": list(
            db.scalars(
                query.order_by(RiskFinding.risk_score.desc(), RiskFinding.finding_id)
                .offset(offset)
                .limit(limit)
            )
        ),
        "total": total,
    }


@router.get("/risks/{finding_id}", response_model=FindingOut)
def finding_detail(finding_id: str, db: DB):
    return get_or_404(db, RiskFinding, finding_id)


@router.patch("/risks/{finding_id}/status", response_model=FindingOut)
def update_finding(
    finding_id: str,
    payload: ReviewUpdate,
    db: WriteDB,
    identity: Identity = Depends(current_identity),
):
    finding = get_or_404(db, RiskFinding, finding_id)
    changed = payload.model_dump(exclude_unset=True, exclude={"note"})
    previous = {key: getattr(finding, key) for key in changed}
    for key, value in changed.items():
        setattr(finding, key, value)
    finding.updated_at = now()
    if payload.note:
        db.add(
            ReviewNote(
                finding_id=finding_id,
                author=identity.subject,
                text=payload.note,
            )
        )
    db.add(
        AuditEvent(
            action="finding.reviewed",
            details={
                "finding_id": finding_id,
                "before": previous,
                "after": changed,
                "note_added": bool(payload.note),
                "reviewer": identity.subject,
            },
        )
    )
    db.commit()
    db.refresh(finding)
    return finding


@router.get("/dashboard/summary", response_model=SummaryOut)
def dashboard_summary(db: DB):
    return summary(db)


@router.get("/dashboard/charts", response_model=ChartsOut)
def dashboard_charts(db: DB):
    return charts(db)


@router.get("/controls", response_model=list[ControlOut])
def controls(db: DB):
    return list(db.scalars(select(InternalControl).order_by(InternalControl.control_id)))


@router.get("/controls/results", response_model=list[ControlResultOut])
def control_results(db: DB):
    return [
        {"control_id": control, "result": result, "count": count}
        for control, result, count in db.execute(
            select(ControlTest.control_id, ControlTest.result, func.count()).group_by(
                ControlTest.control_id, ControlTest.result
            )
        )
    ]


@router.patch("/controls/{control_id}", response_model=ControlOut)
def update_control(control_id: str, payload: ControlUpdate, db: WriteDB):
    control = get_or_404(db, InternalControl, control_id)
    if control_id not in {"APR", "VAL"}:
        raise HTTPException(422, "Only approval and enhanced-review thresholds are configurable")
    other = db.get(InternalControl, "VAL" if control_id == "APR" else "APR")
    threshold = int(payload.threshold * 100)
    if (control_id == "APR" and threshold >= other.threshold_minor) or (
        control_id == "VAL" and threshold <= other.threshold_minor
    ):
        raise HTTPException(422, "Enhanced review threshold must exceed the approval threshold")
    old = control.threshold_minor
    control.threshold_minor = threshold
    db.flush()
    run_analysis(db)
    db.add(
        AuditEvent(
            action="control.configured",
            details={"control_id": control_id, "before_minor": old, "after_minor": threshold},
        )
    )
    db.commit()
    return control


@router.get("/policies", response_model=list[PolicyOut])
def policies(db: DB):
    return list(db.scalars(select(PolicyDocument).order_by(PolicyDocument.name)))


@router.get("/policies/{document_id}", response_model=PolicyOut)
def policy(document_id: str, db: DB):
    return get_or_404(db, PolicyDocument, document_id)


def csv_response(rows: list[dict], fields: list[str], filename: str) -> Response:
    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=fields)
    writer.writeheader()
    # Prevent formula execution when user-controlled strings are opened in Excel.
    writer.writerows(
        {
            key: "'" + value
            if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@"))
            else value
            for key, value in row.items()
        }
        for row in rows
    )
    return Response(
        stream.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/sample.csv")
def sample_csv():
    rows, _ = generate_demo()
    return csv_response(
        [tx.model_dump(mode="json") for tx in rows],
        list(TransactionInput.model_fields),
        "risklens-sample.csv",
    )


@router.get("/reports/export")
def export_csv(db: DB, kind: Literal["transactions", "findings"] = "findings"):
    if kind == "transactions":
        rows = [
            TransactionOut.model_validate(tx).model_dump(mode="json")
            for tx in db.scalars(select(Transaction).order_by(Transaction.transaction_id))
        ]
        fields = list(TransactionOut.model_fields)
    else:
        fields = [
            "finding_id",
            "transaction_id",
            "category",
            "description",
            "severity",
            "risk_score",
            "review_status",
            "assigned_reviewer",
            "policy_reference",
            "recommended_action",
        ]
        rows = [
            {key: getattr(finding, key) for key in fields}
            for finding in db.scalars(select(RiskFinding).where(RiskFinding.active))
        ]
    return csv_response(rows, fields, f"risklens-{kind}.csv")


@router.get(
    "/reports/assessment.pdf",
    response_class=Response,
    responses={
        200: {"content": {"application/pdf": {}}, "description": "Stored dataset assessment"}
    },
)
def export_assessment(db: DB, scope: Literal["summary", "detailed"] = "summary"):
    from app.services.reports import assessment_pdf, report_snapshot

    snapshot = report_snapshot(db, detailed=scope == "detailed")
    db.rollback()  # Release the read snapshot before the CPU-only PDF rendering.
    return Response(
        assessment_pdf(snapshot, detailed=scope == "detailed"),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="risklens-assessment-{scope}.pdf"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post("/demo/reset", response_model=AnalysisOut)
def reset_demo(db: WriteDB):
    db.execute(delete(ControlTest))
    db.execute(delete(ReviewNote))
    db.execute(delete(RiskFinding))
    db.execute(delete(Transaction))
    for key, threshold in [("APR", 5000000), ("VAL", 50000000)]:
        db.get(InternalControl, key).threshold_minor = threshold
    rows, _ = generate_demo()
    insert_transactions(db, rows)
    result = run_analysis(db)
    db.add(AuditEvent(action="demo.reset", details={"transactions": len(rows)}))
    db.commit()
    return result
