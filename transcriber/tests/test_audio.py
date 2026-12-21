import struct
import subprocess

import numpy as np
import pytest
import soundfile

from transcriber import audio
from transcriber.audio import Audio, AudioError, load, read_wav, trim

RATE = 44100


def wav(path, samples, *, bits=16, tag=1, channels=1, rate=RATE, extensible=False):
    """Writes samples (frames × channels, -1 to 1) as a WAV file of the given format."""
    x = np.asarray(samples, dtype=np.float64).reshape(-1, channels)
    if tag == 3:
        body = x.astype("<f4" if bits == 32 else "<f8").tobytes()
    elif bits == 8:
        body = np.round(x * 127 + 128).astype(np.uint8).tobytes()
    elif bits == 24:
        v = np.round(x * (2**23 - 1)).astype(np.int32).ravel()
        body = b"".join(int(i).to_bytes(3, "little", signed=True) for i in v)
    else:
        body = np.round(x * (2 ** (bits - 1) - 1)).astype(f"<i{bits // 8}").tobytes()
    block = channels * bits // 8
    if extensible:
        fmt = struct.pack("<HHIIHHHHI", 0xFFFE, channels, rate, rate * block, block, bits, 22, bits, 0)
        fmt += struct.pack("<H", tag) + b"\x00\x00\x00\x00\x10\x00\x80\x00\x00\xaa\x00\x38\x9b\x71"
    else:
        fmt = struct.pack("<HHIIHH", tag, channels, rate, rate * block, block, bits)
    chunks = b"fmt " + struct.pack("<I", len(fmt)) + fmt
    # A chunk the reader must step over, of odd length to test the padding. (Not a LIST
    # chunk: ffmpeg rejects one this short.)
    chunks += b"junk" + struct.pack("<I", 3) + b"abc\x00"
    chunks += b"data" + struct.pack("<I", len(body)) + body
    path.write_bytes(b"RIFF" + struct.pack("<I", 4 + len(chunks)) + b"WAVE" + chunks)
    return path


RAMP = np.linspace(-0.9, 0.9, 1000)


@pytest.mark.parametrize(
    "bits,tag,tolerance",
    [(8, 1, 1 / 64), (16, 1, 1e-4), (24, 1, 1e-6), (32, 1, 1e-6), (32, 3, 1e-7), (64, 3, 1e-7)],
)
def test_wav_sample_formats(tmp_path, bits, tag, tolerance):
    got = read_wav(wav(tmp_path / "x.wav", RAMP, bits=bits, tag=tag))
    assert got.rate == RATE
    assert got.samples.dtype == np.float32
    assert len(got.samples) == len(RAMP)
    assert np.max(np.abs(got.samples - RAMP)) <= tolerance


def test_wav_extensible(tmp_path):
    got = read_wav(wav(tmp_path / "x.wav", RAMP, bits=24, extensible=True))
    assert np.max(np.abs(got.samples - RAMP)) <= 1e-6


def test_wav_stereo_is_mixed_to_mono(tmp_path):
    frames = np.stack([RAMP, -RAMP / 2], axis=1)
    got = read_wav(wav(tmp_path / "x.wav", frames, channels=2))
    assert np.max(np.abs(got.samples - RAMP / 4)) <= 1e-4


def test_wav_keeps_its_rate(tmp_path):
    assert read_wav(wav(tmp_path / "x.wav", RAMP, rate=22050)).rate == 22050


def test_fixture_tone(audio_dir):
    clip = load(audio_dir / "tone.flac")
    assert clip.rate == RATE
    assert clip.duration == pytest.approx(1.0)
    assert 0.1 < np.max(np.abs(clip.samples)) <= 1


def test_corrupt_wav(tmp_path):
    whole = wav(tmp_path / "whole.wav", RAMP).read_bytes()
    cut = tmp_path / "cut.wav"
    cut.write_bytes(whole[: len(whole) - 500])
    with pytest.raises(AudioError, match="cut short"):
        load(cut)


def test_corrupt_flac(audio_dir, tmp_path, monkeypatch):
    monkeypatch.setattr(audio, "have_ffmpeg", lambda: False)
    cut = tmp_path / "cut.flac"
    cut.write_bytes((audio_dir / "tone.flac").read_bytes()[:60])
    with pytest.raises(AudioError):
        load(cut)


@pytest.mark.parametrize("name,fmt,subtype", [("x.ogg", "OGG", "VORBIS"), ("x.mp3", "MP3", "MPEG_LAYER_III"), ("x.flac", "FLAC", "PCM_16")])
def test_formats_read_without_ffmpeg(audio_dir, tmp_path, monkeypatch, name, fmt, subtype):
    monkeypatch.setattr(audio, "have_ffmpeg", lambda: False)
    reference = load(audio_dir / "tone.flac")
    soundfile.write(str(tmp_path / name), reference.samples, reference.rate, format=fmt, subtype=subtype)
    got = load(tmp_path / name)
    assert got.rate == reference.rate
    snr, length = match(reference.samples, got.samples)
    assert snr > (60 if fmt == "FLAC" else 20)
    assert length <= 2048


