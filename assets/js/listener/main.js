// The harp listener from harp-listener.html. It listens through the microphone and
// lights the hole being played on a chart of the harmonica, and writes the holes
// played as tab under it as you go, with the scale they seem to be in.
//
//   pitch.js    finding the pitch of a sound
//   tracker.js  turning pitches into notes, live and in a take
//   take.js     tidying the notes into tab, a line for each phrase
//   export.js   saving the notes as MIDI and JSON
//   scales.js   working out which scale is being played
//   clock.js    waiting for the browser's audio clock to run steadily
//   harp.js     the harmonica's layout, and which hole each pitch is shown as
import { NAMES, hz, liveWindow, noteName, reading } from "./pitch.js";
import { NOTES, holesFor, midiFor, rangeFor } from "./harp.js";
import { toJson, toMidi } from "./export.js";
import { ClockCheck } from "./clock.js";
import { NoteTracker } from "./tracker.js";
import { ScaleFinder } from "./scales.js";
import { phrases, tidy } from "./take.js";

// Remember the harp between pages, shared with the scale pages' menu.
// Storage can be unavailable, such as in private browsing.
const store = {
  get: () => { try { return localStorage.getItem("harp"); } catch { return null; } },
  set: (value) => { try { localStorage.setItem("harp", value); } catch {} },
};

const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

