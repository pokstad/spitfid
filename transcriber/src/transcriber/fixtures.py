"""Making audio fixtures that follow the repo's file rules (tools/files.py at the repo
root): mono FLAC, at most MAX_SECONDS long and MAX_BYTES big, each listed in the
SOURCES.md beside it. `invoke transcriber.fixture` runs make().

MAX_BYTES and MAX_SECONDS repeat the repo's limits, so the transcriber doesn't depend on
the repo's tooling; `invoke check-files` enforces the real ones.
"""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import soundfile

from .audio import Audio, load, trim

MAX_BYTES = 1024 * 1024  # 1 MB
MAX_SECONDS = 10.0
# Fixtures above this rate are resampled down, since harmonica notes top out near 3 kHz.
MAX_RATE = 48000

# Where fixtures go, from the transcriber project's folder.
FIXTURES = Path("tests/fixtures/audio")


def write_flac(path: Path, clip: Audio) -> Audio:
    """Writes the clip as a 16-bit mono FLAC file within the rules, resampling it if
    its rate is over MAX_RATE. Returns what was written."""
    if clip.duration > MAX_SECONDS + 1e-6:
        raise ValueError(f"the clip is {clip.duration:.1f} seconds; fixtures can be at most {MAX_SECONDS:g}")
    if clip.rate > MAX_RATE:
        import librosa

        target = 44100 if clip.rate % 44100 == 0 else MAX_RATE
        clip = Audio(librosa.resample(clip.samples, orig_sr=clip.rate, target_sr=target).astype(np.float32), target)
    path.parent.mkdir(parents=True, exist_ok=True)
    soundfile.write(str(path), np.clip(clip.samples, -1, 1), clip.rate, format="FLAC", subtype="PCM_16")
    if path.stat().st_size > MAX_BYTES:
        path.unlink()
        raise ValueError(f"{path.name} would be over {MAX_BYTES // 1024 // 1024} MB; use a shorter clip")
    return clip


def make(source: Path, name: str, start: float | None, end: float | None, *, root: Path = Path("."), longest: float | None = None, **about: str) -> Path:
    """Makes the fixture `name` (a .flac file in tests/fixtures/audio under root, the
    transcriber project's folder) from part of a recording, and adds its entry to the
    SOURCES.md there, with each of `about` (such as url, license, credit and notes) as
    a line. The name can start with a folder there. longest cuts the clip to at most that
    many seconds, for making many fixtures at once."""
    if not name.endswith(".flac"):
        name += ".flac"
    dst = root / FIXTURES / name
    recording = load(source)
    if longest is not None and end is None and recording.duration > (start or 0) + longest:
        end = (start or 0) + longest
    clip = write_flac(dst, trim(recording, start, end, names=("--start", "--end")))
    name = dst.name
    src = dst.parent / "SOURCES.md"
    text = src.read_text() if src.is_file() else ""
    text = re.sub(rf"^## {re.escape(name)}\n(?:(?!## ).*\n?)*", "", text, flags=re.MULTILINE)
    span = f", {start or 0:g} to {end:g} s" if end is not None else (f", from {start:g} s" if start else "")
    lines = [f"## {name}", f"- From: {Path(source).name}{span}"]
    lines += [f"- {key.capitalize()}: {value}" for key, value in about.items() if value]
    lines.append(f"- Made: mono FLAC, {clip.rate} Hz, {clip.duration:.2f} s")
    src.write_text(text.rstrip() + ("\n\n" if text.strip() else "") + "\n".join(lines) + "\n")
    return dst
