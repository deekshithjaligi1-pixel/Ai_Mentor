import math
import os
import re
import shutil
import subprocess
import tempfile
from typing import Any

# Default timeout in seconds for ffprobe calls so corrupted files cannot hang the pipeline
DEFAULT_PROBE_TIMEOUT = 10.0
TICKS_PER_SECOND = 10_000_000
MAX_WORDS_PER_CUE = 12
MAX_PAUSE_BETWEEN_WORDS = 0.75


class MediaProbeError(RuntimeError):
    """Raised when media probing (ffprobe) fails, times out, or produces invalid output."""

    pass


# Subclass TimeoutError so existing helpers like short_error() classify probe timeouts as "timeout"
class MediaProbeTimeoutError(MediaProbeError, TimeoutError):
    """Raised specifically when ffprobe execution times out."""

    pass


def run_ffprobe(
    cmd: list[str],
    timeout: float = DEFAULT_PROBE_TIMEOUT,
    subprocess_mod: Any = subprocess,
) -> subprocess.CompletedProcess:
    """Execute ffprobe with a finite timeout and sanitized internal error handling.

    Args:
        cmd: Full ffprobe command and arguments list.
        timeout: Maximum duration in seconds to wait for ffprobe (default: 10.0s).
        subprocess_mod: Subprocess module to use (allows dependency injection in tests).

    Returns:
        subprocess.CompletedProcess: Completed probe process result.

    Raises:
        MediaProbeTimeoutError: If ffprobe execution times out.
        MediaProbeError: If ffprobe is missing, fails, or exits with a non-zero code.
    """
    try:
        # Always enforce a finite timeout so ffprobe cannot block a worker thread forever
        return subprocess_mod.run(
            cmd,
            capture_output=True,
            text=True,
            check=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as exc:
        # Raise controlled timeout error without echoing command args or file paths
        raise MediaProbeTimeoutError("Media probe timed out") from exc
    except FileNotFoundError as exc:
        # Raised when ffprobe binary is not installed or missing from PATH
        raise MediaProbeError("ffprobe executable not found") from exc
    except subprocess.CalledProcessError as exc:
        # Use a fixed message so raw stderr and local filesystem paths are never leaked
        raise MediaProbeError("ffprobe exited with non-zero status") from exc


def get_audio_duration(
    audio_path: str,
    timeout: float = DEFAULT_PROBE_TIMEOUT,
    subprocess_mod: Any = subprocess,
) -> float:
    """Return the duration of an audio file in seconds using ffprobe with a bounded timeout.

    Args:
        audio_path: Path to the audio file.
        timeout: Maximum duration in seconds to wait for ffprobe (default: 10.0s).
        subprocess_mod: Subprocess module to use (allows dependency injection in tests).

    Returns:
        float: Audio duration in seconds (strictly positive).

    Raises:
        MediaProbeTimeoutError: If ffprobe times out.
        MediaProbeError: If ffprobe fails, executable is missing, or duration is invalid/non-positive.
    """
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        audio_path,
    ]
    result = run_ffprobe(cmd, timeout=timeout, subprocess_mod=subprocess_mod)
    raw_output = result.stdout.strip() if result.stdout else ""
    try:
        duration = float(raw_output)
        # Reject non-finite, zero, or negative durations so bad probes are never treated as real audio
        if not math.isfinite(duration) or duration <= 0:
            raise ValueError("Duration must be finite and positive")
        return duration
    except (ValueError, TypeError) as exc:
        raise MediaProbeError("Invalid audio duration output from probe") from exc


def chunk_script(text: str, max_words: int = MAX_WORDS_PER_CUE) -> list[str]:
    text = re.sub(r"\s+", " ", text).strip()
    if not text or max_words < 1:
        return []

    chunks = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        words = sentence.split()
        for i in range(0, len(words), max_words):
            chunks.append(" ".join(words[i : i + max_words]))
    return chunks


def _fallback_cues(
    script: str,
    duration: float,
) -> list[tuple[float, float, str]]:
    chunks = chunk_script(script)
    total_words = sum(len(chunk.split()) for chunk in chunks)

    if total_words == 0 or duration <= 0:
        return []

    cues = []
    current = 0.0

    for index, chunk in enumerate(chunks):
        share = len(chunk.split()) / total_words * duration
        end = duration if index == len(chunks) - 1 else current + share
        cues.append((current, end, chunk))
        current = end

    return cues


def _join_event_text(parts: list[str]) -> str:
    """Join Edge TTS word fragments without damaging punctuation."""
    result = ""

    for part in parts:
        if not result:
            result = part
        elif (
            part[:1].isspace()
            or result[-1:].isspace()
            or re.match(r"^[,.;:!?%)\]}]", part)
            or result[-1:] in "([{"
        ):
            result += part
        else:
            result += " " + part

    return re.sub(r"\s+", " ", result).strip()


