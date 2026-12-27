import os
import subprocess

import pytest

from backend import subtitles as public_subtitles
from backend.subtitles import (
    MediaProbeError,
    MediaProbeTimeoutError,
    build_cues,
    chunk_script,
    get_audio_duration,
    write_subtitles,
    _fmt,
)
from backend.utils import subtitles as utils_subtitles


def test_chunk_script_normalizes_whitespace_and_limits_words():
    chunks = chunk_script("  One   two three four five. Six seven!  ", max_words=3)
    assert chunks == ["One two three", "four five.", "Six seven!"]


def test_build_cues_uses_word_weighting_and_exact_final_duration():
    cues = build_cues("one two. three four five six.", 12.0)
    assert cues == [(0.0, 4.0, "one two."), (4.0, 12.0, "three four five six.")]
    assert build_cues("   ", 5.0) == []


def test_get_audio_duration_invokes_ffprobe(monkeypatch):
    calls = []

    def fake_run(args, **kwargs):
        calls.append((args, kwargs))
        return subprocess.CompletedProcess(args, 0, stdout="20.5\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake_run)
    assert get_audio_duration("lesson.mp3") == 20.5
    assert calls[0][0][0] == "ffprobe"
    assert calls[0][1]["check"] is True
    # Verify default finite timeout is passed to subprocess.run
    assert calls[0][1]["timeout"] == 10.0


# Non-zero exit code should raise a sanitized MediaProbeError instead of raw CalledProcessError
def test_get_audio_duration_propagates_ffprobe_failure(monkeypatch):
    def fake_run(*args, **kwargs):
        raise subprocess.CalledProcessError(1, args[0])

    monkeypatch.setattr(subprocess, "run", fake_run)
    with pytest.raises(MediaProbeError, match="ffprobe exited with non-zero status"):
        get_audio_duration("missing.mp3")


# Hanging ffprobe process should raise MediaProbeTimeoutError after timeout expires
def test_get_audio_duration_timeout(monkeypatch):
    def fake_run(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd=args[0], timeout=10.0)

    monkeypatch.setattr(subprocess, "run", fake_run)
    with pytest.raises(MediaProbeTimeoutError, match="Media probe timed out"):
        get_audio_duration("hang.mp3")


# Missing ffprobe binary on PATH should raise a clear MediaProbeError
def test_get_audio_duration_missing_executable(monkeypatch):
    def fake_run(*args, **kwargs):
        raise FileNotFoundError("ffprobe not found")

    monkeypatch.setattr(subprocess, "run", fake_run)
    with pytest.raises(MediaProbeError, match="ffprobe executable not found"):
        get_audio_duration("audio.mp3")


# Unparseable stdout (like "not_a_float") should raise MediaProbeError
def test_get_audio_duration_invalid_output(monkeypatch):
    def fake_run(*args, **kwargs):
        return subprocess.CompletedProcess(args[0], 0, stdout="not_a_float\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake_run)
    with pytest.raises(MediaProbeError, match="Invalid audio duration output"):
        get_audio_duration("corrupt.mp3")


# Zero duration should be rejected so callers don't mistake a failed probe for empty audio
def test_get_audio_duration_non_positive_duration(monkeypatch):
    def fake_run(*args, **kwargs):
        return subprocess.CompletedProcess(args[0], 0, stdout="0.0\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake_run)
    with pytest.raises(MediaProbeError, match="Invalid audio duration output"):
        get_audio_duration("zero.mp3")


# Callers should be able to override the default probe timeout
def test_get_audio_duration_custom_timeout(monkeypatch):
    calls = []

    def fake_run(args, **kwargs):
        calls.append((args, kwargs))
        return subprocess.CompletedProcess(args, 0, stdout="15.0\n", stderr="")

    monkeypatch.setattr(subprocess, "run", fake_run)
    assert get_audio_duration("custom.mp3", timeout=3.5) == 15.0
    assert calls[0][1]["timeout"] == 3.5


@pytest.mark.parametrize(
    "writer_module",
    [public_subtitles, utils_subtitles],
    ids=["public-entry-point", "utility-entry-point"],
)
def test_write_subtitles_creates_valid_vtt_and_srt(monkeypatch, tmp_path, writer_module):
    monkeypatch.setattr(writer_module, "get_audio_duration", lambda _: 20.0)
    out_base = str(tmp_path / "lesson")
    vtt_path, srt_path = writer_module.write_subtitles(
        "one two. three four.", "audio.mp3", out_base
    )
    vtt = (tmp_path / "lesson.vtt").read_text(encoding="utf-8")
    srt = (tmp_path / "lesson.srt").read_text(encoding="utf-8")
    assert vtt_path.endswith("lesson.vtt")
    assert srt_path.endswith("lesson.srt")
    assert vtt.startswith("WEBVTT\n\n")
    assert "00:00:00.000 --> 00:00:10.000" in vtt
    assert "00:00:10.000 --> 00:00:20.000" in vtt
    assert "1\n00:00:00,000 --> 00:00:10,000" in srt
    assert "2\n00:00:10,000 --> 00:00:20,000" in srt


@pytest.mark.parametrize(
    "seconds, expected_vtt, expected_srt",
    [
        (59.9994, "00:00:59.999", "00:00:59,999"),
        (59.9996, "00:01:00.000", "00:01:00,000"),
        (60.0, "00:01:00.000", "00:01:00,000"),
        (60.0004, "00:01:00.000", "00:01:00,000"),
        (3599.9994, "00:59:59.999", "00:59:59,999"),
        (3599.9996, "01:00:00.000", "01:00:00,000"),
        (3600.0, "01:00:00.000", "01:00:00,000"),
        (3600.0004, "01:00:00.000", "01:00:00,000"),
    ],
)
def test_timestamp_rounding_boundaries(seconds, expected_vtt, expected_srt):
    assert _fmt(seconds, ".") == expected_vtt
    assert _fmt(seconds, ",") == expected_srt


@pytest.mark.parametrize(
    "writer_module",
    [public_subtitles, utils_subtitles],
    ids=["public-entry-point", "utility-entry-point"],
)
@pytest.mark.parametrize("has_previous_pair", [False, True])
def test_second_subtitle_write_failure_preserves_previous_pair(
    monkeypatch, tmp_path, writer_module, has_previous_pair
):
    out_base = str(tmp_path / "lesson")
    vtt_path = tmp_path / "lesson.vtt"
    srt_path = tmp_path / "lesson.srt"
    if has_previous_pair:
        vtt_path.write_text("previous vtt", encoding="utf-8")
        srt_path.write_text("previous srt", encoding="utf-8")

    monkeypatch.setattr(writer_module, "get_audio_duration", lambda _: 20.0)
    real_open = open

    def fail_srt_write(path, *args, **kwargs):
        if str(path).endswith(".srt.tmp"):
            raise OSError("simulated SRT write failure")
        return real_open(path, *args, **kwargs)

    monkeypatch.setattr("builtins.open", fail_srt_write)

    with pytest.raises(OSError, match="simulated SRT write failure"):
        writer_module.write_subtitles("new lesson", "audio.mp3", out_base)

    if has_previous_pair:
        assert vtt_path.read_text(encoding="utf-8") == "previous vtt"
        assert srt_path.read_text(encoding="utf-8") == "previous srt"
    else:
        assert not vtt_path.exists()
        assert not srt_path.exists()
    assert sorted(path.name for path in tmp_path.iterdir()) == sorted(
        path.name for path in (vtt_path, srt_path) if path.exists()
    )


@pytest.mark.parametrize(
    "writer_module",
    [public_subtitles, utils_subtitles],
    ids=["public-entry-point", "utility-entry-point"],
)
@pytest.mark.parametrize("has_previous_pair", [False, True])
def test_second_subtitle_replacement_failure_rolls_back_pair(
    monkeypatch, tmp_path, writer_module, has_previous_pair
):
    out_base = str(tmp_path / "lesson")
    vtt_path = tmp_path / "lesson.vtt"
    srt_path = tmp_path / "lesson.srt"
    if has_previous_pair:
        vtt_path.write_text("previous vtt", encoding="utf-8")
        srt_path.write_text("previous srt", encoding="utf-8")

    monkeypatch.setattr(writer_module, "get_audio_duration", lambda _: 20.0)
    real_replace = os.replace

    def fail_srt_replacement(source, destination):
        if str(destination) == str(srt_path):
            raise OSError("simulated SRT replacement failure")
        return real_replace(source, destination)

    monkeypatch.setattr(os, "replace", fail_srt_replacement)

    with pytest.raises(OSError, match="simulated SRT replacement failure"):
        writer_module.write_subtitles("new lesson", "audio.mp3", out_base)

    if has_previous_pair:
        assert vtt_path.read_text(encoding="utf-8") == "previous vtt"
        assert srt_path.read_text(encoding="utf-8") == "previous srt"
    else:
        assert not vtt_path.exists()
        assert not srt_path.exists()
    assert sorted(path.name for path in tmp_path.iterdir()) == sorted(
        path.name for path in (vtt_path, srt_path) if path.exists()
    )


def test_build_cues_uses_word_boundary_timestamps():
    events = [
        {
            "type": "WordBoundary",
            "offset": 0,
            "duration": 4_000_000,
            "text": "Hello",
        },
        {
            "type": "WordBoundary",
            "offset": 5_000_000,
            "duration": 4_000_000,
            "text": " there.",
        },
        {
            "type": "WordBoundary",
            "offset": 20_000_000,
            "duration": 3_000_000,
            "text": "How",
        },
        {
            "type": "WordBoundary",
            "offset": 23_000_000,
            "duration": 2_000_000,
            "text": " are",
        },
        {
            "type": "WordBoundary",
            "offset": 25_000_000,
            "duration": 3_000_000,
            "text": " you?",
        },
    ]

    cues = build_cues("Hello there. How are you?", 5.0, events)

    assert cues == [
        (0.0, 0.9, "Hello there."),
        (2.0, 2.8, "How are you?"),
    ]


def test_build_cues_falls_back_for_invalid_word_metadata():
    events = [
        {
            "type": "WordBoundary",
            "offset": 10_000_000,
            "duration": 2_000_000,
            "text": "Hello",
        },
        {
            "type": "WordBoundary",
            "offset": 0,
            "duration": 2_000_000,
            "text": "there",
        },
    ]

    cues = build_cues("Hello there.", 5.0, events)

    assert cues == [(0.0, 5.0, "Hello there.")]


def test_build_cues_falls_back_when_metadata_is_missing():
    cues = build_cues("Hello there.", 5.0, None)

    assert cues == [(0.0, 5.0, "Hello there.")]


def test_build_cues_falls_back_for_empty_timing_events():
    assert build_cues("Hello there.", 5.0, []) == [(0.0, 5.0, "Hello there.")]


def test_build_cues_rejects_malformed_word_event():
    events = [
        {
            "type": "WordBoundary",
            "offset": 0,
            "duration": 0,
            "text": "Hello",
        }
    ]
    assert build_cues("Hello there.", 5.0, events) == [(0.0, 5.0, "Hello there.")]


def test_build_cues_clips_events_to_audio_duration():
    events = [
        {
            "type": "WordBoundary",
            "offset": 35_000_000,
            "duration": 20_000_000,
            "text": "Hello",
        }
    ]
    assert build_cues("Hello", 4.0, events) == [(3.5, 4.0, "Hello")]


def test_build_cues_respects_maximum_12_words_per_cue():
    words = [f"word{i}" for i in range(13)]
    events = [
        {
            "type": "WordBoundary",
            "offset": i * 1_000_000,
            "duration": 500_000,
            "text": f" {word}" if i else word,
        }
        for i, word in enumerate(words)
    ]

    cues = build_cues(" ".join(words), 5.0, events)

    assert len(cues) == 2
    assert len(cues[0][2].split()) == 12
    assert len(cues[1][2].split()) == 1


def test_timed_vtt_and_srt_use_identical_cue_timestamps(monkeypatch, tmp_path):
    events = [
        {
            "type": "WordBoundary",
            "offset": 0,
            "duration": 5_000_000,
            "text": "Hello",
        },
        {
            "type": "WordBoundary",
            "offset": 20_000_000,
            "duration": 5_000_000,
            "text": " there.",
        },
    ]

    monkeypatch.setattr("backend.subtitles.get_audio_duration", lambda _: 5.0)

    out_base = str(tmp_path / "timed")
    vtt_path, srt_path = write_subtitles(
        "Hello there.", "audio.mp3", out_base, timing_events=events
    )

    vtt = (tmp_path / "timed.vtt").read_text(encoding="utf-8")
    srt = (tmp_path / "timed.srt").read_text(encoding="utf-8")

    assert "00:00:00.000 --> 00:00:00.500" in vtt
    assert "00:00:02.000 --> 00:00:02.500" in vtt
    assert "00:00:00,000 --> 00:00:00,500" in srt
    assert "00:00:02,000 --> 00:00:02,500" in srt


@pytest.mark.parametrize(
    "offset,event_duration",
    [
        (-1, 1_000_000),
        (0, -1_000_000),
        (float("nan"), 1_000_000),
        (float("inf"), 1_000_000),
        (float("-inf"), 1_000_000),
        (0, float("nan")),
        (0, float("inf")),
        (0, float("-inf")),
        (True, 1_000_000),
        (0, True),
        (0, 0),
    ],
)
def test_build_cues_falls_back_for_invalid_numeric_timing(offset, event_duration):
    events = [
        {
            "type": "WordBoundary",
            "offset": offset,
            "duration": event_duration,
            "text": "Hello",
        }
    ]
    assert build_cues("Hello there.", 5.0, events) == [(0.0, 5.0, "Hello there.")]


def test_build_cues_falls_back_when_all_events_start_after_audio():
    events = [
        {
            "type": "WordBoundary",
            "offset": 60_000_000,
            "duration": 1_000_000,
            "text": "Hello",
        }
    ]

    assert build_cues("Hello there.", 5.0, events) == [(0.0, 5.0, "Hello there.")]


def test_partial_timing_stream_keeps_the_entire_script():
    event = {"type": "WordBoundary", "offset": 0, "duration": 5000000, "text": "Hello"}
    assert build_cues("Hello world", 4, [event]) == build_cues("Hello world", 4)
