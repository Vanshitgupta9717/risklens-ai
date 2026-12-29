import hashlib
import sqlite3
import time
from pathlib import Path

from app.config.settings import settings


def allow_request(key: str, limit: int) -> bool:
    if settings.database_url.startswith("postgresql"):
        return postgres_limit(key, limit)
    path = Path(settings.workspace_data_dir)
    path.mkdir(parents=True, exist_ok=True)
    bucket = int(time.time() // 60)
    digest = hashlib.sha256(key.encode()).hexdigest()
    with sqlite3.connect(path / "rate_limits.db", timeout=5) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS limits (key TEXT, bucket INTEGER, count INTEGER, PRIMARY KEY(key,bucket))"
        )
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM limits WHERE bucket < ?", (bucket - 1,))
        db.execute(
            "INSERT INTO limits VALUES (?, ?, 1) ON CONFLICT(key,bucket) DO UPDATE SET count=count+1",
            (digest, bucket),
        )
        count = db.execute(
            "SELECT count FROM limits WHERE key=? AND bucket=?", (digest, bucket)
        ).fetchone()[0]
        return count <= limit


def postgres_limit(key: str, limit: int) -> bool:
    from sqlalchemy import text

    from app.database.session import engine

    bucket = int(time.time() // 60)
    digest = hashlib.sha256(key.encode()).hexdigest()
    with engine.begin() as db:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('risklens_security_init'))"))
        db.execute(text("CREATE SCHEMA IF NOT EXISTS risklens_security"))
        db.execute(text("REVOKE ALL ON SCHEMA risklens_security FROM PUBLIC, anon, authenticated"))
        db.execute(
            text(
                "CREATE TABLE IF NOT EXISTS risklens_security.rate_limits (key TEXT, bucket BIGINT, count INTEGER, PRIMARY KEY(key,bucket))"
            )
        )
        db.execute(text("ALTER TABLE risklens_security.rate_limits ENABLE ROW LEVEL SECURITY"))
        db.execute(
            text("REVOKE ALL ON risklens_security.rate_limits FROM PUBLIC, anon, authenticated")
        )
        db.execute(
            text("DELETE FROM risklens_security.rate_limits WHERE bucket < :bucket"),
            {"bucket": bucket - 1},
        )
        count = db.scalar(
            text(
                "INSERT INTO risklens_security.rate_limits VALUES (:key,:bucket,1) ON CONFLICT(key,bucket) DO UPDATE SET count=rate_limits.count+1 RETURNING count"
            ),
            {"key": digest, "bucket": bucket},
        )
        return count <= limit
