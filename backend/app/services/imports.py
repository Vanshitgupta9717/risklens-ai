import csv
import io

from pydantic import ValidationError

from app.schemas.transactions import TransactionInput

REQUIRED_COLUMNS = set(TransactionInput.model_fields) - {"initiated_by"}


class CSVValidationError(ValueError):
    def __init__(self, errors: list[dict]):
        self.errors = errors
        super().__init__("CSV validation failed")


def parse_csv(content: bytes, existing_ids: set[str] | None = None) -> list[TransactionInput]:
    try:
        source = content.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise CSVValidationError(
            [{"row": 1, "field": "file", "message": "Use UTF-8 CSV encoding"}]
        ) from error
    if "\x00" in source:
        raise CSVValidationError(
            [{"row": 1, "field": "file", "message": "CSV must not contain NUL bytes"}]
        )
    reader = csv.DictReader(io.StringIO(source), strict=True)
    try:
        headers = reader.fieldnames or []
        missing = REQUIRED_COLUMNS - set(headers)
        if missing:
            raise CSVValidationError(
                [
                    {
                        "row": 1,
                        "field": "columns",
                        "message": f"Missing columns: {', '.join(sorted(missing))}",
                    }
                ]
            )
        if len(headers) != len(set(headers)):
            raise CSVValidationError(
                [{"row": 1, "field": "columns", "message": "Duplicate column names"}]
            )
        unknown = set(headers) - set(TransactionInput.model_fields)
        if unknown:
            raise CSVValidationError(
                [
                    {
                        "row": 1,
                        "field": "columns",
                        "message": f"Unknown columns: {', '.join(sorted(unknown))}",
                    }
                ]
            )
        rows, errors, seen = [], [], set(existing_ids or ())
        for number, row in enumerate(reader, start=2):
            if number > 10001:
                raise CSVValidationError(
                    [
                        {
                            "row": number,
                            "field": "file",
                            "message": "Maximum 10,000 transactions per upload",
                        }
                    ]
                )
            if None in row or None in row.values():
                errors.append(
                    {
                        "row": number,
                        "field": "columns",
                        "message": "Row has an incorrect number of columns",
                    }
                )
                continue
            try:
                tx = TransactionInput(**row)
                if tx.transaction_id in seen:
                    errors.append(
                        {
                            "row": number,
                            "field": "transaction_id",
                            "message": f"Duplicate transaction ID: {tx.transaction_id}",
                        }
                    )
                else:
                    rows.append(tx)
                    seen.add(tx.transaction_id)
            except ValidationError as error:
                errors.extend(
                    {
                        "row": number,
                        "field": ".".join(map(str, item["loc"])) or "record",
                        "message": item["msg"],
                    }
                    for item in error.errors()
                )
        if errors:
            raise CSVValidationError(errors)
        if not rows:
            raise CSVValidationError(
                [{"row": 2, "field": "file", "message": "CSV contains no transactions"}]
            )
        return rows
    except csv.Error as error:
        raise CSVValidationError(
            [{"row": reader.line_num, "field": "file", "message": "Malformed CSV quoting"}]
        ) from error
