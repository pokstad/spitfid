"""The notes of a 10-hole diatonic harmonica in standard (Richter) tuning, and which hole
each pitch is shown as.

This is a port of the site's site/assets/js/listener/harp.js, so both write the same tab
for the same note. tests/test_harp.py runs that file and checks that they agree. Pitches
are MIDI note numbers: 60 is middle C.
"""

from __future__ import annotations

from functools import cache

KEYS = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"]

# Each hole's blow and draw notes, in half steps above hole 1 blow.
BLOW = [0, 4, 7, 12, 16, 19, 24, 28, 31, 36]
DRAW = [2, 7, 11, 14, 17, 21, 23, 26, 29, 33]


def _layout() -> dict[str, int]:
    """Every tab and its pitch, in half steps above hole 1 blow. A hole bends down from
    its higher reed to just above its lower one. An overblow (holes 1 to 6) is a half
    step above the draw note, and an overdraw (holes 7 to 10) one above the blow note."""
    notes = {}
    for hole, (blow, draw) in enumerate(zip(BLOW, DRAW), 1):
        notes[f"{hole}"] = blow
        notes[f"-{hole}"] = draw
        sign = "-" if draw > blow else ""
        for n in range(1, abs(draw - blow)):
            notes[f"{sign}{hole}" + "'" * n] = max(blow, draw) - n
        if hole <= 6:
            notes[f"{hole}o"] = draw + 1
        else:
            notes[f"-{hole}o"] = blow + 1
    return notes


NOTES = _layout()


def hole1(key: str) -> int:
    """Hole 1 blow on a harp in this key. A C harp's is middle C. Harps from G to B are
    pitched below a C harp and the rest above, as with most makers."""
    i = KEYS.index(key)
    return 60 + (i - 12 if i > 6 else i)


def midi_for(key: str, tab: str) -> int:
    """The MIDI note of a tab on a harp in this key, such as 69 for ("C", "-3''")."""
    return hole1(key) + NOTES[tab]


def _rank(tab: str) -> int:
    """When two holes give the same pitch, the lower rank is shown: plain notes before
    bends, bends before overblows, and draw before blow. So G on a C harp is draw 2, not
    blow 3, as most tab writes it."""
    return (4 if "o" in tab else 2 if "'" in tab else 0) + (0 if tab.startswith("-") else 1)


@cache
def holes_for(key: str) -> dict[int, str]:
    """The tab shown for each MIDI note a harp in this key can play."""
    holes: dict[int, str] = {}
    for tab in sorted(NOTES, key=_rank):
        holes.setdefault(midi_for(key, tab), tab)
    return holes


def range_for(key: str | None) -> tuple[float, float]:
    """The lowest and highest pitches to listen for, a little past the harp's own so they
    can be played flat or sharp. With no key, the range covers every harp."""
    midis = [m for k in ([key] if key else KEYS) for m in holes_for(k)]
    return min(midis) - 2, max(midis) + 2


def note_name(midi: int) -> str:
    """Such as "B♭4"."""
    return f"{KEYS[midi % 12]}{midi // 12 - 1}"
