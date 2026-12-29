import re
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Severity = Literal["None", "Low", "Medium", "High", "Critical"]
ReviewStatus = Literal["Open", "Under Review", "Confirmed Exception", "False Positive", "Resolved"]
ApprovalStatus = Literal["approved", "pending", "missing", "rejected"]


class TransactionInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    transaction_id: str = Field(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9_-]+$")
    invoice_number: str = Field(min_length=1, max_length=120)
    vendor_id: str = Field(min_length=1, max_length=80)
    vendor_name: str = Field(min_length=1, max_length=200)
    department: str = Field(min_length=1, max_length=100)
    amount: Decimal = Field(
        gt=0, le=Decimal("999999999999.99"), max_digits=14, decimal_places=2, allow_inf_nan=False
    )
    currency: Literal["INR", "USD", "EUR", "GBP"] = "INR"
    invoice_date: date
    payment_date: date | None = None
    approval_status: ApprovalStatus
    approved_by: str | None = Field(default=None, max_length=200)
    vendor_status: Literal["active", "inactive", "blocked", "unapproved"]
    supporting_document: str | None = Field(default=None, max_length=500)
    initiated_by: str | None = Field(default=None, max_length=200)

    @field_validator(
        "payment_date", "approved_by", "supporting_document", "initiated_by", mode="before"
    )
    @classmethod
    def empty_to_none(cls, value):
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("invoice_date", "payment_date", mode="before")
    @classmethod
    def iso_date(cls, value):
        if value is not None and not isinstance(value, date):
            if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                raise ValueError("Use YYYY-MM-DD date format")
        return value

    @model_validator(mode="after")
    def chronological(self):
        if self.payment_date and self.payment_date < self.invoice_date:
            raise ValueError("payment_date cannot precede invoice_date")
        return self


class TransactionOut(TransactionInput):
    model_config = ConfigDict(from_attributes=True)
    risk_score: int
    severity: Severity
    created_at: datetime


class TransactionPage(BaseModel):
    items: list[TransactionOut]
    total: int
    page: int
    page_size: int


class ReviewUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    review_status: ReviewStatus | None = None
    assigned_reviewer: str | None = Field(default=None, min_length=1, max_length=100)
    note: str = Field(default="", max_length=4000)
    likelihood: int | None = Field(default=None, ge=1, le=5, strict=True)
    impact: int | None = Field(default=None, ge=1, le=5, strict=True)

    @model_validator(mode="after")
    def meaningful_update(self):
        if "review_status" in self.model_fields_set and self.review_status is None:
            raise ValueError("review_status cannot be null")
        if not (self.model_fields_set - {"note"}) and not self.note:
            raise ValueError("Provide a status, reviewer, assessment, or non-empty note")
        return self


class ControlUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    threshold: Decimal = Field(gt=0, le=Decimal("999999999999.99"), max_digits=14, decimal_places=2)
