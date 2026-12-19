// The chord finder page: a guitar chord's shape, and where it is on your harmonica.
// The music is in chords.js; this file draws it.

import { NAMES } from "../listener/pitch.js";
import { QUALITIES, parseChord, harpChords, harpLayout, harpNoteName, chordsOnHarp, guitarShapes, sounding } from "./chords.js";

const root = document.querySelector(".chord-finder");
const form = root.querySelector("form");
const { root: rootMenu, type: typeMenu, harp } = form.elements;
const OPEN = JSON.parse(root.querySelector(".chord-finder-shapes").textContent);
const $ = (selector) => root.querySelector(selector);
const SVG = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, ...children) {
  const node = tag.startsWith("svg:") ? document.createElementNS(SVG, tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.setAttribute("class", v);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  // The page's fonts have no sharps and flats: set them apart in HTML text.
  node.append(...(tag.startsWith("svg:") ? children : children.flatMap((c) => (typeof c === "string" ? symbol(c) : [c]))));
  return node;
}

// Remember the harp between pages, as the other harp menus do.
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};

// Text with each sharp and flat in a span of its own, in a font that has them.
function symbol(text) {
  return text.split(/([♭♯𝄫𝄪])/u).filter(Boolean).map((part) => {
    if (!/^[♭♯𝄫𝄪]$/u.test(part)) return part;
    const span = document.createElement("span");
    span.className = "chord-accidental";
    span.textContent = part;
    return span;
  });
}

const ordinal = (n) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th");

// A guitar chord diagram, in the style of layouts/_partials/guitar-chord.html, that
// starts further up the neck when the shape does.
function guitarDiagram(chord, shape) {
  const { frets } = shape;
  const played = frets.filter((f) => f !== null && f > 0);
  const high = Math.max(0, ...played);
  const base = high <= 5 ? 1 : Math.min(...played);
  const x = (i) => 18 + i * 10;
  const y = (f) => 24 + (f - base + 0.5) * 16;
  const names = new Map(chord.tones.map((t) => [t.pc, t.name]));
  if (chord.bass) names.set(chord.bass.pc, chord.bass.name);
  const notes = sounding(frets);
  const svg = el("svg:svg", {
    viewBox: "0 0 80 126",
    role: "img",
    "aria-label": `${chord.symbol} on guitar: strings low to high ${frets.map((f) => (f === null ? "muted" : f === 0 ? "open" : `fret ${f}`)).join(", ")}`,
  });
  svg.append(el("svg:line", { class: base === 1 ? "nut" : "", x1: 18, y1: 24, x2: 68, y2: 24 }));
  for (let r = 1; r <= 5; r++) svg.append(el("svg:line", { x1: 18, y1: 24 + r * 16, x2: 68, y2: 24 + r * 16 }));
  if (base > 1) svg.append(el("svg:text", { class: "fret", x: 8, y: 36 }, String(base)));
  frets.forEach((f, i) => {
    svg.append(el("svg:line", { x1: x(i), y1: 24, x2: x(i), y2: 104 }));
    if (f === null) svg.append(el("svg:text", { x: x(i), y: 18 }, "×"));
    else if (f === 0) svg.append(el("svg:circle", { class: "open", cx: x(i), cy: 14, r: 3.5 }));
    if (notes[i] !== null) svg.append(el("svg:text", { class: "note", x: x(i), y: 118 }, names.get(notes[i]) ?? NAMES[notes[i]]));
  });
  if (shape.barre) {
    const at = frets.flatMap((f, i) => (f === shape.barre ? [i] : []));
    svg.append(el("svg:rect", { x: x(at[0]) - 4, y: y(shape.barre) - 4.5, width: x(at.at(-1)) - x(at[0]) + 8, height: 9, rx: 4.5 }));
  }
  frets.forEach((f, i) => {
    if (f > 0 && f !== shape.barre) svg.append(el("svg:circle", { cx: x(i), cy: y(f), r: 4.5 }));
  });
  const where = frets.includes(0) || !played.length ? "open" : `${ordinal(Math.min(...played))} fret`;
  return el("figure", { class: "guitar-chord" }, svg, el("figcaption", {}, where));
}

const holesText = (run) => `${run.breath === "blow" ? "Blow" : "Draw"} ${run.holes.join(" ")}`;
const tabText = (run) => run.holes.map((h) => (run.breath === "draw" ? `-${h}` : `${h}`)).join(" ");

// The harmonica, blow above and draw below, with the run's holes picked out.
function harpChart(key, chord, run) {
  const layout = harpLayout(key);
  const tones = new Set(chord.tones.map((t) => t.pc));
  const chart = el("div", { class: "scale-harp chord-harp", role: "img", "aria-label": `${key} harmonica${run ? `, ${holesText(run).toLowerCase()} picked out` : ""}` });
  chart.append(el("span", { class: "harp-label", style: "grid-area: 1 / 1" }, "blow"), el("span", { class: "harp-label", style: "grid-area: 3 / 1" }, "draw"));
  for (let h = 1; h <= 10; h++) {
    chart.append(el("span", { class: "harp-hole", style: `grid-area: 2 / ${h + 1}` }, String(h)));
    for (const [row, breath] of [[1, "blow"], [3, "draw"]]) {
      const note = layout[breath][h - 1];
      const on = run && run.breath === breath && run.holes.includes(h);
      const tone = tones.has(note);
      chart.append(el("b", { class: `is-${breath}${on ? " is-on" : ""}${tone ? " is-tone" : ""}`, style: `grid-area: ${row} / ${h + 1}` }, harpNoteName(key, note)));
    }
  }
  return chart;
}