for (const root of document.querySelectorAll(".listener")) {
  const $ = (selector) => root.querySelector(selector);
  const harp = $("select[name=harp]");
  const listenButton = $(".listener-start");
  const status = $(".listener-status");
  const tabEl = $(".listener-tab");
  const noteEl = $(".listener-note");
  const needle = $(".listener-needle");
  const centsEl = $(".listener-cents");
  const level = $(".listener-level span");
  const cells = [...root.querySelectorAll(".listener-harp [data-tab]")];
  const clearButton = $(".listener-clear");
  const takeInfo = $(".listener-take-info");
  const takeTab = $(".listener-take-tab");
  const scaleEl = $(".listener-scale");
  const downloads = $(".listener-downloads");
  const detailsList = $(".listener-details dl");

  // ---- The chart and readout ----

  // The chart's cell for each tab, and the tab and cell for each MIDI note on the
  // chosen harp, and the range to listen in.
  const cellFor = new Map(cells.map((cell) => [cell.dataset.tab, cell]));
  for (const { tab } of NOTES) if (!cellFor.has(tab)) console.error(`harp listener: the chart has no cell for ${tab}`);
  let tabs = new Map();
  let holes = new Map();
  let minF = 0;
  let maxF = 0;

  function setHarp() {
    tabs = holesFor(harp.value);
    holes = new Map([...tabs].map(([midi, tab]) => [midi, cellFor.get(tab)]));
    for (const cell of cells) cell.textContent = NAMES[midiFor(harp.value, cell.dataset.tab) % 12];
    ({ minF, maxF } = rangeFor(harp.value));
    finder.setHarp(harp.value);
  }

  const tabFor = (midi) => tabs.get(midi);

  let lit = null;

  // Light a note on the chart and in the readout, or clear them with null.
  function show(midi) {
    lit?.classList.remove("is-playing");
    lit?.style.removeProperty("--cents");
    lit = midi == null ? null : holes.get(midi) || null;
    if (lit) {
      // Read the layout so a hole played again starts its pulse again.
      void lit.offsetWidth;
      lit.classList.add("is-playing");
    }
    tabEl.textContent = midi == null ? "–" : tabFor(midi) || "?";
    noteEl.textContent = midi == null ? " " : noteName(midi) + (lit ? "" : ` isn't on a ${harp.value} harp`);
    if (midi == null) meter(null);
  }

  // How far the lit note is from its pitch, in cents, or null to hide the meter.
  function meter(cents) {
    needle.hidden = cents == null;
    if (cents == null) {
      centsEl.textContent = " ";
      return;
    }
    const c = Math.max(-50, Math.min(50, Math.round(cents)));
    needle.style.left = `${50 + c}%`;
    // The lit hole on the chart shows the same thing, with a bar that moves up and down.
    lit?.style.setProperty("--cents", c);
    centsEl.textContent = Math.abs(c) < 5 ? "in tune" : `${Math.abs(c)} cents ${c < 0 ? "flat" : "sharp"}`;
  }

  // ---- Listening ----

  const tracker = new NoteTracker({ onShow: show, onMeter: meter, onNote: write });
  let ctx = null;
  let stream = null;
  let frame = 0;

  async function listen() {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "This browser can't use the microphone on this page.";
      return false;
    }
    listenButton.disabled = true;
    status.textContent = "Waiting for the microphone…";
    try {
      // The browser's voice-call processing treats a held note as noise, so turn it off.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false },
      });
    } catch (err) {
      stopListening();
      status.textContent = err.name === "NotAllowedError"
        ? "The microphone is blocked. Allow it for this site in your browser's settings, then try again."
        : "Couldn't open the microphone.";
      return false;
    }
    // Make the audio context once the microphone is open, at its sample rate, so
    // the two agree from the start. Made before, some browsers run it at the wrong
    // rate for a while, which reads every note sharp or flat. A low rate, as from
    // a Bluetooth headset, is converted up instead: pitch is found more precisely.
    const track = stream.getAudioTracks()[0];
    const settings = track.getSettings?.() ?? {};
    try {
      ctx = new AudioContext(settings.sampleRate >= 44100 ? { sampleRate: settings.sampleRate } : {});
    } catch {
      ctx = new AudioContext();
    }
    // Browsers that only start sound on a click may leave it waiting for another.
    await Promise.race([ctx.resume(), new Promise((done) => setTimeout(done, 1000))]);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = liveWindow(ctx.sampleRate);
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    // Each reading is timed at the middle of the sound it's taken from.
    const lag = (analyser.fftSize / 2 / ctx.sampleRate) * 1000;
    const details = startDetails(track, settings);
    clockCheck = new ClockCheck();
    let last = performance.now();
    const tick = () => {
      analyser.getFloatTimeDomainData(buf);
      const now = performance.now();
      // The browser's own pairing of the two clocks is precise where it has one.
      const stamp = ctx.getOutputTimestamp?.();
      const settled = stamp?.performanceTime > 0
        ? clockCheck.mark(stamp.performanceTime, stamp.contextTime)
        : clockCheck.mark(now, ctx.currentTime);
      if (settled !== settledState) settle(settled);
      // Look for quiet moments in all the sound since the last reading.
      const span = Math.min(buf.length, Math.round(((now - last) / 1000) * ctx.sampleRate));
      last = now;
      const heard = reading(buf, ctx.sampleRate, minF, maxF, span);
      level.style.width = `${Math.max(0, Math.min(100, ((20 * Math.log10(heard.level || 1e-9) + 60) / 60) * 100))}%`;
      // Until the clock settles, the sound may be off pitch, so light nothing.
      if (settled !== "settling") {
        const t = now - lag;
        tracker.frame(t, heard.level, heard.pitch, { level: heard.quiet, t: t + heard.quietAt * 1000 });
      }
      details(now, heard);
      frame = requestAnimationFrame(tick);
    };
    settledState = null;
    tick();
    if (ctx.state !== "running") status.textContent = "Select Listen again to start the sound.";
    listenButton.textContent = "■ Stop";
    listenButton.disabled = false;
    return true;
  }

  // ---- Waiting for the sound to settle ----

  let clockCheck = null;
  let settledState = null;
  const MESSAGES = {
    settling: "Waiting for the sound to settle…",
    steady: "Listening. Play one hole at a time.",
    unsteady: "The sound hasn't settled, so notes may read wrong. Using the same device for the microphone and speakers, or closing other programs using sound, can help.",
  };

  function settle(state) {
    settledState = state;
    if (state === "settling") {
      tracker.reset();
      show(null);
    }
    if (ctx?.state === "running") status.textContent = MESSAGES[state];
  }

  // ---- Details: what the browser is really doing with the sound ----

  // If the wrong holes light, these say why. Above all, the audio clock should run
  // at real speed: see clock.js.
  function startDetails(track, settings) {
    let shown = 0;
    const yesNo = (on) => (on == null ? "unknown" : on ? "on" : "off");
    return (now, heard) => {
      if (now - shown < 500) return;
      shown = now;
      const applied = track.getSettings?.() ?? settings;
      const { speed, settledAfter } = clockCheck;
      const state = settledState === "steady" && settledAfter != null
        ? `steady after ${(settledAfter / 1000).toFixed(1)} s`
        : settledState;
      const rows = [
        ["Microphone", track.label || "unnamed"],
        ["Sample rate", `${ctx.sampleRate} Hz here, ${applied.sampleRate ? `${applied.sampleRate} Hz` : "unknown"} from the microphone`],
        ["Audio clock", `${speed == null ? "measuring…" : `${speed.toFixed(3)}× real time`} (${state})`],
        ["Browser processing", `echo cancelling ${yesNo(applied.echoCancellation)}, noise suppression ${yesNo(applied.noiseSuppression)}, automatic level ${yesNo(applied.autoGainControl)}`],
        ["Pitch heard", heard.pitch == null ? "none" : `${hz(heard.pitch).toFixed(1)} Hz, ${noteName(Math.round(heard.pitch))} ${Math.round((heard.pitch - Math.round(heard.pitch)) * 100)} cents`],
        ["Scale scores", finder.ranking().slice(0, 3).map(({ name, score }) => `${name} ${score.toFixed(2)}`).join(", ")],
        ["Sound", ctx.state],
      ];
      detailsList.replaceChildren(...rows.flatMap(([term, value]) => [
        Object.assign(document.createElement("dt"), { textContent: term }),
        Object.assign(document.createElement("dd"), { textContent: value }),
      ]));
    };
  }

  function stopListening() {
    // Write down the note still sounding.
    tracker.end();
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
    ctx?.close();
    ctx = stream = null;
    settledState = null;
    tracker.reset();
    show(null);
    level.style.width = "0";
    status.textContent = "";
    listenButton.textContent = "● Listen";
    listenButton.disabled = false;
  }

  // ---- The tab ----

  // Every note heard since the tab was last cleared, timed from the first, and when
  // that was.
  let notes = [];
  let origin = null;
  let startedAt = null;

  function write(note) {
    if (origin == null) {
      origin = note.start;
      startedAt = new Date();
    }
    notes.push({ ...note, start: note.start - origin, end: note.end - origin });
    finder.add(note);
    showTab();
  }

  // The holes played, in order, with a new line after each pause. A glide through
  // a note on the way to another isn't written down: see tidy in take.js.
  function showTab() {
    const tab = tidy(notes);
    takeTab.replaceChildren(...phrases(tab).map((line) => {
      const div = document.createElement("div");
      div.className = "harptab-line";
      for (const note of line) {
        const hole = tabFor(note.midi);
        const span = document.createElement("span");
        span.className = `harptab-note ${hole ? (hole.startsWith("-") ? "is-draw" : "is-blow") : "is-off"}`;
        span.title = noteName(note.midi);
        span.append(Object.assign(document.createElement("b"), { textContent: hole || noteName(note.midi) }));
        div.append(span);
      }
      return div;
    }));
    const end = notes.at(-1)?.end ?? 0;
    takeInfo.textContent = tab.length
      ? `${tab.length} ${tab.length === 1 ? "note" : "notes"} · ${clock(end)}`
      : "The holes you play are written here.";
    downloads.hidden = clearButton.hidden = !tab.length;
    showScale();
  }

  function clearTab() {
    notes = [];
    origin = startedAt = null;
    finder.reset();
    showTab();
  }

  // ---- The scale ----

  // Which scale the notes seem to be in, from the notes heard since the tab was
  // cleared, the latest counting most. See scales.js.
  const finder = new ScaleFinder({ harp: harp.value });
  const ORDINALS = ["1st", "2nd", "3rd"];
  const ordinal = (n) => ORDINALS[n - 1] ?? `${n}th`;
  // The other scales worth naming: up to two, each at least this likely.
  const ALSO = 0.05;

  function showScale() {
    scaleEl.hidden = !notes.length;
    if (!finder.ready) {
      scaleEl.textContent = "Play a few different notes to find the scale.";
      return;
    }
    const [best, ...rest] = finder.ranking();
    const percent = ({ share }) => `${Math.round(share * 100)}%`;
    const also = rest.slice(0, 2).filter(({ share }) => share >= ALSO);
    scaleEl.replaceChildren(
      "Sounds like ",
      Object.assign(document.createElement("b"), { textContent: best.name }),
      `, ${ordinal(best.position)} position (${percent(best)})`,
      also.length ? `, or ${also.map((scale) => `${scale.name} (${percent(scale)})`).join(" or ")}` : "",
      ".",
    );
  }

  // ---- Downloads ----

  function download(kind) {
    const name = `Harp tab, ${harp.value} harp`;
    const files = {
      midi: () => [toMidi(notes, { name, tabFor }), "audio/midi", "mid"],
      json: () => [toJson(notes, { harp: harp.value, tabFor, shown: tidy(notes) }), "application/json", "json"],
    };
    const [bytes, type, extension] = files[kind]();
    // Named for the harp and when the tab began, such as harp-tab-C-2026-12-10-1432.mid.
    const at = startedAt;
    const two = (n) => String(n).padStart(2, "0");
    const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type }));
    link.download = `harp-tab-${harp.value.replace("♭", "b").replace("♯", "s")}-${stamp}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  for (const button of root.querySelectorAll("[data-download]")) {
    button.addEventListener("click", () => notes.length && download(button.dataset.download));
  }

  // ---- Controls ----

  if (NAMES.includes(store.get())) harp.value = store.get();
  harp.addEventListener("change", () => {
    store.set(harp.value);
    setHarp();
    tracker.reset();
    show(null);
    // The notes stay the same, but their holes depend on the harp.
    showTab();
  });
  listenButton.addEventListener("click", () => {
    if (ctx?.state === "suspended") {
      ctx.resume().then(() => (status.textContent = MESSAGES[settledState] ?? MESSAGES.settling));
    } else if (ctx) {
      stopListening();
    } else {
      listen();
    }
  });
  clearButton.addEventListener("click", clearTab);
  setHarp();
  show(null);
  showTab();
  root.hidden = false;
}
