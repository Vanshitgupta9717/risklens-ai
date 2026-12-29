"""Physical namespaces preserve existing foreign keys and transaction identifiers.

No request can select a namespace: only a verified Supabase UUID can do so.
Postgres schemas are NOT exposed through PostgREST; RLS is deny-by-default.
"""

from contextlib import contextmanager
from pathlib import Path
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config.settings import settings
from app.database.session import Base, engine, make_engine


@contextmanager
def workspace_session(subject: str):
    from app.services.seed import seed_workspace

    namespace = "workspace_" + UUID(subject).hex
    if engine.dialect.name == "postgresql":
        with engine.begin() as connection:
            # UUID normalization makes this identifier independent of SQL input.
            connection.execute(
                text("SELECT pg_advisory_xact_lock(hashtext(:name))"), {"name": namespace}
            )
            connection.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{namespace}"'))
            connection.execute(
                text(f'REVOKE ALL ON SCHEMA "{namespace}" FROM PUBLIC, anon, authenticated')
            )
            scoped = connection.execution_options(schema_translate_map={None: namespace})
            Base.metadata.create_all(scoped)
            for table in Base.metadata.sorted_tables:
                connection.execute(
                    text(f'ALTER TABLE "{namespace}"."{table.name}" ENABLE ROW LEVEL SECURITY')
                )
                connection.execute(
                    text(
                        f'REVOKE ALL ON "{namespace}"."{table.name}" FROM PUBLIC, anon, authenticated'
                    )
                )
        with Session(
            engine.execution_options(schema_translate_map={None: namespace}), expire_on_commit=False
        ) as db:
            # Seed under a cross-worker advisory lock; transactions start empty.
            db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:name))"), {"name": namespace})
            seed_workspace(db, False)
            index_sample_policies(db)
            yield db
    else:
        path = Path(settings.workspace_data_dir).resolve() / (namespace + ".db")
        scoped = make_engine("sqlite:///" + str(path))
        try:
            # SQLite serializes creation/seed across processes as well as threads.
            with scoped.connect() as connection:
                connection.execute(text("BEGIN IMMEDIATE"))
                Base.metadata.create_all(connection)
                connection.commit()
            with Session(scoped, expire_on_commit=False) as db:
                db.execute(text("BEGIN IMMEDIATE"))
                seed_workspace(db, False)
                index_sample_policies(db)
                yield db
        finally:
            scoped.dispose()


def index_sample_policies(db):
    from sqlalchemy import select

    from app.ai.config import get_ai_settings
    from app.ai.ingestion import index_document
    from app.models.entities import PolicyDocument

    config = get_ai_settings()
    if config.embedding_provider == "local_hash":
        ids = list(
            db.scalars(
                select(PolicyDocument.document_id).where(
                    PolicyDocument.indexing_status == "Not indexed"
                )
            )
        )
        db.rollback()
        for document_id in ids:
            index_document(db, document_id, config)
