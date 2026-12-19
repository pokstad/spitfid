// Made-up harmonica sounds for the tests: a reedy tone with strong overtones and a
// little noise. Each part is [MIDI note or null for silence, milliseconds], and a
// note can glide to a second pitch: [[from, to], ms].
export const hz = (m) => 440 * 2 ** ((m - 69) / 12);

// The strength of each harmonic, from the fundamental up. A real harmonica's
// varies by hole and player, so the tests try several.
export const SPECTRA = {
  reedy: [0.6, 0.8, 0.5, 0.2],
  "weak fundamental": [0.15, 1, 0.6, 0.4, 0.3],
  "odd harmonics": [0.5, 0.3, 1, 0.2, 0.6, 0.1, 0.3],
};

export function tone(parts, rate = 48000, { attack = 15, harmonics = SPECTRA.reedy } = {}) {
  const total = parts.reduce((sum, [, ms]) => sum + ms, 0);
  const out = new Float32Array(Math.round((total / 1000) * rate));
  let at = 0;
  let phase = 0;
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.01;
  for (const [index, [note, ms]] of parts.entries()) {
    const before = parts[index - 1]?.[0];
    const after = parts[index + 1]?.[0];
    const n = Math.round((ms / 1000) * rate);
    const [from, to] = Array.isArray(note) ? note : [note, note];
    for (let i = 0; i < n && at + i < out.length; i++) {
      if (from == null) {
        out[at + i] = noise() / 5;
        continue;
      }
      phase += (2 * Math.PI * hz(from + ((to - from) * i) / n)) / rate;
      // Fade in after a silence and out before one, as breath would. Notes that run
      // straight into each other don't fade, as when moving between holes legato.
      const fade = (attack / 1000) * rate;
      const env = Math.min(1, before == null ? i / fade : 1, after == null ? (n - i) / fade : 1);
      let x = 0;
      for (let k = 0; k < harmonics.length; k++) x += harmonics[k] * Math.sin((k + 1) * phase + k);
      out[at + i] = env * 0.2 * x + noise();
    }
    at += n;
  }
  return out;
}
