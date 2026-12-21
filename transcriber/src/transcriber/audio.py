"""Loading a recording as mono samples, and trimming it to the clip to analyze.

WAV files are read here directly. FLAC, OGG and MP3 are read with libsndfile, through
the soundfile package. So those need nothing else installed, and the test fixtures,
which are all FLAC, can be read anywhere. Every other format (M4A, AAC and anything
else ffmpeg reads) is decoded by running ffmpeg. Samples are float32 from -1 to 1, at
the recording's own sample rate.
"""

from __future__ import annotations

import json
import shutil
import struct
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile


class AudioError(Exception):
    """A recording that can't be read, or a clip outside it. The message is for the user."""


@dataclass
class Audio:
    samples: np.ndarray  # mono float32, -1 to 1
    rate: int  # samples per second

    @property
    def duration(self) -> float:
        return len(self.samples) / self.rate


# WAVE_FORMAT_PCM, WAVE_FORMAT_IEEE_FLOAT and WAVE_FORMAT_EXTENSIBLE. An extensible
# file names its real format in the first two bytes of its subformat GUID.
PCM, FLOAT, EXTENSIBLE = 1, 3, 0xFFFE


def load(path: str | Path) -> Audio:
    """The recording at path, as mono samples."""
    path = Path(path)
    if not path.is_file():
        raise AudioError(f"{path}: no such file")
    with path.open("rb") as f:
        head = f.read(12)
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return read_wav(path)
    if head[:4] in (b"fLaC", b"OggS") or head[:3] == b"ID3" or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        try:
            return read_soundfile(path)
        except AudioError:
            # libsndfile can't read every variant, such as Opus in some builds: try ffmpeg.
            if not have_ffmpeg():
                raise
    return decode_ffmpeg(path)


def read_soundfile(path: str | Path) -> Audio:
    """A FLAC, OGG or MP3 file read with libsndfile, mixed down to mono."""
    try:
        data, rate = soundfile.read(str(path), dtype="float32", always_2d=True)
    except (soundfile.LibsndfileError, RuntimeError, ValueError) as e:
        raise AudioError(f"{path}: the file is damaged or can't be read ({e})") from None
    if len(data) == 0:
        raise AudioError(f"{path}: no sound found in the file")
    return Audio(np.clip(data.mean(axis=1), -1, 1).astype(np.float32), int(rate))


def read_wav(path: str | Path) -> Audio:
    """A WAV file of 8, 16, 24 or 32-bit integer samples or 32 or 64-bit floats,
    with any number of channels, mixed down to mono."""
    data = Path(path).read_bytes()
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        raise AudioError(f"{path}: not a WAV file")
    fmt = None
    pos = 12
    while pos + 8 <= len(data):
        cid, size = data[pos : pos + 4], struct.unpack_from("<I", data, pos + 4)[0]
        body = data[pos + 8 : pos + 8 + size]
        if cid == b"fmt ":
            if len(body) < 16:
                raise AudioError(f"{path}: its format chunk is cut short")
            tag, channels, rate, _, _, bits = struct.unpack_from("<HHIIHH", body)
            if tag == EXTENSIBLE:
                if len(body) < 26:
                    raise AudioError(f"{path}: its format chunk is cut short")
                tag = struct.unpack_from("<H", body, 24)[0]
            fmt = (tag, channels, rate, bits)
        elif cid == b"data":
            if fmt is None:
                raise AudioError(f"{path}: its sound comes before its format")
            if len(body) < size:
                raise AudioError(f"{path}: the file is cut short")
            return Audio(_samples(body, *fmt, path=path), fmt[2])
        # Chunks are padded to an even length.
        pos += 8 + size + (size & 1)
    raise AudioError(f"{path}: no sound found in the file")


