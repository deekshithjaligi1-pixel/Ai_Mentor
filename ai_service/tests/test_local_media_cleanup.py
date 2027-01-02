import os
import time
from pathlib import Path

from backend.services import lesson_pipeline


def test_cleanup_expired_media_removes_only_expired_files(tmp_path: Path):
    old_file = tmp_path / "audio" / "old.mp3"
    fresh_file = tmp_path / "video" / "fresh.mp4"
    old_file.parent.mkdir(parents=True)
    fresh_file.parent.mkdir(parents=True)

    old_file.write_bytes(b"old-data")
    fresh_file.write_bytes(b"fresh-data")

    expired_time = time.time() - (lesson_pipeline.LOCAL_MEDIA_RETENTION_SECONDS + 60)
    os.utime(old_file, (expired_time, expired_time))

    removed = lesson_pipeline.cleanup_expired_media(str(tmp_path))

    assert removed == 1
    assert not old_file.exists()
    assert fresh_file.exists()


def test_cleanup_expired_media_missing_dir_returns_zero(tmp_path: Path):
    missing = tmp_path / "does_not_exist"
    assert lesson_pipeline.cleanup_expired_media(str(missing)) == 0


def test_cleanup_expired_media_logs_warning_on_unlink_error(tmp_path: Path, monkeypatch):
    old_file = tmp_path / "old.mp4"
    old_file.write_bytes(b"abc")
    expired_time = time.time() - (lesson_pipeline.LOCAL_MEDIA_RETENTION_SECONDS + 60)
    os.utime(old_file, (expired_time, expired_time))

    logged = []
    monkeypatch.setattr(
        lesson_pipeline,
        "log_event",
        lambda level, message, **kwargs: logged.append((level, message, kwargs)),
    )

    def fail_unlink(self):
        raise OSError("permission denied")

    monkeypatch.setattr(Path, "unlink", fail_unlink)

    removed = lesson_pipeline.cleanup_expired_media(str(tmp_path))

    assert removed == 0
    assert any(level == "WARN" and "expired media" in msg.lower() for level, msg, _ in logged)


def test_get_local_media_size_bytes_sums_nested_files(tmp_path: Path):
    sub = tmp_path / "audio"
    sub.mkdir()
    (tmp_path / "a.txt").write_bytes(b"1234")
    (sub / "b.mp3").write_bytes(b"567890")

    assert lesson_pipeline.get_local_media_size_bytes(str(tmp_path)) == 10
    assert lesson_pipeline.get_local_media_size_bytes(str(tmp_path / "missing")) == 0
