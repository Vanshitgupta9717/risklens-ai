"""Small additive migration from the Phase 1 SQLite schema; preserves user reviews."""

from sqlalchemy import Engine, inspect, text


def migrate_schema(engine: Engine) -> None:
    columns = {column["name"] for column in inspect(engine).get_columns("risk_findings")}
    with engine.begin() as connection:
        # Names and SQL are fixed application constants, never request data.
        for column in ("likelihood", "impact"):
            if column not in columns:
                connection.execute(
                    text(
                        f"ALTER TABLE risk_findings ADD COLUMN {column} INTEGER "
                        f"CHECK ({column} IS NULL OR {column} BETWEEN 1 AND 5)"
                    )
                )
        if inspect(engine).has_table("policy_documents"):
            policy_columns = {
                column["name"] for column in inspect(engine).get_columns("policy_documents")
            }
            if "indexing_error" not in policy_columns:
                connection.execute(
                    text("ALTER TABLE policy_documents ADD COLUMN indexing_error TEXT")
                )
