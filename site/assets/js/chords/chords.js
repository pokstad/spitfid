// Chords: reading a chord symbol, a guitar shape for it, and where a harmonica
// plays it as a run of neighbouring holes all blown or all drawn.
// Pitch classes count half steps above C: C is 0, G is 7.

import { NAMES } from "../listener/pitch.js";
import { NOTES } from "../listener/harp.js";

const LETTERS = "CDEFGAB";
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const pc = (n) => ((n % 12) + 12) % 12;

// Each chord type's notes as [half steps above the root, scale degree], the degree
// being what spells the note: in B♭7 the 7th is A♭, not G♯.
export const QUALITIES = [
  { id: "", name: "major", tones: [[0, 1], [4, 3], [7, 5]], aliases: ["maj", "M", "major"] },
  { id: "m", name: "minor", tones: [[0, 1], [3, 3], [7, 5]], aliases: ["min", "mi", "-", "minor"] },
  { id: "7", name: "seventh", tones: [[0, 1], [4, 3], [7, 5], [10, 7]], aliases: ["dom7"] },
  { id: "maj7", name: "major seventh", tones: [[0, 1], [4, 3], [7, 5], [11, 7]], aliases: ["M7", "ma7", "Δ", "Δ7", "major7"] },
  { id: "m7", name: "minor seventh", tones: [[0, 1], [3, 3], [7, 5], [10, 7]], aliases: ["min7", "mi7", "-7"] },
  { id: "m7♭5", name: "half-diminished", tones: [[0, 1], [3, 3], [6, 5], [10, 7]], aliases: ["m7b5", "min7b5", "mi7b5", "-7b5", "m7-5", "ø", "ø7"] },
  { id: "dim", name: "diminished", tones: [[0, 1], [3, 3], [6, 5]], aliases: ["°", "o", "min♭5", "mb5"] },
  { id: "dim7", name: "diminished seventh", tones: [[0, 1], [3, 3], [6, 5], [9, 7]], aliases: ["°7", "o7"] },
  { id: "aug", name: "augmented", tones: [[0, 1], [4, 3], [8, 5]], aliases: ["+", "+5", "#5", "♯5"] },
  { id: "6", name: "sixth", tones: [[0, 1], [4, 3], [7, 5], [9, 6]], aliases: ["maj6", "M6"] },
  { id: "m6", name: "minor sixth", tones: [[0, 1], [3, 3], [7, 5], [9, 6]], aliases: ["min6", "mi6", "-6"] },
  { id: "9", name: "ninth", tones: [[0, 1], [4, 3], [7, 5], [10, 7], [14, 9]], aliases: ["dom9"] },
  { id: "maj9", name: "major ninth", tones: [[0, 1], [4, 3], [7, 5], [11, 7], [14, 9]], aliases: ["M9", "ma9", "Δ9"] },
  { id: "m9", name: "minor ninth", tones: [[0, 1], [3, 3], [7, 5], [10, 7], [14, 9]], aliases: ["min9", "mi9", "-9"] },
  { id: "add9", name: "added ninth", tones: [[0, 1], [4, 3], [7, 5], [14, 9]], aliases: ["add2"] },
  { id: "sus2", name: "suspended second", tones: [[0, 1], [2, 2], [7, 5]], aliases: [] },
  { id: "sus4", name: "suspended fourth", tones: [[0, 1], [5, 4], [7, 5]], aliases: ["sus"] },
  { id: "7sus4", name: "seventh, suspended fourth", tones: [[0, 1], [5, 4], [7, 5], [10, 7]], aliases: ["7sus"] },
  { id: "5", name: "power chord", tones: [[0, 1], [7, 5]], aliases: [] },
];

const SUFFIX = new Map(QUALITIES.flatMap((q) => [q.id, ...q.aliases].map((s) => [s.replace(/♭/g, "b").replace(/♯/g, "#"), q])));

