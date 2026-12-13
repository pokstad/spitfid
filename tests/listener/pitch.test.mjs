import { test } from "node:test";
import assert from "node:assert/strict";
import { detect, hole1, noteName } from "../../assets/js/listener/pitch.js";
import { hz, tone } from "./synth.mjs";

test("finds pitch within a few cents across the harmonica's range", () => {
  // From below a G harp's lowest note (G3) to above an F♯ harp's highest (G7),
  // at common sample rates.
  for (const rate of [44100, 48000, 96000]) {
    const size = rate > 60000 ? 4096 : 2048;
    for (let m = 53; m <= 105; m += 0.13) {
      const buf = tone([[m, 200]], rate).subarray(0, size);
      const found = detect(buf, rate, hz(53), hz(105));
      assert.ok(found != null, `no pitch for ${m} at ${rate} Hz`);
      assert.ok(Math.abs(found - m) * 100 < 5, `${m} at ${rate} Hz read as ${found}`);
    }
  }
});

test("hears no pitch in noise", () => {
  assert.equal(detect(tone([[null, 100]]).subarray(0, 2048), 48000, hz(53), hz(99)), null);
});

test("names harps and notes", () => {
  assert.equal(hole1("C"), 60);
  assert.equal(hole1("G"), 55);
  assert.equal(hole1("F♯"), 66);
  assert.equal(noteName(70), "B♭4");
});
