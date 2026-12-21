import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

from transcriber.harp import KEYS, holes_for, midi_for, note_name

# The one deliberate link between the transcriber and the site: both must write the same
# tab for the same note.
LISTENER = Path(__file__).parents[2] / "site/assets/js/listener/harp.js"


def test_the_layout_matches_the_sites():
    if not shutil.which("node"):
        if os.environ.get("CI"):
            pytest.fail("Node isn't installed, and CI must run every test")
        pytest.skip("Node isn't installed")
    script = """
        const { NOTES, midiFor, holesFor } = await import(process.argv[1]);
        const all = {};
        for (const key of JSON.parse(process.argv[2]))
          all[key] = { tabs: NOTES.map((n) => [n.tab, midiFor(key, n.tab)]), shown: [...holesFor(key)] };
        console.log(JSON.stringify(all));
    """
    out = subprocess.run(
        ["node", "--input-type=module", "-e", script, LISTENER.as_uri(), json.dumps(KEYS)],
        capture_output=True, text=True, check=True,
    )
    site = json.loads(out.stdout)
    assert len(site) == 12
    for key in KEYS:
        assert len(site[key]["tabs"]) == 42
        assert {tab: midi_for(key, tab) for tab, _ in site[key]["tabs"]} == dict(site[key]["tabs"]), key
        assert holes_for(key) == {midi: tab for midi, tab in site[key]["shown"]}, key


@pytest.mark.parametrize("midi,name", [(60, "C4"), (70, "B♭4"), (59, "B3")])
def test_note_names(midi, name):
    assert note_name(midi) == name