// A note name such as "B♭" or "C#", as its pitch class and its spelling.
function readNote(text) {
  const m = /^([A-Ga-g])([#b♯♭]?)/.exec(text);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const accidental = { "#": "♯", b: "♭" }[m[2]] ?? m[2];
  const shift = { "♯": 1, "♭": -1 }[accidental] ?? 0;
  return { name: letter + accidental, letter, pc: pc(NATURAL[LETTERS.indexOf(letter)] + shift), length: m[0].length };
}

// The name of the note a scale degree above a root, spelled from the root's letter.
function spell(root, semitones, degree) {
  const at = (LETTERS.indexOf(root.letter) + degree - 1) % 7;
  const target = pc(root.pc + semitones);
  let shift = pc(target - NATURAL[at]);
  if (shift > 6) shift -= 12;
  const accidental = { "-2": "𝄫", "-1": "♭", 0: "", 1: "♯", 2: "𝄪" }[shift];
  return accidental === undefined ? NAMES[target] : LETTERS[at] + accidental;
}

// A chord symbol such as "G7", "Bmin7b5", "F#m" or "C/E", or null if it can't be read.
// Returns { symbol, root, quality, bass, tones: [{ pc, name, degree }] }.
export function parseChord(text) {
  const clean = String(text).trim().replace(/\s+/g, "");
  const root = readNote(clean);
  if (!root) return null;
  let rest = clean.slice(root.length);
  let bass = null;
  const slash = rest.lastIndexOf("/");
  if (slash >= 0) {
    bass = readNote(rest.slice(slash + 1));
    if (!bass || bass.length !== rest.length - slash - 1) return null;
    rest = rest.slice(0, slash);
  }
  const quality = SUFFIX.get(rest.replace(/♭/g, "b").replace(/♯/g, "#").replace(/[()]/g, ""));
  if (!quality) return null;
  const tones = quality.tones.map(([semis, degree]) => ({ pc: pc(root.pc + semis), name: spell(root, semis, degree), degree }));
  const symbol = root.name + quality.id + (bass ? `/${bass.name}` : "");
  return { symbol, root, quality, bass, tones };
}

// --- Harmonica ---

// Each hole's plain blow and draw notes on a harp in this key, as pitch classes.
export function harpLayout(key) {
  const home = NAMES.indexOf(key);
  if (home < 0) throw new Error(`unknown harp ${key}`);
  const plain = (tab) => pc(home + NOTES.find((n) => n.tab === tab).pitch);
  const holes = Array.from({ length: 10 }, (_, i) => i + 1);
  return { blow: holes.map((h) => plain(`${h}`)), draw: holes.map((h) => plain(`-${h}`)) };
}

// A note's name on a harp in this key, spelled in the key's major scale, which every
// plain hole is in, with the everyday name for E♯, B♯, C♭ and F♭. Notes outside
// the scale get the listener's names.
export function harpNoteName(key, note) {
  const home = readNote(key);
  const step = [0, 2, 4, 5, 7, 9, 11].indexOf(pc(note - home.pc));
  if (step < 0) return NAMES[note];
  const name = spell(home, pc(note - home.pc), step + 1);
  return ["E♯", "B♯", "C♭", "F♭"].includes(name) || /[𝄫𝄪]/.test(name) ? NAMES[note] : name;
}

// Every run of neighbouring holes, two or more, all blown or all drawn, whose notes
// all belong to the chord. "full" runs have every note of the chord; of those, only
// the shortest are kept, so blow 4 5 6 for C but not blow 3 4 5 6 as well.
// Runs missing notes are kept only if they have the root and are not part of a
// longer such run, and only when the harp has no full run.
export function harpChords(key, chord) {
  const layout = harpLayout(key);
  const tones = new Set(chord.tones.map((t) => t.pc));
  const root = chord.root.pc;
  const runs = [];
  for (const breath of ["blow", "draw"]) {
    const notes = layout[breath];
    for (let from = 0; from < 10; from++) {
      for (let to = from + 1; to < 10 && tones.has(notes[to]) && tones.has(notes[from]); to++) {
        const pcs = notes.slice(from, to + 1);
        const have = new Set(pcs);
        runs.push({
          breath,
          holes: Array.from({ length: to - from + 1 }, (_, i) => from + i + 1),
          notes: pcs,
          rootBelow: pcs[0] === root,
          hasRoot: have.has(root),
          distinct: have.size,
          missing: [...tones].filter((t) => !have.has(t)),
        });
      }
    }
  }
  const inside = (a, b) => a !== b && a.breath === b.breath && a.holes[0] >= b.holes[0] && a.holes.at(-1) <= b.holes.at(-1);
  const full = runs.filter((r) => r.missing.length === 0);
  const exact = full.filter((r) => !full.some((o) => inside(o, r)));
  const middle = (r) => Math.abs((r.holes[0] + r.holes.at(-1)) / 2 - 5);
  // Root at the bottom first, then nearest the middle of the harp, where chords sound fullest.
  exact.sort((a, b) => b.rootBelow - a.rootBelow || middle(a) - middle(b) || a.holes[0] - b.holes[0]);
  let partial = [];
  if (exact.length === 0) {
    const rooted = runs.filter((r) => r.hasRoot && r.distinct >= 2);
    partial = rooted.filter((r) => !rooted.some((o) => inside(r, o)));
    partial.sort((a, b) => b.distinct - a.distinct || b.rootBelow - a.rootBelow || middle(a) - middle(b));
  }
  return { exact, partial };
}

// Every chord that some run of holes on this harp plays in full, by quality order and root.
export function chordsOnHarp(key) {
  const found = [];
  for (const quality of QUALITIES) {
    if (quality.id === "5") continue;
    for (const name of NAMES) {
      const chord = parseChord(name + quality.id);
      const { exact } = harpChords(key, chord);
      if (exact.length) found.push({ chord, best: exact[0] });
    }
  }
  return found;
}

// --- Guitar ---

// Standard tuning, low E to high E, as MIDI notes.
export const STRINGS = [40, 45, 50, 55, 59, 64];

// Barre shapes that move up and down the neck, as frets relative to the root's fret
// on the low E string ("E") or the A string ("A"); null is a muted string.
const _ = null;
const SHAPES = {
  "": { E: [0, 2, 2, 1, 0, 0], A: [_, 0, 2, 2, 2, 0] },
  m: { E: [0, 2, 2, 0, 0, 0], A: [_, 0, 2, 2, 1, 0] },
  7: { E: [0, 2, 0, 1, 0, 0], A: [_, 0, 2, 0, 2, 0] },
  maj7: { E: [0, _, 1, 1, 0, _], A: [_, 0, 2, 1, 2, 0] },
  m7: { E: [0, 2, 0, 0, 0, 0], A: [_, 0, 2, 0, 1, 0] },
  "m7♭5": { E: [0, _, 0, 0, -1, _], A: [_, 0, 1, 0, 1, _] },
  dim: { E: [0, 1, 2, 0, _, _], A: [_, 0, 1, 2, 1, _] },
  dim7: { E: [0, _, -1, 0, -1, _], A: [_, 0, 1, -1, 1, _] },
  aug: { E: [0, _, 2, 1, 1, 0], A: [_, 0, -1, -2, -2, _] },
  6: { E: [0, _, -1, 1, 0, _], A: [_, 0, 2, 2, 2, 2] },
  m6: { E: [0, _, -1, 0, 0, _], A: [_, 0, 2, 2, 1, 2] },
  9: { E: [0, _, 0, 1, 0, 2], A: [_, 0, -1, 0, 0, 0] },
  maj9: { E: [0, _, 1, 1, 0, 2], A: [_, 0, -1, 1, 0, _] },
  m9: { E: [0, _, 0, 0, 0, 2], A: [_, 0, -2, 0, 0, 0] },
  add9: { E: [0, 2, 2, 1, 0, 2], A: [_, 0, 2, 4, 2, 0] },
  sus2: { A: [_, 0, 2, 2, 0, 0] },
  sus4: { E: [0, 2, 2, 2, 0, 0], A: [_, 0, 2, 2, 3, 0] },
  "7sus4": { E: [0, 2, 0, 2, 0, 0], A: [_, 0, 2, 0, 3, 0] },
  5: { E: [0, 2, 2, _, _, _], A: [_, 0, 2, 2, _, _] },
};

// Frets as a string such as "x32010", with a barre fret if one finger lies across.
const asShape = (frets) => frets.map((f) => (f === null ? "x" : f > 9 ? `(${f})` : String(f))).join("");

export function readFrets(text) {
  return [...String(text).matchAll(/\((\d+)\)|[x\d]/g)].map((m) => (m[0] === "x" ? null : Number(m[1] ?? m[0])));
}

// Where one finger would lie across: the lowest fret, on two or more strings
// with nothing muted or lower between them. 0 when there's no barre.
export function barreOf(frets) {
  const played = frets.filter((f) => f !== null && f > 0);
  if (!played.length) return 0;
  const low = Math.min(...played);
  const at = frets.flatMap((f, i) => (f === low ? [i] : []));
  if (at.length < 2 || frets.some((f) => f === 0)) return 0;
  const between = frets.slice(at[0], at.at(-1) + 1);
  return between.every((f) => f !== null && f >= low) ? low : 0;
}

// Guitar shapes for a chord, best first: the open shape from the list given, such as
// data/guitar_chords.yaml, then barre shapes from lowest on the neck. Each is
// { frets: [6 frets or null], barre, name }.
export function guitarShapes(chord, open = []) {
  const shapes = [];
  const add = (frets, barre) => {
    const key = asShape(frets);
    if (!shapes.some((s) => asShape(s.frets) === key)) shapes.push({ frets, barre, name: key });
  };
  for (const entry of open) {
    const named = parseChord(entry.name);
    if (named && named.symbol === chord.symbol) add(readFrets(entry.frets), entry.barre ?? 0);
  }
  // A slash chord has no barre shape here: fall back to the chord without its bass.
  const movable = [];
  for (const [string, offsets] of Object.entries(SHAPES[chord.quality.id] ?? {})) {
    let fret = pc(chord.root.pc - STRINGS[string === "E" ? 0 : 1]);
    if (offsets.some((o) => o !== null && fret + o < 0)) fret += 12;
    const frets = offsets.map((o) => (o === null ? null : fret + o));
    if (Math.max(...frets.filter((f) => f !== null)) <= 15) movable.push(frets);
  }
  const low = (frets) => Math.max(...frets.filter((f) => f !== null));
  movable.sort((a, b) => low(a) - low(b));
  for (const frets of movable) add(frets, barreOf(frets));
  return shapes;
}

// The pitch class each string sounds, or null if muted.
export const sounding = (frets) => frets.map((f, i) => (f === null ? null : pc(STRINGS[i] + f)));
