import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, centsAt, noteAt, phrases, tidy } from "../../assets/js/listener/take.js";
import { hz, tone } from "./synth.mjs";

const C = 60; // C harp: hole 4 blow is 72, draw 74; hole 3 draw is 71.
const listen = (parts, rate = 48000) => analyze(tone(parts, rate), rate, hz(C - 2), hz(C + 39));
const midis = (notes) => notes.map((n) => n.midi);

test("finds each note and when it starts", () => {
  const notes = listen([[null, 200], [72, 400], [74, 400], [76, 400], [null, 300]]);
  assert.deepEqual(midis(notes), [72, 74, 76]);
  for (const [note, start] of notes.map((n, i) => [n, 200 + 400 * i])) {
    assert.ok(Math.abs(note.start - start) < 40, `note ${note.midi} starts at ${note.start}, not ${start}`);
  }
});

test("hears a note tongued again as two notes", () => {
  const notes = listen([[72, 300], [null, 60], [72, 300]]);
  assert.deepEqual(midis(notes), [72, 72]);
});

test("works at other sample rates, up to the highest harp's top note", () => {
  for (const rate of [44100, 96000]) {
    assert.deepEqual(midis(listen([[72, 300], [74, 300]], rate)), [72, 74]);
    // An F♯ harp's hole 10 blow, and its overdraw.
    const notes = analyze(tone([[102, 300], [103, 300]], rate), rate, hz(64), hz(105));
    assert.deepEqual(midis(notes), [102, 103]);
  }
});

test("a bend passes through notes, which the tab leaves out when brief", () => {
  // -3 bent quickly down a whole step to -3'' and held there.
  const notes = listen([[71, 300], [[71, 69], 120], [69, 400]]);
  assert.deepEqual(midis(tidy(notes)), [71, 69]);
  // The meter follows the bend: the last note ends in tune.
  const last = notes.at(-1);
  assert.ok(Math.abs(centsAt(last, last.end - last.start - 50)) < 10);
});

test("splits tab into lines at long silences", () => {
  const notes = listen([[72, 300], [74, 300], [null, 1000], [76, 300]]);
  assert.deepEqual(phrases(notes).map(midis), [[72, 74], [76]]);
});

test("finds the note sounding at a time", () => {
  const notes = [{ start: 0, end: 100, midi: 1 }, { start: 150, end: 200, midi: 2 }];
  assert.equal(noteAt(notes, 50).midi, 1);
  assert.equal(noteAt(notes, 120), undefined);
  assert.equal(noteAt(notes, 150).midi, 2);
});