def _word_events_to_cues(
    events: list,
    duration: float,
    max_words: int = MAX_WORDS_PER_CUE,
) -> list[tuple[float, float, str]] | None:
    """
    Convert Edge TTS WordBoundary events into subtitle cues.

    Edge TTS offsets and durations use 100-nanosecond ticks.
    Returns None when metadata is unusable, allowing fallback timing.
    """
    if not isinstance(events, (list, tuple)) or duration <= 0:
        return None

    word_events = [
        event for event in events if isinstance(event, dict) and event.get("type") == "WordBoundary"
    ]

    if not word_events:
        return None

    normalized = []
    previous_start = -1.0

    for event in word_events:
        offset = event.get("offset")
        event_duration = event.get("duration")
        text = event.get("text")

        if (
            isinstance(offset, bool)
            or not isinstance(offset, (int, float))
            or isinstance(event_duration, bool)
            or not isinstance(event_duration, (int, float))
            or not isinstance(text, str)
            or not text.strip()
            or not math.isfinite(offset)
            or not math.isfinite(event_duration)
            or offset < 0
            or event_duration <= 0
        ):
            return None

        start = offset / TICKS_PER_SECOND
        end = (offset + event_duration) / TICKS_PER_SECOND

        # Reject out-of-order metadata instead of producing bad subtitles.
        if start < previous_start:
            return None

        previous_start = start

        if start >= duration:
            continue

        end = min(end, duration)
        if end <= start:
            continue

        normalized.append((start, end, text))

    if not normalized:
        return None

    cues = []
    group = []
    group_words = 0

    def flush_group():
        nonlocal group, group_words

        if not group:
            return

        cue_text = _join_event_text([item[2] for item in group])
        if cue_text:
            cues.append(
                (
                    group[0][0],
                    max(item[1] for item in group),
                    cue_text,
                )
            )

        group = []
        group_words = 0

    for event in normalized:
        start, end, text = event
        word_count = max(1, len(text.split()))

        # Split subtitle cues when speech contains a meaningful pause.
        if group and start - group[-1][1] > MAX_PAUSE_BETWEEN_WORDS:
            flush_group()

        if group and group_words + word_count > max_words:
            flush_group()

        group.append(event)
        group_words += word_count

        # Preserve sentence breaks as well as the 12-word limit.
        if text.strip().endswith((".", "!", "?")):
            flush_group()

    flush_group()

    # Validate the resulting cue sequence.
    previous_end = 0.0
    for start, end, text in cues:
        if (
            not math.isfinite(start)
            or not math.isfinite(end)
            or start < previous_end
            or end <= start
            or end > duration
            or not text
        ):
            return None
        previous_end = end

    return cues or None


def build_cues(
    script: str,
    duration: float,
    timing_events: list | None = None,
) -> list[tuple[float, float, str]]:
    if not isinstance(script, str) or not script.strip():
        return []

    if (
        isinstance(duration, bool)
        or not isinstance(duration, (int, float))
        or not math.isfinite(duration)
        or duration <= 0
    ):
        return []

    if timing_events is not None:
        timed_cues = _word_events_to_cues(timing_events, duration)
        if timed_cues is not None:
            # A partial event stream must never drop words from the transcript.
            def words(text):
                return re.sub(r"[\W_]+", "", text.casefold())

            if words(" ".join(cue[2] for cue in timed_cues)) == words(script):
                return timed_cues

    return _fallback_cues(script, duration)


def _fmt(seconds: float, sep: str) -> str:
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02}{sep}{ms:03}"


def _create_temp_path(destination: str, suffix: str) -> str:
    directory = os.path.dirname(os.path.abspath(destination))
    name, _ = os.path.splitext(os.path.basename(destination))
    descriptor, path = tempfile.mkstemp(
        prefix=f".{name}.",
        suffix=suffix,
        dir=directory,
    )
    os.close(descriptor)
    return path


def _escape_vtt_text(text: str) -> str:
    """Escape literal WebVTT cue text so tags and entities render verbatim."""
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _write_subtitle_pair(
    vtt_path: str,
    vtt_content: str,
    srt_path: str,
    srt_content: str,
) -> None:
    staged_paths = []
    vtt_backup = None
    vtt_replaced = False

    try:
        vtt_temp = _create_temp_path(vtt_path, ".vtt.tmp")
        staged_paths.append(vtt_temp)
        with open(vtt_temp, "w", encoding="utf-8") as file:
            file.write(vtt_content)

        srt_temp = _create_temp_path(srt_path, ".srt.tmp")
        staged_paths.append(srt_temp)
        with open(srt_temp, "w", encoding="utf-8") as file:
            file.write(srt_content)

        if os.path.exists(vtt_path):
            vtt_backup = _create_temp_path(vtt_path, ".vtt.backup")
            staged_paths.append(vtt_backup)
            shutil.copy2(vtt_path, vtt_backup)

        os.replace(vtt_temp, vtt_path)
        vtt_replaced = True
        staged_paths.remove(vtt_temp)

        os.replace(srt_temp, srt_path)
        staged_paths.remove(srt_temp)
    except Exception:
        if vtt_replaced:
            try:
                if vtt_backup is None:
                    os.unlink(vtt_path)
                else:
                    os.replace(vtt_backup, vtt_path)
                    staged_paths.remove(vtt_backup)
            except OSError as rollback_error:
                raise RuntimeError(
                    "Subtitle pair write failed and the previous VTT could not be restored."
                ) from rollback_error
        raise
    finally:
        for path in staged_paths:
            try:
                os.unlink(path)
            except FileNotFoundError:
                pass


def write_subtitles(
    script: str,
    audio_path: str,
    out_base: str,
    timing_events: list | None = None,
) -> tuple[str, str]:
    """Create VTT and SRT files from the same subtitle cues."""
    duration = get_audio_duration(audio_path)
    cues = build_cues(script, duration, timing_events)

    vtt_path = out_base + ".vtt"
    srt_path = out_base + ".srt"

    vtt_content = "WEBVTT\n\n" + "".join(
        f"{_fmt(start, '.')} --> {_fmt(end, '.')}\n{_escape_vtt_text(text)}\n\n"
        for start, end, text in cues
    )

    srt_content = "".join(
        f"{index}\n{_fmt(start, ',')} --> {_fmt(end, ',')}\n{text}\n\n"
        for index, (start, end, text) in enumerate(cues, 1)
    )
    _write_subtitle_pair(vtt_path, vtt_content, srt_path, srt_content)

    return vtt_path, srt_path
