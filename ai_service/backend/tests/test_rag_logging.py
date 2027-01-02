import pytest

from backend.utils import logging_utils


def test_rag_stage_event_emits_allowlisted_fields(caplog):
    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event(
            "INFO",
            "RAG stage event",
            stage="search",
            duration_ms=42.5,
            retrieved=8,
            used=4,
            dropped=4,
            outcome="grounded",
            course_id="course-101",
        )

    assert "RAG stage event" in caplog.text
    assert "stage=search" in caplog.text
    assert "duration_ms=42.5" in caplog.text
    assert "retrieved=8" in caplog.text
    assert "used=4" in caplog.text
    assert "dropped=4" in caplog.text
    assert "outcome=grounded" in caplog.text
    assert "course_id=course-101" in caplog.text


def test_rag_log_event_drops_query_chunk_vectors_and_file_content(caplog):
    secret_query = "SECRET_USER_QUERY_123"
    secret_chunk = "SECRET_CHUNK_TEXT_456"
    secret_vector = [0.123, 0.456, 0.789]
    secret_file = "SECRET_FILE_CONTENT_999"

    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        logging_utils.log_event(
            "INFO",
            "RAG pipeline completed",
            stage="generate",
            outcome="grounded",
            query=secret_query,
            chunk=secret_chunk,
            vector=secret_vector,
            content=secret_file,
        )

    assert "RAG pipeline completed" in caplog.text
    assert "stage=generate" in caplog.text
    assert "outcome=grounded" in caplog.text
    assert secret_query not in caplog.text
    assert secret_chunk not in caplog.text
    assert "0.123" not in caplog.text
    assert secret_file not in caplog.text


def test_track_rag_stage_logs_timing_and_drops_sensitive_fields(caplog):
    secret_query = "DO_NOT_LOG_THIS_QUERY"
    secret_chunk = "DO_NOT_LOG_THIS_CHUNK"

    with caplog.at_level("INFO", logger=logging_utils.logger.name):
        with logging_utils.track_rag_stage("ingest", course_id=7) as meta:
            meta["created"] = 3
            meta["reused"] = 1
            meta["outcome"] = "grounded"
            meta["query"] = secret_query
            meta["chunk"] = secret_chunk

    assert "RAG stage event" in caplog.text
    assert "stage=ingest" in caplog.text
    assert "course_id=7" in caplog.text
    assert "created=3" in caplog.text
    assert "reused=1" in caplog.text
    assert "duration_ms=" in caplog.text
    assert secret_query not in caplog.text
    assert secret_chunk not in caplog.text


def test_track_rag_stage_logs_failed_outcome_on_exception(caplog):
    with caplog.at_level("WARNING", logger=logging_utils.logger.name):
        with pytest.raises(RuntimeError, match="PRIVATE_INTERNAL_ERROR"):
            with logging_utils.track_rag_stage("embed", course_id="course-9"):
                raise RuntimeError("PRIVATE_INTERNAL_ERROR")

    assert "RAG stage event" in caplog.text
    assert "stage=embed" in caplog.text
    assert "outcome=failed" in caplog.text
    assert "course_id=course-9" in caplog.text
    assert "duration_ms=" in caplog.text
    assert "PRIVATE_INTERNAL_ERROR" not in caplog.text
