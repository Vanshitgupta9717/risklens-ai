"""Run from backend: .venv/bin/python scripts/export_public_demo.py"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.session import Base, make_engine
from app.models.entities import PolicyDocument, RiskFinding, Transaction
from app.services.analytics import summary
from app.services.seed import seed_workspace

engine = make_engine("sqlite:///:memory:")
Base.metadata.create_all(engine)
with Session(engine) as db:
    seed_workspace(db, True)
    data = {
        "summary": summary(db),
        "transactions": [
            {
                "id": t.transaction_id,
                "vendor": t.vendor_name,
                "amount": str(t.amount),
                "currency": t.currency,
                "severity": t.severity,
            }
            for t in db.scalars(
                select(Transaction).order_by(Transaction.risk_score.desc()).limit(12)
            )
        ],
        "findings": [
            {"category": f.category, "description": f.description, "action": f.recommended_action}
            for f in db.scalars(select(RiskFinding).limit(6))
        ],
        "policies": [
            {"name": p.name, "content": p.content} for p in db.scalars(select(PolicyDocument))
        ],
    }
    target = Path(__file__).resolve().parents[2] / "frontend/lib/demo.json"
    target.write_text(json.dumps(data, default=str, indent=2) + "\n")
