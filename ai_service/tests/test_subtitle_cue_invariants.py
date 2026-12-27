"""Randomized and edge-case tests for subtitle cue timing invariants.

Verifies that Edge TTS WordBoundary speech events (in 100-nanosecond ticks)
never produce invalid, out-of-order, or overflowing subtitle cues, and that
missing, overlapping, late, or partial streams keep every word of the script.
"""

import math
import random
import re

import pytest

from backend.subtitles import build_cues, write_subtitles

# Edge TTS expresses offsets and durations in 100-nanosecond ticks (10^7 ticks = 1 second).
TICKS_PER_SECOND = 10_000_000
SEEDS = list(range(25))
SAMPLE_WORDS = [
    "hello",
    "lesson",
    "python",
    "vector",
    "timing",
    "caption",
    "audio",
    "stream",
    "model",
    "video",
]


def _normalize_words(text: str) -> str:
    """Strip whitespace and punctuation so we can compare spoken word sequences."""
    return re.sub(r"[\W_]+", "", text.casefold())


def _to_ticks(seconds: float) -> int:
    """Convert seconds to 100-nanosecond Edge TTS ticks."""
    return int(round(seconds * TICKS_PER_SECOND))


def _make_random_script(rng: random.Random, min_words: int = 2, max_words: int = 25) -> str:
    """Build a deterministic random script with occasional sentence punctuation."""
    count = rng.randint(min_words, max_words)
    words = [rng.choice(SAMPLE_WORDS) for _ in range(count)]

    # Sprinkle sentence endings so multi-cue grouping rules are also exercised.
    for i in range(count - 1):
        if rng.random() < 0.2:
            words[i] += rng.choice([".", "!", "?"])

    return " ".join(words)


def _make_valid_events(script: str, rng: random.Random, clip_duration: float) -> list[dict]:
    """Generate ordered Edge TTS WordBoundary events that fit inside clip_duration."""
    words = script.split()
    # Divide the clip evenly with small random gaps so events stay ordered and fit inside the clip.
    slot = clip_duration / len(words)
    events = []

    for i, word in enumerate(words):
        start_sec = i * slot + rng.uniform(0.0, slot * 0.2)
        dur_sec = max(0.01, rng.uniform(slot * 0.3, slot * 0.75))
        events.append(
            {
                "type": "WordBoundary",
                "offset": _to_ticks(start_sec),
                "duration": _to_ticks(dur_sec),
                "text": word,
            }
        )

    return events


def _assert_cue_invariants(
    cues: list[tuple[float, float, str]],
    script: str,
    clip_duration: float,
    seed: int,
) -> None:
    """Assert every cue invariant and include the seed in any failure message."""
    assert cues, f"seed={seed}: expected non-empty cues for non-empty script"

    previous_end = 0.0
    for idx, (start, end, text) in enumerate(cues):
        assert math.isfinite(start), f"seed={seed}, cue={idx}: start is not finite ({start})"
        assert math.isfinite(end), f"seed={seed}, cue={idx}: end is not finite ({end})"
        assert start >= 0.0, f"seed={seed}, cue={idx}: start {start} is negative"
        assert start >= previous_end, (
            f"seed={seed}, cue={idx}: start {start} overlaps previous end {previous_end}"
        )
        assert end > start, f"seed={seed}, cue={idx}: end {end} must be greater than start {start}"
        assert end <= clip_duration, (
            f"seed={seed}, cue={idx}: end {end} exceeds clip duration {clip_duration}"
        )
        assert text.strip(), f"seed={seed}, cue={idx}: cue text should not be blank"
        previous_end = end

    # Make sure no words from the script were dropped or altered.
    cue_words = _normalize_words(" ".join(cue[2] for cue in cues))
    script_words = _normalize_words(script)
    assert cue_words == script_words, (
        f"seed={seed}: script words changed or disappeared ({cue_words!r} != {script_words!r})"
    )


def test_five_second_clip_with_late_and_missing_timing_fits_clip():
    """Issue #1087 example: a 6s late event + missing timing event must still fit a 5s clip."""
    script = "Hello world."
    clip_duration = 5.0
    events = [
        # Ends at 6.0s (4.0s offset + 2.0s duration) on a 5.0s clip.
        {
            "type": "WordBoundary",
            "offset": 40_000_000,
            "duration": 20_000_000,
            "text": "Hello",
        },
        # Second word is missing its timing fields.
        {
            "type": "WordBoundary",
            "text": "world.",
        },
    ]

    cues = build_cues(script, clip_duration, events)

    _assert_cue_invariants(cues, script, clip_duration, seed=0)
    # Missing timing should fall back cleanly to script-based cues.
    assert cues == build_cues(script, clip_duration)


@pytest.mark.parametrize("seed", SEEDS)
def test_randomized_valid_word_boundary_events_preserve_invariants(seed):
    """Valid seeded WordBoundary streams produce ordered, bounded cues with all words."""
    rng = random.Random(seed)
    script = _make_random_script(rng)
    clip_duration = rng.uniform(2.0, 20.0)
    events = _make_valid_events(script, rng, clip_duration)

    cues = build_cues(script, clip_duration, events)

    _assert_cue_invariants(cues, script, clip_duration, seed=seed)


