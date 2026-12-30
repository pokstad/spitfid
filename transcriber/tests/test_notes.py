"""The steps for features/notes.feature: issue #5's requirements."""

from pathlib import Path

from pytest_bdd import given, parsers, scenarios, then, when

from recordings import AUDIO, articulated, blow, held, shown, slurred
from transcriber.pitch import transcribe

scenarios(str(Path(__file__).parent / "features" / "notes.feature"))

TOLERANCE = 0.05  # seconds a note's start may be from when it was played


def holes(harp: str, style: str) -> list[str]:
    """The holes VCSL has a blow note for on this harp, played this way, low to high."""
    have = {p.name for p in (AUDIO / "vcsl").glob(f"{harp.lower()}-blow-*-{style}.flac")}
    return [str(h) for h in range(1, 11) if f"{harp.lower()}-blow-{h}-{style}.flac" in have]


# One clip: the notes it's made of, and when each starts.


@given(parsers.parse("hole {hole} blow on a {harp} harp, articulated {times:d} times with no gap"), target_fixture="clip")
def articulated_clip(hole, harp, times):
    sound, starts = articulated(harp, hole, "normal", times)
    return {"harp": harp, "sound": sound, "want": [shown(harp, hole)] * times, "starts": starts}


@given(parsers.parse("holes {played} blow on a {harp} harp, slurred"), target_fixture="clip")
def slurred_clip(played, harp):
    sound, starts = slurred(harp, played.split(), "normal")
    return {"harp": harp, "sound": sound, "want": [shown(harp, h) for h in played.split()], "starts": starts}


@when("the phrase is transcribed")
def transcribe_clip(clip):
    clip["got"] = transcribe(clip["sound"], clip["harp"])


@then(parsers.parse("its notes are {tabs}"))
def notes_are(clip, tabs):
    assert [n.tab for n in clip["got"]] == tabs.split()


@then("each note starts within 50 ms of when it was articulated")
@then("each note starts within 50 ms of where the pitch changes")
def starts_on_time(clip):
    late = [(round(want, 3), round(n.start, 3)) for want, n in zip(clip["starts"], clip["got"]) if abs(n.start - want) > TOLERANCE]
    assert not late, f"(played, found) more than 50 ms apart: {late}"


# Long notes.


@given(parsers.parse("every note on the {harp} harp played {style}"), target_fixture="long_notes")
def long_notes(harp, style):
    return [{"harp": harp, "hole": h, "sound": blow(harp, h, style)} for h in holes(harp, style)]


@when("each is transcribed")
def transcribe_long(long_notes):
    for n in long_notes:
        n["got"] = transcribe(n["sound"], n["harp"])


@then("each is one note, shown as its hole's tab")
def one_note_each(long_notes):
    wrong = {n["hole"]: [m.tab for m in n["got"]] for n in long_notes if [m.tab for m in n["got"]] != [shown(n["harp"], n["hole"])]}
    assert not wrong, f"hole: notes found {wrong}"


# Accuracy over every clip of a kind of playing.


def clips_of(group: str) -> list[dict]:
    """Every clip of a kind of playing: its sound, the tabs played, and when each starts."""
    out = []
    for harp in ("C", "F"):
        if group == "repeated notes":
            for style in ("normal", "soft", "accented"):
                for hole in holes(harp, style):
                    sound, starts = articulated(harp, hole, style, 3)
                    out.append({"name": f"{harp} {hole} {style}", "harp": harp, "sound": sound, "want": [shown(harp, hole)] * 3, "starts": starts})
        elif group == "slurs":
            for style in ("normal", "soft", "accented", "vibrato"):
                up = holes(harp, style)
                if not up:
                    continue
                played = up + up[-2::-1]
                sound, starts = slurred(harp, played, style, length=0.25)
                out.append({"name": f"{harp} {style}", "harp": harp, "sound": sound, "want": [shown(harp, h) for h in played], "starts": starts})
        elif group == "hand vibrato":
            played = holes(harp, "hand-vibrato")
            if played:
                sound, starts = held(harp, played, "hand-vibrato")
                out.append({"name": f"{harp} hand vibrato", "harp": harp, "sound": sound, "want": [shown(harp, h) for h in played], "starts": starts})
        else:
            raise ValueError(f"no clips of {group!r}")
    return out


def score(want: list[str], starts: list[float], got) -> tuple[int, int]:
    """How many of the notes played were found, and how many found weren't played. A note
    is found when one on its hole starts within TOLERANCE, each matched once."""
    free = list(got)
    found = 0
    for tab, start in zip(want, starts):
        match = next((n for n in free if n.tab == tab and abs(n.start - start) <= TOLERANCE), None)
        if match is not None:
            free.remove(match)
            found += 1
    return found, len(free)


@given(parsers.parse("every clip of {group}"), target_fixture="clips")
def every_clip(group):
    return clips_of(group)


@when("each clip is transcribed")
def transcribe_clips(clips):
    for c in clips:
        c["got"] = transcribe(c["sound"], c["harp"])
        c["found"], c["extra"] = score(c["want"], c["starts"], c["got"])


def misses(clips) -> str:
    return "; ".join(
        f"{c['name']}: played {' '.join(c['want'])}, found {' '.join(str(n.tab) for n in c['got'])}"
        for c in clips if c["found"] < len(c["want"]) or c["extra"]
    )


@then(parsers.parse("at least {percent:d}% of the notes played are found"))
def enough_found(clips, percent):
    played = sum(len(c["want"]) for c in clips)
    found = sum(c["found"] for c in clips)
    assert found * 100 >= percent * played, f"{found} of {played} found. {misses(clips)}"


@then(parsers.parse("at most {percent:d}% of the notes found weren't played"))
def few_extra(clips, percent):
    got = sum(len(c["got"]) for c in clips)
    extra = sum(c["extra"] for c in clips)
    assert extra * 100 <= percent * got, f"{extra} of {got} extra. {misses(clips)}"
