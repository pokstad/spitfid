"""The repo's rules for files, checked by `invoke check-files` locally and in CI.

- No file is over MAX_BYTES.
- All audio is FLAC (compressed and lossless), mono, and at most MAX_SECONDS long.
- Every audio file is listed in a SOURCES.md in its own folder, under a `## <file name>`
  heading, saying where it came from, its license and what's played.

These apply to the whole repo, the site and the transcriber alike. The transcriber's
`invoke transcriber.fixture` makes audio fixtures that follow them.
"""

from __future__ import annotations

import re
from pathlib import Path

import soundfile

MAX_BYTES = 1024 * 1024  # 1 MB
MAX_SECONDS = 10.0

# Files with these extensions are audio, and must follow the audio rules.
AUDIO = {
    ".wav", ".wave", ".aif", ".aiff", ".aifc", ".caf", ".w64", ".rf64", ".raw", ".pcm", ".au", ".snd",
    ".flac", ".mp3", ".m4a", ".aac", ".mp4", ".ogg", ".oga", ".opus", ".wma", ".webm", ".amr",
}


def listed(sources: Path) -> set[str]:
    """The file names a SOURCES.md has entries for."""
    if not sources.is_file():
        return set()
    return set(re.findall(r"^## (.+?)\s*$", sources.read_text(), re.MULTILINE))


def check(root: Path, paths: list[str]) -> list[str]:
    """Every way the files at paths (relative to root) break the rules, one line each."""
    problems = []
    for rel in sorted(paths):
        path = root / rel
        if not path.is_file():
            continue
        size = path.stat().st_size
        if size > MAX_BYTES:
            problems.append(f"{rel}: {size / 1024 / 1024:.2f} MB, over the {MAX_BYTES // 1024 // 1024} MB limit for any file")
        if path.suffix.lower() not in AUDIO:
            continue
        if path.name not in listed(path.parent / "SOURCES.md"):
            problems.append(f"{rel}: not listed in {Path(rel).parent / 'SOURCES.md'}; add a `## {path.name}` entry saying where it came from")
        if path.suffix.lower() != ".flac":
            problems.append(f"{rel}: audio must be FLAC; convert it to mono FLAC of at most {MAX_SECONDS:g} seconds")
            continue
        try:
            info = soundfile.info(str(path))
        except (soundfile.LibsndfileError, RuntimeError) as e:
            problems.append(f"{rel}: can't be read as FLAC ({e})")
            continue
        if info.format != "FLAC":
            problems.append(f"{rel}: is {info.format}, not FLAC, despite its name")
        if info.channels != 1:
            problems.append(f"{rel}: has {info.channels} channels; audio must be mono")
        if info.duration > MAX_SECONDS + 1e-6:
            problems.append(f"{rel}: {info.duration:.1f} seconds long, over the {MAX_SECONDS:g}-second limit")
    return problems
