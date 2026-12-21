"""Makes the synthesized audio fixtures in tests/fixtures/audio. Run it again after
changing it, with `invoke transcriber.synth-fixtures`.

The files it writes are kept in the repo, so the tests don't depend on it.
"""

from pathlib import Path

import numpy as np

HERE = Path(__file__).parent / "audio"
RATE = 44100


def tone(midi: float, seconds: float, rate: int = RATE) -> np.ndarray:
    """A reedy tone, roughly like a held harmonica note, with a soft start and end."""
    t = np.arange(round(seconds * rate)) / rate
    f = 440 * 2 ** ((midi - 69) / 12)
    phase = 2 * np.pi * f * t
    x = sum(np.sin(phase * h) / (h if h % 2 else 1.6 * h) for h in range(1, 7))
    env = np.minimum(1, t / 0.03) * np.minimum(1, (seconds - t) / 0.05)
    return (0.3 * x * env).astype(np.float32)


def write_wav16(path: Path, samples: np.ndarray, rate: int = RATE) -> None:
    """A 16-bit mono WAV file. WAV isn't allowed in the repo, so tests use this to
    make WAV files in a temporary folder."""
    pcm = (np.clip(samples, -1, 1) * 32767).astype("<i2").tobytes()
    head = b"RIFF" + (36 + len(pcm)).to_bytes(4, "little") + b"WAVE"
    fmt = b"fmt " + (16).to_bytes(4, "little") + (1).to_bytes(2, "little") + (1).to_bytes(2, "little")
    fmt += rate.to_bytes(4, "little") + (rate * 2).to_bytes(4, "little") + (2).to_bytes(2, "little") + (16).to_bytes(2, "little")
    path.write_bytes(head + fmt + b"data" + len(pcm).to_bytes(4, "little") + pcm)


def main() -> None:
    from transcriber.audio import Audio
    from transcriber.fixtures import write_flac

    # Hole 6 blow on a C harp (G5) for one second: the clip every decoding test uses.
    # Its entry in SOURCES.md is kept by hand.
    write_flac(HERE / "tone.flac", Audio(tone(79, 1.0), RATE))


if __name__ == "__main__":
    main()
