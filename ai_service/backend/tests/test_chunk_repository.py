"""Unit tests for the PostgreSQL chunk repository."""

from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest

from backend.config import RAG_EMBEDDING_DIMENSIONS
from backend.repositories.chunk_repository import ChunkRepository


@pytest.fixture
def mock_database():
    """Create a mock database connection, transaction and cursor."""

    cursor = MagicMock()
    cursor.rowcount = 2
    cursor.fetchall.return_value = [
        ("a" * 64,),
        ("b" * 64,),
    ]

    connection = MagicMock()
    connection.cursor.return_value = nullcontext(cursor)
    connection.transaction.return_value = nullcontext()

    connection_provider = MagicMock(return_value=nullcontext(connection))

    repository = ChunkRepository(connection_provider=connection_provider)

    return repository, connection, cursor, connection_provider


def create_chunk(index=0):
    """Create a representative text chunk for repository tests."""

    heading_path = SimpleNamespace(
        course="Python",
        module="Introduction",
        lesson="Variables",
        headings=["Variables"],
    )

    return SimpleNamespace(
        index=index,
        text="Python variables store values.",
        heading_path=heading_path,
        page_range=(1, 2),
        token_estimate=6,
        content_hash="a" * 64,
        embedding_text="Python > Introduction > Variables",
    )


def create_embeddings(count=1):
    """Create valid embedding vectors with configured dimensions."""

    return [[0.1] * RAG_EMBEDDING_DIMENSIONS for _ in range(count)]


def test_replace_source_chunks(mock_database):
    """Test that source chunks are deleted and replaced."""

    repository, connection, cursor, _ = mock_database

    chunk = create_chunk()
    embeddings = create_embeddings()

    result = repository.replace_source_chunks(
        course_id=1,
        source_type="lesson_content",
        source_key=10,
        chunks=[chunk],
        embeddings=embeddings,
        embedding_model="text-embedding-004",
        lesson_id=10,
    )

    assert result == 1

    assert cursor.execute.call_count == 1
    delete_query = cursor.execute.call_args.args[0]

    assert 'DELETE FROM "CourseChunks"' in delete_query

    cursor.executemany.assert_called_once()

    insert_query, rows = cursor.executemany.call_args.args

    assert 'INSERT INTO "CourseChunks"' in insert_query
    assert len(rows) == 1
    assert rows[0][0] == 1
    assert rows[0][1] == 10
    assert rows[0][3] == "lesson_content"
    assert rows[0][4] == "10"

    connection.transaction.assert_called_once()


def test_replace_source_chunks_with_multiple_chunks(mock_database):
    """Test batched insertion of multiple chunks."""

    repository, _, cursor, _ = mock_database

    chunks = [
        create_chunk(0),
        create_chunk(1),
    ]

    embeddings = create_embeddings(count=2)

    result = repository.replace_source_chunks(
        course_id=1,
        source_type="lesson_content",
        source_key=10,
        chunks=chunks,
        embeddings=embeddings,
        embedding_model="text-embedding-004",
        lesson_id=10,
    )

    assert result == 2
    cursor.executemany.assert_called_once()

    _, rows = cursor.executemany.call_args.args
    assert len(rows) == 2


def test_replace_source_chunks_with_empty_chunks(mock_database):
    """Test that an empty replacement deletes existing chunks."""

    repository, _, cursor, _ = mock_database

    result = repository.replace_source_chunks(
        course_id=1,
        source_type="lesson_content",
        source_key=10,
        chunks=[],
        embeddings=[],
        embedding_model="text-embedding-004",
        lesson_id=10,
    )

    assert result == 0
    cursor.execute.assert_called_once()
    cursor.executemany.assert_not_called()


def test_replace_source_chunks_rejects_mismatched_embeddings(
    mock_database,
):
    """Test validation when chunk and embedding counts differ."""

    repository, _, cursor, _ = mock_database

    with pytest.raises(
        ValueError,
        match="Chunk and embedding counts must match",
    ):
        repository.replace_source_chunks(
            course_id=1,
            source_type="lesson_content",
            source_key=10,
            chunks=[create_chunk()],
            embeddings=[],
            embedding_model="text-embedding-004",
            lesson_id=10,
        )

    cursor.execute.assert_not_called()