let picked = 0;

function showHarp(chord, found) {
  const key = harp.value;
  const runs = found.exact.length ? found.exact : found.partial;
  const run = runs[picked] ?? runs[0];
  const box = $(".chord-finder-harp");
  box.replaceChildren(el("h3", {}, `${key} harmonica`));
  if (run) {
    box.append(el("p", { class: "chord-finder-holes" }, holesText(run)), el("p", { class: "chord-finder-tab" }, el("code", {}, tabText(run))));
    if (!found.exact.length) {
      const missing = run.missing.map((pc) => chord.tones.find((t) => t.pc === pc).name);
      box.append(el("p", { class: "chord-finder-note" }, `No run of holes plays all of ${chord.symbol} on this harp. This one leaves out ${missing.join(" and ")}.`));
    } else if (!run.rootBelow) {
      box.append(el("p", { class: "chord-finder-note" }, `The lowest note here is ${chord.tones.find((t) => t.pc === run.notes[0]).name}, not ${chord.root.name}.`));
    }
  } else {
    box.append(el("p", { class: "chord-finder-holes is-none" }, "Not on this harp"), el("p", { class: "chord-finder-note" }, `No two neighbouring holes play notes of ${chord.symbol} with its root. Try one of the harps below.`));
  }
  box.append(harpChart(key, chord, run));
  if (runs.length > 1) {
    const list = el("p", { class: "chord-finder-runs" }, found.exact.length ? "Also on this harp: " : "Other runs: ");
    runs.forEach((r, i) => {
      if (i !== runs.indexOf(run)) list.append(el("button", { type: "button", onclick: () => { picked = i; showHarp(chord, found); } }, holesText(r)), " ");
    });
    box.append(list);
  }
}

function showOthers(chord) {
  const others = NAMES.filter((k) => k !== harp.value).flatMap((key) => {
    const [run] = harpChords(key, chord).exact;
    return run ? [{ key, run }] : [];
  });
  const box = $(".chord-finder-others");
  box.replaceChildren();
  if (!others.length) {
    box.append(el("p", {}, `No other key of harp plays all of ${chord.symbol} on neighbouring holes.`));
    return;
  }
  box.append(el("h3", {}, `Other harps with all of ${chord.symbol}`));
  const list = el("ul", { class: "chord-chips" });
  for (const { key, run } of others) {
    list.append(el("li", {}, el("button", { type: "button", onclick: () => { harp.value = key; changeHarp(); } }, el("b", {}, `${key} harp`), ` ${holesText(run).toLowerCase()}`)));
  }
  box.append(list);
}

function showHarpChords() {
  const list = $(".chord-finder-list .chord-chips");
  list.replaceChildren();
  $(".chord-finder-list h3").textContent = `Chords on a ${harp.value} harp`;
  for (const { chord, best } of chordsOnHarp(harp.value)) {
    list.append(el("li", {}, el("button", { type: "button", onclick: () => { choose(chord); update(); } }, el("b", {}, chord.symbol), ` ${holesText(best).toLowerCase()}`)));
  }
}

function update() {
  const chord = parseChord(rootMenu.value + typeMenu.value);
  $(".chord-finder-name").replaceChildren(...symbol(chord.symbol));
  $(".chord-finder-tones").replaceChildren(...symbol(`${chord.quality.name[0].toUpperCase()}${chord.quality.name.slice(1)}: ${chord.tones.map((t) => t.name).join(" ")}`));
  const shapes = guitarShapes(chord, OPEN).slice(0, 3);
  $(".chord-finder-guitar .guitar-chords").replaceChildren(...shapes.map((s) => guitarDiagram(chord, s)));
  showHarp(chord, harpChords(harp.value, chord));
  showOthers(chord);
  const url = new URL(location);
  url.searchParams.set("chord", chord.symbol);
  history.replaceState(null, "", url);
}

for (const key of NAMES) harp.add(new Option(key));
if (NAMES.includes(store.get("harp"))) harp.value = store.get("harp");
// Set the menus to a chord, by its root's pitch and its type.
function choose(chord) {
  rootMenu.value = NAMES[chord.root.pc];
  typeMenu.value = chord.quality.id;
}

for (const name of NAMES) rootMenu.add(new Option(name));
for (const q of QUALITIES) typeMenu.add(new Option(q.id || "major", q.id));
choose(parseChord(new URL(location).searchParams.get("chord") ?? "") ?? parseChord("G7"));
for (const menu of [rootMenu, typeMenu]) menu.addEventListener("change", () => { picked = 0; update(); });
form.addEventListener("submit", (e) => e.preventDefault());
function changeHarp() {
  store.set("harp", harp.value);
  picked = 0;
  update();
  showHarpChords();
}
harp.addEventListener("change", changeHarp);
update();
showHarpChords();
root.hidden = false;
