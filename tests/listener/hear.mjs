// Plays a sound to the listener the way the page does, and reports which holes it
// lit. Used by the tests, and from the command line to see what the listener makes
// of a recording:
//
//   node tests/listener/hear.mjs take.wav C
//
// prints each note it lit, live and in the take, with its time and how far it was
// from its pitch.

import { readFileSync } from "node:fs";
import { liveWindow, noteName, reading } from "../../assets/js/listener/pitch.js";
import { NoteTracker } from "../../assets/js/listener/tracker.js";
import { holesFor, rangeFor } from "../../assets/js/listener/harp.js";
import { analyze, tidy } from "../../assets/js/listener/take.js";

const label = (tabs, midi) => tabs.get(midi) ?? `${noteName(midi)} (not on the harp)`;

// The holes the live chart lights, in order, as the page reads the microphone:
// the latest stretch of sound, about 60 times a second. Each is { t, tab, midi }.
export function hearLive(samples, rate, key, { fps = 60 } = {}) {
  const { minF, maxF } = rangeFor(key);
  const tabs = holesFor(key);
  const size = liveWindow(rate);
  const lag = (size / 2 / rate) * 1000;
  const lit = [];
  let now = 0;
  const tracker = new NoteTracker({
    onShow: (midi) => midi != null && lit.push({ t: Math.round(now - lag), tab: label(tabs, midi), midi }),
  });
  const span = Math.round(rate / fps);
  for (now = (size / rate) * 1000; now <= (samples.length / rate) * 1000; now += 1000 / fps) {
    const end = Math.round((now / 1000) * rate);
    const { level, pitch, quiet, quietAt } = reading(samples.subarray(end - size, end), rate, minF, maxF, span);
    const t = now - lag;
    tracker.frame(t, level, pitch, { level: quiet, t: t + quietAt * 1000 });
  }
  return lit;
}

// The holes in a take's tab, as the page shows it after recording. Each is the
// note, with its tab added.
export function hearTake(samples, rate, key) {
  const { minF, maxF } = rangeFor(key);
  const tabs = holesFor(key);
  return tidy(analyze(samples, rate, minF, maxF)).map((note) => ({ ...note, tab: label(tabs, note.midi) }));
}

// A WAV file's sound as mono samples from -1 to 1, and its sample rate. Reads
// 16-, 24- and 32-bit PCM and 32-bit float, with any number of channels.
export function readWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (text(0) !== "RIFF" || text(8) !== "WAVE") throw new Error("not a WAV file");
  let format;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = text(at);
    const size = view.getUint32(at + 4, true);
    if (id === "fmt ") {
      format = {
        code: view.getUint16(at + 8, true),
        channels: view.getUint16(at + 10, true),
        rate: view.getUint32(at + 12, true),
        bits: view.getUint16(at + 22, true),
      };
      // WAVE_FORMAT_EXTENSIBLE keeps the real format code in its sub-format.
      if (format.code === 0xfffe) format.code = view.getUint16(at + 32, true);
    } else if (id === "data") {
      if (!format) throw new Error("WAV file has no format");
      const { code, channels, rate, bits } = format;
      const width = bits / 8;
      const frames = Math.floor(Math.min(size, bytes.length - at - 8) / (width * channels));
      const read = code === 3 && bits === 32 ? (p) => view.getFloat32(p, true)
        : bits === 16 ? (p) => view.getInt16(p, true) / 32768
        : bits === 24 ? (p) => ((view.getUint8(p) | (view.getUint8(p + 1) << 8) | (view.getInt8(p + 2) << 16)) / 8388608)
        : bits === 32 ? (p) => view.getInt32(p, true) / 2147483648
        : null;
      if (!read || (code !== 1 && code !== 3)) throw new Error(`unsupported WAV format ${code}, ${bits}-bit`);
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += read(at + 8 + (i * channels + c) * width);
        samples[i] = sum / channels;
      }
      return { samples, rate };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error("WAV file has no sound");
}

// From the command line: what the listener hears in a WAV file.
if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, key = "C"] = process.argv.slice(2);
  if (!file) {
    console.error("usage: node tests/listener/hear.mjs recording.wav [harp key, such as C or B♭]");
    process.exit(1);
  }
  const { samples, rate } = readWav(readFileSync(file));
  console.log(`${file}: ${(samples.length / rate).toFixed(1)} s at ${rate} Hz, ${key} harp\n`);
  console.log("Lit live:");
  for (const { t, tab } of hearLive(samples, rate, key)) console.log(`  ${(t / 1000).toFixed(2).padStart(7)} s  ${tab}`);
  console.log("\nTake tab:");
  for (const note of hearTake(samples, rate, key)) {
    const cents = note.trace.map(([, c]) => c);
    const range = cents.length ? `${Math.min(...cents)} to ${Math.max(...cents)} cents` : "";
    console.log(`  ${(note.start / 1000).toFixed(2).padStart(7)} s  ${note.tab.padEnd(6)} ${noteName(note.midi).padEnd(4)} ${Math.round(note.end - note.start)} ms, ${range}`);
  }
  console.log(`\n${hearTake(samples, rate, key).map((n) => n.tab).join(" ")}`);
}
