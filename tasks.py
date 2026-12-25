"""Tasks for working on the repo, run with Invoke from anywhere in it:

    invoke --list                    every task
    invoke setup                     install everything the tasks need
    invoke check-files               the repo's file rules (tools/files.py)
    invoke ci                        everything CI runs
    invoke site.test                 the site's JavaScript tests
    invoke site.serve                run the site locally
    invoke transcriber.test          the transcriber's Python tests
    invoke transcriber.requirements  which of the transcriber's requirements are met
    invoke transcriber.fixture ...   make an audio fixture from part of a recording

The repo has two parts, kept apart: the site in site/, published to GitHub Pages, and
the transcriber, a Python command-line tool, in transcriber/. The tasks for each are in
their own group. Repo-wide tooling, such as the file rules, is in tools/.
"""

import os
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path

from invoke import Collection, task
from invoke.exceptions import Exit

ROOT = Path(__file__).parent
SITE = ROOT / "site"
TRANSCRIBER = ROOT / "transcriber"
PY = sys.executable


# The whole repo.


@task
def setup(c):
    """Installs what the tasks need: the repo's tools, and the transcriber with its tests."""
    with c.cd(ROOT):
        c.run(f"{PY} -m pip install -r requirements-dev.txt -e 'transcriber[test]'", echo=True)


def _files():
    out = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=True
    )
    return [line for line in out.stdout.splitlines() if line]


@task
def check_files(c):
    """Checks every file in the repo, committed or not (but not ignored): none over
    1 MB, and all audio mono FLAC of at most 10 seconds, listed in a SOURCES.md
    beside it."""
    sys.path.insert(0, str(ROOT))
    from tools.files import check

    problems = check(ROOT, _files())
    for p in problems:
        print(p, file=sys.stderr)
    if problems:
        raise Exit(f"{len(problems)} file problem(s)", code=1)
    print("Files follow the rules.")


@task
def tools_test(c):
    """Runs the tests of the repo-wide tooling in tools/."""
    with c.cd(ROOT):
        c.run(f"{PY} -m pytest tools/tests -q", echo=True)


# The site.


@task
def site_test(c):
    """Runs the site's JavaScript tests (node --test)."""
    with c.cd(SITE):
        c.run("node --test", echo=True)


@task
def site_serve(c):
    """Runs the site locally with drafts, at http://localhost:1313/."""
    with c.cd(SITE):
        c.run("hugo server --buildDrafts", pty=True)


@task
def site_build(c):
    """Builds the site into site/public, as CI does before publishing it."""
    with c.cd(SITE):
        c.run("hugo --gc --minify", echo=True)


# The transcriber.


@task(help={"k": "only tests whose names match this expression, as with pytest -k"})
def transcriber_test(c, k=None):
    """Runs the transcriber's Python tests (pytest)."""
    with c.cd(TRANSCRIBER):
        c.run(f"{PY} -m pytest" + (f" -k '{k}'" if k else ""), echo=True)


@task(
    help={
        "source": "the recording to take the clip from, in any format the transcriber reads",
        "name": "the fixture's file name in transcriber/tests/fixtures/audio, such as c-harp-4-blow (.flac is added)",
        "start": "where the clip starts, in seconds or m:ss (default: the start)",
        "end": "where the clip ends, in seconds or m:ss (default: the end); at most 10 seconds after the start",
        "url": "where the recording came from",
        "license": "its license, such as CC0",
        "credit": "who made it",
        "notes": "what's played: the harp, holes, bends and so on",
    }
)
def transcriber_fixture(c, source, name, start=None, end=None, url=None, license=None, credit=None, notes=None):
    """Makes an audio fixture from part of a recording: mono FLAC, at most 10 seconds,
    with its entry in SOURCES.md."""
    from transcriber.audio import AudioError
    from transcriber.cli import seconds
    from transcriber.fixtures import make

    try:
        dst = make(
            Path(source).resolve(), name, start and seconds(start), end and seconds(end),
            root=TRANSCRIBER, url=url, license=license, credit=credit, notes=notes,
        )
    except (AudioError, ValueError) as e:
        raise Exit(f"error: {e}", code=1)
    print(f"Wrote {dst.relative_to(ROOT)} ({dst.stat().st_size / 1024:.0f} KB) and its entry in SOURCES.md")


@task
def transcriber_synth_fixtures(c):
    """Remakes the transcriber's synthesized fixtures (tests/fixtures/make_audio.py)."""
    with c.cd(TRANSCRIBER):
        c.run(f"{PY} tests/fixtures/make_audio.py", echo=True)


@task(help={"summary": "also add the report, as Markdown, to the GitHub Actions job summary"})
def transcriber_requirements(c, summary=False):
    """Runs the transcriber's tests and reports which of its requirements are met: the
    scenarios in tests/features, by issue."""
    sys.path.insert(0, str(ROOT))
    from tools.requirements import collect, report, unmet

    with tempfile.TemporaryDirectory() as tmp:
        results = Path(tmp) / "results.json"
        with c.cd(TRANSCRIBER):
            ran = c.run(f"{PY} -m pytest -q -p no:cacheprovider --cucumber-json={shlex.quote(str(results))}", warn=True, hide="stdout")
        features = collect(TRANSCRIBER / "tests" / "features", results, TRANSCRIBER)
    print(report(features))
    if summary and os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write("## Transcriber requirements\n\n" + report(features, markdown=True))
    if unmet(features) or ran.failed:
        raise Exit("Some requirements aren't met, or other tests failed: run `invoke transcriber.test` for the details.", code=1)


@task(help={"source": "a folder holding VCSL's Special 20 sustains, as WAV files"})
def transcriber_vcsl_fixtures(c, source):
    """Remakes the VCSL harmonica fixtures (tests/fixtures/import_vcsl.py)."""
    source = Path(source).resolve()
    with c.cd(TRANSCRIBER):
        c.run(f"{PY} tests/fixtures/import_vcsl.py {shlex.quote(str(source))}", echo=True)


# Everything.


@task(check_files, tools_test, site_test, transcriber_test)
def ci(c):
    """Runs everything CI runs: the file rules, then the tooling's, site's and transcriber's tests."""


site = Collection("site")
site.add_task(site_test, "test")
site.add_task(site_serve, "serve")
site.add_task(site_build, "build")

transcriber = Collection("transcriber")
transcriber.add_task(transcriber_test, "test")
transcriber.add_task(transcriber_fixture, "fixture")
transcriber.add_task(transcriber_synth_fixtures, "synth-fixtures")
transcriber.add_task(transcriber_requirements, "requirements")
transcriber.add_task(transcriber_vcsl_fixtures, "vcsl-fixtures")

tools = Collection("tools")
tools.add_task(tools_test, "test")

ns = Collection(setup, check_files, ci, site, transcriber, tools)
