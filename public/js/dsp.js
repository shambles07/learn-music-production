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
export const randomLevels = (() => {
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

// The LFO as a loop of samples, for the screens and for whatever needs to know its value.
// slew: how many cycles it needs to cross its whole range. 0 = instant jumps. The random LFO moves at a steady
// speed. The other shapes go through the same smoothing filter as their sound: see slewHz.
export function lfoTable(shape, { width = 0.5, slew = 0 } = {}) {
  if (shape !== 'random') {
    const data = new Float32Array(LFO_CYCLE).map((_, i) => lfoShape(shape, i / LFO_CYCLE, width));
    if (slew > 0) {
      const share = 1 - Math.exp((-2 * Math.PI * slewHz(slew)) / LFO_CYCLE);
      let [a, b] = Array(2).fill(data.reduce((s, v) => s + v, 0) / LFO_CYCLE);
      const wave = data.slice();
      for (let i = 0; i < LFO_CYCLE * 4; i++) { // the first laps settle, so the loop joins up
        a += share * (wave[i % LFO_CYCLE] - a);
        b += share * (a - b);
        data[i % LFO_CYCLE] = b;
      }
    }
    return { perCycle: LFO_CYCLE, data };
  }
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

// A filter with this cutoff takes about `seconds` to follow a jump (90% of the way).
export const slewHz = (seconds) => Math.min(20000, 0.62 / Math.max(seconds, 1e-6));

/* ---------- things that go round ---------- */

// Where something that repeats is in its cycle, when its speed changes along the way. Times are in seconds, and
// changes can be planned ahead.
//   phase(t), rate(t)   cycles since the start, and cycles per second
//   turn(t, rate)       a new speed from time t on, or from the last change already planned. Returns which
//   jump(t, phase)      be here at time t. The changes of speed that are planned for later still count
export function createRun(rate = 0) {
  let parts = [{ t: 0, phase: 0, rate, jump: true }];
  const at = (t) => parts.findLast((p) => p.t <= t) ?? parts[0];
  const after = (p, t) => p.phase + (t - p.t) * p.rate;
  const phase = (t) => after(at(t), t);
  return {
    phase,
    rate: (t) => at(t).rate,
    turn(t, to) {
      t = Math.max(t, parts.at(-1).t);
      parts = [...parts.slice(-60), { t, phase: phase(t), rate: to, jump: false }];
      return t;
    },
    jump(t, to) {
      const later = parts.filter((p) => p.t > t);
      let last = { t, phase: to, rate: at(t).rate, jump: true };
      parts = [...parts.filter((p) => p.t <= t), last, ...later];
      for (const p of later) {
        if (p.jump) break;
        p.phase = after(last, p.t);
        last = p;
      }
    },
  };
}

/* ---------- clock ---------- */

// A clock is a square wave that spends half its time high. perBeat: pulses in each beat.
export const clockHigh = (beats, perBeat = 1) => (((beats * perBeat) % 1) + 1) % 1 < 0.5;
// The knob for a clock's multiple: 0 is the beat itself, 2 is three times as fast, -2 a third of the speed.
export const clockRatio = (v) => (Math.round(v) >= 0 ? Math.round(v) + 1 : 1 / (1 - Math.round(v)));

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

// Where a voltage at its input moves a knob. Whatever is counted in octaves doubles with each volt. Everything
// else moves by `volt`, which is 1 (or 100%) unless the knob says otherwise. wraps: past the end, begin again.
export function pushed({ min, max, log, octaves, volt = 1, whole, wraps }, v, volts) {
  const to = log || octaves ? v * 2 ** (min > max ? -volts : volts) : v + volts * volt;
  if (wraps) return min + ((((to - min) % (max - min)) + (max - min)) % (max - min));
  const kept = Math.min(Math.max(min, max), Math.max(Math.min(min, max), to));
  return whole ? Math.round(kept) : kept;
}

/* ---------- typing a value ---------- */

const tidy = (text) => text.toLowerCase().replace(/[−–]/g, '-').replace(',', '.').replace(/[\s+±]/g, '').replace('#', '♯').replace(/^[x*]/, '×').replace(/^\//, '÷');
const parts = (text) => {
  const m = /^([^\d.-]*)(-?\d*\.?\d+)(.*)$/.exec(tidy(text));
  return m && { n: +m[2], unit: m[1] + m[3] };
};
// What a knob should be set to when someone types this, or null if it makes no sense. A knob only knows how to show
// a value (fmt), so look at what it shows all along its range. now: its present value, which tells what a number
// without a unit means: 300 is 300 ms on a knob that reads 250 ms.
export function readValue(text, spec, now, fmt = spec.fmt) {
  const [low, high] = [Math.min(spec.min, spec.max), Math.max(spec.min, spec.max)];
  const seen = Array.from({ length: 2001 }, (_, i) => fromNorm(spec, i / 2000)).map((v) => ({ v, text: fmt(v), ...parts(fmt(v)) }));
  const typed = parts(text);
  const same = seen.find((s) => tidy(s.text) === tidy(text));
  if (!typed) return same?.v ?? null;
  // Units first: the one showing now, then the others this knob uses.
  const all = [...new Set([parts(fmt(now))?.unit, ...seen.map((s) => s.unit)])].filter((u) => u !== undefined);
  const units = typed.unit ? all.filter((u) => u.startsWith(typed.unit)) : all;
  const values = units.map((unit) => {
    const own = seen.filter((s) => s.unit === unit);
    const most = Math.max(...own.map((s) => Math.abs(s.n)));
    const large = own.filter((s) => s.n && Math.abs(s.n) >= most / 2);
    const each = large.length && +(large.at(-1).v / large.at(-1).n).toPrecision(2); // one kHz is 1000
    if (each && large.every((s) => Math.abs(s.v / s.n / each - 1) < 0.04)) return typed.n * each;
    return own.reduce((best, s) => (Math.abs(s.n - typed.n) < Math.abs(best.n - typed.n) ? s : best)).v; // decibels, notes, ratios
  });
  if (!values.length) return same?.v ?? null;
  const fits = values.find((v) => v >= low - 1e-9 && v <= high + 1e-9) ?? values[0];
  return Math.min(high, Math.max(low, fits));
}
