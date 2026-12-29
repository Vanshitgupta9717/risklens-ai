from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, field_validator

from app.schemas.transactions import ReviewStatus, TransactionOut


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at", "updated_at", "uploaded_at", check_fields=False)
    @classmethod
    def utc_timestamp(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value


class NoteOut(ORMModel):
    id: int
    author: str
    text: str
    created_at: datetime


class FindingOut(ORMModel):
    finding_id: str
    transaction_id: str
    rule_id: str
    category: str
    description: str
    evidence: dict
    severity: str
    risk_score: int
    policy_reference: str
    recommended_action: str
    review_status: ReviewStatus
    assigned_reviewer: str | None
    active: bool
    likelihood: int | None
    impact: int | None
    created_at: datetime
    updated_at: datetime
    notes: list[NoteOut]


class TestOut(ORMModel):
    control_id: str
    result: str
    reason: str


class TransactionDetail(BaseModel):
    transaction: TransactionOut
    findings: list[FindingOut]
    tests: list[TestOut]


class FindingPage(BaseModel):
    items: list[FindingOut]
    total: int


class ControlOut(ORMModel):
    control_id: str
    title: str
    business_process: str
    risk_description: str
    objective: str
    description: str
    control_type: str
    testing_procedure: str
    weight: int
    threshold_minor: int | None
    currency: str | None
    policy_reference: str
    recommended_action: str


class PolicyOut(ORMModel):
    document_id: str
    name: str
    category: str
    content: str
    size_bytes: int
    indexing_status: str
    indexing_error: str | None
    chunk_count: int
    uploaded_at: datetime


class SummaryOut(BaseModel):
    total_transactions: int
    total_value: dict[str, str]
    flagged_transactions: int
    high_risk_transactions: int
    duplicate_exposure: dict[str, str]
    control_pass_rate: float | None
    control_tests: int
    not_evaluated: int
    active_findings: int
    flagged_value: dict[str, str]
    review_status_counts: dict[str, int]
    unresolved_findings: int


class AnalysisOut(BaseModel):
    transactions: int
    active_findings: int


class UploadOut(AnalysisOut):
    imported: int


class SeverityCount(BaseModel):
    name: str
    value: int


class TrendPoint(BaseModel):
    month: str
    transactions: int
    exceptions: int
    findings: int


class DepartmentExposure(BaseModel):
    name: str
    currency: str
    value: float
    total_value: str
    flagged_value: str
    transactions: int
    flagged_transactions: int


class HeatmapCell(BaseModel):
    likelihood: int
    impact: int
    count: int


class ChartsOut(BaseModel):
    severity: list[SeverityCount]
    trends: list[TrendPoint]
    categories: list[SeverityCount]
    departments: list[DepartmentExposure]
    heatmap: list[HeatmapCell]
    unassessed_findings: int
    heatmap_basis: str


class ControlResultOut(BaseModel):
    control_id: str
    result: str
    count: int


class HealthOut(BaseModel):
    status: str
    version: str
    phase: str
    ai_available: bool
