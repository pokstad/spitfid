"""A report of which requirements are met, from feature files and their test results.

Requirements are scenarios in Gherkin feature files, such as
transcriber/tests/features/pitch.feature, run as tests by pytest-bdd. pytest-bdd's
--cucumber-json report gives the results. This joins the two, so a requirement with no
result still shows: one tagged @pending is waiting on something its description names,
and any other wasn't run.

This reads only the parts of Gherkin the features here use: Feature, Rule, Scenario,
Scenario Outline, Examples and tags. It doesn't need pytest-bdd itself.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

MET, NOT_MET, PENDING, SKIPPED, NOT_RUN = "met", "not met", "pending", "skipped", "not run"
MARK = {MET: "✓", NOT_MET: "✗", PENDING: "…", SKIPPED: "-", NOT_RUN: "?"}


@dataclass
class Scenario:
    name: str
    line: int
    rule: str | None
    tags: set[str]
    description: str = ""
    rows: list[dict[str, str]] = field(default_factory=list)  # a Scenario Outline's examples
    results: list[tuple[str, str, str]] = field(default_factory=list)  # (name, status, why)


@dataclass
class Feature:
    name: str
    path: Path
    tags: set[str]
    scenarios: list[Scenario] = field(default_factory=list)

    @property
    def issue(self) -> str | None:
        return next((t.removeprefix("issue-") for t in sorted(self.tags) if t.startswith("issue-")), None)


def read_feature(path: Path) -> Feature:
    feature = None
    rule = None
    tags: set[str] = set()
    scenario = None
    in_examples = in_description = False
    columns: list[str] = []
    for number, raw in enumerate(path.read_text().splitlines(), 1):
        line = raw.strip()
        if line.startswith("@"):
            tags |= {t.lstrip("@") for t in line.split()}
            continue
        if m := re.match(r"(Feature|Rule|Scenario Outline|Scenario|Scenario Template|Example):\s*(.*)", line):
            kind, name = m.groups()
            in_examples = False
            if kind == "Feature":
                feature = Feature(name, path, tags)
            elif kind == "Rule":
                rule, scenario = name, None
            else:
                scenario = Scenario(name, number, rule, tags | feature.tags)
                feature.scenarios.append(scenario)
                in_description = True
            tags = set()
            continue
        if re.match(r"(Given|When|Then|And|But|\*)\b", line):
            in_description = False
        elif scenario and line.startswith("Examples:"):
            in_examples, in_description, columns = True, False, []
        elif scenario and in_examples and line.startswith("|"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if columns:
                scenario.rows.append(dict(zip(columns, cells)))
            else:
                columns = cells
        elif scenario and in_description and line:
            scenario.description = (scenario.description + " " + line).strip()
    if feature is None:
        raise ValueError(f"{path}: no Feature")
    return feature


def apply_results(features: list[Feature], results: list[dict], root: Path) -> None:
    """Adds the results in a cucumber JSON report to the scenarios they belong to."""
    by_place = {(f.path.resolve(), s.line): s for f in features for s in f.scenarios}
    for feature in results:
        uri = Path(feature["uri"])
        for element in feature.get("elements", []):
            candidates = [k for k in by_place if k[1] == element["line"] and k[0].as_posix().endswith(uri.as_posix())]
            if not candidates:
                continue
            statuses = [s["result"]["status"] for s in element.get("steps", [])]
            why = next((s["result"].get("error_message", "") for s in element["steps"] if s["result"]["status"] == "failed"), "")
            status = NOT_MET if "failed" in statuses else SKIPPED if "skipped" in statuses or not statuses else MET
            by_place[candidates[0]].results.append((element["name"], status, why))


def fill(text: str, row: dict[str, str]) -> str:
    """A Scenario Outline's text for one row of its examples."""
    return re.sub(r"<([^<>]+)>", lambda m: row.get(m[1], m[0]), text)


def status(s: Scenario) -> str:
    if not s.results:
        return PENDING if "pending" in s.tags else NOT_RUN
    found = {r[1] for r in s.results}
    return NOT_MET if NOT_MET in found else SKIPPED if SKIPPED in found else MET


def report(features: list[Feature], markdown: bool = False) -> str:
    out = []
    for f in features:
        counts = {k: 0 for k in MARK}
        for s in f.scenarios:
            for r in s.results or [(s.name, status(s), "")] * max(1, len(s.rows)):
                counts[r[1]] += 1
        summary = ", ".join(f"{n} {k}" for k, n in counts.items() if n)
        title = (f"Issue #{f.issue}: " if f.issue else "") + f.name
        out += [f"### {title}" if markdown else title, f"{summary}", ""]
        rule = None
        for s in f.scenarios:
            if s.rule != rule:
                rule = s.rule
                out.append(f"**{rule}**" if markdown else f"  {rule}")
            results = s.results or [(fill(s.name, row), status(s), fill(s.description, row)) for row in s.rows or [{}]]
            for name, st, why in results:
                line = f"{MARK[st]} {name}"
                if st != MET and why:
                    reason = failure(why) if st == NOT_MET else why
                    line += f" — {reason[:200]}"
                out.append(f"- {line}" if markdown else f"    {line}")
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def failure(error: str) -> str:
    """The line of a pytest failure that says what went wrong: its first `E` line, which
    holds the assertion, or else its last line."""
    lines = [line for line in error.strip().splitlines() if line.strip()]
    said = [re.sub(r"^E\s+", "", line) for line in lines if re.match(r"E\s", line)]
    return (said or lines or [""])[0 if said else -1].strip()


def collect(feature_dir: Path, results_path: Path, root: Path) -> list[Feature]:
    features = [read_feature(p) for p in feature_dir.rglob("*.feature")]
    # By issue number, then name; features with no issue last.
    features.sort(key=lambda f: (f.issue is None, int(f.issue) if f.issue and f.issue.isdigit() else 0, f.name))
    results = json.loads(results_path.read_text()) if results_path.is_file() else []
    apply_results(features, results, root)
    return features


def unmet(features: list[Feature]) -> int:
    """How many requirements failed or weren't run, which should fail the task."""
    return sum(status(s) in (NOT_MET, NOT_RUN) for f in features for s in f.scenarios)
