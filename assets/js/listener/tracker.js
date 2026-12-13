// Turns a stream of pitch readings into notes: which note to show, how far it is
// from its pitch, and where each note starts and ends. The live display and the
// analysis of a recording both use it, so they agree on what was played.
//
// Readings come with their time in milliseconds, so they can arrive at any rate.

// How long a new note must last before it replaces the one on show.
const SETTLE = 50;
// How long a silence lasts before the note on show is cleared.
const RELEASE = 130;
// A silence at least this long, followed by the same note, starts a new note,
// as when a note is tongued again.
const GAP = 30;
// A note that fades below this share of its loudest, then comes back above
// RISE, starts again, as when it's articulated without stopping the breath.
// Kept low so hand and throat vibrato don't count.
const DIP = 0.25;
const RISE = 0.5;
// How long a note takes to sound fully, during which it can't dip (ms).
const ATTACK = 25;
// How far past halfway to the next note the pitch must go before the note
// on show changes, so a note held between two doesn't flicker (in half steps).
const HOLD = 0.6;

const median = (values) => {
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[sorted.length >> 1];
};

export class NoteTracker {
  // onShow(midi) is called when a note starts, including one played again, and
  // with null when the sound stops. onMeter(cents) gives how far the note on show
  // is from its pitch. onNote(note) gives each finished note:
  //   { start, end, midi, peak, trace }
  // with times in milliseconds, peak its loudest RMS, and trace a list of
  // [time since start, cents].
  constructor({ onShow = () => {}, onMeter = () => {}, onNote = () => {} } = {}) {
    Object.assign(this, { onShow, onMeter, onNote });
    this.reset();
  }

  reset() {
    this.shown = null;
    this.note = null;
    this.recent = [];
    this.waiting = null;
    this.waitingSince = 0;
    this.run = null;
    this.runSince = 0;
    this.quietSince = null;
    this.lastHeard = 0;
  }

  // One reading: its time, its loudness (RMS), its pitch, or null for silence or a
  // sound with no clear pitch, and optionally its quietest moment, as { level, t },
  // which finds dips too brief to change the loudness of the whole reading.
  frame(t, level, pitch, quiet = { level, t }) {
    if (pitch == null) {
      this.recent.length = 0;
      this.waiting = this.run = null;
      if (this.shown == null) return;
      // A quick tongued gap is often shorter than GAP, as each reading spans
      // more sound than the gap does, so a quiet reading also counts as a dip.
      this.dip(quiet);
      this.quietSince ??= t;
      if (t - this.quietSince >= RELEASE) this.end();
      return;
    }
    const gapped = this.quietSince != null && t - this.quietSince >= GAP;
    this.quietSince = null;
    this.recent.push(pitch);
    if (this.recent.length > 5) this.recent.shift();
    const m = median(this.recent);
    const nearest = Math.round(m);
    // When the pitch first reached its current note, unsmoothed, so a new note's
    // start isn't delayed by the smoothing.
    if (Math.round(pitch) !== this.run) [this.run, this.runSince] = [Math.round(pitch), t];

    if (this.shown == null) {
      this.begin(nearest, t);
    } else if (gapped) {
      // After a short silence, a note starts again, whether it's the same one or not.
      this.finish(this.lastHeard);
      this.begin(nearest, t);
    } else if (nearest !== this.shown && Math.abs(m - this.shown) > HOLD) {
      if (nearest !== this.waiting) {
        this.waiting = nearest;
        this.waitingSince = this.run === nearest ? this.runSince : t;
      }
      if (t - this.waitingSince >= SETTLE) {
        this.finish(this.waitingSince);
        this.begin(nearest, this.waitingSince);
      }
    } else {
      this.waiting = null;
      const note = this.note;
      // A dip starts the note again from its quietest moment, once the sound comes back.
      this.dip(quiet);
      if (note.dipAt != null && level > note.peak * RISE && quiet.level > note.peak * RISE) {
        // The sound after the dip may be a new note, smoothing hasn't caught up
        // with, as when moving to another hole without stopping the breath.
        const at = Math.min(note.dipAt, t);
        this.recent = [pitch];
        this.finish(at);
        this.begin(Math.round(pitch), at);
      }
    }

    const note = this.note;
    note.peak = Math.max(note.peak, level);
    this.lastHeard = t;
    // While a new note waits to settle, the pitch belongs to it, not this one.
    const cents = (median(this.recent) - this.shown) * 100;
    if (Math.abs(cents) > HOLD * 100) return;
    note.trace.push([Math.round(t - note.start), Math.round(cents)]);
    this.onMeter(cents);
  }

  // Finish the note on show, such as when listening stops.
  end() {
    this.finish(this.lastHeard);
    this.shown = null;
    this.onShow(null);
  }

  // Note how quiet the note got, if it's quiet enough to count as a dip. A reading
  // spans some sound from before the note began, which doesn't count, nor does
  // the note's own attack.
  dip({ level, t }) {
    const note = this.note;
    if (!note || level >= note.peak * DIP || t < note.start + ATTACK) return;
    if (note.dipAt == null || level < note.dipLevel) [note.dipAt, note.dipLevel] = [t, level];
  }

  begin(midi, t) {
    this.shown = midi;
    this.note = { start: t, end: t, midi, peak: 0, dipAt: null, dipLevel: 0, trace: [] };
    this.onShow(midi);
  }

  finish(t) {
    const note = this.note;
    if (!note) return;
    this.note = null;
    note.end = Math.max(t, note.start);
    note.trace = note.trace.filter(([dt]) => dt <= note.end - note.start);
    const { start, end, midi, peak, trace } = note;
    this.onNote({ start, end, midi, peak, trace });
  }
}
