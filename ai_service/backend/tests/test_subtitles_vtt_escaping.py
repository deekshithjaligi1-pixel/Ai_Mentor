import html
from pathlib import Path
from unittest.mock import patch

import pytest

from backend import subtitles as legacy_subtitles
from backend.utils import subtitles as utils_subtitles

FIXTURES = [
    "Use <b> for bold in HTML.",
    "Check if a < b and c > d.",
    "Literal entity &amp; must stay five characters.",
    "Mix <script>, a < b, and &amp; together.",
]


def _parse_vtt_cues(vtt_text: str) -> list[tuple[str, str]]:
    """Parse (timing, unescaped_text) pairs from WebVTT output."""
    blocks = [b.strip() for b in vtt_text.strip().split("\n\n") if b.strip()]
    assert blocks[0] == "WEBVTT"
    cues = []
    for block in blocks[1:]:
        timing, text = block.split("\n", 1)
        cues.append((timing, html.unescape(text)))
    return cues


def _parse_srt_cues(srt_text: str) -> list[tuple[str, str]]:
    """Parse (timing, raw_text) pairs from SRT output."""
    blocks = [b.strip() for b in srt_text.strip().split("\n\n") if b.strip()]
    cues = []
    for block in blocks:
        _, timing, text = block.split("\n", 2)
        cues.append((timing, text))
    return cues


@pytest.mark.parametrize(
    "writer_module",
    [legacy_subtitles, utils_subtitles],
    ids=["backend.subtitles", "backend.utils.subtitles"],
)
@pytest.mark.parametrize("script", FIXTURES)
def test_vtt_escapes_literal_code_and_preserves_srt(tmp_path: Path, writer_module, script: str):
    out_base = str(tmp_path / "caption")
    with patch.object(writer_module, "get_audio_duration", return_value=4.0):
        vtt_path, srt_path = writer_module.write_subtitles(script, "dummy.wav", out_base)

    vtt_raw = Path(vtt_path).read_text(encoding="utf-8")
    srt_raw = Path(srt_path).read_text(encoding="utf-8")

    # VTT timing lines stay untouched and unescaped cue text matches original
    vtt_cues = _parse_vtt_cues(vtt_raw)
    assert len(vtt_cues) == 1
    vtt_timing, vtt_decoded = vtt_cues[0]
    assert vtt_timing == "00:00:00.000 --> 00:00:04.000"
    assert vtt_decoded == script

    # Raw VTT body must escape &, <, >
    vtt_body = vtt_raw.split("\n", 3)[3]
    if "<" in script:
        assert "&lt;" in vtt_body
    if ">" in script:
        assert "&gt;" in vtt_body
    if "&amp;" in script:
        assert "&amp;amp;" in vtt_body

    # SRT output stays completely untouched
    srt_cues = _parse_srt_cues(srt_raw)
    assert len(srt_cues) == 1
    srt_timing, srt_text = srt_cues[0]
    assert srt_timing == "00:00:00,000 --> 00:00:04,000"
    assert srt_text == script
