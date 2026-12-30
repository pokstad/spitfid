# Transcriber

A Python command-line tool that turns a harmonica recording into a transcription: its audio, MIDI and harmonica tab in one HTML file. It's for making high quality riff and song pages for the site. The plan and progress are in [issue #2](https://github.com/pokstad/spitfid/issues/2).

So far it reads a recording, trims it to the clip to analyze (#3), and finds the notes and their holes (#4). It splits a note articulated again with no gap, and keeps a note with vibrato or a slur whole (#5). Bends, noisy and echoing rooms, and writing the transcription come next.

```
python -m transcriber lick.m4a --harp C --from 12.4 --to 15.8 -o lick.html
```

`python -m transcriber --help` lists every option. `--json` prints each note found, with its times and pitch.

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
  - `pitch.py`: finding the pitch over time, and the notes
  - `harp.py`: the harp's layout, matching the site's `harp.js`
  - `fixtures.py`: making audio fixtures
- `tests/`: the tests, run with pytest
  - `features/`: the requirements, by issue
  - `recordings.py`: the recorded notes, and phrases built from them
- `tests/fixtures/audio/`: audio fixtures, each listed in its `SOURCES.md`

## Requirements

Each issue's requirements are written as scenarios in a feature file in `tests/features`, such as `pitch.feature` for #4, and run as tests with [pytest-bdd](https://pytest-bdd.readthedocs.io). See which are met with:

```
invoke transcriber.requirements
```

It lists each requirement as met (✓), not met (✗, with why) or pending (…, waiting on what its description says). In CI, the same list is on each run's summary page. A requirement that isn't met yet but is planned is tagged `@pending`. A feature's steps are in the test file of the same name, such as `test_pitch.py`.

### Accuracy

The accuracy requirements in `pitch.feature` have tables of notes and phrases played on real harps, in levels that get harder. To test more playing, add a row to an `Examples` table.

| Level | What's played |
| --- | --- |
| 1 | Steady single notes |
| 2 | Soft and accented notes |
| 3 | Vibrato and hand vibrato |
| 4 | Staccato |
| 5 | Phrases with gaps between notes |
| 6 | Notes run together, and octave leaps |
| 7 | The same note repeated |
| 8 | Fast notes, and mixed styles |
| 9 | Background noise |

The notes are in `tests/fixtures/audio/vcsl`, from [VCSL](https://github.com/sgossner/VCSL) (CC0). They're all blow notes; draw notes and bends aren't covered yet.

The requirements in `notes.feature` test whole kinds of playing against found and extra thresholds. Articulated, slurred and held phrases are built from the VCSL notes by `tests/recordings.py`: an articulation is a 30 ms dip of 20 dB in one held note, and a slur fades one note into the next over 40 ms. A note counts as found when it's on the right hole and starts within 50 ms of when it was played.

## Adding an audio fixture

Fixtures are short segments of recordings, made with:

```
invoke transcriber.fixture recording.m4a c-harp-bends --start 1:02 --end 1:08 \
  --url https://example.org/recording --license CC0 --credit "Who played it" \
  --notes "C harp: -4 -4' -4 -3' -3"
```

It writes `tests/fixtures/audio/c-harp-bends.flac`, mono FLAC of at most 10 seconds, and adds its entry to `SOURCES.md`. Accuracy checks need real harmonica recordings; synthesized audio is only for testing file handling.
