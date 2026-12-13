import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { KINDS, ScaleFinder, positionOf } from "../../assets/js/listener/scales.js";
import { midiFor } from "../../assets/js/listener/harp.js";
import { NAMES } from "../../assets/js/listener/pitch.js";

const STEPS = new Map(KINDS.map(({ kind, steps }) => [kind, steps]));

// Plays notes into the finder, each this long (ms) with a short gap.
function play(finder, midis, length = 250) {
  let t = finder.t ?? 0;
  for (const midi of midis) {
    finder.add({ midi, start: t, end: t + length });
    t += length + 50;
  }
  finder.t = t;
  return finder;
}

// A scale from its home note up an octave and back down, from middle C's octave.
function upAndDown(root, kind) {
  const up = [...STEPS.get(kind), 12].map((step) => 60 + root + step);
  return [...up, ...up.slice(0, -1).reverse()];
}

// The note names in a scale, to compare scales that share notes.
const notesOf = ({ root, kind }) => STEPS.get(kind).map((step) => (root + step) % 12).sort((a, b) => a - b).join();

const top = (finder) => finder.ranking()[0];

test("positions count fifths up from the harp's key", () => {
  assert.equal(positionOf("C", NAMES.indexOf("C")), 1);
  assert.equal(positionOf("C", NAMES.indexOf("G")), 2);
  assert.equal(positionOf("C", NAMES.indexOf("D")), 3);
  assert.equal(positionOf("C", NAMES.indexOf("A")), 4);
  assert.equal(positionOf("C", NAMES.indexOf("F")), 12);
  assert.equal(positionOf("A", NAMES.indexOf("E")), 2);
  assert.equal(positionOf("F♯", NAMES.indexOf("D♭")), 2);
});

test("every scale is ranked, once, with shares adding up to 1", () => {
  const ranking = play(new ScaleFinder(), upAndDown(7, "blues")).ranking();
  assert.equal(ranking.length, 12 * KINDS.length);
  assert.equal(new Set(ranking.map(({ name }) => name)).size, ranking.length);
  assert.ok(Math.abs(ranking.reduce((sum, { share }) => sum + share, 0) - 1) < 1e-9);
  for (let i = 1; i < ranking.length; i++) assert.ok(ranking[i - 1].score >= ranking[i].score);
  assert.deepEqual(Object.keys(ranking[0]).sort(), ["kind", "name", "position", "root", "score", "share"]);
});

// Every kind of scale in every key, played up and down, comes out on top: or
// another scale with the same notes, in a more usual position on the harp.
for (const harp of ["C", "A", "F♯"]) {
  test(`every scale played up and down comes out on top, on a ${harp} harp`, () => {
    for (const { kind } of KINDS) {
      for (let root = 0; root < 12; root++) {
        const played = { root, kind };
        const ranking = play(new ScaleFinder({ harp }), upAndDown(root, kind)).ranking();
        const best = ranking[0];
        const label = `${NAMES[root]} ${kind}: got ${best.name}`;
        assert.equal(notesOf(best), notesOf(played), label);
        // Among the scales with those notes, the most usual position leads.
        const same = ranking.filter((scale) => notesOf(scale) === notesOf(played));
        assert.equal(best, same.reduce((a, b) => (b.score > a.score ? b : a)), label);
        // And the finder is fairly sure of those notes, if not which home note.
        const share = same.reduce((sum, scale) => sum + scale.share, 0);
        assert.ok(share > 0.6, `${label}, its notes at ${share}`);
      }
    }
  });
}

test("scales with the same notes are told apart by the harp's positions", () => {
  // C major's notes are also G Mixolydian, D Dorian and A minor, among others.
  const cMajor = upAndDown(0, "major");
  const order = (harp) => play(new ScaleFinder({ harp }), cMajor).ranking().slice(0, 4).map(({ name }) => name);
  // On a C harp: 2nd position, then 1st, 3rd and 4th.
  assert.deepEqual(order("C"), ["G Mixolydian", "C major", "D Dorian", "A minor"]);
  // On an F harp, C is 2nd position.
  assert.equal(order("F")[0], "C major");
  // Changing the harp keeps what's been heard.
  const finder = play(new ScaleFinder({ harp: "C" }), cMajor);
  finder.setHarp("F");
  assert.equal(top(finder).name, "C major");
});

test("a stray note doesn't knock a scale off the top", () => {
  // G Mixolydian with a passing C♯ between C and D, and a quick fumbled F♯.
  const finder = new ScaleFinder({ harp: "C" });
  play(finder, [67, 69, 71, 72, 73, 74, 76, 77, 79, 77, 76, 74, 72, 71, 69, 67]);
  play(finder, [78], 60);
  assert.equal(top(finder).name, "G Mixolydian");
});

