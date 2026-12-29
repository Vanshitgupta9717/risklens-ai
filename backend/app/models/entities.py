from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import JSON, CheckConstraint, ForeignKey, Index, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


def now() -> datetime:
    return datetime.now(UTC)


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        CheckConstraint("amount_minor > 0"),
        Index("ix_duplicate_key", "vendor_key", "invoice_key"),
    )
    transaction_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    invoice_number: Mapped[str] = mapped_column(String(120))
    vendor_id: Mapped[str] = mapped_column(String(80))
    vendor_name: Mapped[str] = mapped_column(String(200))
    vendor_key: Mapped[str] = mapped_column(String(80))
    invoice_key: Mapped[str] = mapped_column(String(120))
    department: Mapped[str] = mapped_column(String(100), index=True)
    amount_minor: Mapped[int]
    currency: Mapped[str] = mapped_column(String(3))
    invoice_date: Mapped[date]
    payment_date: Mapped[date | None]
    approval_status: Mapped[str] = mapped_column(String(30))
    approved_by: Mapped[str | None]
    vendor_status: Mapped[str]
    supporting_document: Mapped[str | None]
    initiated_by: Mapped[str | None]
    risk_score: Mapped[int] = mapped_column(default=0)
    severity: Mapped[str] = mapped_column(default="None", index=True)
    created_at: Mapped[datetime] = mapped_column(default=now)
    findings: Mapped[list["RiskFinding"]] = relationship(
        back_populates="transaction", cascade="all, delete-orphan"
    )
    tests: Mapped[list["ControlTest"]] = relationship(cascade="all, delete-orphan")

    @property
    def amount(self) -> Decimal:
        return Decimal(self.amount_minor) / 100


class InternalControl(Base):
    __tablename__ = "internal_controls"
    control_id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    business_process: Mapped[str]
    risk_description: Mapped[str]
    objective: Mapped[str]
    description: Mapped[str]
    control_type: Mapped[str]
    testing_procedure: Mapped[str]
    weight: Mapped[int]
    threshold_minor: Mapped[int | None]
    currency: Mapped[str | None]
    policy_reference: Mapped[str]
    recommended_action: Mapped[str]


class RiskFinding(Base):
    __tablename__ = "risk_findings"
    __table_args__ = (
        UniqueConstraint("transaction_id", "rule_id"),
        CheckConstraint("likelihood IS NULL OR likelihood BETWEEN 1 AND 5"),
        CheckConstraint("impact IS NULL OR impact BETWEEN 1 AND 5"),
    )
    finding_id: Mapped[str] = mapped_column(primary_key=True)
    transaction_id: Mapped[str] = mapped_column(
        ForeignKey("transactions.transaction_id", ondelete="CASCADE"), index=True
    )
    rule_id: Mapped[str] = mapped_column(ForeignKey("internal_controls.control_id"))
    category: Mapped[str]
    description: Mapped[str] = mapped_column(Text)
    evidence: Mapped[dict] = mapped_column(JSON)
    severity: Mapped[str]
    risk_score: Mapped[int]
    policy_reference: Mapped[str]
    recommended_action: Mapped[str] = mapped_column(Text)
    review_status: Mapped[str] = mapped_column(default="Open", index=True)
    assigned_reviewer: Mapped[str | None]
    likelihood: Mapped[int | None]
    impact: Mapped[int | None]
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(default=now)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)
    transaction: Mapped[Transaction] = relationship(back_populates="findings")
    notes: Mapped[list["ReviewNote"]] = relationship(
        cascade="all, delete-orphan", order_by="ReviewNote.created_at"
    )


class ControlTest(Base):
    __tablename__ = "control_tests"
    __table_args__ = (UniqueConstraint("transaction_id", "control_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    transaction_id: Mapped[str] = mapped_column(
        ForeignKey("transactions.transaction_id", ondelete="CASCADE")
    )
    control_id: Mapped[str] = mapped_column(ForeignKey("internal_controls.control_id"))
    result: Mapped[str]
    reason: Mapped[str]


class PolicyDocument(Base):
    __tablename__ = "policy_documents"
    document_id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    category: Mapped[str]
    content: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int]
    indexing_status: Mapped[str] = mapped_column(default="Not indexed")
    indexing_error: Mapped[str | None]
    chunk_count: Mapped[int] = mapped_column(default=0)
    uploaded_at: Mapped[datetime] = mapped_column(default=now)


class PolicyChunk(Base):
    __tablename__ = "policy_chunks"
    __table_args__ = (UniqueConstraint("document_id", "chunk_index"),)
    chunk_id: Mapped[str] = mapped_column(primary_key=True)
    document_id: Mapped[str] = mapped_column(
        ForeignKey("policy_documents.document_id", ondelete="CASCADE"), index=True
    )
    chunk_index: Mapped[int]
    page_number: Mapped[int | None]
    section: Mapped[str | None]
    content: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list | None] = mapped_column(JSON)
    embedding_fingerprint: Mapped[str | None] = mapped_column(index=True)


class ReviewNote(Base):
    __tablename__ = "review_notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    finding_id: Mapped[str] = mapped_column(
        ForeignKey("risk_findings.finding_id", ondelete="CASCADE")
    )
    author: Mapped[str]
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(default=now)


class ApplicationSetting(Base):
    __tablename__ = "application_settings"
    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(default=now, onupdate=now)


class ChatMessage(Base):
    __tablename__ = "chat_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[str] = mapped_column(index=True)
    role: Mapped[str]
    content: Mapped[str] = mapped_column(Text)
    sources: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(default=now)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    action: Mapped[str]
    details: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(default=now)