def _samples(body: bytes, tag: int, channels: int, rate: int, bits: int, path) -> np.ndarray:
    if channels < 1 or rate < 1:
        raise AudioError(f"{path}: the file's format is damaged")
    width = bits // 8
    if tag == PCM and bits == 8:
        x = (np.frombuffer(body, np.uint8).astype(np.float32) - 128) / 128
    elif tag == PCM and bits == 16:
        x = np.frombuffer(body[: len(body) // 2 * 2], "<i2").astype(np.float32) / 32768
    elif tag == PCM and bits == 24:
        raw = np.frombuffer(body[: len(body) // 3 * 3], np.uint8).reshape(-1, 3).astype(np.int32)
        v = raw[:, 0] | (raw[:, 1] << 8) | (raw[:, 2] << 16)
        x = (np.where(v >= 1 << 23, v - (1 << 24), v)).astype(np.float32) / (1 << 23)
    elif tag == PCM and bits == 32:
        x = np.frombuffer(body[: len(body) // 4 * 4], "<i4").astype(np.float32) / (1 << 31)
    elif tag == FLOAT and bits in (32, 64):
        x = np.frombuffer(body[: len(body) // width * width], "<f4" if bits == 32 else "<f8").astype(np.float32)
    else:
        raise AudioError(f"{path}: WAV files of {bits}-bit samples in format {tag} can't be read; convert it to 16-bit PCM")
    frames = len(x) // channels
    x = x[: frames * channels].reshape(frames, channels).mean(axis=1)
    return np.clip(x, -1, 1).astype(np.float32)


def have_ffmpeg() -> bool:
    return shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None


def decode_ffmpeg(path: str | Path) -> Audio:
    """Any recording ffmpeg reads, at its own sample rate, mixed down to mono."""
    if not have_ffmpeg():
        raise AudioError(
            f"{path}: only WAV, FLAC, OGG and MP3 files can be read without ffmpeg. "
            "Install it (on a Mac, `brew install ffmpeg`) or convert the file to one of those."
        )
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate", "-of", "json", str(path)],
        capture_output=True,
        text=True,
    )
    try:
        rate = int(json.loads(probe.stdout)["streams"][0]["sample_rate"])
    except (ValueError, KeyError, IndexError, TypeError):
        raise AudioError(f"{path}: no sound found in the file, or it isn't a recording ffmpeg can read") from None
    out = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", str(path), "-map", "0:a:0", "-ac", "1", "-f", "f32le", "-acodec", "pcm_f32le", "-"],
        capture_output=True,
    )
    if out.returncode != 0:
        reason = out.stderr.decode(errors="replace").strip().splitlines()
        raise AudioError(f"{path}: ffmpeg couldn't decode it" + (f" ({reason[-1]})" if reason else ""))
    samples = np.frombuffer(out.stdout[: len(out.stdout) // 4 * 4], "<f4").astype(np.float32)
    if len(samples) == 0:
        raise AudioError(f"{path}: no sound found in the file")
    return Audio(np.clip(samples, -1, 1), rate)


def trim(audio: Audio, start: float | None = None, end: float | None = None, names: tuple[str, str] = ("--from", "--to")) -> Audio:
    """The clip from start to end, in seconds. Either can be left out to mean the
    recording's start or end. names are the options that set them, for error messages."""
    a, b = names
    start = 0.0 if start is None else start
    end = audio.duration if end is None else end
    if start < 0:
        raise AudioError(f"{a} {start:g} is before the start of the recording")
    if start >= audio.duration:
        raise AudioError(f"{a} {start:g} is past the end of the recording, which is {audio.duration:.2f} seconds long")
    if end > audio.duration:
        raise AudioError(f"{b} {end:g} is past the end of the recording, which is {audio.duration:.2f} seconds long")
    if end <= start:
        raise AudioError(f"{b} {end:g} must be after {a} {start:g}")
    i, j = round(start * audio.rate), round(end * audio.rate)
    return Audio(audio.samples[i:j].copy(), audio.rate)
