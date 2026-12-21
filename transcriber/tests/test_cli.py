import json
import subprocess
import sys

import pytest

from transcriber.cli import harp_key, main, seconds


def run(*args):
    """Runs the tool as a user would, returning its exit code and what it printed."""
    out = subprocess.run([sys.executable, "-m", "transcriber", *map(str, args)], capture_output=True, text=True)
    return out.returncode, out.stdout + out.stderr


def test_help():
    code, out = run("--help")
    assert code == 0
    for option in ("--harp", "--from", "--to", "--output", "--title"):
        assert option in out


def test_a_clip(audio_dir):
    code, out = run(audio_dir / "tone.flac", "--harp", "C", "--from", "0.25", "--to", "0.75")
    assert code == 0
    assert "0.50 seconds" in out


def test_notes_as_json(audio_dir):
    out = subprocess.run(
        [sys.executable, "-m", "transcriber", str(audio_dir / "vcsl/c-blow-5-normal.flac"), "--harp", "C", "--json"],
        capture_output=True, text=True,
    )
    assert "Notes: 5\n" in out.stderr
    # Only the JSON goes to stdout, so it can be piped to another program.
    [note] = json.loads(out.stdout)
    assert (note["midi"], note["name"], note["tab"]) == (76, "E5", "5")
    assert 0 <= note["start"] < note["end"] <= 1.6


def test_the_title_says_where_it_came_from(audio_dir):
    _, out = run(audio_dir / "tone.flac")
    assert "Title: Tone (from the file name)" in out
    _, out = run(audio_dir / "tone.flac", "--title", "My lick")
    assert "Title: My lick\n" in out


def test_a_corrupt_file_fails_clearly(audio_dir, tmp_path):
    cut = tmp_path / "cut.wav"
    cut.write_bytes(b"RIFF" + (1000).to_bytes(4, "little") + b"WAVEfmt " + bytes(10))
    code, out = run(cut)
    assert code != 0
    assert "error:" in out and "cut short" in out


def test_a_missing_file_fails_clearly(tmp_path):
    code, out = run(tmp_path / "nothing.wav")
    assert code != 0
    assert "no such file" in out


def test_a_clip_past_the_end_fails_clearly(audio_dir):
    assert main([str(audio_dir / "tone.flac"), "--to", "5"]) == 1


def test_a_bad_key_fails_clearly(audio_dir):
    code, out = run(audio_dir / "tone.flac", "--harp", "H")
    assert code == 2
    assert "isn't a harp key" in out


@pytest.mark.parametrize("text,key", [("C", "C"), ("bb", "B♭"), ("Bb", "B♭"), ("A#", "B♭"), ("F#", "F♯"), ("Gb", "F♯"), ("D♭", "D♭"), (" e ", "E")])
def test_harp_keys(text, key):
    assert harp_key(text) == key


@pytest.mark.parametrize("text,value", [("12.4", 12.4), ("0", 0), ("1:12.5", 72.5), ("1:00:01", 3601)])
def test_times(text, value):
    assert seconds(text) == pytest.approx(value)


@pytest.mark.parametrize("text", ["abc", "-1", "1:2:3:4", ""])
def test_bad_times(text):
    with pytest.raises(Exception):
        seconds(text)
