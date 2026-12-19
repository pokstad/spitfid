import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NAMES } from "../assets/js/listener/pitch.js";
import { QUALITIES, parseChord, harpChords, harpNoteName, chordsOnHarp, guitarShapes, readFrets, sounding } from "../assets/js/chords/chords.js";

// data/guitar_chords.yaml is one flow mapping per line.
const OPEN = readFileSync(new URL("../data/guitar_chords.yaml", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => line.startsWith("- "))
  .map((line) => ({
    name: /name: ([^,]+),/.exec(line)[1],
    frets: /frets: "?([x\d()]+)"?/.exec(line)[1],
    barre: Number(/barre: (\d+)/.exec(line)?.[1] ?? 0),
  }));

const best = (key, symbol) => {
  const { exact } = harpChords(key, parseChord(symbol));
  return exact[0] && `${exact[0].breath} ${exact[0].holes.join("-")}`;
};

test("chord symbols are read and spelled", () => {
  assert.deepEqual(parseChord("Bmin7b5").tones.map((t) => t.name), ["B", "D", "F", "A"]);
  assert.equal(parseChord("Bmin7b5").symbol, "Bm7♭5");
  assert.deepEqual(parseChord("Bb7").tones.map((t) => t.name), ["B♭", "D", "F", "A♭"]);
  assert.deepEqual(parseChord("F#m").tones.map((t) => t.name), ["F♯", "A", "C♯"]);
  assert.deepEqual(parseChord("Ebmaj7").tones.map((t) => t.name), ["E♭", "G", "B♭", "D"]);
  assert.deepEqual(parseChord("G9").tones.map((t) => t.name), ["G", "B", "D", "F", "A"]);
  assert.equal(parseChord("C/E").bass.name, "E");
  assert.equal(parseChord("Dsus").symbol, "Dsus4");
  assert.equal(parseChord("CM7").symbol, "Cmaj7");
  assert.equal(parseChord("Cm7").symbol, "Cm7");
  for (const bad of ["", "H", "Cxyz", "C/", "C/Q"]) assert.equal(parseChord(bad), null, bad);
});

test("a C harp plays the chords harmonica players know", () => {
  assert.equal(best("C", "C"), "blow 4-5-6");
  assert.equal(best("C", "G"), "draw 2-3-4");
  assert.equal(best("C", "G7"), "draw 2-3-4-5");
  assert.equal(best("C", "G9"), "draw 2-3-4-5-6");
  assert.equal(best("C", "Bm7b5"), "draw 3-4-5-6");
  assert.equal(best("C", "Dm"), "draw 4-5-6");
});

test("other harps follow by key", () => {
  assert.equal(best("A", "A"), "blow 4-5-6");
  assert.equal(best("A", "E7"), "draw 2-3-4-5");
  assert.equal(best("G", "Am"), "draw 4-5-6");
  assert.equal(best("C", "Am"), undefined);
});

test("full runs are the shortest, and partial runs show only when there's no full one", () => {
  const { exact } = harpChords("C", parseChord("C"));
  assert.ok(!exact.some((r) => r.holes.length > 3), "no run longer than it needs");
  assert.ok(exact.some((r) => r.breath === "blow" && r.holes.join() === "1,2,3"));
  const em = harpChords("C", parseChord("Em"));
  assert.equal(em.exact.length, 0);
  assert.equal(`${em.partial[0].breath} ${em.partial[0].holes.join("-")}`, "blow 5-6");
  assert.deepEqual(em.partial[0].missing, [11]);
  assert.equal(harpChords("C", parseChord("C")).partial.length, 0);
});

test("the chords on a C harp", () => {
  const names = chordsOnHarp("C").map((c) => c.chord.symbol);
  for (const name of ["C", "G", "G7", "G9", "Dm", "Bdim", "Bm7♭5", "Dm6"]) assert.ok(names.includes(name), name);
  for (const name of ["F", "Am", "E", "D"]) assert.ok(!names.includes(name), name);
});

// A shape is right if every string it sounds is in the chord, the lowest is the
// root (or the bass of a slash chord), and only the fifth is ever left out.
function checkShape(chord, frets, label) {
  assert.equal(frets.length, 6, label);
  const notes = sounding(frets).filter((n) => n !== null);
  const tones = chord.tones.map((t) => t.pc);
  for (const n of notes) assert.ok(tones.includes(n) || n === chord.bass?.pc, `${label}: ${NAMES[n]} isn't in ${chord.symbol}`);
  assert.equal(notes[0], (chord.bass ?? chord.root).pc, `${label}: lowest note`);
  for (const t of chord.tones) {
    if (t.degree !== 5 || chord.quality.id === "5") assert.ok(notes.includes(t.pc), `${label}: no ${t.name}`);
  }
  const played = frets.filter((f) => f !== null && f > 0);
  assert.ok(!played.length || Math.max(...played) - Math.min(...played) <= 4, `${label}: too wide a stretch`);
}

test("every open shape in data/guitar_chords.yaml is the chord it's named", () => {
  for (const entry of OPEN) {
    const chord = parseChord(entry.name);
    assert.ok(chord, `can't read ${entry.name}`);
    checkShape(chord, readFrets(entry.frets), `${entry.name} ${entry.frets}`);
  }
});

test("every chord on every root has a guitar shape, and each one is right", () => {
  for (const quality of QUALITIES) {
    for (const root of NAMES) {
      const chord = parseChord(root + quality.id);
      const shapes = guitarShapes(chord, OPEN);
      assert.ok(shapes.length, `no shape for ${chord.symbol}`);
      for (const s of shapes) checkShape(chord, s.frets, `${chord.symbol} ${s.name}`);
    }
  }
});

test("open shapes come first", () => {
  assert.equal(guitarShapes(parseChord("C"), OPEN)[0].name, "x32010");
  assert.equal(guitarShapes(parseChord("Bmin7b5"), OPEN)[0].name, "x2323x");
  assert.equal(guitarShapes(parseChord("F"), OPEN)[0].barre, 1);
  // With no open shape, the lowest barre shape.
  assert.equal(guitarShapes(parseChord("Cm"), OPEN)[0].name, "x35543");
});

test("harp notes are spelled in the harp's key", () => {
  assert.equal(harpNoteName("C", 4), "E");
  assert.equal(harpNoteName("F", 10), "B♭");
  assert.equal(harpNoteName("E", 8), "G♯");
  assert.equal(harpNoteName("F♯", 5), "F");
  assert.equal(harpNoteName("D♭", 0), "C");
});
