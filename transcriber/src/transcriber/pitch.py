"""Finding the pitch of a clip over time, and a first pass at the notes played.

A note is a stretch of sound at a steady pitch. A note articulated again, with the tongue
or the throat, is a new note: its loudness dips sharply with no change in pitch. A bend or
slide through several pitches still comes out as several notes.
"""

from __future__ import annotations

from dataclasses import dataclass

import librosa
import numpy as np

from .audio import Audio
from .harp import holes_for, note_name, range_for

# Pitch is tracked at this rate. At 22050 Hz, librosa's default, pYIN hears some notes an
# octave low: their period falls halfway between two samples, so two periods fit better.
RATE = 44100
FRAME = 2048  # 46 ms, over 7 cycles of the lowest harp's lowest note
HOP = 256  # 5.8 ms

# A frame counts as silent when it's this much quieter than the clip's loudest moment, or
# quieter than FLOOR (RMS) however quiet the clip is.
QUIET_DB = 35.0
FLOOR = 0.001
LEAP = 0.6  # half steps from the note so far that mean a new note
MIN_CHANGE = 0.035  # seconds a new pitch must last to count
MIN_GAP = 0.02  # seconds of silence that end a note
MIN_NOTE = 0.05  # seconds; anything shorter is dropped
# A note articulated again dips this much below the loudest moment on each side of it,
# within DIP_SPAN seconds. VCSL's vibrato dips by up to 10 dB.
DIP_DB = 14.0
DIP_SPAN = 0.15
# pYIN's confidence in a note, as the median over its frames, from 0 to 1. Breath noise
# can look like a pitch, but only at near-zero confidence.
MIN_CONFIDENCE = 0.1
# How fast the pitch can move, in octaves a second. pYIN's default of 36 suits a voice; a
# harmonica can leap an octave between frames, and was heard staying on the old note.
MAX_RATE = 100.0


@dataclass
class Track:
    """A clip's pitch, frame by frame."""

    times: np.ndarray  # seconds from the clip's start, at each frame's middle
    midi: np.ndarray  # MIDI note number with a fraction; NaN where there's no pitch
    level: np.ndarray  # loudness, as RMS
    confidence: np.ndarray  # that there's a pitch, from 0 to 1


@dataclass
class Note:
    start: float  # seconds from the clip's start
    end: float
    midi: int  # the nearest note
    cents: float  # how far the pitch sits from it: the note's median
    level: float  # loudness, as RMS
    confidence: float  # that it's a note, from 0 to 1
    trace: list[tuple[float, float]]  # (seconds from the clip's start, cents from midi)
    tab: str | None  # None without a harp key, or when the harp can't play it

    def as_dict(self) -> dict:
        """The note as `--json` prints it."""
        return {
            "start": round(self.start, 3), "end": round(self.end, 3), "midi": self.midi, "name": note_name(self.midi),
            "tab": self.tab, "cents": round(self.cents, 1), "level": round(self.level, 4),
            "confidence": round(self.confidence, 2),
            "trace": [[round(t, 3), round(c, 1)] for t, c in self.trace],
        }


