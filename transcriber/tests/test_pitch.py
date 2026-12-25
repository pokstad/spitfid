"""The steps for features/pitch.feature: issue #4's requirements."""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import soundfile
from pytest_bdd import given, parsers, scenarios, then, when
from pytest_bdd.feature import get_feature

from recordings import AUDIO, blow, phrase, recorded, shown
from transcriber.harp import KEYS, holes_for, midi_for
from transcriber.pitch import transcribe

FEATURE = Path(__file__).parent / "features" / "pitch.feature"
LISTENER = Path(__file__).parents[2] / "site/assets/js/listener/harp.js"

scenarios(str(FEATURE))


# The tab matches the site's.


@given("the harp layout in the site's listener", target_fixture="site")
def site():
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
    return json.loads(out.stdout)


@then("the transcriber shows the same tab for every pitch, on a harp in every key")
def same_tabs(site):
    assert sorted(site) == sorted(KEYS)
    for key in KEYS:
        assert len(site[key]["tabs"]) == 42
        assert {tab: midi_for(key, tab) for tab, _ in site[key]["tabs"]} == dict(site[key]["tabs"]), key
        assert holes_for(key) == {midi: tab for midi, tab in site[key]["shown"]}, key


# Single notes.


@given(parsers.parse("the recordings of holes {holes} blow on a {harp} harp, played {style}"), target_fixture="notes")
def single_notes(holes, harp, style):
    return [{"harp": harp, "hole": h, "want": shown(harp, h), "clip": blow(harp, h, style)} for h in holes.split()]


@given(parsers.parse("the recording of hole {hole} blow on a {harp} harp, played {style}"), target_fixture="notes")
def single_note(hole, harp, style):
    return single_notes(hole, harp, style)


@given(parsers.parse("a recording of {tab} on a {harp} harp"), target_fixture="notes")
def recorded_note(tab, harp):
    return [{"harp": harp, "hole": tab, "want": tab, "clip": recorded(harp, tab)}]


@when("each is transcribed")
@when("it is transcribed")
def transcribe_each(notes):
    for n in notes:
        n["got"] = transcribe(n["clip"], n["harp"])


@then("each is one note, shown as its hole's tab")
@then(parsers.parse("it is one note, shown as tab {tab}"))
def one_note_each(notes):
    wrong = {n["hole"]: [g.tab for g in n["got"]] for n in notes if [g.tab for g in n["got"]] != [n["want"]]}
    assert not wrong, f"holes heard wrongly, as the tabs found: {wrong}"


@then(parsers.parse("each note is within {cents:d} cents of the harp's pitch"))
@then(parsers.parse("the note is within {cents:d} cents of the harp's pitch"))
def in_tune_each(notes, cents):
    off = {n["hole"]: round(n["got"][0].cents) for n in notes if abs(n["got"][0].cents) > cents}
    assert not off, f"cents off, by hole: {off}"


@then("every clip in the recordings appears in the examples above")
def every_clip_tested():
    feature = get_feature(str(FEATURE.parent), FEATURE.name)
    used = set()
    for s in feature.scenarios.values():
        for examples in s.examples:
            for row in examples.as_contexts():
                if "style" not in row:  # phrases, which only reuse these notes
                    continue
                used |= {f"{row['harp'].lower()}-blow-{h}-{row['style']}.flac" for h in row["holes"].split()}
    assert used == {f.name for f in (AUDIO / "vcsl").glob("*.flac")}


# Phrases.


@given(parsers.parse("a phrase of holes {holes} blow on a {harp} harp, played {styles}"), target_fixture="spec")
def a_phrase(holes, harp, styles):
    return {"holes": holes.split(), "harp": harp, "styles": styles.split()}


@given(parsers.parse("each note lasts {length:g} seconds, with {gap:g} seconds between them"))
def timing(spec, length, gap):
    spec |= {"length": length, "gap": gap}


@given(parsers.parse("background noise {noise}"))
def noise(spec, noise):
    m = re.fullmatch(r"(\d+) dB below it|none", noise)
    assert m, f"noise should be 'none' or 'N dB below it', not {noise!r}"
    spec["noise"] = float(m[1]) if m[1] else None


@when("the phrase is transcribed", target_fixture="found")
def transcribe_phrase(spec):
    sound, starts = phrase(spec["harp"], spec["holes"], spec["styles"], spec["length"], spec["gap"], spec["noise"])
    return {"notes": transcribe(sound, spec["harp"]), "starts": starts}


@then("its notes are those holes' tabs, in order")
def phrase_tabs(found, spec):
    assert [n.tab for n in found["notes"]] == [shown(spec["harp"], h) for h in spec["holes"]]


@then(parsers.parse("each of its notes is within {cents:d} cents of the harp's pitch"))
def phrase_in_tune(found, cents):
    off = [round(n.cents) for n in found["notes"] if abs(n.cents) > cents]
    assert not off, f"notes off by these cents: {off}"


@then(parsers.parse("each note starts within {seconds:g} seconds of when it was played"))
def phrase_timing(found, seconds):
    assert [n.start for n in found["notes"]] == pytest.approx(found["starts"], abs=seconds)


# --json.


@when(parsers.parse("I run the transcriber on it with {options}"), target_fixture="run")
def run_cli(notes, options, tmp_path):
    path = tmp_path / "clip.flac"
    soundfile.write(str(path), notes[0]["clip"].samples, notes[0]["clip"].rate)
    return subprocess.run([sys.executable, "-m", "transcriber", str(path), *options.split()], capture_output=True, text=True)


@then(parsers.parse("it prints one note as JSON: {name}, MIDI {midi:d}, tab {tab}"))
def printed(run, name, midi, tab):
    assert run.returncode == 0, run.stderr
    [note] = json.loads(run.stdout)
    assert (note["name"], note["midi"], note["tab"]) == (name, midi, tab)


@then("the note has its start and end, in seconds from the clip's start")
def printed_times(run, notes):
    [note] = json.loads(run.stdout)
    assert 0 <= note["start"] < note["end"] <= notes[0]["clip"].duration + 0.01
