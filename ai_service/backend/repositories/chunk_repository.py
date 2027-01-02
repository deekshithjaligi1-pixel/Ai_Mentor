"""PostgreSQL repository for storing and managing course chunks."""

from collections.abc import Callable, Sequence
from contextlib import AbstractContextManager
from typing import Any
from uuid import UUID

from psycopg.types.json import Jsonb

from backend.config import RAG_EMBEDDING_DIMENSIONS
from backend.db import get_db_connection
from backend.services.embedding_guards import assert_embedding_batch_lengths


class ChunkRepository:
    """Provides transactional database operations for course chunks."""

    def __init__(
        self,
        connection_provider: Callable[[], AbstractContextManager[Any]] = get_db_connection,
    ) -> None:
        self._connection_provider = connection_provider

    def replace_source_chunks(
        self,
        *,
        course_id: int,
        source_type: str,
        source_key: str | int,
        chunks: Sequence[Any],
        embeddings: Sequence[Sequence[float]],
        embedding_model: str,
        embedding_dimensions: int = RAG_EMBEDDING_DIMENSIONS,
        lesson_id: int | None = None,
        material_id: UUID | None = None,
    ) -> int:
        """Atomically replace every chunk belonging to one source."""

        if source_type not in {"lesson_content", "material"}:
            raise ValueError("Unsupported source type.")

        if len(chunks) != len(embeddings):
            raise ValueError("Chunk and embedding counts must match.")

        if not isinstance(embedding_model, str) or not embedding_model.strip():
            raise ValueError("Embedding model must not be empty.")

        if embedding_dimensions != RAG_EMBEDDING_DIMENSIONS:
            raise ValueError("Embedding dimensions must match the configured database dimensions.")

        if source_type == "lesson_content":
            if lesson_id is None:
                raise ValueError("lesson_id is required for lesson content.")

            if str(source_key) != str(lesson_id):
                raise ValueError("source_key must match lesson_id.")

            if material_id is not None:
                raise ValueError("material_id must not be provided for lesson content.")

        if source_type == "material":
            if material_id is None:
                raise ValueError("material_id is required for material content.")

            if str(source_key) != str(material_id):
                raise ValueError("source_key must match material_id.")

            if lesson_id is not None and lesson_id <= 0:
                raise ValueError("lesson_id must be a positive integer.")

        validated_embeddings = assert_embedding_batch_lengths(
            embeddings,
            expected_dimensions=embedding_dimensions,
        )

        rows = []

        for chunk, embedding in zip(chunks, validated_embeddings, strict=True):
            heading_path = chunk.heading_path

            metadata = {
                "heading_path": {
                    "course": heading_path.course,
                    "module": heading_path.module,
                    "lesson": heading_path.lesson,
                    "headings": heading_path.headings,
                },
                "page_range": chunk.page_range,
                "embedding_text": chunk.embedding_text,
            }

            rows.append(
                (
                    course_id,
                    lesson_id,
                    material_id,
                    source_type,
                    str(source_key),
                    chunk.index,
                    chunk.text,
                    chunk.content_hash,
                    chunk.token_estimate,
                    Jsonb(metadata),
                    embedding,
                    embedding_model,
                    embedding_dimensions,
                )
            )

        query = """
            INSERT INTO "CourseChunks" (
                "courseId",
                "lessonId",
                "materialId",
                "sourceType",
                "sourceKey",
                "chunkIndex",
                "content",
                "contentHash",
                "tokenEstimate",
                "metadata",
                "embedding",
                "embeddingModel",
                "embeddingDimensions"
            )
            VALUES (
                %s, %s, %s, %s, %s, %s, %s,
                %s, %s, %s, %s, %s, %s
            )
        """

        with self._connection_provider() as connection:
            with connection.transaction():
                with connection.cursor() as cursor:
                    cursor.execute(
                        """
                        DELETE FROM "CourseChunks"
                        WHERE "sourceType" = %s
                          AND "sourceKey" = %s
                        """,
                        (source_type, str(source_key)),
                    )

                    if rows:
                        cursor.executemany(query, rows)

        return len(rows)

    def delete_source_chunks(
        self,
        source_type: str,
        source_key: str | int,
    ) -> int:
        """Delete all chunks associated with a source."""

        if source_type not in {"lesson_content", "material"}:
            raise ValueError("Unsupported source type.")

        with self._connection_provider() as connection:
            with connection.transaction():
                with connection.cursor() as cursor:
                    cursor.execute(
                        """
                        DELETE FROM "CourseChunks"
                        WHERE "sourceType" = %s
                          AND "sourceKey" = %s
                        """,
                        (source_type, str(source_key)),
                    )

                    return cursor.rowcount

    def delete_course_chunks(self, course_id: int) -> int:
        """Delete all chunks belonging to a course."""

        with self._connection_provider() as connection:
            with connection.transaction():
                with connection.cursor() as cursor:
                    cursor.execute(
                        """
                        DELETE FROM "CourseChunks"
                        WHERE "courseId" = %s
                        """,
                        (course_id,),
                    )

                    return cursor.rowcount

    def get_source_chunk_hashes(
        self,
        source_type: str,
        source_key: str | int,
    ) -> set[str]:
        """Retrieve existing content hashes for a source."""

        if source_type not in {"lesson_content", "material"}:
            raise ValueError("Unsupported source type.")

        with self._connection_provider() as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT "contentHash"
                    FROM "CourseChunks"
                    WHERE "sourceType" = %s
                      AND "sourceKey" = %s
                    ORDER BY "chunkIndex"
                    """,
                    (source_type, str(source_key)),
                )

                return {str(row[0]).strip() for row in cursor.fetchall()}

    def update_material_status(
        self,
        material_id: UUID,
        status: str,
        *,
        error_code: str | None = None,
        chunk_count: int | None = None,
        indexed_at: Any | None = None,
    ) -> int:
        """Update the indexing status and related fields of a material."""

        allowed_statuses = {"pending", "processing", "indexed", "failed"}

        if status not in allowed_statuses:
            raise ValueError("Unsupported material status.")

        if chunk_count is not None and chunk_count < 0:
            raise ValueError("chunk_count cannot be negative.")

        with self._connection_provider() as connection:
            with connection.transaction():
                with connection.cursor() as cursor:
                    cursor.execute(
                        """
                        UPDATE "CourseMaterials"
                        SET
                            "status" = %s,
                            "errorCode" = %s,
                            "chunkCount" = COALESCE(%s, "chunkCount"),
                            "indexedAt" = COALESCE(%s, "indexedAt"),
                            "updatedAt" = CURRENT_TIMESTAMP
                        WHERE "id" = %s
                        """,
                        (
                            status,
                            error_code,
                            chunk_count,
                            indexed_at,
                            material_id,
                        ),
                    )

                    return cursor.rowcount
