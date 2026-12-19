import { test } from "node:test";
import assert from "node:assert/strict";
import { ClockCheck } from "../../assets/js/listener/clock.js";

// Reads the clocks 60 times a second for this long (ms), with the audio clock
// running at speed(t) of real time. Returns the state after each reading.
function run(check, ms, speed, from = { real: 0, audio: 0 }) {
  const states = [];
  let { real, audio } = from;
  for (const end = real + ms; real < end; ) {
    const step = 1000 / 60;
    audio += (step / 1000) * speed(real);
    real += step;
    states.push([real, check.mark(real, audio)]);
  }
  return { states, real, audio };
}

const firstSteady = (states) => states.find(([, s]) => s === "steady")?.[0];

test("a steady clock is trusted after about a second", () => {
  const { states } = run(new ClockCheck(), 3000, () => 1);
  const at = firstSteady(states);
  assert.ok(at > 900 && at < 1700, `steady at ${at} ms`);
});

// Safari moves its audio clock on in steps of a few hundred to a couple of
// thousand samples, read at uneven moments.
function stepped(check, ms, speed, frames) {
  const states = [];
  let seed = 1;
  const jitter = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 4;
  for (let real = 0; real < ms; real += 1000 / 60 + jitter()) {
    const audio = (Math.floor(((real / 1000) * speed * 44100) / frames) * frames) / 44100;
    states.push([real, check.mark(real, audio)]);
  }
  return states;
}

for (const frames of [512, 1024, 2048]) {
  test(`a steady clock moving in steps of ${frames} samples is trusted after about a second`, () => {
    const states = stepped(new ClockCheck(), 4000, 1, frames);
    const at = firstSteady(states);
    assert.ok(at > 900 && at < 1700, `steady at ${at} ms`);
    // And it stays trusted, rather than flickering back to waiting.
    assert.ok(states.filter(([t]) => t > at).every(([, s]) => s === "steady"));
  });

  test(`a clock moving in steps of ${frames} samples 3% too fast is never trusted`, () => {
    assert.equal(firstSteady(stepped(new ClockCheck(), 5000, 1.03, frames)), undefined);
  });
}

test("a clock that wavers at first is trusted only once it settles", () => {
  // Swinging 5% either way for its first 3 seconds, then steady.
  const { states } = run(new ClockCheck(), 6000, (t) => (t < 3000 ? 1 + 0.05 * Math.sin(t / 150) : 1));
  const at = firstSteady(states);
  assert.ok(at > 3000 && at < 4500, `steady at ${at} ms`);
});

test("a clock steadily too fast is never trusted", () => {
  const { states } = run(new ClockCheck(), 5000, () => 1.03);
  assert.equal(firstSteady(states), undefined);
});

test("the listener goes ahead if the clock never settles", () => {
  const { states } = run(new ClockCheck(), 12000, (t) => 1 + 0.05 * Math.sin(t / 150));
  assert.equal(states.at(-1)[1], "unsteady");
  assert.ok(states.find(([, s]) => s === "unsteady")[0] >= 10000);
});

test("a clock that wavers again later is waited for again", () => {
  const check = new ClockCheck();
  const settled = run(check, 2000, () => 1);
  assert.equal(settled.states.at(-1)[1], "steady");
  const wavering = run(check, 1000, () => 1.05, settled);
  assert.equal(wavering.states.at(-1)[1], "settling");
});

test("a hidden tab's pause in readings doesn't count as unsteady", () => {
  const check = new ClockCheck();
  const settled = run(check, 2000, () => 1);
  // No readings for 5 seconds, while the audio clock keeps running.
  const after = run(check, 500, () => 1, { real: settled.real + 5000, audio: settled.audio + 5 });
  assert.ok(after.states.every(([, s]) => s === "steady"));
});
