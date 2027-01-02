from backend.utils.subtitles import (
    DEFAULT_PROBE_TIMEOUT,
    MediaProbeError,
    MediaProbeTimeoutError,
    build_cues,
    chunk_script,
    get_audio_duration,
    run_ffprobe,
    _escape_vtt_text,
    _fmt,
    _write_subtitle_pair,
)


def write_subtitles(
    script: str,
    audio_path: str,
    out_base: str,
    timing_events: list | None = None,
) -> tuple[str, str]:
    """Create VTT and SRT files, preserving compatibility with existing callers."""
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


__all__ = [
    "DEFAULT_PROBE_TIMEOUT",
    "MediaProbeError",
    "MediaProbeTimeoutError",
    "build_cues",
    "chunk_script",
    "get_audio_duration",
    "run_ffprobe",
    "write_subtitles",
]
