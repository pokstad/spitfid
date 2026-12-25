"""Making fixtures (invoke transcriber.fixture)."""

import numpy as np
import pytest
import soundfile

from transcriber.audio import Audio, load
from transcriber.fixtures import FIXTURES, write_flac, make

RATE = 44100


def noise(seconds, channels=1, rate=RATE):
    rng = np.random.default_rng(1)
    return rng.uniform(-0.5, 0.5, (round(seconds * rate), channels)).astype(np.float32)


@pytest.fixture
def repo(tmp_path):
    """A transcriber folder with a fixtures folder and a SOURCES.md listing ok.flac."""
    (tmp_path / FIXTURES).mkdir(parents=True)
    (tmp_path / FIXTURES / "SOURCES.md").write_text("# Sources\n\n## ok.flac\n- License: CC0\n")
    return tmp_path


def sources(repo):
    return (repo / FIXTURES / "SOURCES.md").read_text()


def test_make_a_fixture(repo, tmp_path):
    src = tmp_path / "recording.ogg"
    soundfile.write(str(src), noise(20, channels=2), RATE, format="OGG", subtype="VORBIS")
    dst = make(src, "lick", 5, 12.5, root=repo, url="https://example.org/x", license="CC0", credit="Someone", notes="-4 5 6")
    assert dst == repo / FIXTURES / "lick.flac"
    clip = load(dst)
    assert clip.duration == pytest.approx(7.5, abs=0.01)
    assert soundfile.info(str(dst)).channels == 1
    text = sources(repo)
    assert "## lick.flac" in text and "recording.ogg, 5 to 12.5 s" in text
    assert "- License: CC0" in text and "- Notes: -4 5 6" in text
    assert "## ok.flac" in text


def test_remaking_a_fixture_replaces_its_entry(repo, tmp_path):
    src = tmp_path / "recording.flac"
    soundfile.write(str(src), noise(5), RATE, format="FLAC")
    make(src, "lick", 0, 2, root=repo, license="CC0")
    make(src, "lick", 1, 3, root=repo, license="CC-BY")
    text = sources(repo)
    assert text.count("## lick.flac") == 1
    assert "CC-BY" in text and "- License: CC0\n- Made" not in text
    assert "## ok.flac" in text


def test_a_fixture_over_ten_seconds_is_refused(repo, tmp_path):
    src = tmp_path / "recording.flac"
    soundfile.write(str(src), noise(12), RATE, format="FLAC")
    with pytest.raises(ValueError, match="at most 10"):
        make(src, "long", 0, 11, root=repo)
    assert not (repo / FIXTURES / "long.flac").exists()


def test_high_rates_are_resampled(tmp_path):
    t = np.arange(96000) / 96000
    clip = Audio((0.5 * np.sin(2 * np.pi * 440 * t)).astype(np.float32), 96000)
    written = write_flac(tmp_path / "x.flac", clip)
    assert written.rate == 48000
    assert soundfile.info(str(tmp_path / "x.flac")).samplerate == 48000


def test_a_fixture_in_its_own_folder_cut_to_length(repo, tmp_path):
    soundfile.write(str(tmp_path / "x.wav"), noise(3), RATE)
    dst = make(tmp_path / "x.wav", "library/note", None, None, root=repo, longest=1.5)
    assert dst == repo / FIXTURES / "library/note.flac"
    assert load(dst).duration == pytest.approx(1.5)
    # Its entry goes in that folder's SOURCES.md, under the file's own name.
    assert "## note.flac\n" in (dst.parent / "SOURCES.md").read_text()
    assert "note.flac" not in sources(repo)
