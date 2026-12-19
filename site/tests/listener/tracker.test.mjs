import { test } from "node:test";
import assert from "node:assert/strict";
import { NoteTracker } from "../../assets/js/listener/tracker.js";

// Feed readings 10 ms apart: each part is [pitch or null, how many readings, loudness].
function track(parts) {
  const notes = [];
  const shown = [];
  const tracker = new NoteTracker({ onNote: (n) => notes.push(n), onShow: (m) => shown.push(m) });
  let t = 0;
  for (const [pitch, count, level = 0.1] of parts) {
    for (let i = 0; i < count; i++, t += 10) tracker.frame(t, level, pitch);
  }
  tracker.end();
  return { notes, shown };
}

test("a note between two doesn't flicker", () => {
  // Wavering either side of halfway between 72 and 73.
  const { notes } = track([[72, 20], [72.45, 3], [72.55, 3], [72.45, 3], [72.55, 3], [72, 10]]);
  assert.deepEqual(notes.map((n) => n.midi), [72]);
});

test("a blip shorter than the settling time isn't a note", () => {
  const { notes } = track([[72, 20], [76, 3], [72, 20]]);
  assert.deepEqual(notes.map((n) => n.midi), [72]);
});

test("a short silence keeps the note, a longer one ends it", () => {
  assert.equal(track([[72, 20], [null, 2], [72, 20]]).notes.length, 1);
  assert.equal(track([[72, 20], [null, 20], [72, 20]]).notes.length, 2);
});

test("a fade and swell without silence starts the note again", () => {
  const { notes } = track([[72, 20, 0.1], [72, 5, 0.01], [72, 20, 0.1]]);
  assert.equal(notes.length, 2);
  assert.equal(notes[1].start, notes[0].end);
});

test("vibrato doesn't start the note again", () => {
  const parts = [];
  for (let i = 0; i < 6; i++) parts.push([72, 8, 0.1], [72, 8, 0.05]);
  assert.equal(track(parts).notes.length, 1);
});

test("a new note starts when the pitch first reached it", () => {
  const { notes } = track([[72, 20], [74, 20]]);
  assert.equal(notes[1].start, 200);
  assert.equal(notes[0].end, 200);
});
