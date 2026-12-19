import { test } from "node:test";
import assert from "node:assert/strict";
import { toJson, toMidi, toWav } from "../../assets/js/listener/export.js";

// Reads back a one-track MIDI file's events as [tick, bytes], with meta events'
// text decoded, enough to check what toMidi wrote.
function readMidi(bytes) {
  const text = (from, to) => new TextDecoder().decode(bytes.slice(from, to));
  assert.equal(text(0, 4), "MThd");
  const division = (bytes[12] << 8) | bytes[13];
  assert.equal(text(14, 18), "MTrk");
  const end = 22 + ((bytes[18] << 24) | (bytes[19] << 16) | (bytes[20] << 8) | bytes[21]);
  assert.equal(end, bytes.length);
  let at = 22;
  const vlq = () => {
    let n = 0;
    let b;
    do n = (n << 7) | ((b = bytes[at++]) & 0x7f);
    while (b & 0x80);
    return n;
  };
  const events = [];
  let tick = 0;
  while (at < end) {
    tick += vlq();
    const status = bytes[at];
    if (status === 0xff) {
      const type = bytes[at + 1];
      at += 2;
      const length = vlq();
      events.push([tick, "meta", type, text(at, at + length)]);
      at += length;
    } else {
      const size = (status & 0xf0) === 0xc0 ? 2 : 3;
      events.push([tick, ...bytes.slice(at, at + size)]);
      at += size;
    }
  }
  return { division, events };
}

const notes = [
  { start: 100, end: 400, midi: 71, peak: 0.1, trace: [[0, 0], [100, -10], [200, -40], [300, -45]] },
  { start: 400, end: 700, midi: 69, peak: 0.1, trace: [[0, 30], [150, 0]] },
  { start: 900, end: 1000, midi: 50, peak: 0.1, trace: [[0, 0]] },
];
const tabFor = (midi) => ({ 71: "-3", 69: "-3''" })[midi];

test("MIDI: notes at the right times, a millisecond a tick", () => {
  const { division, events } = readMidi(toMidi(notes, { name: "Take", tabFor }));
  assert.equal(division, 500);
  const ons = events.filter((e) => e[1] === 0x90).map((e) => [e[0], e[2]]);
  const offs = events.filter((e) => e[1] === 0x80).map((e) => [e[0], e[2]]);
  assert.deepEqual(ons, [[100, 71], [400, 69], [900, 50]]);
  assert.deepEqual(offs, [[400, 71], [700, 69], [1000, 50]]);
  // A note ends before the next one starts at the same tick.
  const at400 = events.filter((e) => e[0] === 400 && typeof e[1] === "number").map((e) => e[1]);
  assert.ok(at400.indexOf(0x80) < at400.indexOf(0x90));
  assert.deepEqual(events.find((e) => e[1] === "meta" && e[2] === 0x03).slice(3), ["Take"]);
  assert.equal(events.at(-1)[2], 0x2f);
});

test("MIDI: holes as lyrics, only for notes on the harp", () => {
  const { events } = readMidi(toMidi(notes, { tabFor }));
  const lyrics = events.filter((e) => e[1] === "meta" && e[2] === 0x05).map((e) => [e[0], e[3]]);
  assert.deepEqual(lyrics, [[100, "-3"], [400, "-3''"]]);
});

test("MIDI: pitch bends follow each note's pitch", () => {
  const { events } = readMidi(toMidi(notes, { tabFor }));
  const cents = (e) => ((e[2] | (e[3] << 7)) - 8192) / 8192 * 200;
  const bends = events.filter((e) => e[1] === 0xe0).map((e) => [e[0], Math.round(cents(e))]);
  assert.deepEqual(bends, [[100, 0], [200, -10], [300, -40], [400, 30], [550, 0], [900, 0], [1000, 0]]);
});

test("WAV: a header and 16-bit samples", () => {
  const wav = toWav(new Float32Array([0, 0.5, -1, 2]), 48000);
  const view = new DataView(wav.buffer);
  assert.equal(new TextDecoder().decode(wav.slice(0, 4)), "RIFF");
  assert.equal(view.getUint32(24, true), 48000);
  assert.equal(view.getUint32(40, true), 8);
  assert.deepEqual([0, 1, 2, 3].map((i) => view.getInt16(44 + 2 * i, true)), [0, 16383, -32768, 32767]);
});

test("JSON: each note with its hole and whether the tab shows it", () => {
  const data = JSON.parse(toJson(notes, { harp: "C", tabFor, shown: [notes[0], notes[1]] }));
  assert.equal(data.harp, "C");
  assert.deepEqual(data.notes.map((n) => [n.note, n.hole, n.inTab]), [["B4", "-3", true], ["A4", "-3''", true], ["D3", null, false]]);
  assert.deepEqual(data.notes[1].pitch, [[0, 30], [150, 0]]);
});

test("WAV: the tests read back what the page downloads", async () => {
  const { readWav } = await import("./hear.mjs");
  const samples = new Float32Array([0, 0.25, -0.5, 0.75]);
  const back = readWav(toWav(samples, 44100));
  assert.equal(back.rate, 44100);
  for (const [i, x] of samples.entries()) assert.ok(Math.abs(back.samples[i] - x) < 1e-4);
});