@pytest.mark.parametrize("seed", SEEDS)
def test_randomized_overlapping_speech_events_preserve_invariants(seed):
    """Overlapping WordBoundary events must never create overlapping or misordered cues."""
    rng = random.Random(seed)
    script = _make_random_script(rng)
    clip_duration = rng.uniform(2.0, 20.0)
    events = _make_valid_events(script, rng, clip_duration)

    # Stretch random events or pull starts back slightly so adjacent events overlap.
    for i in range(1, len(events)):
        if rng.random() < 0.5:
            prev_offset = events[i - 1]["offset"]
            prev_dur = events[i - 1]["duration"]
            # Pull current start inside previous word's duration while keeping offsets non-decreasing.
            events[i]["offset"] = prev_offset + int(prev_dur * rng.uniform(0.1, 0.7))

    cues = build_cues(script, clip_duration, events)

    _assert_cue_invariants(cues, script, clip_duration, seed=seed)


@pytest.mark.parametrize("seed", SEEDS)
def test_randomized_late_speech_events_never_exceed_clip_duration(seed):
    """Events ending past clip_duration (or starting after it) must fit inside the clip."""
    rng = random.Random(seed)
    script = _make_random_script(rng)
    clip_duration = rng.uniform(2.0, 15.0)
    events = _make_valid_events(script, rng, clip_duration)

    # Extend the last event well past the clip end (and occasionally push it completely past the end).
    last_event = events[-1]
    if rng.random() < 0.5:
        # Starts inside the clip, ends beyond clip_duration.
        last_event["duration"] = _to_ticks(clip_duration + rng.uniform(1.0, 5.0))
    else:
        # Starts strictly after clip_duration; fallback must keep the word inside the clip.
        last_event["offset"] = _to_ticks(clip_duration + rng.uniform(0.5, 3.0))

    cues = build_cues(script, clip_duration, events)

    _assert_cue_invariants(cues, script, clip_duration, seed=seed)


@pytest.mark.parametrize("seed", SEEDS)
def test_randomized_missing_or_unusable_events_match_fallback(seed):
    """Corrupted, missing-field, or out-of-order events must fall back to script-based cues."""
    rng = random.Random(seed)
    script = _make_random_script(rng)
    clip_duration = rng.uniform(1.0, 15.0)
    events = _make_valid_events(script, rng, clip_duration)

    # Pick one event and corrupt it in a seeded way.
    target = events[rng.randrange(len(events))]
    failure_kind = rng.choice(["missing_offset", "missing_duration", "negative", "zero_dur", "nan"])
    if failure_kind == "missing_offset":
        target.pop("offset", None)
    elif failure_kind == "missing_duration":
        target.pop("duration", None)
    elif failure_kind == "negative":
        target["offset"] = -rng.randint(1, 50_000)
    elif failure_kind == "zero_dur":
        target["duration"] = 0
    else:
        target["duration"] = float("nan")

    cues = build_cues(script, clip_duration, events)
    expected_fallback = build_cues(script, clip_duration)

    assert cues == expected_fallback, (
        f"seed={seed}, failure_kind={failure_kind}: unusable metadata did not match fallback"
    )
    _assert_cue_invariants(cues, script, clip_duration, seed=seed)


@pytest.mark.parametrize("seed", SEEDS)
def test_partial_stream_omitting_last_word_matches_fallback(seed):
    """A partial WordBoundary stream missing the final word must fall back cleanly."""
    rng = random.Random(seed)
    script = _make_random_script(rng, min_words=2)
    clip_duration = rng.uniform(2.0, 15.0)
    events = _make_valid_events(script, rng, clip_duration)

    # Drop the final word event to simulate a truncated speech boundary stream.
    partial_events = events[:-1]

    cues = build_cues(script, clip_duration, partial_events)
    expected_fallback = build_cues(script, clip_duration)

    assert cues == expected_fallback, (
        f"seed={seed}: partial stream should match script-based fallback without timing events"
    )
    _assert_cue_invariants(cues, script, clip_duration, seed=seed)


def test_write_subtitles_keeps_bounded_cues_with_randomized_partial_stream(monkeypatch, tmp_path):
    """End-to-end check on write_subtitles when timing stream omits the last word."""
    rng = random.Random(1087)
    script = _make_random_script(rng, min_words=4, max_words=10)
    clip_duration = 5.0
    events = _make_valid_events(script, rng, clip_duration)[:-1]

    monkeypatch.setattr("backend.subtitles.get_audio_duration", lambda _: clip_duration)
    out_base = str(tmp_path / "partial_lesson")
    fallback_base = str(tmp_path / "fallback_lesson")
    vtt_path, srt_path = write_subtitles(script, "audio.mp3", out_base, timing_events=events)
    write_subtitles(script, "audio.mp3", fallback_base)

    vtt_text = (tmp_path / "partial_lesson.vtt").read_text(encoding="utf-8")
    srt_text = (tmp_path / "partial_lesson.srt").read_text(encoding="utf-8")

    assert vtt_path.endswith("partial_lesson.vtt")
    assert srt_path.endswith("partial_lesson.srt")
    # Partial stream output must match fallback subtitles generated without timing events.
    assert vtt_text == (tmp_path / "fallback_lesson.vtt").read_text(encoding="utf-8")
    assert srt_text == (tmp_path / "fallback_lesson.srt").read_text(encoding="utf-8")
    # Make sure every word from the script appears in the rendered subtitle files.
    for word in script.split():
        assert word in vtt_text
        assert word in srt_text
