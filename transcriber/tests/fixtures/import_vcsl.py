"""Makes the fixtures in audio/vcsl from the harmonicas in VCSL, the Versilian Community
Sample Library (CC0). Run by `invoke transcriber.vcsl-fixtures <folder>`, where the folder
holds the Special 20 "Sustains" WAV files from COMMIT, at any depth.

VCSL names notes an octave below their real pitch: its C3 is middle C. Every sample is a
blow note. Its "Releases" (only the tail after each note) and its Super 64 (a chromatic
harmonica, laid out differently) aren't used.
"""

import re
import sys
from pathlib import Path

from transcriber.fixtures import make

COMMIT = "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"
URL = f"https://github.com/sgossner/VCSL/tree/{COMMIT}/Aerophones/Free%20Aerophones/Harmonica-Hohner-Special20-"
SECONDS = 1.5  # enough of each held note, to keep the repo small

STYLES = {"Normal": "normal", "Soft": "soft", "Accented": "accented", "Vib": "vibrato", "HandVib": "hand-vibrato", "Stac": "staccato"}
# VCSL's name for each harp's blow notes, holes 1 to 10.
HOLES = {"C": "C3 E3 G3 C4 E4 G4 C5 E5 G5 C6".split(), "F": "F3 A3 C4 F4 A4 C5 F5 A5 C6 F6".split()}
HEADER = """# Where each clip in this folder came from

Single blow notes on Hohner Special 20 harps in C and F, from VCSL, the Versilian Community Sample Library. Made by `invoke transcriber.vcsl-fixtures`, which keeps the first 1.5 seconds of each.

Each is named harp, breath, hole, then how it's played: `c-blow-5-vibrato.flac`.
"""


def main(folder: Path) -> None:
    root = Path(__file__).parents[2]
    sources = root / "tests/fixtures/audio/vcsl/SOURCES.md"
    sources.parent.mkdir(parents=True, exist_ok=True)
    sources.write_text(HEADER)
    clips = []
    for path in folder.rglob("Hohner-Special20*.wav"):
        m = re.fullmatch(r"Hohner-Special20(-F)?_(\w+?)_([A-G]\d)(?:_rr(\d))?", path.stem)
        if not m or m[2] not in STYLES:
            continue
        harp = "F" if m[1] else "C"
        hole = HOLES[harp].index(m[3]) + 1
        clips.append((harp, list(STYLES).index(m[2]), hole, m[4] or "", path))
    for harp, style, hole, take, path in sorted(clips):
        words = list(STYLES.values())[style]
        name = f"vcsl/{harp.lower()}-blow-{hole}-{words}" + (f"-{take}" if take else "")
        make(path, name, None, None, root=root, longest=SECONDS, url=URL + harp, license="CC0 1.0", notes=f"{harp} harp, hole {hole} blow, {words.replace('-', ' ')}")
    print(f"Made {len(clips)} clips")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
