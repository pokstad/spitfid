// Finding the pitch of a sound, and naming notes on a harmonica.
// Pitch is found with the YIN method (de Cheveigné and Kawahara, 2002), which suits
// a harmonica's steady single notes. Pitches are MIDI note numbers with a fraction:
// 60 is middle C, and 60.25 is 25 cents above it.

export const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

// How quiet a sound can be, as its RMS, before it counts as silence.
export const GATE = 0.006;
// YIN's threshold: lower demands a cleaner, more clearly pitched sound.
const THRESHOLD = 0.15;

// Hole 1 blow on a harp in this key. A C harp's is middle C. Harps from G to B are
// pitched below a C harp and the rest above, as with most makers.
export function hole1(key) {
  const i = NAMES.indexOf(key);
  return 60 + (i > 6 ? i - 12 : i);
}

export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Such as "B♭4".
export const noteName = (midi) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);

export function rms(buf) {
  let sum = 0;
  for (const x of buf) sum += x * x;
  return Math.sqrt(sum / buf.length);
}

// The pitch of a sound, or null if it has no clear pitch between minF and maxF (in Hz).
export function detect(buf, rate, minF, maxF) {
  const tauMin = Math.max(2, Math.floor(rate / maxF));
  const tauMax = Math.min(Math.ceil(rate / minF), (buf.length >> 1) - 2);
  const width = buf.length - tauMax - 1;
  // The difference between the sound and itself shifted by each lag (tau), and
  // that normalized by its running mean, which finds the period more reliably.
  const raw = new Float32Array(tauMax + 2);
  const d = new Float32Array(tauMax + 2);
  d[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let sum = 0;
    for (let i = 0; i < width; i++) {
      const diff = buf[i] - buf[i + tau];
      sum += diff * diff;
    }
    raw[tau] = sum;
    running += sum;
    d[tau] = running ? (sum * tau) / running : 1;
  }
  // The first dip under the threshold is the period: later dips are lower octaves.
  let tau = tauMin;
  while (tau <= tauMax && d[tau] >= THRESHOLD) tau++;
  if (tau > tauMax) return null;
  while (tau < tauMax && d[tau + 1] < d[tau]) tau++;
  // Fit a parabola through the dip to find the period between samples. The
  // unnormalized difference gives the truer shape.
  const [a, b, c] = [raw[tau - 1], raw[tau], raw[tau + 1]];
  const curve = a - 2 * b + c;
  const period = tau + (curve ? (a - c) / (2 * curve) : 0);
  return 69 + 12 * Math.log2(rate / period / 440);
}

// The microphone is read about 60 times a second, about 43 ms of sound each time:
// enough for a few cycles of the lowest note. This is that much, in samples.
export const liveWindow = (rate) => (rate > 60000 ? 4096 : 2048);

// Quiet moments are looked for this finely (in seconds): longer than a cycle of
// the lowest note, and short enough to catch a quick tongued gap.
const BLOCK = 0.008;

// One reading of a stretch of sound: how loud it is (RMS), its pitch, or null when
// it's silent or has no clear pitch, and its quietest moment, as quiet (RMS) and
// quietAt (seconds from the middle of the stretch, negative for earlier). The
// quietest moment is looked for within span samples around the middle, which
// should be the time since the last reading, so no gap falls between readings.
// Live listening and the analysis of a take both read sound this way.
export function reading(buf, rate, minF, maxF, span = buf.length) {
  const level = rms(buf);
  const block = Math.round(BLOCK * rate);
  const middle = buf.length / 2;
  let quiet = level;
  let quietAt = 0;
  const from = Math.max(0, Math.floor(middle - span / 2 - block / 2));
  const to = Math.min(buf.length, Math.ceil(middle + span / 2 + block / 2));
  for (let start = from; start + block <= to; start += block >> 1) {
    const r = rms(buf.subarray(start, start + block));
    if (r < quiet) [quiet, quietAt] = [r, (start + block / 2 - middle) / rate];
  }
  return { level, pitch: level < GATE ? null : detect(buf, rate, minF, maxF), quiet, quietAt };
}
