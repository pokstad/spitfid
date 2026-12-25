import os
from pathlib import Path

import pytest

from transcriber.audio import have_ffmpeg

AUDIO = Path(__file__).parent / "fixtures" / "audio"


@pytest.fixture
def audio_dir() -> Path:
    return AUDIO


@pytest.fixture
def ffmpeg():
    """For tests that need ffmpeg. They're skipped where it isn't installed, except in
    CI, where they fail, so CI never skips them unnoticed."""
    if not have_ffmpeg():
        if os.environ.get("CI"):
            pytest.fail("ffmpeg isn't installed, and CI must run every test")
        pytest.skip("ffmpeg isn't installed")


def pytest_bdd_apply_tag(tag, function):
    """Tags on the scenarios in features/. A scenario tagged @pending is a requirement not met yet: it's reported as skipped,
    with the reason its description gives."""
    if tag == "pending":
        return pytest.mark.skip(reason="pending: a requirement not met yet")(function)
    # @issue-4 names the issue a feature's requirements come from, for the report.
    if tag.startswith("issue-"):
        return function
    return None
