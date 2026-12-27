"""Guards ensuring embedding model and dimension consistency with PostgreSQL."""

from __future__ import annotations

import math
import re
from typing import Any, Sequence

from backend.config import (
    RAG_EMBEDDING_DIMENSIONS,
    RAG_EMBEDDING_MODEL,
    RAG_ENABLED,
)
from backend.services.providers.embedding_provider import EmbeddingInvalidResponseError
from backend.utils.logging_utils import log_event

MAX_PGVECTOR_DIMENSIONS = 2000
DEFAULT_CHUNKS_TABLE = "CourseChunks"
DEFAULT_EMBEDDING_COLUMN = "embedding"
DEFAULT_MODEL_COLUMN = "embedding_model"
DEFAULT_DIMENSION_COLUMN = "embedding_dimension"

_VECTOR_TYPE_RE = re.compile(r"^vector\((\d+)\)$")
_SAFE_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


class EmbeddingSchemaMismatchError(RuntimeError):
    """Raised at startup when database vector column differs from configuration."""


def _quote_ident(identifier: str) -> str:
    """Safely double-quote a validated SQL identifier."""
    if not _SAFE_IDENT_RE.match(identifier):
        raise ValueError(f"Unsafe SQL identifier: {identifier!r}")
    return f'"{identifier}"'


