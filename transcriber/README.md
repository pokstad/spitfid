# Transcriber

A Python command-line tool that turns a harmonica recording into a transcription: its audio, MIDI and harmonica tab in one HTML file. It's for making high quality riff and song pages for the site. The plan and progress are in [issue #2](https://github.com/pokstad/spitfid/issues/2).

So far it reads a recording and trims it to the clip to analyze (#3). Finding the notes, and writing the transcription, come next.

```
python -m transcriber lick.m4a --harp C --from 12.4 --to 15.8 -o lick.html
```

`python -m transcriber --help` lists every option.

## Setup and tests

Set up from the repo's top folder, as its [README](../README.md) says. Then, from anywhere in the repo:

```
invoke transcriber.test
```

WAV, FLAC, OGG and MP3 are read without anything else installed. Other formats, such as M4A, need `ffmpeg`; without it, the tests for them are skipped locally. CI installs it, so they always run there.

## Layout

- `src/transcriber/`: the package
  - `cli.py`: the command line
  - `audio.py`: reading recordings and trimming them
  - `fixtures.py`: making audio fixtures
- `tests/`: the tests, run with pytest
- `tests/fixtures/audio/`: audio fixtures, each listed in its `SOURCES.md`

## Adding an audio fixture

Fixtures are short segments of recordings, made with:

```
invoke transcriber.fixture recording.m4a c-harp-bends --start 1:02 --end 1:08 \
  --url https://example.org/recording --license CC0 --credit "Who played it" \
  --notes "C harp: -4 -4' -4 -3' -3"
```

It writes `tests/fixtures/audio/c-harp-bends.flac`, mono FLAC of at most 10 seconds, and adds its entry to `SOURCES.md`. Accuracy checks need real harmonica recordings; synthesized audio is only for testing file handling.
