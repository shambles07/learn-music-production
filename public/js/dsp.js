// Pure maths shared by the audio engine, the screens and the tests. No Web Audio, no DOM.

/* ---------- pitch ---------- */

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export const ZERO_VOLT_NOTE = 48; // MIDI C3: the note that sends 0 V
export const noteToVolts = (note) => (note - ZERO_VOLT_NOTE) / 12;
export const noteToHz = (note) => 440 * 2 ** ((note - 69) / 12);

export const hzToNoteName = (hz) => noteName(Math.round(69 + 12 * Math.log2(hz / 440)));
export function noteName(n) {
  return NOTE_NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
}

/* ---------- harmonics ---------- */

// Signed strength of harmonic n (1 = fundamental) for each classic wave shape.
export function harmonicAmp(wave, n) {
  const odd = n % 2 === 1;
  switch (wave) {
    case 'sine': return n === 1 ? 1 : 0;
    case 'triangle': return odd ? (n % 4 === 1 ? 1 : -1) / (n * n) : 0;
    case 'square': return odd ? 1 / n : 0;
    case 'sawtooth': return 1 / n;
  }
  throw new Error(`Unknown wave: ${wave}`);
}

// Average level of a wave built from n harmonics and scaled to a peak of 1.
export function waveRms(wave, n = 32) {
  const amps = Array.from({ length: n }, (_, i) => harmonicAmp(wave, i + 1));
  let peak = 0;
  for (let i = 0; i < 1024; i++) peak = Math.max(peak, Math.abs(sumHarmonics(amps, (i / 1024) * 2 * Math.PI)));
  return Math.sqrt(amps.reduce((s, a) => s + a * a, 0) / 2) / peak;
}

export function sumHarmonics(amps, phase) {
  let y = 0;
  for (let i = 0; i < amps.length; i++) if (amps[i]) y += amps[i] * Math.sin((i + 1) * phase);
  return y;
}

/* ---------- envelopes ---------- */

// Exponential stages count as finished once they are 99% of the way there.
const SETTLE = Math.log(100);
export const timeConstant = (seconds) => Math.max(seconds, 0.001) / SETTLE;

// Every envelope shape is one general envelope with some of its stages switched off.
export function envStages({ shape, delay, a, h, d, s, r }) {
  const base = { delay: 0, attack: a, hold: 0, decay: d, sustain: s, release: r, oneShot: false };
  switch (shape) {
    case 'ADSR': return base;
    case 'AHDSR': return { ...base, hold: h };
    case 'DAHDSR': return { ...base, delay, hold: h };
    case 'AR': return { ...base, decay: 0, sustain: 1 };
    case 'AD': return { ...base, sustain: 0, release: 0, oneShot: true };
  }
  throw new Error(`Unknown envelope shape: ${shape}`);
}

// Level t seconds after the gate opened, starting from level `from`.
export function envOn(st, from, t) {
  if (t < st.delay) return from;
  t -= st.delay;
  if (t < st.attack) return from + (1 - from) * (t / st.attack);
  t -= st.attack + st.hold;
  if (t < 0) return 1;
  return st.sustain + (1 - st.sustain) * Math.exp(-t / timeConstant(st.decay));
}

// Level t seconds after the gate closed, falling from level `from`.
export const envOff = (st, from, t) => from * Math.exp(-t / timeConstant(st.release));

/* ---------- LFO ---------- */

const LFO_CYCLE = 2048;
const RANDOM_STEPS = 256;
const RANDOM_STEP = 128;

// A repeatable list of random levels, -1..1.
const randomLevels = (() => {
  let seed = 7;
  return Array.from({ length: RANDOM_STEPS }, () => {
    seed = (seed * 48271) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  });
})();

// One reading of a regular LFO shape. p is the position in the cycle, 0..1.
export function lfoShape(shape, p, width = 0.5) {
  switch (shape) {
    case 'sine': return Math.sin(2 * Math.PI * p);
    case 'triangle': return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
    case 'sawup': return 2 * p - 1;
    case 'sawdown': return 1 - 2 * p;
    case 'square': return p < width ? 1 : -1;
  }
  throw new Error(`Unknown LFO shape: ${shape}`);
}

