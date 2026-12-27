"""Integration smoke test verifying pgvector support via backend.db."""

from __future__ import annotations

import os
from urllib.parse import unquote, urlsplit

import pytest

from backend import db


def _configure_pool_env_from_url(monkeypatch: pytest.MonkeyPatch, database_url: str) -> None:
    """Map TEST_DATABASE_URL to the local DB_* variables read by backend.db."""
    parsed = urlsplit(database_url)
    database_name = parsed.path.lstrip("/")

    if (
        parsed.scheme not in ("postgres", "postgresql")
        or not parsed.hostname
        or not database_name
        or not parsed.username
    ):
        raise ValueError(
            "TEST_DATABASE_URL must be a valid postgres/postgresql URL "
            "with host, username, and database name."
        )

    # Clear NEON_DATABASE_URL and force non-production mode so backend.db
    # connects exclusively to the configured test database without TLS overrides.
    monkeypatch.delenv("NEON_DATABASE_URL", raising=False)
    monkeypatch.setenv("NODE_ENV", "test")
    monkeypatch.setenv("DB_HOST", parsed.hostname)
    monkeypatch.setenv("DB_PORT", str(parsed.port or 5432))
    monkeypatch.setenv("DB_NAME", unquote(database_name))
    monkeypatch.setenv("DB_USER", unquote(parsed.username))
    monkeypatch.setenv("DB_PASSWORD", unquote(parsed.password or ""))


@pytest.mark.integration
def test_pgvector_nearest_neighbor_smoke(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify pgvector extension, vector insert, and nearest-neighbor search."""
    database_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; skipping pgvector integration test.")

    _configure_pool_env_from_url(monkeypatch, database_url)

    # Ensure no pre-existing pool is reused across tests.
    db.close_database_pool()

    try:
        db.open_database_pool()

        with db.get_db_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("CREATE EXTENSION IF NOT EXISTS vector")
                cursor.execute(
                    """
                    CREATE TEMP TABLE pgvector_smoke_test (
                        id integer PRIMARY KEY,
                        embedding vector(3) NOT NULL
                    ) ON COMMIT DROP
                    """
                )
                cursor.execute(
                    """
                    INSERT INTO pgvector_smoke_test (id, embedding)
                    VALUES
                        (1, '[1,0,0]'),
                        (2, '[0,1,0]'),
                        (3, '[0.9,0.1,0]')
                    """
                )
                cursor.execute(
                    """
                    SELECT id
                    FROM pgvector_smoke_test
                    ORDER BY embedding <-> %s::vector
                    LIMIT 1
                    """,
                    ("[1,0,0]",),
                )
                row = cursor.fetchone()

        assert row == (1,)
    finally:
        db.close_database_pool()
