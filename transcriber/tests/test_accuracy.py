"""How accurately notes are found on real harmonicas, from the easiest playing to the hardest.

The tables below hold every case. To add one, add a row. SINGLE plays each recorded note
on its own. PHRASES joins recorded notes into a phrase, so its notes and timing are known
exactly. Levels rise in difficulty; `invoke transcriber.test -k level3` runs one.

The clips are all blow notes, from VCSL (fixtures/audio/vcsl). Bends and draw notes need
recordings of their own.
"""

from dataclasses import dataclass
from functools import cache

import numpy as np
import pytest

from transcriber.audio import Audio, load
from transcriber.harp import holes_for, midi_for
from transcriber.pitch import transcribe

CENTS = 20  # how far a note's pitch can be from the harp's
TIMING = 0.06  # seconds a note's start can be from where it was played

ALL = "1 2 3 4 5 6 7 8 9 10"

# level, harp, how it's played, the holes recorded
SINGLE = [
    (1, "C", "normal", "1 2 4 5 6 7 8 9 10"),
    (1, "F", "normal", "1 2 3 4 5 6 7 9"),
    (2, "C", "soft", ALL),
    (2, "F", "accented", ALL),
    (3, "C", "vibrato", ALL),
    (3, "F", "vibrato", "1 2 3 4 5 6 7 8 10"),
    (3, "F", "hand-vibrato", ALL),
    (4, "F", "staccato-1", ALL),
    (4, "F", "staccato-2", ALL),
]


@dataclass
class Phrase:
    level: int
    name: str
    harp: str
    styles: str  # how each note is played, repeating from the first
    holes: str
    length: float  # seconds each note lasts
    gap: float  # seconds of silence between notes; 0 runs them together
    noise: float | None = None  # background noise, in dB below the phrase


PHRASES = [
    Phrase(5, "spaced-scale", "C", "normal", "4 5 6 7 8 9 10", 0.5, 0.15),
    Phrase(5, "spaced-low", "F", "normal", "1 2 3 4 3 2 1", 0.5, 0.15),
    Phrase(5, "spaced-vibrato", "C", "vibrato", "4 5 6 7 6 5 4", 0.6, 0.15),
    Phrase(6, "joined-arpeggio", "C", "normal", "4 5 6 7 6 5 4", 0.4, 0),
    Phrase(6, "joined-octaves", "C", "normal", "1 4 7 10 7 4 1", 0.4, 0),
    Phrase(6, "joined-vibrato", "F", "vibrato", "1 2 3 4 5 6 7", 0.5, 0),
    Phrase(7, "repeated", "C", "normal", "4 4 4 5 5 5", 0.25, 0.06),
    Phrase(7, "repeated-staccato", "F", "staccato-1 staccato-2", "4 4 5 5 6 6 4 4", 0.2, 0.06),
    Phrase(8, "fast", "C", "normal", "4 5 6 7 6 5 4 5 6 7", 0.12, 0),
    Phrase(8, "mixed-styles", "F", "normal vibrato staccato-1 accented hand-vibrato", "4 5 6 7 6 5 4 3", 0.3, 0.05),
    Phrase(9, "light-noise", "C", "normal", "4 5 6 6 7 6 5 4", 0.3, 0.06, 30),
    Phrase(9, "heavy-noise", "C", "normal", "4 5 6 6 7 6 5 4", 0.3, 0.06, 15),
]


@cache
def clip(audio_dir, harp, hole, style) -> Audio:
    name, _, take = style.partition("-") if style.startswith("staccato") else (style, "", "")
    return load(audio_dir / "vcsl" / (f"{harp.lower()}-blow-{hole}-{name}" + (f"-{take}" if take else "") + ".flac"))


def shown(harp, hole):
    """The tab for a hole's blow note. Hole 3 blow is shown as draw 2, the same pitch."""
    return holes_for(harp)[midi_for(harp, hole)]


def onset(c: Audio) -> int:
    """The sample where a clip's note can first be heard: when it comes within 20 dB of
    its usual loudness. Some clips open with a moment of near-silent breath. This looks
    only at loudness, so it doesn't depend on the pitch tracking being tested."""
    block = c.rate // 200
    n = len(c.samples) // block
    level = np.sqrt(np.mean(c.samples[: n * block].reshape(n, block) ** 2, axis=1))
    return int(np.argmax(level >= np.percentile(level, 75) / 10)) * block


def build(audio_dir, p: Phrase) -> tuple[Audio, list[float]]:
    """The phrase's sound, and when each note starts."""
    styles = p.styles.split()
    parts, starts, at = [np.zeros(4410)], [], 0.1
    for i, hole in enumerate(p.holes.split()):
        c = clip(audio_dir, p.harp, hole, styles[i % len(styles)])
        # Notes run together skip the attack, so there's no dip between them.
        first = int(0.2 * c.rate) if p.gap == 0 else onset(c)
        x = c.samples[first : first + round(p.length * c.rate)].astype(np.float64)
        fade = np.linspace(0, 1, 220)
        x[:220] *= fade
        x[-220:] *= fade[::-1]
        starts.append(at)
        parts += [x, np.zeros(round(p.gap * c.rate))]
        at += (len(x) + len(parts[-1])) / c.rate
    out = np.concatenate([*parts, np.zeros(4410)])
    if p.noise is not None:
        level = np.sqrt(np.mean(out**2)) * 10 ** (-p.noise / 20)
        out = out + np.random.default_rng(1).normal(0, level, len(out))
    return Audio(np.clip(out, -1, 1).astype(np.float32), c.rate), starts


@pytest.mark.parametrize(
    "harp,style,hole",
    [pytest.param(h, s, n, id=f"level{lv}-{h}-{s}-{n}") for lv, h, s, holes in SINGLE for n in holes.split()],
)
def test_single_notes(audio_dir, harp, style, hole):
    got = transcribe(clip(audio_dir, harp, hole, style), harp)
    assert [n.tab for n in got] == [shown(harp, hole)]
    assert got[0].midi == midi_for(harp, hole)
    assert abs(got[0].cents) <= CENTS


@pytest.mark.parametrize("p", [pytest.param(p, id=f"level{p.level}-{p.name}") for p in PHRASES])
def test_phrases(audio_dir, p):
    sound, starts = build(audio_dir, p)
    got = transcribe(sound, p.harp)
    assert [n.tab for n in got] == [shown(p.harp, h) for h in p.holes.split()]
    assert max(abs(n.cents) for n in got) <= CENTS
    assert [n.start for n in got] == pytest.approx(starts, abs=TIMING)


def test_every_clip_is_used(audio_dir):
    used = {f"{h.lower()}-blow-{n}-{s}.flac" for _, h, s, holes in SINGLE for n in holes.split()}
    assert used == {f.name for f in (audio_dir / "vcsl").glob("*.flac")}
