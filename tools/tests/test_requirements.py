"""The requirements report (invoke transcriber.requirements)."""

import json

from tools.requirements import collect, report, unmet

FEATURE = """@issue-9
Feature: Make toast
  Toast for breakfast.

  Rule: It browns

    Scenario: Bread goes in
      Given bread
      Then it browns

    Scenario Outline: Settings
      Given setting <n>
      Then it browns

      Examples:
        | n |
        | 1 |
        | 2 |

  Rule: It pops up

    @pending
    Scenario Outline: Pop up at <when>
      Waiting on a <part>.

      Given toast
      Then it pops

      Examples:
        | when  | part   |
        | dawn  | timer  |
        | noon  | spring |

    @pending
    Scenario: Pop up when done
      Waiting on a spring.

      Given toast
      Then it pops

    Scenario: Never run
      Given nothing
"""


def element(line, name, *statuses, error=""):
    steps = [{"keyword": "Given", "name": "x", "result": {"status": s, **({"error_message": error} if s == "failed" else {})}} for s in statuses]
    return {"line": line, "name": name, "steps": steps}


def setup(tmp_path, elements):
    (tmp_path / "features").mkdir()
    (tmp_path / "features" / "toast.feature").write_text(FEATURE)
    (tmp_path / "results.json").write_text(json.dumps([{"uri": "features/toast.feature", "elements": elements}]))
    return collect(tmp_path / "features", tmp_path / "results.json", tmp_path)


def test_each_requirement_has_its_status(tmp_path):
    [f] = setup(tmp_path, [
        element(7, "Bread goes in", "passed", "passed"),
        element(11, "Settings 1", "passed"),
        element(11, "Settings 2", "passed", "failed", error="    def test():\n>       assert toast == 'brown'\nE       assert 'pale' == 'brown'\nE         - brown\n\ntoast.py:3: AssertionError"),
    ])
    assert f.issue == "9"
    by_name = {s.name: s for s in f.scenarios}
    assert [s.rule for s in f.scenarios] == ["It browns", "It browns", "It pops up", "It pops up", "It pops up"]
    assert by_name["Settings"].rows == [{"n": "1"}, {"n": "2"}]
    assert by_name["Pop up when done"].description == "Waiting on a spring."
    text = report([f])
    assert "Issue #9: Make toast" in text
    assert "2 met, 1 not met, 3 pending, 1 not run" in text
    # A pending outline shows each of its examples, filled in.
    assert "… Pop up at noon — Waiting on a spring." in text
    assert "✓ Bread goes in" in text
    assert "✗ Settings 2 — assert 'pale' == 'brown'" in text
    assert "… Pop up when done — Waiting on a spring." in text
    assert "? Never run" in text
    # A failure and a requirement that wasn't run both fail the task; pending doesn't.
    assert unmet([f]) == 2


def test_features_are_in_issue_order(tmp_path):
    setup(tmp_path, [])
    for n in (10, 2):
        (tmp_path / "features" / f"f{n}.feature").write_text(f"@issue-{n}\nFeature: F{n}\n  Scenario: S\n    Given x\n")
    features = collect(tmp_path / "features", tmp_path / "results.json", tmp_path)
    assert [f.issue for f in features] == ["2", "9", "10"]


def test_markdown(tmp_path):
    [f] = setup(tmp_path, [element(7, "Bread goes in", "passed")])
    text = report([f], markdown=True)
    assert "### Issue #9: Make toast" in text
    assert "**It pops up**" in text
    assert "- ✓ Bread goes in" in text

