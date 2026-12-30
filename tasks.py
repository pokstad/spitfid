"""Tasks for working on the repo, run with Invoke from anywhere in it:

    invoke --list                    every task
    invoke setup                     install everything the tasks need
    invoke check-files               the repo's file rules (tools/files.py)
    invoke ci                        everything CI runs
    invoke site.test                 the site's JavaScript tests
    invoke site.serve                run the site locally
    invoke site.build                build the site, as CI does

The site is in site/, published to GitHub Pages. Repo-wide tooling, such as the file
rules, is in tools/. The transcriber, which makes transcriptions for the site, is in its
own repo: https://github.com/pokstad/harmonican
"""

import subprocess
import sys
from pathlib import Path

from invoke import Collection, task
from invoke.exceptions import Exit

ROOT = Path(__file__).parent
SITE = ROOT / "site"
PY = sys.executable


# The whole repo.


@task
def setup(c):
    """Installs what the tasks need: the repo's tools and their tests."""
    with c.cd(ROOT):
        c.run(f"{PY} -m pip install -r requirements-dev.txt", echo=True)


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


# Everything.


@task(check_files, tools_test, site_test)
def ci(c):
    """Runs everything CI runs: the file rules, then the tooling's and site's tests."""


site = Collection("site")
site.add_task(site_test, "test")
site.add_task(site_serve, "serve")
site.add_task(site_build, "build")

tools = Collection("tools")
tools.add_task(tools_test, "test")

ns = Collection(setup, check_files, ci, site, tools)
