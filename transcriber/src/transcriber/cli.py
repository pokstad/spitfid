"""The command line: python -m transcriber <file> [options]."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .audio import AudioError, load, trim
from .harp import KEYS, note_name

# Other spellings of the same keys, so "Bb", "A#" and "bb" all work.
_SPELLINGS = {
    "C": 0, "B#": 0, "C#": 1, "DB": 1, "D": 2, "D#": 3, "EB": 3, "E": 4, "FB": 4, "E#": 5, "F": 5,
    "F#": 6, "GB": 6, "G": 7, "G#": 8, "AB": 8, "A": 9, "A#": 10, "BB": 10, "B": 11, "CB": 11,
}


def harp_key(text: str) -> str:
    """A harp key in any common spelling, as the site names it."""
    norm = text.strip().replace("♭", "b").replace("♯", "#").upper()
    if norm not in _SPELLINGS:
        raise argparse.ArgumentTypeError(f"{text!r} isn't a harp key; use one of {', '.join(KEYS)} (Bb and F# work too)")
    return KEYS[_SPELLINGS[norm]]


def seconds(text: str) -> float:
    """A time in seconds, or as m:ss or h:mm:ss, such as 1:23.5."""
    try:
        parts = [float(p) for p in text.split(":")]
    except ValueError:
        raise argparse.ArgumentTypeError(f"{text!r} isn't a time; give seconds, such as 12.4, or m:ss, such as 1:12.4") from None
    if len(parts) > 3 or any(p < 0 for p in parts):
        raise argparse.ArgumentTypeError(f"{text!r} isn't a time; give seconds, such as 12.4, or m:ss, such as 1:12.4")
    total = 0.0
    for p in parts:
        total = total * 60 + p
    return total


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="python -m transcriber",
        description="Turn a harmonica recording into a transcription: its audio, MIDI and tab in one HTML file.",
        epilog="WAV, FLAC, OGG and MP3 files need nothing else installed. Every other format, such as M4A, needs ffmpeg.",
    )
    p.add_argument("file", help="the recording: WAV, FLAC, OGG, MP3 or anything else ffmpeg reads")
    p.add_argument("--harp", type=harp_key, metavar="KEY", help="the harp's key, such as C, Bb or F#")
    p.add_argument("--from", dest="start", type=seconds, metavar="TIME", help="where the clip starts, in seconds or m:ss (default: the start)")
    p.add_argument("--to", dest="end", type=seconds, metavar="TIME", help="where the clip ends, in seconds or m:ss (default: the end)")
    p.add_argument("-o", "--output", type=Path, metavar="FILE", help="the transcription to write (default: the recording's name, ending in .html)")
    p.add_argument("--title", help="the transcription's title (default: from the file name)")
    p.add_argument("--json", action="store_true", help="print the notes found as JSON, for checking them by hand")
    return p


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    src = Path(args.file)
    output = args.output or src.with_suffix(".html")
    title = args.title or src.stem.replace("-", " ").replace("_", " ").strip().capitalize()
    try:
        clip = trim(load(src), args.start, args.end)
    except AudioError as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    start = args.start or 0.0
    print(f"Title: {title}" + ("" if args.title else " (from the file name)"), file=sys.stderr)
    print(f"Clip: {clip.duration:.2f} seconds from {start:.2f} s, at {clip.rate} Hz", file=sys.stderr)
    if args.harp:
        print(f"Harp: {args.harp}", file=sys.stderr)
    from .pitch import transcribe  # here because librosa is slow to load

    notes = transcribe(clip, args.harp)
    if args.json:
        print(json.dumps([n.as_dict() for n in notes], ensure_ascii=False))
    # A note the harp can't play, or any note without --harp, is shown by name.
    print("Notes: " + (" ".join(n.tab or note_name(n.midi) for n in notes) or "none found"), file=sys.stderr)
    # Better notes (#5 to #8) and writing the transcription to `output` (#9) come next.
    print(f"Writing the transcription to {output} isn't built yet.", file=sys.stderr)
    return 0
