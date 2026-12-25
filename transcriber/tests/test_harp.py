"""The harp layout's own checks. Its match with the site's is in features/pitch.feature."""

import pytest

from transcriber.harp import note_name

@pytest.mark.parametrize("midi,name", [(60, "C4"), (70, "B♭4"), (59, "B3")])
def test_note_names(midi, name):
    assert note_name(midi) == name
