"""The steps for features/notes.feature: issue #5's requirements. Every scenario there is
@pending, so none has steps yet; each gets them as it's built."""

from pathlib import Path

from pytest_bdd import scenarios

scenarios(str(Path(__file__).parent / "features" / "notes.feature"))
