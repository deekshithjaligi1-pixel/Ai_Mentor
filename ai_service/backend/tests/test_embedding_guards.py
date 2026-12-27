"""Tests for embedding model and dimension guards (Issue #779)."""

from __future__ import annotations

import os
from urllib.parse import unquote, urlsplit

import pytest

from backend.services.embedding_guards import (
    EmbeddingSchemaMismatchError,
    assert_embedding_batch_lengths,
    assert_embedding_vector_length,
    build_chunk_embedding_metadata,
    count_mismatched_model_rows,
    model_filter_clause,
    validate_embedding_schema,
)
from backend.services.providers.embedding_provider import EmbeddingInvalidResponseError


class _FakeCursor:
    """Minimal cursor stub for unit testing SQL catalog and count queries."""

    def __init__(self, responses: list[tuple | None]) -> None:
        self._responses = list(responses)
        self.executed: list[tuple[object, object]] = []

    def execute(self, query: object, params: object = None) -> None:
        self.executed.append((query, params))

    def fetchone(self) -> tuple | None:
        return self._responses.pop(0) if self._responses else None


def test_startup_validation_passes_when_dimensions_match() -> None:
    cursor = _FakeCursor([("CourseChunks",), ("vector(768)",)])
    dim = validate_embedding_schema(cursor, configured_dimensions=768)
    assert dim == 768


def test_startup_validation_fails_on_dimension_mismatch() -> None:
    cursor = _FakeCursor([("CourseChunks",), ("vector(1536)",)])
    with pytest.raises(EmbeddingSchemaMismatchError, match="1536.*768"):
        validate_embedding_schema(cursor, configured_dimensions=768)


def test_startup_validation_fails_when_dimension_exceeds_2000() -> None:
    cursor = _FakeCursor([("CourseChunks",), ("vector(2048)",)])
    with pytest.raises(EmbeddingSchemaMismatchError, match="2000"):
        validate_embedding_schema(cursor, configured_dimensions=2048)


def test_wrong_length_vector_rejected_before_db() -> None:
    with pytest.raises(EmbeddingInvalidResponseError):
        assert_embedding_vector_length([0.1, 0.2], expected_dimensions=3)

    with pytest.raises(EmbeddingInvalidResponseError):
        assert_embedding_batch_lengths([[0.1, 0.2, 0.3], [0.4, 0.5]], expected_dimensions=3)

    metadata = build_chunk_embedding_metadata(
        [0.1, 0.2, 0.3],
        model_name="text-embedding-004",
        expected_dimensions=3,
    )
    assert metadata == {
        "embedding": [0.1, 0.2, 0.3],
        "embedding_model": "text-embedding-004",
        "embedding_dimension": 3,
    }


def test_model_filter_clause_excludes_other_models() -> None:
    predicate, params = model_filter_clause(model_name="text-embedding-004", table_alias="c")
    assert predicate == '"c"."embedding_model" = %s'
    assert params == ("text-embedding-004",)

    rows = [
        {"id": 1, "embedding_model": "text-embedding-004", "content": "keep"},
        {"id": 2, "embedding_model": "legacy-model", "content": "exclude"},
    ]
    filtered = [r["id"] for r in rows if r["embedding_model"] == params[0]]
    assert filtered == [1]


def test_count_mismatched_model_rows_returns_count_only() -> None:
    cursor = _FakeCursor([("CourseChunks",), (4,)])
    count = count_mismatched_model_rows(cursor, configured_model="text-embedding-004")
    assert count == 4


def _configure_pool_env_from_url(monkeypatch: pytest.MonkeyPatch, database_url: str) -> None:
    parsed = urlsplit(database_url)
    database_name = parsed.path.lstrip("/")
    monkeypatch.delenv("NEON_DATABASE_URL", raising=False)
    monkeypatch.setenv("NODE_ENV", "test")
    monkeypatch.setenv("DB_HOST", parsed.hostname or "localhost")
    monkeypatch.setenv("DB_PORT", str(parsed.port or 5432))
    monkeypatch.setenv("DB_NAME", unquote(database_name))
    monkeypatch.setenv("DB_USER", unquote(parsed.username or ""))
    monkeypatch.setenv("DB_PASSWORD", unquote(parsed.password or ""))


@pytest.mark.integration
def test_pgvector_schema_mismatch_and_model_filter_integration(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Integration test against PostgreSQL + pgvector for all Issue #779 guarantees."""
    database_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; skipping integration test.")

    from backend import db

    _configure_pool_env_from_url(monkeypatch, database_url)
    db.close_database_pool()

    try:
        db.open_database_pool()
        with db.get_db_connection() as connection:
            with connection.cursor() as cursor:
                cursor.execute("CREATE EXTENSION IF NOT EXISTS vector")
                cursor.execute('DROP TABLE IF EXISTS "CourseChunks"')
                cursor.execute(
                    """
                    CREATE TABLE "CourseChunks" (
                        id serial PRIMARY KEY,
                        content text NOT NULL,
                        embedding vector(3) NOT NULL,
                        embedding_model text NOT NULL,
                        embedding_dimension integer NOT NULL
                    )
                    """
                )

                # 1. Startup fails when configured dimension differs from DB column
                with pytest.raises(EmbeddingSchemaMismatchError, match="3.*768"):
                    validate_embedding_schema(cursor, configured_dimensions=768)

                # Matches when dimension is 3
                assert validate_embedding_schema(cursor, configured_dimensions=3) == 3

                # 2. Insert rows from two different models
                row_active = build_chunk_embedding_metadata(
                    [1.0, 0.0, 0.0], model_name="model-v2", expected_dimensions=3
                )
                row_legacy = build_chunk_embedding_metadata(
                    [1.0, 0.0, 0.0], model_name="model-v1", expected_dimensions=3
                )
                cursor.execute(
                    """
                    INSERT INTO "CourseChunks" (content, embedding, embedding_model, embedding_dimension)
                    VALUES (%s, %s, %s, %s), (%s, %s, %s, %s)
                    """,
                    (
                        "active secret text",
                        str(row_active["embedding"]),
                        row_active["embedding_model"],
                        row_active["embedding_dimension"],
                        "legacy secret text",
                        str(row_legacy["embedding"]),
                        row_legacy["embedding_model"],
                        row_legacy["embedding_dimension"],
                    ),
                )

                # 3. Retrieval filter never returns rows from another model
                predicate, params = model_filter_clause(model_name="model-v2")
                query = (
                    f'SELECT id FROM "CourseChunks" WHERE {predicate} '
                    "ORDER BY embedding <-> %s::vector"
                )
                cursor.execute(query, (*params, "[1,0,0]"))
                returned_ids = [row[0] for row in cursor.fetchall()]
                assert returned_ids == [1]

                # 4. Mismatched row count reports 1 without returning content
                assert count_mismatched_model_rows(cursor, configured_model="model-v2") == 1
            connection.rollback()
    finally:
        db.close_database_pool()
