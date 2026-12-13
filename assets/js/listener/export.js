// Saving a take as files: MIDI, WAV and JSON. Each function takes the take's notes
// as NoteTracker gives them (times in milliseconds) and returns the file's bytes.

import { noteName } from "./pitch.js";

// MIDI ticks per quarter note. At the 120 bpm the files are marked with, each
// tick is a millisecond, so times need no converting. A take has no real tempo.
const TICKS = 500;
const TEMPO = 500000; // microseconds per quarter note: 120 bpm
// General MIDI's harmonica, numbered from 0, as in the site's ABC files.
const HARMONICA = 22;
// How far the pitch bend wheel reaches, in half steps each way. A note is never
// more than about 60 cents from its pitch before the next note takes over.
const BEND_RANGE = 2;
// The smallest change in a note's pitch worth a bend message, in cents.
const BEND_STEP = 2;

// A number as a MIDI variable-length quantity: 7 bits a byte, high bit on all but the last.
function vlq(n) {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
}

const utf8 = (text) => [...new TextEncoder().encode(text)];
const meta = (type, bytes) => [0xff, type, ...vlq(bytes.length), ...bytes];
const bend = (cents) => {
  const value = Math.max(0, Math.min(16383, Math.round(8192 + (cents / (BEND_RANGE * 100)) * 8192)));
  return [0xe0, value & 0x7f, value >> 7];
};
// Loudness to how hard the note is struck: -50 dB is soft and -6 dB is loud.
const velocity = (peak) => Math.max(1, Math.min(127, Math.round(30 + (20 * Math.log10(peak || 1e-9) + 50) * 2)));

// A one-track MIDI file of the notes, played on the harmonica sound, with each
// note's pitch bends, and its hole as a lyric so notation programs show the tab.
// tabFor(midi) gives a note's hole, or nothing if it isn't on the harp.
export function toMidi(notes, { name = "", tabFor = () => null } = {}) {
  // Each event is [tick, order, bytes]. At the same tick, a note ends before the
  // next note's bend, lyric and start, in that order.
  const events = [
    [0, 0, meta(0x03, utf8(name))],
    [0, 0, meta(0x51, [TEMPO >> 16, (TEMPO >> 8) & 0xff, TEMPO & 0xff])],
    [0, 0, [0xc0, HARMONICA]],
    // Set the bend range: registered parameter 0, then its value.
    [0, 0, [0xb0, 101, 0]],
    [0, 0, [0xb0, 100, 0]],
    [0, 0, [0xb0, 6, BEND_RANGE]],
    [0, 0, [0xb0, 38, 0]],
  ];
  let last = 0;
  for (const note of notes) {
    const start = Math.round(note.start);
    const end = Math.max(start + 1, Math.round(note.end));
    let cents = note.trace[0]?.[1] ?? 0;
    events.push([start, 1, bend(cents)]);
    const tab = tabFor(note.midi);
    if (tab) events.push([start, 2, meta(0x05, utf8(tab))]);
    events.push([start, 3, [0x90, note.midi, velocity(note.peak)]]);
    for (const [dt, c] of note.trace) {
      if (Math.abs(c - cents) < BEND_STEP || start + dt >= end) continue;
      cents = c;
      events.push([start + dt, 1, bend(c)]);
    }
    events.push([end, 0, [0x80, note.midi, 0]]);
    last = Math.max(last, end);
  }
  events.push([last, 4, bend(0)], [last, 5, meta(0x2f, [])]);
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const track = [];
  let tick = 0;
  for (const [at, , bytes] of events) {
    track.push(...vlq(at - tick), ...bytes);
    tick = at;
  }
  const length = track.length;
  return new Uint8Array([
    ...utf8("MThd"), 0, 0, 0, 6, 0, 0, 0, 1, TICKS >> 8, TICKS & 0xff,
    ...utf8("MTrk"), length >>> 24, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff,
    ...track,
  ]);
}

// A mono 16-bit WAV file of the sound.
export function toWav(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => [...s].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true); // size of this part
  view.setUint16(20, 1, true); // plain PCM
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); // bytes a second
  view.setUint16(32, 2, true); // bytes a sample
  view.setUint16(34, 16, true); // bits a sample
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(view.buffer);
}

// The notes as JSON, for other programs. Each note has its start and end in
// milliseconds, its MIDI note number and name, its hole on the harp (null if it
// isn't on it), whether the tab shows it (brief notes passed through in a bend
// aren't), its loudness as RMS, and its pitch over time as [ms since start, cents].
export function toJson(notes, { harp, tabFor = () => null, shown = notes } = {}) {
  const inTab = new Set(shown);
  return JSON.stringify({
    format: "harp-take/1",
    harp,
    notes: notes.map((note) => ({
      start: Math.round(note.start),
      end: Math.round(note.end),
      midi: note.midi,
      note: noteName(note.midi),
      hole: tabFor(note.midi) ?? null,
      inTab: inTab.has(note),
      peak: Number(note.peak.toFixed(4)),
      pitch: note.trace,
    })),
  }, null, 1);
}
