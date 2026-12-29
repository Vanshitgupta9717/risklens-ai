from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import ApplicationSetting, PolicyDocument, Transaction
from app.services.analysis import insert_transactions, run_analysis, seed_controls
from app.services.demo import generate_demo


def seed_workspace(db: Session, with_demo: bool = True) -> None:
    seed_controls(db)
    if with_demo and not db.scalar(select(Transaction.transaction_id).limit(1)):
        rows, _ = generate_demo()
        insert_transactions(db, rows)
        run_analysis(db)
    if not db.get(ApplicationSetting, "workspace"):
        db.add(
            ApplicationSetting(
                key="workspace",
                value={"name": "Demo Workspace", "synthetic_only": True, "version": "0.1.0"},
            )
        )
    if db.get(ApplicationSetting, "sample_policies_seeded"):
        db.commit()
        return
    for path in sorted((Path(__file__).resolve().parents[3] / "policies").glob("*.md")):
        if not db.get(PolicyDocument, path.stem):
            content = path.read_text()
            db.add(
                PolicyDocument(
                    document_id=path.stem,
                    name=content.splitlines()[0].lstrip("# "),
                    category="Fictional company policy",
                    content=content,
                    size_bytes=len(content.encode()),
                )
            )
    db.add(ApplicationSetting(key="sample_policies_seeded", value={"version": 1}))
    db.commit()
