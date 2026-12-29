import csv
import io

import pytest

from app.schemas.transactions import TransactionInput
from app.services.imports import CSVValidationError, parse_csv
from tests.test_rules import transaction


def csv_bytes(rows):
    file = io.StringIO()
    writer = csv.DictWriter(file, fieldnames=list(TransactionInput.model_fields))
    writer.writeheader()
    writer.writerows(rows)
    return file.getvalue().encode()


@pytest.mark.parametrize(
    "field,value",
    [
        ("amount", "nan"),
        ("amount", "-1"),
        ("amount", "1.234"),
        ("amount", "abc"),
        ("invoice_date", "01/11/2026"),
        ("invoice_date", "2026-02-30"),
        ("approval_status", "yes"),
        ("vendor_name", ""),
        ("transaction_id", ""),
        ("currency", "JPY"),
        ("payment_date", "2026-01-01"),
    ],
)
def test_invalid_values_report_row(field, value):
    row = transaction().model_dump(mode="json") | {field: value}
    with pytest.raises(CSVValidationError) as error:
        parse_csv(csv_bytes([row]))
    assert error.value.errors[0]["row"] == 2


def test_missing_columns():
    with pytest.raises(CSVValidationError, match="CSV validation"):
        parse_csv(b"transaction_id,amount\nT1,10\n")


def test_duplicate_ids_within_upload_and_stored():
    row = transaction().model_dump(mode="json")
    for content, existing in [(csv_bytes([row, row]), set()), (csv_bytes([row]), {"TEST-1"})]:
        with pytest.raises(CSVValidationError) as error:
            parse_csv(content, existing)
        assert "Duplicate transaction ID" in error.value.errors[0]["message"]


def test_optional_control_evidence_can_be_missing():
    row = transaction(approved_by=None, initiated_by=None, supporting_document=None).model_dump(
        mode="json"
    )
    assert parse_csv(csv_bytes([row]))[0].initiated_by is None


def test_bad_encoding_and_empty_file():
    for content in [b"\xff", csv_bytes([])]:
        with pytest.raises(CSVValidationError):
            parse_csv(content)
