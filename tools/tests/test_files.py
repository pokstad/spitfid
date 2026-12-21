"""The repo's file rules (invoke check-files)."""

import numpy as np
import pytest
import soundfile

from tools.files import MAX_BYTES, check

RATE = 44100


def noise(seconds, channels=1, rate=RATE):
    rng = np.random.default_rng(1)
    return rng.uniform(-0.5, 0.5, (round(seconds * rate), channels)).astype(np.float32)


def put(root, rel, samples, rate=RATE, fmt="FLAC", subtype="PCM_16", listed=True):
    """Writes an audio file, and lists it in its folder's SOURCES.md unless told not to."""
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    soundfile.write(str(path), samples, rate, format=fmt, subtype=subtype)
    if listed:
        sources = path.parent / "SOURCES.md"
        sources.write_text((sources.read_text() if sources.exists() else "# Sources\n") + f"\n## {path.name}\n- License: CC0\n")
    return str(rel)


def test_a_good_file_passes(tmp_path):
    assert check(tmp_path, [put(tmp_path, "a/ok.flac", noise(2)), "a/SOURCES.md"]) == []


def test_any_file_over_the_limit_fails(tmp_path):
    (tmp_path / "big.js").write_bytes(b"x" * (MAX_BYTES + 1))
    (tmp_path / "fine.js").write_bytes(b"x" * MAX_BYTES)
    problems = check(tmp_path, ["big.js", "fine.js"])
    assert len(problems) == 1 and "big.js" in problems[0] and "1 MB" in problems[0]


@pytest.mark.parametrize("name,fmt,subtype", [("x.wav", "WAV", "PCM_16"), ("x.aiff", "AIFF", "PCM_16"), ("x.ogg", "OGG", "VORBIS"), ("x.mp3", "MP3", "MPEG_LAYER_III")])
def test_audio_that_isnt_flac_fails(tmp_path, name, fmt, subtype):
    problems = check(tmp_path, [put(tmp_path, name, noise(1), fmt=fmt, subtype=subtype)])
    assert len(problems) == 1 and "must be FLAC" in problems[0]


def test_a_wav_renamed_flac_fails(tmp_path):
    problems = check(tmp_path, [put(tmp_path, "fake.flac", noise(1), fmt="WAV")])
    assert problems and ("not FLAC" in problems[0] or "can't be read" in problems[0])


def test_stereo_fails(tmp_path):
    assert any("mono" in p for p in check(tmp_path, [put(tmp_path, "stereo.flac", noise(1, channels=2))]))


def test_over_ten_seconds_fails(tmp_path):
    long = put(tmp_path, "long.flac", noise(10.5, rate=8000), rate=8000)
    exact = put(tmp_path, "exact.flac", noise(10, rate=8000), rate=8000)
    problems = check(tmp_path, [long, exact])
    assert len(problems) == 1 and "long.flac" in problems[0] and "10-second" in problems[0]


def test_audio_must_be_listed_in_its_folders_sources(tmp_path):
    put(tmp_path, "a/listed.flac", noise(1))
    rel = put(tmp_path, "b/unlisted.flac", noise(1), listed=False)
    problems = check(tmp_path, ["a/listed.flac", rel])
    assert len(problems) == 1 and "b/unlisted.flac" in problems[0] and "b/SOURCES.md" in problems[0]
