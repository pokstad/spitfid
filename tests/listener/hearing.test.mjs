// From sound to the hole lit on the chart: made-up harmonica notes played to the
// listener as the page does, checking it lights the hole that was played.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { NOTES, holesFor, midiFor } from "../../assets/js/listener/harp.js";
import { SPECTRA, tone } from "./synth.mjs";
import { hearLive, hearTake } from "./hear.mjs";

const RATE = 48000;
// The tab a note is shown as: blow 3 on a C harp is shown as draw 2, the same note.
const shownAs = (key, tab) => holesFor(key).get(midiFor(key, tab));
const tabs = (lit) => lit.map((n) => n.tab);

for (const key of ["G", "C", "F♯"]) {
  for (const [sound, harmonics] of Object.entries(SPECTRA)) {
    test(`every hole on a ${key} harp lights alone (${sound} tone)`, () => {
      for (const { tab } of NOTES) {
        const samples = tone([[null, 100], [midiFor(key, tab), 250], [null, 100]], RATE, { harmonics });
        const expected = [shownAs(key, tab)];
        assert.deepEqual(tabs(hearLive(samples, RATE, key)), expected, `live, ${tab}`);
        assert.deepEqual(tabs(hearTake(samples, RATE, key)), expected, `take, ${tab}`);
      }
    });
  }
}

test("a note played a little flat or sharp lights its own hole", () => {
  for (const cents of [-35, -20, 20, 35]) {
    const samples = tone([[null, 100], [midiFor("C", "-4") + cents / 100, 300], [null, 100]], RATE);
    assert.deepEqual(tabs(hearLive(samples, RATE, "C")), ["-4"], `${cents} cents`);
  }
});

test("a bend lights each hole it passes through, in order", () => {
  // Draw 3 on a C harp, bent slowly down a step and a half, then let back up.
  const [d3, d3b3] = [midiFor("C", "-3"), midiFor("C", "-3'''")];
  const samples = tone([[null, 100], [d3, 300], [[d3, d3b3], 900], [d3b3, 300], [[d3b3, d3], 900], [d3, 300]], RATE);
  assert.deepEqual(tabs(hearLive(samples, RATE, "C")), ["-3", "-3'", "-3''", "-3'''", "-3''", "-3'", "-3"]);
});

// Every riff and song with sheet music on the site, played note by note.
const abcDir = new URL("../../assets/abc/", import.meta.url);
const tunes = readdirSync(abcDir, { recursive: true })
  .filter((file) => file.endsWith(".abc"))
  .map((file) => {
    const abc = readFileSync(new URL(file, abcDir), "utf8");
    const key = abc.match(/^C:\s*(\S+) harp/m)?.[1] ?? "C";
    // The hole written above each note. Chords and splits are left out: the
    // listener follows one note at a time.
    const holes = [...abc.matchAll(/"\^([^"]+)"/g)].map((m) => m[1]).filter((tab) => !tab.includes("("));
    return { file, key, holes };
  })
  .filter(({ holes }) => holes.length);

test("the site's tunes have sheet music to test with", () => assert.ok(tunes.length > 10));

for (const { file, key, holes } of tunes) {
  test(`${file}, played tongued, lights each hole in turn`, () => {
    const parts = [[null, 100]];
    for (const tab of holes) parts.push([midiFor(key, tab), 180], [null, 50]);
    const samples = tone(parts, RATE);
    const expected = holes.map((tab) => shownAs(key, tab));
    assert.deepEqual(tabs(hearLive(samples, RATE, key)), expected, "live");
    assert.deepEqual(tabs(hearTake(samples, RATE, key)), expected, "take");
  });

  test(`${file}, played legato, lights each change of hole`, () => {
    const expected = holes.map((tab) => shownAs(key, tab)).filter((tab, i, all) => tab !== all[i - 1]);
    const parts = [[null, 100], ...expected.map((tab) => [midiFor(key, tab), 200]), [null, 100]];
    const samples = tone(parts, RATE);
    assert.deepEqual(tabs(hearLive(samples, RATE, key)), expected, "live");
    assert.deepEqual(tabs(hearTake(samples, RATE, key)), expected, "take");
  });
}

test("fast tonguing: a hole played again after a gap as short as 15 ms lights again", () => {
  for (const gap of [15, 25, 40]) {
    const parts = [[null, 100]];
    for (let i = 0; i < 6; i++) parts.push([midiFor("C", "4"), 120], [null, gap]);
    const samples = tone(parts, RATE);
    assert.equal(hearLive(samples, RATE, "C").length, 6, `live, ${gap} ms gaps`);
    assert.equal(hearTake(samples, RATE, "C").length, 6, `take, ${gap} ms gaps`);
  }
});

test("a note held with vibrato lights once", () => {
  // Hand vibrato: the loudness swings by half, five times a second.
  const samples = tone([[null, 100], [midiFor("C", "-4"), 1200], [null, 100]], RATE);
  for (let i = 0; i < samples.length; i++) samples[i] *= 0.75 + 0.25 * Math.sin((2 * Math.PI * 5 * i) / RATE);
  assert.deepEqual(tabs(hearLive(samples, RATE, "C")), ["-4"]);
  assert.deepEqual(tabs(hearTake(samples, RATE, "C")), ["-4"]);
});

test("a note's pitch stays its own while the next note settles", () => {
  // Draw 2 straight to draw 3 on a C harp: four half steps apart.
  const samples = tone([[null, 100], [midiFor("C", "-2"), 300], [midiFor("C", "-3"), 300], [null, 100]], RATE);
  for (const note of hearTake(samples, RATE, "C")) {
    for (const [, cents] of note.trace) assert.ok(Math.abs(cents) <= 60, `${note.tab} traced at ${cents} cents`);
  }
});