def track(clip: Audio, key: str | None = None) -> Track:
    """The clip's pitch over time, listening within the range of a harp in this key."""
    x = clip.samples
    if clip.rate != RATE:
        x = librosa.resample(x, orig_sr=clip.rate, target_sr=RATE)
    if len(x) < FRAME:
        x = np.pad(x, (0, FRAME - len(x)))
    low, high = (librosa.midi_to_hz(m) for m in range_for(key))
    f0, voiced, confidence = librosa.pyin(
        x, fmin=low, fmax=high, sr=RATE, frame_length=FRAME, hop_length=HOP, max_transition_rate=MAX_RATE
    )
    midi = np.where(voiced, librosa.hz_to_midi(np.where(voiced, f0, 440.0)), np.nan)
    # Loudness is read over a shorter window than pitch, so a quick articulation shows.
    level = librosa.feature.rms(y=x, frame_length=FRAME // 4, hop_length=HOP)[0]
    n = min(len(midi), len(level))
    return Track(np.arange(n) * HOP / RATE, midi[:n], level[:n], confidence[:n])


def notes(tr: Track, key: str | None = None) -> list[Note]:
    """The notes in a pitch track, in order."""
    if len(tr.level) == 0:
        return []
    gate = max(FLOOR, float(tr.level.max()) * 10 ** (-QUIET_DB / 20))
    sounding = (tr.level >= gate) & ~np.isnan(tr.midi)
    frame = HOP / RATE
    change, gap = (max(1, round(s / frame)) for s in (MIN_CHANGE, MIN_GAP))
    found: list[list[int]] = []
    now: list[int] = []  # the frames of the note so far
    away: list[int] = []  # frames since that have left its pitch
    silent = 0
    for i, on in enumerate(sounding):
        if not on:
            silent += 1
            if silent == gap:
                found.append(now)
                now, away = [], []
            continue
        silent = 0
        if not now or abs(tr.midi[i] - np.median(tr.midi[now[-40:]])) <= LEAP:
            now.append(i)
            away = []
            continue
        # A new note only once the pitch has settled somewhere else.
        away = [j for j in away if abs(tr.midi[j] - tr.midi[i]) <= LEAP] + [i]
        if len(away) >= change:
            found.append(now)
            now, away = away, []
    found.append(now)
    dips = _dips(tr.level)
    found = [part for frames in found for part in _split(frames, dips)]
    holes = holes_for(key) if key else {}
    out = []
    for frames in found:
        if len(frames) * frame < MIN_NOTE:
            continue
        confidence = float(np.median(tr.confidence[frames]))
        if confidence < MIN_CONFIDENCE:
            continue
        pitch = tr.midi[frames]
        middle = float(np.median(pitch))
        midi = round(middle)
        out.append(
            Note(
                start=float(tr.times[frames[0]]), end=float(tr.times[frames[-1]] + frame), midi=midi, cents=(middle - midi) * 100,
                level=float(np.sqrt(np.mean(tr.level[frames] ** 2))), confidence=confidence,
                trace=[(float(tr.times[j]), float((tr.midi[j] - midi) * 100)) for j in frames], tab=holes.get(midi),
            )
        )
    return out


def _dips(level: np.ndarray) -> list[int]:
    """The frames where a note is articulated again: the bottom of each dip in loudness of
    at least DIP_DB, measured against the loudest moment on each side."""
    db = 20 * np.log10(np.maximum(level, 1e-9))
    w = max(1, round(DIP_SPAN * RATE / HOP))
    padded = np.concatenate([np.full(w, -np.inf), db, np.full(w, -np.inf)])
    windows = np.lib.stride_tricks.sliding_window_view(padded, w)
    before, after = windows[: len(db)].max(axis=1), windows[w + 1 : w + 1 + len(db)].max(axis=1)
    deep = np.minimum(before, after) - db >= DIP_DB
    out, i = [], 0
    while i < len(deep):
        if not deep[i]:
            i += 1
            continue
        j = i
        while j < len(deep) and deep[j]:
            j += 1
        out.append(i + int(np.argmin(db[i:j])))
        i = j
    return out


def _split(frames: list[int], dips: list[int]) -> list[list[int]]:
    """A note's frames, split where it's articulated again."""
    parts, now = [], []
    cuts = iter(d for d in dips if frames and frames[0] < d <= frames[-1])
    cut = next(cuts, None)
    for f in frames:
        while cut is not None and f >= cut:
            if now:
                parts.append(now)
            now, cut = [], next(cuts, None)
        now.append(f)
    return parts + [now]


def transcribe(clip: Audio, key: str | None = None) -> list[Note]:
    """The notes played in a clip, on a harp in this key."""
    return notes(track(clip, key), key)
