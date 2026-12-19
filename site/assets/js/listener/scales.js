// Works out which scale is being played, from notes as they come in. Give it each
// finished note, as the tracker reports them, and it ranks every scale by how
// likely it is that someone deliberately playing that scale would have played
// those notes.
//
//   const finder = new ScaleFinder({ harp: "C" });
//   finder.add({ midi, start, end });
//   finder.ranking();  // [{ name, root, kind, position, share, score }, …] best first
//
// How it decides:
// - Only a note's name counts, not its octave.
// - A note counts for more the longer it lasts, up to a second, so a quick passing
//   note or a fumbled bend counts for little. A quarter-second note counts once.
// - Older notes fade: a note counts half as much 30 notes later, so a switch to
//   another scale shows within a few phrases.
// - Someone playing a scale plays mostly its notes, each about as often, and now
//   and then one outside it. So a stray note costs a scale only a little, and a
//   smaller scale that has every note played beats a bigger one that also does:
//   it predicts each of its notes more strongly. A pentatonic leads its full
//   scale until the full scale's other notes are played.
// - Scales with the same notes, such as C major and A minor, fit the same. The
//   chosen harp settles it, favouring the positions most played on it.

import { NAMES } from "./pitch.js";

// Each kind of scale, as half steps above its home note.
export const KINDS = [
  { kind: "major", name: "major", steps: [0, 2, 4, 5, 7, 9, 11] },
  { kind: "minor", name: "minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  { kind: "major-pentatonic", name: "major pentatonic", steps: [0, 2, 4, 7, 9] },
  { kind: "minor-pentatonic", name: "minor pentatonic", steps: [0, 3, 5, 7, 10] },
  { kind: "blues", name: "blues", steps: [0, 3, 5, 6, 7, 10] },
  { kind: "dorian", name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  { kind: "phrygian", name: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10] },
  { kind: "lydian", name: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
  { kind: "mixolydian", name: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] },
  { kind: "locrian", name: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10] },
];

// How much of what's played is expected to be in the scale. The rest is stray
// notes, which this lets cost only a little.
const IN_SCALE = 0.9;
// How long a note lasts to count once, the longest that counts for more, and the
// least a note counts for (ms).
const ONCE = 250;
const LONGEST = 1000;
const LEAST = 50;
// How many notes later a note counts half as much.
const HALF_LIFE = 30;
// How many different notes must be heard, and how much each must count for,
// before the ranking means much.
const READY_NOTES = 4;
const READY_WEIGHT = 0.5;
// How much more likely each position is on the chosen harp, most played first, as
// logs: 2nd position is about twice as likely as 3rd. This orders scales with the
// same notes, and leans towards the usual positions while few notes have been
// heard. It's worth about as much as a few notes, so playing soon outweighs it.
const FAVOURED = new Map([[2, 1], [1, 0.8], [3, 0.6], [4, 0.4], [5, 0.2], [12, 0.2]]);

// Every scale in every key.
const SCALES = KINDS.flatMap(({ kind, name, steps }) => NAMES.map((rootName, root) => {
  const has = Array.from({ length: 12 }, (_, pc) => steps.includes((pc - root + 12) % 12));
  return {
    name: `${rootName} ${name}`,
    root,
    kind,
    has,
    // How strongly it predicts each of its notes, and each note outside it, as logs.
    hit: Math.log(IN_SCALE / steps.length),
    miss: Math.log((1 - IN_SCALE) / (12 - steps.length)),
  };
}));

// The position a home note is played in on a harp in this key: 1st position is the
// harp's key, and each position after it a fifth higher.
export function positionOf(harp, root) {
  const key = NAMES.indexOf(harp);
  for (let n = 1; n <= 12; n++) if ((key + 7 * (n - 1)) % 12 === root) return n;
}

export class ScaleFinder {
  constructor({ harp = "C" } = {}) {
    this.harp = harp;
    this.reset();
  }

  reset() {
    // How much each note name has been heard, faded with age.
    this.heard = new Array(12).fill(0);
  }

  // The harp only breaks ties, so changing it keeps what's been heard.
  setHarp(harp) {
    this.harp = harp;
  }

  // A finished note, as { midi, start, end } with times in ms.
  add({ midi, start, end }) {
    const fade = 2 ** (-1 / HALF_LIFE);
    for (let pc = 0; pc < 12; pc++) this.heard[pc] *= fade;
    this.heard[((midi % 12) + 12) % 12] += Math.max(LEAST, Math.min(LONGEST, end - start)) / ONCE;
  }

  // Whether enough different notes have been heard for the ranking to mean much.
  get ready() {
    return this.heard.filter((weight) => weight >= READY_WEIGHT).length >= READY_NOTES;
  }

  // Every scale, best first. score is how likely it is, as a log: how well the
  // notes fit it, plus how usual its position is on the chosen harp. share is its
  // part of 1 across all scales: how sure the finder is it's this one.
  ranking() {
    const scored = SCALES.map(({ name, root, kind, has, hit, miss }) => {
      const position = positionOf(this.harp, root);
      let score = FAVOURED.get(position) ?? 0;
      for (let pc = 0; pc < 12; pc++) score += this.heard[pc] * (has[pc] ? hit : miss);
      return { name, root, kind, position, score };
    });
    // Best first. Scales that score the same, such as G major pentatonic and G
    // major before any note is heard, keep the order of KINDS: smaller first.
    scored.sort((a, b) => b.score - a.score || size(a) - size(b));
    const best = scored[0].score;
    const total = scored.reduce((sum, { score }) => sum + Math.exp(score - best), 0);
    return scored.map((scale) => ({ ...scale, share: Math.exp(scale.score - best) / total }));
  }
}

const SIZE = new Map(KINDS.map(({ kind, steps }) => [kind, steps.length]));
const size = ({ kind }) => SIZE.get(kind);
