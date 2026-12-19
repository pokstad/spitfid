import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOTES, holesFor, midiFor } from "../../assets/js/listener/harp.js";

test("the layout matches the site's harmonica charts", () => {
  // harp-cells.html draws every other chart on the site, from the same numbers.
  const partial = readFileSync(new URL("../../layouts/_partials/harp-cells.html", import.meta.url), "utf8");
  const row = (name) => partial.match(new RegExp(`\\$${name} := slice ([\\d ]+)`))[1].trim().split(" ").map(Number);
  const pitch = (tab) => NOTES.find((n) => n.tab === tab).pitch;
  for (let hole = 1; hole <= 10; hole++) {
    assert.equal(pitch(`${hole}`), row("blow")[hole - 1], `blow ${hole}`);
    assert.equal(pitch(`-${hole}`), row("draw")[hole - 1], `draw ${hole}`);
  }
});

test("every note has its own tab: blow, draw, 12 bends and 10 overblows", () => {
  assert.equal(NOTES.length, 42);
  assert.equal(new Set(NOTES.map((n) => n.tab)).size, NOTES.length);
  assert.equal(NOTES.filter((n) => n.tab.includes("'")).length, 12);
  assert.equal(NOTES.filter((n) => n.tab.includes("o")).length, 10);
});

test("notes on a C harp", () => {
  const notes = { 1: 60, "-1": 62, 4: 72, "-4": 74, "-3": 71, "-3'": 70, "-3''": 69, "-3'''": 68, 10: 96, "10''": 94, "6o": 82, "-10o": 97 };
  for (const [tab, midi] of Object.entries(notes)) assert.equal(midiFor("C", tab), midi, tab);
});

test("other keys: G is the lowest harp, F♯ the highest", () => {
  assert.equal(midiFor("G", "1"), 55);
  assert.equal(midiFor("A", "-2"), 64);
  assert.equal(midiFor("B♭", "4"), 70);
  assert.equal(midiFor("F♯", "10"), 102);
});

test("a pitch two holes share is shown as the usual one", () => {
  const holes = holesFor("C");
  assert.equal(holes.get(67), "-2"); // not 3
  assert.equal(holes.get(68), "-3'''"); // not 2o
  assert.equal(holes.get(72), "4"); // not 3o
  assert.equal(holes.get(78), "5o"); // the only way to play F♯5
  assert.equal(holes.get(89), "-9"); // not -8o
});

test("every key shows every note it can play", () => {
  for (const key of ["G", "A♭", "A", "B♭", "B", "C", "D♭", "D", "E♭", "E", "F", "F♯"]) {
    const holes = holesFor(key);
    for (const { tab } of NOTES) assert.ok(holes.has(midiFor(key, tab)), `${key} ${tab}`);
  }
});
