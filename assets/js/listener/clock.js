// Watches the browser's audio clock against real time. When the microphone first
// opens, the browser can take a while to settle on how fast to take in its sound,
// especially when the microphone and speakers are different devices: until then
// sound arrives a little too fast or slow, which reads every note sharp or flat,
// and the audio clock runs unsteadily. The listener waits for it to be steady.

// How much time to measure the clock's speed over (ms). Some browsers, Safari
// among them, move the audio clock on in steps of 10 to 50 ms rather than
// smoothly, so the speed is the best fit through every reading in this time,
// not just the first and last.
const WINDOW = 1000;
// How far from real time the clock can run and count as steady: 1% is a sixth
// of a half step, too little to light the wrong hole.
const TOLERANCE = 0.01;
// How long it must stay steady before the listener trusts it (ms).
const HOLD = 500;
// How long to wait for it before going ahead anyway, in case a browser's clock
// never measures as steady (ms).
const GIVE_UP = 10000;

export class ClockCheck {
  constructor() {
    this.marks = [];
    this.since = null;
    this.steadySince = null;
    // How fast the audio clock runs, as a share of real time, once measured.
    this.speed = null;
    // "settling" until the clock is steady, then "steady". "unsteady" if it
    // didn't settle in time and the listener went ahead anyway.
    this.state = "settling";
    this.settledAfter = null;
  }

  // A reading of both clocks: real time in milliseconds and the audio clock in
  // seconds. Returns the state.
  mark(real, audio) {
    this.since ??= real;
    // A clock that moves in steps is read best the moment it steps: readings
    // that find it where it was say nothing new.
    if (audio !== this.marks.at(-1)?.[1]) this.marks.push([real, audio]);
    while (this.marks.length > 2 && real - this.marks[1][0] >= WINDOW) this.marks.shift();
    const span = this.marks.at(-1)[0] - this.marks[0][0];
    this.speed = span >= WINDOW * 0.9 && this.marks.length >= 3 ? slope(this.marks) * 1000 : null;
    const ok = this.speed != null && Math.abs(this.speed - 1) <= TOLERANCE;
    this.steadySince = ok ? (this.steadySince ?? real) : null;
    if (ok && real - this.steadySince >= HOLD) {
      // How long it took to settle (ms), for Details.
      if (this.state !== "steady") this.settledAfter = real - this.since;
      this.state = "steady";
    } else if (!ok && this.speed != null && this.state === "steady") {
      // It went unsteady again: wait again, with time to settle.
      this.state = "settling";
      this.since = real;
    } else if (this.state === "settling" && real - this.since >= GIVE_UP) {
      this.state = "unsteady";
    }
    return this.state;
  }
}

// The least-squares slope of audio time against real time.
function slope(marks) {
  const n = marks.length;
  const [r0, a0] = marks[0];
  let sr = 0, sa = 0, srr = 0, sra = 0;
  for (const [r, a] of marks) {
    const x = r - r0, y = a - a0;
    sr += x; sa += y; srr += x * x; sra += x * y;
  }
  return (n * sra - sr * sa) / (n * srr - sr * sr);
}
