"""The recorded notes the requirements are tested on, and phrases built from them.

The notes are in fixtures/audio/vcsl (blow notes from VCSL) and, once recorded,
fixtures/audio/recorded (draw notes and bends, issue #18).
"""

from functools import cache
from pathlib import Path

import numpy as np

from transcriber.audio import Audio, load
from transcriber.harp import holes_for, midi_for

AUDIO = Path(__file__).parent / "fixtures" / "audio"


@cache
def blow(harp: str, hole: str, style: str) -> Audio:
    """A VCSL blow note, such as blow("C", "5", "vibrato"). Staccato comes in two takes,
    as "staccato-1" and "staccato-2"."""
    return load(AUDIO / "vcsl" / f"{harp.lower()}-blow-{hole}-{style}.flac")


def recorded(harp: str, tab: str) -> Audio:
    """A note recorded for issue #18, such as recorded("C", "-4'"), from
    fixtures/audio/recorded/c-draw-4-bend-1.flac."""
    breath = "draw" if tab.startswith("-") else "blow"
    hole = tab.strip("-'")
    bend = tab.count("'")
    return load(AUDIO / "recorded" / (f"{harp.lower()}-{breath}-{hole}" + (f"-bend-{bend}" if bend else "") + ".flac"))


def shown(harp: str, hole: str) -> str:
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


def phrase(harp: str, holes: list[str], styles: list[str], length: float, gap: float, noise: float | None) -> tuple[Audio, list[float]]:
    """A phrase of blow notes, each lasting length seconds with gap seconds of silence
    between them (0 runs them together), with background noise that many dB below it.
    Returns the sound and when each note starts."""
    parts, starts, at = [np.zeros(4410)], [], 0.1
    for i, hole in enumerate(holes):
        c = blow(harp, hole, styles[i % len(styles)])
        # Notes run together skip the attack, so there's no dip between them.
        first = int(0.2 * c.rate) if gap == 0 else onset(c)
        x = c.samples[first : first + round(length * c.rate)].astype(np.float64)
        fade = np.linspace(0, 1, 220)
        x[:220] *= fade
        x[-220:] *= fade[::-1]
        starts.append(at)
        parts += [x, np.zeros(round(gap * c.rate))]
        at += (len(x) + len(parts[-1])) / c.rate
    out = np.concatenate([*parts, np.zeros(4410)])
    if noise is not None:
        level = np.sqrt(np.mean(out**2)) * 10 ** (-noise / 20)
        out = out + np.random.default_rng(1).normal(0, level, len(out))
    return Audio(np.clip(out, -1, 1).astype(np.float32), c.rate), starts


def held(harp: str, holes: list[str], style: str, length: float = 1.0, gap: float = 0.15) -> tuple[Audio, list[float]]:
    """Blow notes cut from the steady part of each recording, past the attack, each lasting
    length seconds with gap seconds of silence between, so each starts at a known moment.
    Returns the sound and when each note starts."""
    rate = blow(harp, holes[0], style).rate
    parts, starts, at = [np.zeros(4410)], [], 0.1
    fade = np.linspace(0, 1, 220)
    for hole in holes:
        c = blow(harp, hole, style)
        first = onset(c) + int(0.2 * c.rate)
        x = c.samples[first : first + round(length * rate)].astype(np.float64)
        x[:220] *= fade
        x[-220:] *= fade[::-1]
        starts.append(at)
        parts += [x, np.zeros(round(gap * rate))]
        at += (len(x) + len(parts[-1])) / rate
    return Audio(np.concatenate([*parts, np.zeros(4410)]).astype(np.float32), rate), starts


def articulated(harp: str, hole: str, style: str, times: int, every: float = 0.35, dip: float = 0.03, depth: float = 20) -> tuple[Audio, list[float]]:
    """One held blow note, articulated again times - 1 more times with no silence between:
    every `every` seconds its loudness dips by depth dB for dip seconds, as the tongue or
    throat stops the breath for a moment. Returns the sound and when each note starts,
    counting each articulation at the bottom of its dip."""
    c = blow(harp, hole, style)
    first = onset(c)
    x = c.samples[first : first + round(times * every * c.rate)].astype(np.float64)
    gain = np.ones(len(x))
    ramp, floor = round(0.005 * c.rate), 10 ** (-depth / 20)
    starts = [0.1]
    for k in range(1, times):
        mid = round(k * every * c.rate)
        half = round(dip / 2 * c.rate)
        a, b = mid - half, mid + half
        gain[a : a + ramp] = np.linspace(1, floor, ramp)
        gain[a + ramp : b - ramp] = floor
        gain[b - ramp : b] = np.linspace(floor, 1, ramp)
        starts.append(0.1 + mid / c.rate)
    x *= gain
    x[-220:] *= np.linspace(1, 0, 220)
    out = np.concatenate([np.zeros(4410), x, np.zeros(4410)])
    return Audio(out.astype(np.float32), c.rate), starts


def slurred(harp: str, holes: list[str], style: str, length: float = 0.3, fade: float = 0.04) -> tuple[Audio, list[float]]:
    """Blow notes slurred from one hole to the next: each fades into the next over fade
    seconds, as the breath moves between holes, with no break in the sound. Each note
    comes from the steady part of its recording, past the attack. Returns the sound and
    when each note starts, counting each change at the middle of its fade."""
    rate = blow(harp, holes[0], style).rate
    f = round(fade * rate)
    n = round(length * rate)
    out = np.zeros(4410 + len(holes) * n + f + 4410)
    up = np.sin(np.linspace(0, np.pi / 2, f))  # equal power, so the fade doesn't dip
    starts = []
    for k, hole in enumerate(holes):
        c = blow(harp, hole, style)
        first = onset(c) + int(0.2 * c.rate)
        x = c.samples[first : first + n + f].astype(np.float64)
        x[:f] *= up
        x[-f:] *= up[::-1]
        at = 4410 + k * n
        out[at : at + len(x)] += x
        starts.append(at / rate if k == 0 else (at + f / 2) / rate)
    return Audio(np.clip(out, -1, 1).astype(np.float32), rate), starts
