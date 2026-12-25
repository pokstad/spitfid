# Spit Fid

Learning the spit fiddle (harmonica) and playing it alongside the git fiddle (guitar).

The repo has two parts, kept apart, each with its own README, tests and CI workflow:

- **[`site/`](site/README.md):** the website, built with Hugo and published to GitHub Pages: riffs, songs, scales, skills and tools such as the harp listener.
- **[`transcriber/`](transcriber/README.md):** a Python command-line tool that turns a harmonica recording into a transcription, its audio, MIDI and tab in one HTML file, for making riff and song pages.

Repo-wide tooling, such as the file rules below, is in `tools/`.

## Tasks

Repo tasks run with [Invoke](https://www.pyinvoke.org), the same way locally and in CI, from anywhere in the repo. Set up once with Python 3.12 or later, in a virtual environment:

```
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt -e 'transcriber[test]'
```

Then `invoke --list` shows every task. The main ones:

- `invoke ci`: everything CI runs, the file rules and every test
- `invoke check-files`: the file rules
- `invoke site.test`, `invoke site.serve`, `invoke site.build`
- `invoke transcriber.test`, `invoke transcriber.fixture`
- `invoke transcriber.requirements`: which of the transcriber's requirements are met, by issue

The site's tests also need Node 22, and building it needs Hugo and Go. The transcriber's tests need `ffmpeg` (`brew install ffmpeg`) for formats other than WAV, FLAC, OGG and MP3; without it, those tests are skipped locally.

## File rules

Every file in the repo follows these, checked by `invoke check-files` on every push and pull request:

- no file over 1 MB,
- all audio mono FLAC, at most 10 seconds long: no WAV or other formats,
- each audio file listed in a `SOURCES.md` beside it, saying where it came from and its license.

## CI

Each part has its own workflow in `.github/workflows`, which runs only when that part changes, so neither holds the other up:

- `site.yml`: the site's tests, then, on `main`, building and publishing it to GitHub Pages
- `transcriber.yml`: the transcriber's tests, with `ffmpeg` installed so none are skipped
- `checks.yml`: the file rules, on every change
