// A recording ("take"): working out the notes in it, and tidying them into tab.

import { reading } from "./pitch.js";
import { NoteTracker } from "./tracker.js";

// Takes recorded above 50 kHz are worked out at half their rate, to save time.
// Lower rates lose the highest notes: an F♯ harp's hole 10 is close to 3 kHz.
const RATE = 50000;
// Readings of about 45 ms of sound, enough for a few cycles of the lowest note,
// each half a reading after the last (in seconds).
const SIZE = 0.045;
// A note shorter than this that runs straight into its neighbor is passed through
// on the way to another, such as in a bend, and is left out of the tab (ms).
const GLIDE = 80;
// A silence at least this long ends a line of tab (ms).
const PHRASE = 700;

// The notes in a recording, as NoteTracker gives them, from its samples and
// sample rate, listening between minF and maxF (in Hz).
export function analyze(samples, rate, minF, maxF) {
  // Halve the sample rate, averaging pairs of samples, until it's low enough.
  let data = samples;
  while (rate > RATE) {
    const half = new Float32Array(data.length >> 1);
    for (let i = 0; i < half.length; i++) half[i] = (data[2 * i] + data[2 * i + 1]) / 2;
    [data, rate] = [half, rate / 2];
  }
  const size = Math.round(SIZE * rate);
  const notes = [];
  const tracker = new NoteTracker({ onNote: (note) => notes.push(note) });
  const step = size >> 1;
  for (let i = 0; i + size <= data.length; i += step) {
    const { level, pitch, quiet, quietAt } = reading(data.subarray(i, i + size), rate, minF, maxF, step);
    // Each reading is timed at the middle of the sound it's taken from.
    const t = ((i + size / 2) / rate) * 1000;
    tracker.frame(t, level, pitch, { level: quiet, t: t + quietAt * 1000 });
  }
  tracker.end();
  return notes;
}

// The notes to show as tab: without the brief ones passed through between others.
export function tidy(notes) {
  return notes.filter((note, i) => {
    const touches = notes[i - 1]?.end === note.start || notes[i + 1]?.start === note.end;
    return !(touches && note.end - note.start < GLIDE);
  });
}

// Notes split into lines at each long silence.
export function phrases(notes) {
  const lines = [];
  for (const [i, note] of notes.entries()) {
    if (!i || note.start - notes[i - 1].end >= PHRASE) lines.push([]);
    lines.at(-1).push(note);
  }
  return lines;
}

// The note sounding at time t, from notes in order, or undefined.
export const noteAt = (notes, t) => notes.findLast((note) => note.start <= t && t < note.end);

// How far a note is from its pitch at time t into it, in cents, from its trace.
export function centsAt(note, t) {
  const { trace } = note;
  const after = trace.findIndex(([dt]) => dt >= t);
  if (after <= 0) return trace.at(after)?.[1] ?? 0;
  const [[t0, c0], [t1, c1]] = [trace[after - 1], trace[after]];
  return c0 + ((c1 - c0) * (t - t0)) / (t1 - t0 || 1);
}
