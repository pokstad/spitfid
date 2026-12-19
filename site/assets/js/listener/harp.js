// The notes of a 10-hole diatonic harmonica in standard (Richter) tuning, and which
// hole each pitch is shown as. This is the listener's only record of the layout.
// The chart in harp-listener.html places a cell for each tab here, and the tests
// check that they match.

import { hole1, hz } from "./pitch.js";

// Each hole's blow and draw notes, in half steps above hole 1 blow.
const BLOW = [0, 4, 7, 12, 16, 19, 24, 28, 31, 36];
const DRAW = [2, 7, 11, 14, 17, 21, 23, 26, 29, 33];

// Every note, as { tab, pitch }, with pitch in half steps above hole 1 blow.
// A hole bends down from its higher reed to just above its lower one. An overblow
// (holes 1 to 6) is a half step above the draw note, and an overdraw (holes 7 to 10)
// a half step above the blow note.
export const NOTES = BLOW.flatMap((blow, i) => {
  const hole = i + 1;
  const draw = DRAW[i];
  const high = Math.max(blow, draw);
  const sign = draw > blow ? "-" : "";
  const bends = Array.from({ length: Math.abs(draw - blow) - 1 }, (_, n) => ({
    tab: `${sign}${hole}${"'".repeat(n + 1)}`,
    pitch: high - n - 1,
  }));
  const over = hole <= 6 ? { tab: `${hole}o`, pitch: draw + 1 } : { tab: `-${hole}o`, pitch: blow + 1 };
  return [{ tab: `${hole}`, pitch: blow }, { tab: `-${hole}`, pitch: draw }, ...bends, over];
});

const PITCH = new Map(NOTES.map(({ tab, pitch }) => [tab, pitch]));

// The MIDI note of a tab on a harp in this key, such as midiFor("C", "-3''") for A4.
export const midiFor = (key, tab) => hole1(key) + PITCH.get(tab);

// When two holes give the same pitch, the one shown: plain notes before bends,
// bends before overblows, and draw before blow, so G on a C harp is draw 2, not
// blow 3, as most tab writes it.
const rank = (tab) => (tab.includes("o") ? 4 : tab.includes("'") ? 2 : 0) + (tab.startsWith("-") ? 0 : 1);

// The tab shown for each MIDI note a harp in this key can play.
export function holesFor(key) {
  const holes = new Map();
  for (const { tab } of [...NOTES].sort((a, b) => rank(a.tab) - rank(b.tab))) {
    const midi = midiFor(key, tab);
    if (!holes.has(midi)) holes.set(midi, tab);
  }
  return holes;
}

// The frequencies to listen between for a harp in this key, in Hz: a little past
// its lowest and highest notes, so they can be played flat or sharp.
export function rangeFor(key) {
  const midis = [...holesFor(key).keys()];
  return { minF: hz(Math.min(...midis) - 2), maxF: hz(Math.max(...midis) + 2) };
}