test("a pentatonic leads its full scale until the full scale's other notes are played", () => {
  const finder = new ScaleFinder({ harp: "C" });
  play(finder, upAndDown(7, "major-pentatonic"));
  const rank = (name) => finder.ranking().findIndex((scale) => scale.name === name);
  assert.equal(top(finder).name, "G major pentatonic");
  assert.ok(rank("G major pentatonic") < rank("G Mixolydian"));
  // Now C and F, the notes G Mixolydian adds, a few times each.
  play(finder, [72, 77, 72, 77, 72, 77]);
  assert.equal(top(finder).name, "G Mixolydian");
});

test("the blues scale leads the minor pentatonic once its blue note is played", () => {
  const finder = play(new ScaleFinder({ harp: "C" }), upAndDown(7, "minor-pentatonic"));
  assert.equal(top(finder).name, "G minor pentatonic");
  play(finder, [72, 73, 74, 73, 72]);
  assert.equal(top(finder).name, "G blues");
});

test("a switch to another scale shows within a few phrases", () => {
  const finder = new ScaleFinder({ harp: "C" });
  for (let i = 0; i < 6; i++) play(finder, upAndDown(7, "blues"));
  assert.equal(top(finder).name, "G blues");
  // Now D Dorian, 3rd position, until a scale with its notes leads.
  let notes = 0;
  const dorian = upAndDown(2, "dorian");
  while (notesOf(top(finder)) !== notesOf({ root: 2, kind: "dorian" }) && notes < 200) {
    play(finder, [dorian[notes % dorian.length]]);
    notes++;
  }
  assert.ok(notes <= 30, `took ${notes} notes`);
});

test("old notes fade: a note counts half as much 30 notes later", () => {
  const finder = new ScaleFinder();
  play(finder, [60]);
  const fresh = finder.heard[0];
  play(finder, Array(30).fill(62));
  assert.ok(Math.abs(finder.heard[0] / fresh - 0.5) < 1e-9);
});

test("a held note counts for more than a quick one, up to a second", () => {
  const weight = (length) => play(new ScaleFinder(), [60], length).heard[0];
  assert.equal(weight(250), 1);
  assert.equal(weight(1000), 4);
  assert.equal(weight(3000), 4);
  assert.ok(weight(100) < weight(250));
  assert.ok(weight(10) > 0);
});

test("it isn't ready until four different notes have been heard", () => {
  const finder = new ScaleFinder();
  assert.equal(finder.ready, false);
  play(finder, [67, 70, 72, 67, 70, 72]);
  assert.equal(finder.ready, false);
  // A barely-there note doesn't count.
  play(finder, [74], 20);
  assert.equal(finder.ready, false);
  play(finder, [74]);
  assert.equal(finder.ready, true);
  finder.reset();
  assert.equal(finder.ready, false);
  assert.ok(finder.heard.every((weight) => weight === 0));
});

test("with nothing heard, the harp's usual positions lead", () => {
  const ranking = new ScaleFinder({ harp: "C" }).ranking();
  assert.equal(ranking[0].position, 2);
  assert.ok(ranking.every(({ score }) => Number.isFinite(score)));
});

// The riffs on the site, each page naming the scale it uses. A riff is short and
// often leaves out notes that would tell its scale from others, so this asks only
// that the named scale ranks near the top, and first for at least half.
const riffDir = new URL("../../content/riffs/", import.meta.url);
const KIND = {
  "Major pentatonic": "major-pentatonic", "Minor pentatonic": "minor-pentatonic", Blues: "blues",
  Mixolydian: "mixolydian", "Dorian minor": "dorian", "Natural minor": "minor",
};
const riffs = readdirSync(riffDir)
  .filter((file) => file !== "_index.md")
  .map((file) => {
    const page = readFileSync(new URL(file, riffDir), "utf8");
    const harp = page.match(/^harp: (\S+)/m)?.[1];
    const position = Number(page.match(/^position: (\d+)/m)?.[1]);
    const scales = page.match(/^scales: \[(.*)\]/m)?.[1].split(", ") ?? [];
    // The holes in its tab, leaving out chords and splits.
    const holes = [...page.matchAll(/{{< harptab >}}([\s\S]*?){{< \/harptab >}}/g)]
      .flatMap(([, tab]) => tab.split(/\s+/))
      .filter((tab) => tab && !Number.isNaN(midiFor(harp, tab)));
    return { file, harp, position, scales, holes };
  })
  .filter(({ harp, holes, scales }) => harp && holes.length && scales.length);

test("the site's riffs come out in the scales their pages name", () => {
  assert.ok(riffs.length > 20);
  let first = 0;
  for (const { file, harp, position, scales, holes } of riffs) {
    const ranking = play(new ScaleFinder({ harp }), holes.map((tab) => midiFor(harp, tab))).ranking();
    const rank = Math.min(...scales.map((name) => {
      assert.ok(KIND[name], `${file}: no kind for ${name}`);
      return ranking.findIndex((scale) => scale.kind === KIND[name] && scale.position === position);
    }));
    assert.ok(rank < 10, `${file}: ${scales} ranked ${rank + 1}, behind ${ranking[0].name}`);
    if (rank === 0) first++;
  }
  assert.ok(first >= riffs.length / 2, `first for ${first} of ${riffs.length}`);
});
