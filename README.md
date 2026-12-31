# Spit Fid

Learning the spit fiddle (harmonica) and playing it alongside the git fiddle (guitar).

- **[`site/`](site/README.md):** the website, built with Hugo and published to GitHub Pages: riffs, songs, scales, skills and tools such as the harp listener.
- `tools/`: repo-wide tooling, such as the file rules below.

The transcriber, a Python command-line tool that turns a harmonica recording into a transcription for making riff and song pages, is in its own repo: [harmonican](https://github.com/pokstad/harmonican). Its harp layout test uses a copy of the listener's `site/assets/js/listener/harp.js` and `pitch.js`, so when those change, copy them into its `tests/listener` too.

## Tasks

Repo tasks run with [Invoke](https://www.pyinvoke.org), the same way locally and in CI, from anywhere in the repo. Set up once with Python 3.12 or later, in a virtual environment:

```
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
```

Then `invoke --list` shows every task. The main ones:

- `invoke ci`: everything CI runs, the file rules and every test
- `invoke check-files`: the file rules
- `invoke site.test`, `invoke site.serve`, `invoke site.build`

The site's tests also need Node 22, and building it needs Hugo and Go.

## File rules

Every file in the repo follows these, checked by `invoke check-files` on every push and pull request:

- no file over 1 MB,
- all audio mono FLAC, at most 10 seconds long: no WAV or other formats,
- each audio file listed in a `SOURCES.md` beside it, saying where it came from and its license.

## CI

Two workflows in `.github/workflows`:

- `site.yml`: the site's tests, then, on `main`, building and publishing it to GitHub Pages
- `checks.yml`: the file rules, on every change
