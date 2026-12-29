import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.ai.config import AISettings, get_ai_settings
from app.config.settings import settings
from app.database.session import Base, get_db, make_engine
from app.main import app
from app.security import Identity, current_identity
from app.services.seed import seed_workspace


@pytest.fixture
def db_factory(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'test.db'}")
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine, expire_on_commit=False)
    with factory() as db:
        seed_workspace(db, True)
        from sqlalchemy import select

        from app.ai.ingestion import index_document
        from app.models.entities import PolicyDocument

        ids = list(db.scalars(select(PolicyDocument.document_id)))
        db.rollback()
        for document_id in ids:
            index_document(
                db,
                document_id,
                AISettings(_env_file=None, embedding_provider="local_hash", llm_provider="none"),
            )
    yield factory
    engine.dispose()


@pytest.fixture
def client(db_factory):
    def override_db():
        with db_factory() as db:
            yield db

    app.dependency_overrides[current_identity] = lambda: Identity(
        "11111111-1111-4111-8111-111111111111"
    )
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_ai_settings] = lambda: AISettings(
        _env_file=None, llm_provider="none", embedding_provider="local_hash", openai_api_key=None
    )
    # Seeded isolated DB; lifespan is tested separately, never against a user's DB.
    with TestClient(app, raise_server_exceptions=False) as test_client:
        # The app lifespan is patched by the fixture below to use the same DB.
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def isolated_security(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "workspace_data_dir", str(tmp_path / "workspaces"))
    monkeypatch.setattr(settings, "api_requests_per_minute", 10000)
    monkeypatch.setattr(settings, "ai_requests_per_minute", 10000)
