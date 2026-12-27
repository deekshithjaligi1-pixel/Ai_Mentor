import re
from pathlib import Path
import pytest

from backend.services.job_tracker import (
    compute_base_filename,
    get_job_status,
    get_transcript_content,
    job_status,
)


@pytest.mark.parametrize(
    "raw_topic,expected_prefix",
    [
        ("Linear\tAlgebra", "Linear_Algebra_"),
        ("Line 1\nLine 2\r\nLine 3", "Line_1_Line_2_Line_3_"),
        ("   DSA    Sliding   Window   ", "DSA_Sliding_Window_"),
        ("!!!@@@###$$$---...", "topic_"),
        ("गणित\tअध्याय\n१", None),
    ],
)
def test_job_id_whitespace_normalization_and_lookup(
    tmp_path: Path, raw_topic: str, expected_prefix: str | None
) -> None:
    job_id = compute_base_filename(raw_topic)

    assert re.fullmatch(r"[\w-]+", job_id)
    assert 1 <= len(job_id) <= 150
    if expected_prefix is not None:
        assert job_id.startswith(expected_prefix)
    else:
        assert "_" in job_id

    job_status[job_id] = {"status": "completed", "topic": raw_topic}
    try:
        assert get_job_status(job_id)["status"] == "completed"
    finally:
        job_status.pop(job_id, None)

    transcript_dir = tmp_path / "outputs" / "text"
    transcript_dir.mkdir(parents=True, exist_ok=True)
    transcript_filename = f"{job_id}.txt"

    assert re.fullmatch(r"[\w-]+\.txt", transcript_filename)
    assert 6 <= len(transcript_filename) <= 200

    (transcript_dir / transcript_filename).write_text("Transcript body", encoding="utf-8")
    assert get_transcript_content(str(tmp_path), transcript_filename) == {
        "content": "Transcript body"
    }