def test_unsupported_wav(tmp_path):
    path = wav(tmp_path / "x.wav", RAMP, bits=16, tag=2)  # ADPCM
    with pytest.raises(AudioError, match="can't be read"):
        read_wav(path)


def test_missing_file(tmp_path):
    with pytest.raises(AudioError, match="no such file"):
        load(tmp_path / "nothing.mp3")


def test_other_formats_need_ffmpeg(tmp_path, monkeypatch):
    monkeypatch.setattr(audio, "have_ffmpeg", lambda: False)
    # The start of an M4A file, which only ffmpeg reads.
    path = tmp_path / "x.m4a"
    path.write_bytes(b"\x00\x00\x00\x20ftypM4A " + bytes(100))
    with pytest.raises(AudioError, match="Install it"):
        load(path)


# Trimming.

CLIP = Audio(np.arange(RATE * 3, dtype=np.float32), RATE)


@pytest.mark.parametrize("start,end", [(0.0, 3.0), (1.25, 2.5), (0.00001, 0.00005), (None, 1.0), (2.0, None)])
def test_trim_is_exact_to_one_sample(start, end):
    got = trim(CLIP, start, end)
    first = round((start or 0) * RATE)
    last = round((3.0 if end is None else end) * RATE)
    assert abs(got.samples[0] - (start or 0) * RATE) <= 1
    assert abs(len(got.samples) - (last - first)) <= 1
    assert got.rate == RATE


@pytest.mark.parametrize(
    "start,end,message",
    [(-1, None, "before the start"), (3.5, None, "past the end"), (None, 4, "past the end"), (2, 1, "must be after"), (1, 1, "must be after")],
)
def test_trim_outside_the_recording(start, end, message):
    with pytest.raises(AudioError, match=message):
        trim(CLIP, start, end)


# Decoding with ffmpeg. These run in CI, which installs ffmpeg.


def encode(src, dst, *codec):
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(src), *codec, str(dst)], check=True)
    return dst


def match(reference, got):
    """How well decoded audio matches the reference: (signal-to-noise in dB, length
    difference in samples), after lining them up, since codecs can shift audio slightly."""
    n = min(len(reference), len(got))
    a, b = reference[:n].astype(np.float64), got[:n].astype(np.float64)
    # The shift that lines them up best, from their cross-correlation, within 2048 samples.
    size = 1 << (2 * n - 1).bit_length()
    corr = np.fft.irfft(np.fft.rfft(a, size) * np.conj(np.fft.rfft(b, size)), size)
    lags = np.r_[np.arange(0, 2049), np.arange(-2048, 0)]
    lag = int(lags[np.argmax(corr[lags])])
    x, y = (a[lag:], b[: n - lag]) if lag >= 0 else (a[: n + lag], b[-lag:])
    snr = 10 * np.log10(np.mean(x**2) / max(np.mean((x - y) ** 2), 1e-12))
    return snr, abs(len(reference) - len(got))


@pytest.mark.parametrize(
    "name,codec",
    [
        ("tone.mp3", ["-c:a", "libmp3lame", "-b:a", "192k"]),
        ("tone.m4a", ["-c:a", "aac", "-b:a", "192k"]),
        ("tone.ogg", ["-c:a", "libvorbis", "-q:a", "6"]),
        ("tone.flac", ["-c:a", "flac"]),
    ],
)
def test_ffmpeg_formats_match_the_wav(ffmpeg, audio_dir, tmp_path, name, codec):
    reference = load(audio_dir / "tone.flac")
    got = load(encode(audio_dir / "tone.flac", tmp_path / name, *codec))
    assert got.rate == reference.rate
    snr, length = match(reference.samples, got.samples)
    # Lossy codecs keep a clean tone to well above 20 dB; FLAC is exact.
    assert snr > (60 if name.endswith(".flac") else 20)
    assert length <= 2048


def test_ffmpeg_reads_wav_too(ffmpeg, tmp_path):
    path = wav(tmp_path / "x.wav", RAMP)
    direct = load(path)
    decoded = audio.decode_ffmpeg(path)
    assert decoded.rate == direct.rate
    assert np.max(np.abs(decoded.samples - direct.samples)) < 1e-4


def test_ffmpeg_stereo_is_mixed_to_mono(ffmpeg, tmp_path):
    frames = np.stack([RAMP, RAMP], axis=1)
    path = encode(wav(tmp_path / "x.wav", frames, channels=2), tmp_path / "x.flac", "-c:a", "flac")
    got = load(path)
    assert np.max(np.abs(got.samples - RAMP)) < 1e-3


def test_ffmpeg_rejects_a_file_that_isnt_audio(ffmpeg, tmp_path):
    path = tmp_path / "notes.mp3"
    path.write_text("not a recording")
    with pytest.raises(AudioError):
        load(path)
