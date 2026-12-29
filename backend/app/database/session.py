from pathlib import Path

from fastapi import Depends
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config.settings import settings
from app.security import Identity, authorize


class Base(DeclarativeBase):
    pass


def make_engine(url: str):
    if url.startswith("sqlite:///") and not url.endswith(":memory:"):
        Path(url.removeprefix("sqlite:///")).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        url,
        hide_parameters=True,
        pool_pre_ping=True,
        connect_args={"check_same_thread": False, "timeout": 30}
        if url.startswith("sqlite")
        else {},
    )
    if url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    return engine


engine = make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_db(identity: Identity = Depends(authorize)):
    from app.database.workspaces import workspace_session
    with workspace_session(identity.subject) as session:
        yield session


def get_write_db(session: Session = Depends(get_db)):
    """Reserve the SQLite writer before reading data that a mutation depends on.

    This serializes imports, analysis and reviews across workers, not merely threads.
    The request commits explicitly; the session rolls back on any failed request.
    """
    if session.get_bind().dialect.name == "sqlite":
        session.execute(text("BEGIN IMMEDIATE"))
    yield session