def test_replace_source_chunks_rejects_invalid_source_type(
    mock_database,
):
    """Test that unsupported source types are rejected."""

    repository, _, cursor, _ = mock_database

    with pytest.raises(
        ValueError,
        match="Unsupported source type",
    ):
        repository.replace_source_chunks(
            course_id=1,
            source_type="invalid",
            source_key=10,
            chunks=[],
            embeddings=[],
            embedding_model="text-embedding-004",
        )

    cursor.execute.assert_not_called()


def test_replace_source_chunks_requires_lesson_id(mock_database):
    """Test that lesson content requires a lesson ID."""

    repository, _, cursor, _ = mock_database

    with pytest.raises(
        ValueError,
        match="lesson_id is required",
    ):
        repository.replace_source_chunks(
            course_id=1,
            source_type="lesson_content",
            source_key=10,
            chunks=[],
            embeddings=[],
            embedding_model="text-embedding-004",
        )

    cursor.execute.assert_not_called()


def test_replace_source_chunks_requires_material_id(mock_database):
    """Test that material content requires a material ID."""

    repository, _, cursor, _ = mock_database

    with pytest.raises(
        ValueError,
        match="material_id is required",
    ):
        repository.replace_source_chunks(
            course_id=1,
            source_type="material",
            source_key="material-1",
            chunks=[],
            embeddings=[],
            embedding_model="text-embedding-004",
        )

    cursor.execute.assert_not_called()


def test_delete_source_chunks(mock_database):
    """Test deleting chunks belonging to one source."""

    repository, _, cursor, _ = mock_database

    result = repository.delete_source_chunks(
        source_type="lesson_content",
        source_key=10,
    )

    assert result == 2
    cursor.execute.assert_called_once()

    query, parameters = cursor.execute.call_args.args

    assert 'DELETE FROM "CourseChunks"' in query
    assert parameters == ("lesson_content", "10")


def test_delete_course_chunks(mock_database):
    """Test deleting all chunks belonging to a course."""

    repository, _, cursor, _ = mock_database

    result = repository.delete_course_chunks(course_id=1)

    assert result == 2
    cursor.execute.assert_called_once()

    query, parameters = cursor.execute.call_args.args

    assert 'DELETE FROM "CourseChunks"' in query
    assert '"courseId" = %s' in query
    assert parameters == (1,)


def test_get_source_chunk_hashes(mock_database):
    """Test retrieving existing content hashes for a source."""

    repository, _, cursor, _ = mock_database

    result = repository.get_source_chunk_hashes(
        source_type="lesson_content",
        source_key=10,
    )

    assert result == {"a" * 64, "b" * 64}

    cursor.execute.assert_called_once()

    query, parameters = cursor.execute.call_args.args

    assert 'SELECT "contentHash"' in query
    assert parameters == ("lesson_content", "10")
    cursor.fetchall.assert_called_once()


def test_update_material_status(mock_database):
    """Test updating a material's indexing status."""

    repository, _, cursor, _ = mock_database

    material_id = uuid4()

    result = repository.update_material_status(
        material_id=material_id,
        status="indexed",
        error_code=None,
        chunk_count=5,
    )

    assert result == 2
    cursor.execute.assert_called_once()

    query, parameters = cursor.execute.call_args.args

    assert 'UPDATE "CourseMaterials"' in query
    assert '"status" = %s' in query
    assert '"chunkCount"' in query
    assert parameters[0] == "indexed"
    assert parameters[1] is None
    assert parameters[2] == 5
    assert parameters[4] == material_id


def test_update_material_status_rejects_invalid_status(mock_database):
    """Test that unsupported material statuses are rejected."""

    repository, _, cursor, _ = mock_database

    with pytest.raises(
        ValueError,
        match="Unsupported material status",
    ):
        repository.update_material_status(
            material_id=uuid4(),
            status="invalid",
        )

    cursor.execute.assert_not_called()


def test_update_material_status_rejects_negative_chunk_count(
    mock_database,
):
    """Test that negative chunk counts are rejected."""

    repository, _, cursor, _ = mock_database

    with pytest.raises(
        ValueError,
        match="chunk_count cannot be negative",
    ):
        repository.update_material_status(
            material_id=uuid4(),
            status="failed",
            chunk_count=-1,
        )

    cursor.execute.assert_not_called()
