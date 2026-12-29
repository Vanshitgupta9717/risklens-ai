"""Reproducible synthetic data and an independently authored exception oracle."""

import csv
import json
import random
from datetime import date, timedelta
from pathlib import Path

from app.schemas.transactions import TransactionInput

SEED = 20261207
VENDORS = [
    "Aster Office Systems",
    "Northstar Logistics",
    "Cedar Cloud Services",
    "Meadow Industrial Supply",
    "Orbit Advisory",
    "Silverline Facilities",
    "Harbor Printworks",
    "Maple IT Solutions",
    "Amberfield Packaging",
    "Brookstone Equipment",
]
DEPARTMENTS = ["Technology", "Operations", "Finance", "Marketing", "People", "Procurement"]


def generate_demo() -> tuple[list[TransactionInput], dict]:
    rng = random.Random(SEED)
    rows: list[dict] = []
    expected: dict[str, list[str]] = {}
    not_evaluated: dict[str, list[str]] = {}
    for i in range(250):
        day = date(2026, 7, 1) + timedelta(days=rng.randrange(150))
        vendor = rng.randrange(len(VENDORS))
        row = dict(
            transaction_id=f"TXN-{i + 1:03}",
            invoice_number=f"INV-{i + 1:05}",
            vendor_id=f"V-{vendor + 1:03}",
            vendor_name=VENDORS[vendor],
            department=rng.choice(DEPARTMENTS),
            amount=str(rng.randrange(2500, 240000)),
            currency="INR",
            invoice_date=day.isoformat(),
            payment_date=(day + timedelta(days=7)).isoformat(),
            approval_status="approved",
            approved_by="manager.demo",
            vendor_status="active",
            supporting_document=f"invoice-{i + 1:03}.pdf",
            initiated_by="analyst.demo",
        )
        rules: list[str] = []
        if i < 12:
            row.update(
                vendor_id="V-001",
                vendor_name=VENDORS[0],
                invoice_number=f"INV-DUP-{i // 2:02}",
                amount="82000",
            )
            rules.append("DUP")
        if 12 <= i < 32 or i < 4:
            row.update(amount="85000", approval_status="pending", approved_by=None)
            rules.append("APR")
            not_evaluated[row["transaction_id"]] = ["SOD"]
        if 32 <= i < 44 or i < 2:
            row["vendor_status"] = rng.choice(["inactive", "blocked", "unapproved"])
            rules.append("VEN")
        if 44 <= i < 62 or i < 2:
            row["supporting_document"] = None
            rules.append("DOC")
        if 62 <= i < 72:
            row["amount"] = str(rng.randrange(550000, 950000))
            rules.append("VAL")
        if 72 <= i < 82:
            row["approved_by"] = row["initiated_by"]
            rules.append("SOD")
        if 82 <= i < 90:
            row["initiated_by"] = None
            not_evaluated[row["transaction_id"]] = ["SOD"]
        rows.append(row)
        expected[row["transaction_id"]] = sorted(rules)
    return [TransactionInput(**row) for row in rows], {
        "seed": SEED,
        "description": "Fictional data. Expected exceptions are authored during injection, independently of the rule engine.",
        "expected_rules": expected,
        "not_evaluated": not_evaluated,
    }


def write_fixtures() -> None:
    target = Path(__file__).resolve().parents[3] / "sample_data"
    target.mkdir(exist_ok=True)
    transactions, truth = generate_demo()
    with (target / "transactions.csv").open("w", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(TransactionInput.model_fields))
        writer.writeheader()
        writer.writerows(tx.model_dump(mode="json") for tx in transactions)
    (target / "ground_truth.json").write_text(json.dumps(truth, indent=2) + "\n")


if __name__ == "__main__":
    write_fixtures()