// The LFO as a loop of samples, used both to make the sound and to draw the screen.
// slew: how many steps the random LFO needs to cross its whole range. 0 = instant jumps.
export function lfoTable(shape, { width = 0.5, slew = 0 } = {}) {
  if (shape !== 'random')
    return { perCycle: LFO_CYCLE, data: new Float32Array(LFO_CYCLE).map((_, i) => lfoShape(shape, i / LFO_CYCLE, width)) };
  const data = new Float32Array(RANDOM_STEPS * RANDOM_STEP);
  const most = slew > 0 ? 2 / (slew * RANDOM_STEP) : 2; // the furthest it may move per sample
  let y = 0;
  for (let i = -data.length; i < data.length; i++) { // the first lap settles, so the loop joins up
    const target = randomLevels[Math.floor((i + data.length) / RANDOM_STEP) % RANDOM_STEPS];
    y += Math.max(-most, Math.min(most, target - y));
    if (i >= 0) data[i] = y;
  }
  return { perCycle: RANDOM_STEP, data };
}

export function lfoAt({ data, perCycle }, cycles) {
  const i = Math.floor(cycles * perCycle) % data.length;
  return data[i < 0 ? i + data.length : i];
}

/* ---------- clock ---------- */

// A clock is a square wave that spends half its time high. perBeat: pulses in each beat.
export const clockHigh = (beats, perBeat = 1) => (((beats * perBeat) % 1) + 1) % 1 < 0.5;

/* ---------- filter ---------- */

// Describes the chain of stages behind each mode and slope.
// order 1 = one pole (6 dB/oct, cannot resonate); order 2 = resonant two-pole section.
// A band-pass section falls 6 dB/oct on EACH side, so its slope is counted per side.
export function filterPlan(mode, slope, resonance) {
  if (mode === 'bandpass') {
    const boost = 10 ** ((resonance * 30) / 20);
    const stages = Array.from({ length: slope / 6 }, (_, i) => ({ order: 2, q: i ? 0.5 : 0.5 * boost }));
    return { mode, stages, gain: boost ** 0.4 };
  }
  const boost = 10 ** ((resonance * 26) / 20);
  // With resonance at zero these Q values give the flat "Butterworth" response.
  const stages = {
    6: [{ order: 1 }],
    12: [{ order: 2, q: Math.SQRT1_2 * boost }],
    18: [{ order: 1 }, { order: 2, q: boost }],
    24: [{ order: 2, q: 0.5412 }, { order: 2, q: 1.3066 * boost }],
  }[slope];
  // Trade some overall level for the peak so high resonance does not blast the listener.
  return { mode, stages, gain: slope === 6 ? 1 : boost ** -0.5 };
}

// How much the filter passes at frequency f when its cutoff is fc (1 = unchanged).
export function filterMagnitude(plan, f, fc) {
  const x = f / fc;
  let mag = plan.gain;
  for (const { order, q } of plan.stages) {
    if (order === 1) {
      mag *= (plan.mode === 'highpass' ? x : 1) / Math.hypot(1, x);
    } else {
      const top = { lowpass: 1, highpass: x * x, bandpass: x / q }[plan.mode];
      mag *= top / Math.hypot(1 - x * x, x / q);
    }
  }
  return mag;
}

/* ---------- key tracking ---------- */

// How a key tracker answers. x: volts above the pivot note (1 V = 1 octave).
export function trackShape(shape, x) {
  switch (shape) {
    case 'line': return x;
    case 'split': return x > -0.02 ? 1 : -1; // the pivot key itself belongs to the upper half
    case 'vee': return Math.abs(x);
  }
  throw new Error(`Unknown tracking shape: ${shape}`);
}

/* ---------- knob scaling ---------- */

// log: equal turns multiply. fine: zero is in the middle, and the turn is gentlest there.
export const toNorm = ({ min, max, log, fine }, v) => {
  if (fine) return (1 + Math.sign(v) * Math.sqrt(Math.abs(v) / max)) / 2;
  return log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min);
};

export function fromNorm({ min, max, log, fine }, n) {
  n = Math.min(1, Math.max(0, n));
  if (fine) return max * (2 * n - 1) * Math.abs(2 * n - 1);
  return log ? min * (max / min) ** n : min + (max - min) * n;
}