def _resolve_chunks_table(cursor: Any, table_name: str = DEFAULT_CHUNKS_TABLE) -> str:
    """Resolve the actual table name in PostgreSQL (supports CamelCase or snake_case)."""
    candidates = [table_name]
    if table_name == "CourseChunks":
        candidates.append("course_chunks")

    for candidate in candidates:
        cursor.execute(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = ANY(current_schemas(false))
              AND table_name = %s
            LIMIT 1
            """,
            (candidate,),
        )
        row = cursor.fetchone()
        if row:
            return str(row[0])

    raise EmbeddingSchemaMismatchError(
        f"RAG startup check failed: table '{table_name}' does not exist in database."
    )


def get_column_vector_dimension(
    cursor: Any,
    table_name: str = DEFAULT_CHUNKS_TABLE,
    column_name: str = DEFAULT_EMBEDDING_COLUMN,
) -> int:
    """Read the declared pgvector dimension of a column from PostgreSQL catalog."""
    resolved_table = _resolve_chunks_table(cursor, table_name)

    cursor.execute(
        """
        SELECT format_type(a.atttypid, a.atttypmod)
        FROM pg_attribute a
        JOIN pg_class c ON a.attrelid = c.oid
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE n.nspname = ANY(current_schemas(false))
          AND c.relname = %s
          AND a.attname = %s
          AND a.attnum > 0
          AND NOT a.attisdropped
        LIMIT 1
        """,
        (resolved_table, column_name),
    )
    row = cursor.fetchone()
    if not row or not row[0]:
        raise EmbeddingSchemaMismatchError(
            f"RAG startup check failed: column '{resolved_table}.{column_name}' not found."
        )

    formatted_type = str(row[0]).strip()
    match = _VECTOR_TYPE_RE.match(formatted_type)
    if not match:
        raise EmbeddingSchemaMismatchError(
            f"RAG startup check failed: column '{resolved_table}.{column_name}' has type "
            f"'{formatted_type}', expected 'vector(N)' with an explicit dimension."
        )

    return int(match.group(1))


def validate_embedding_schema(
    cursor: Any,
    *,
    configured_dimensions: int = RAG_EMBEDDING_DIMENSIONS,
    table_name: str = DEFAULT_CHUNKS_TABLE,
    column_name: str = DEFAULT_EMBEDDING_COLUMN,
) -> int:
    """Verify DB vector column dimension matches configuration and is <= 2000."""
    if configured_dimensions <= 0 or configured_dimensions > MAX_PGVECTOR_DIMENSIONS:
        raise EmbeddingSchemaMismatchError(
            f"RAG startup check failed: configured RAG_EMBEDDING_DIMENSIONS "
            f"({configured_dimensions}) must be between 1 and {MAX_PGVECTOR_DIMENSIONS}."
        )

    db_dimension = get_column_vector_dimension(
        cursor, table_name=table_name, column_name=column_name
    )

    if db_dimension > MAX_PGVECTOR_DIMENSIONS:
        raise EmbeddingSchemaMismatchError(
            f"RAG startup check failed: database column '{table_name}.{column_name}' "
            f"has dimension {db_dimension}, which exceeds pgvector limit of {MAX_PGVECTOR_DIMENSIONS}."
        )

    if db_dimension != configured_dimensions:
        raise EmbeddingSchemaMismatchError(
            f"RAG startup check failed: database column '{table_name}.{column_name}' "
            f"has dimension {db_dimension}, but RAG_EMBEDDING_DIMENSIONS is configured as "
            f"{configured_dimensions}. Update RAG_EMBEDDING_DIMENSIONS or migrate the column."
        )

    return db_dimension


def assert_embedding_vector_length(
    vector: Sequence[float],
    expected_dimensions: int = RAG_EMBEDDING_DIMENSIONS,
) -> list[float]:
    """Assert a single vector has the configured dimension before storage or query."""
    if not isinstance(vector, Sequence) or isinstance(vector, (str, bytes)):
        raise EmbeddingInvalidResponseError()

    if len(vector) != expected_dimensions:
        raise EmbeddingInvalidResponseError()

    validated: list[float] = []
    for value in vector:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise EmbeddingInvalidResponseError()
        num = float(value)
        if not math.isfinite(num):
            raise EmbeddingInvalidResponseError()
        validated.append(num)

    return validated


def assert_embedding_batch_lengths(
    vectors: Sequence[Sequence[float]],
    expected_dimensions: int = RAG_EMBEDDING_DIMENSIONS,
) -> list[list[float]]:
    """Assert every vector in a batch matches expected_dimensions."""
    return [
        assert_embedding_vector_length(vector, expected_dimensions=expected_dimensions)
        for vector in vectors
    ]


def build_chunk_embedding_metadata(
    vector: Sequence[float],
    *,
    model_name: str = RAG_EMBEDDING_MODEL,
    expected_dimensions: int = RAG_EMBEDDING_DIMENSIONS,
) -> dict[str, Any]:
    """Validate vector length and return fields to persist on each chunk row."""
    validated_vector = assert_embedding_vector_length(
        vector, expected_dimensions=expected_dimensions
    )
    return {
        DEFAULT_EMBEDDING_COLUMN: validated_vector,
        DEFAULT_MODEL_COLUMN: model_name,
        DEFAULT_DIMENSION_COLUMN: expected_dimensions,
    }


def model_filter_clause(
    *,
    model_name: str = RAG_EMBEDDING_MODEL,
    table_alias: str | None = None,
    model_column: str = DEFAULT_MODEL_COLUMN,
) -> tuple[str, tuple[str]]:
    """Return a parameterized SQL predicate restricting retrieval to the active model."""
    quoted_col = _quote_ident(model_column)
    col_ref = f"{_quote_ident(table_alias)}.{quoted_col}" if table_alias else quoted_col
    return f"{col_ref} = %s", (model_name,)


def count_mismatched_model_rows(
    cursor: Any,
    *,
    configured_model: str = RAG_EMBEDDING_MODEL,
    table_name: str = DEFAULT_CHUNKS_TABLE,
    model_column: str = DEFAULT_MODEL_COLUMN,
) -> int:
    """Count rows whose recorded embedding model differs from configured_model (no content)."""
    resolved_table = _resolve_chunks_table(cursor, table_name)
    query = (
        f"SELECT COUNT(*) FROM {_quote_ident(resolved_table)} "
        f"WHERE {_quote_ident(model_column)} IS DISTINCT FROM %s"
    )
    cursor.execute(query, (configured_model,))
    row = cursor.fetchone()
    return int(row[0]) if row and row[0] is not None else 0


def run_startup_embedding_guards() -> int | None:
    """Run startup schema validation and report mismatched model row count without failing."""
    if not RAG_ENABLED:
        return None

    from backend.db import get_db_connection

    with get_db_connection() as connection:
        with connection.cursor() as cursor:
            validate_embedding_schema(cursor)
            mismatched_count = count_mismatched_model_rows(cursor)

    log_event(
        "INFO",
        "Validated embedding schema and checked model alignment",
        configured_model=RAG_EMBEDDING_MODEL,
        configured_dimensions=RAG_EMBEDDING_DIMENSIONS,
        mismatched_model_rows=mismatched_count,
    )
    return mismatched_count
