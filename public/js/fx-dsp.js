// Pure maths for the effects page: test sounds, echoes, reverbs and distortion curves.
// No Web Audio, no DOM.

const SOUND = 343; // metres per second

// The same "random" numbers every time, so sounds and tests do not vary between visits.
function noiseMaker(seed) {
  let s = seed;
  return () => {
    s = (s * 48271) % 2147483647;
    return (s / 2147483647) * 2 - 1;
  };
}

function normalise(data, peak) {
  const most = data.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  for (let i = 0; i < data.length; i++) data[i] *= peak / most;
  return data;
}

/* ---------- test sounds ---------- */

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

// A plucked string is itself a delay with feedback: a burst of noise, repeated once per
// cycle and dulled a little each time round (the Karplus-Strong method).
export function pluck(hz, seconds, sr) {
  const out = new Float32Array(Math.round(seconds * sr));
  const noise = noiseMaker(11);
  const lag = sr / hz - 0.5;
  const whole = Math.floor(lag);
  const part = lag - whole;
  const keep = 0.001 ** (1 / (hz * seconds * 1.1)); // dies away over about `seconds`
  let dull = 0;
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    if (i < sr / hz) v = dull += (noise() - dull) * 0.5;
    if (i > whole + 2) {
      const a = out[i - whole], b = out[i - whole - 1], c = out[i - whole - 2];
      v += keep * 0.5 * (a * (1 - part) + b * part + b * (1 - part) + c * part);
    }
    out[i] = v;
  }
  return normalise(out, 0.5);
}

// Adds a saw with softened corners (polyBLEP), so it does not alias.
function addSaw(out, at, seconds, hz, sr, level, attack, release) {
  const n = Math.min(out.length - at, Math.round(seconds * sr));
  const step = hz / sr;
  let p = 0.5;
  for (let i = 0; i < n; i++) {
    let v = 2 * p - 1;
    if (p < step) { const t = p / step; v -= t + t - t * t - 1; }
    else if (p > 1 - step) { const t = (p - 1) / step; v -= t * t + t + t + 1; }
    const t = i / sr;
    out[at + i] += v * level * Math.min(1, t / attack) * Math.min(1, (seconds - t) / release);
    p = (p + step) % 1;
  }
}

function lowpass(data, hz, sr) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / sr);
  let y = 0;
  for (let i = 0; i < data.length; i++) data[i] = y += (data[i] - y) * k;
  return data;
}

const LOOPS = {
  noise(sr) {
    const noise = noiseMaker(5);
    return new Float32Array(3 * sr).map(noise);
  },
  riff(sr) {
    const out = new Float32Array(4 * sr);
    const cache = {};
    [[0, 45], [0.5, 57], [0.75, 60], [1, 64], [1.5, 62], [2, 43], [2.5, 55], [2.75, 59], [3, 62], [3.5, 60]].forEach(([t, note]) => {
      const p = (cache[note] ??= pluck(midi(note), 1.4, sr));
      const at = Math.round(t * sr);
      for (let i = 0; i < p.length; i++) out[(at + i) % out.length] += p[i];
    });
    return out;
  },
  beat(sr) {
    const out = new Float32Array(2 * sr);
    const noise = noiseMaker(3);
    const hit = (t, secs, f) => {
      const at = Math.round(t * sr);
      for (let i = 0; i < secs * sr && at + i < out.length; i++) out[at + i] += f(i / sr);
    };
    for (const t of [0, 0.75, 1]) hit(t, 0.35, (x) => Math.sin(2 * Math.PI * (50 * x + 5.5 * (1 - Math.exp(-x * 28)))) * Math.exp(-x * 11));
    for (const t of [0.5, 1.5]) hit(t, 0.25, (x) => (noise() * 0.55 + Math.sin(2 * Math.PI * 190 * x) * 0.4) * Math.exp(-x * 20));
    let last = 0;
    for (let t = 0; t < 2; t += 0.25) hit(t, 0.06, (x) => { const n = noise(); const v = (n - last) * 0.16 * Math.exp(-x * 70); last = n; return v; });
    return out;
  },
  chords(sr) {
    const out = new Float32Array(6 * sr);
    [[45, 57, 60, 64], [41, 57, 60, 65], [43, 55, 59, 62]].forEach((chord, i) => {
      for (const n of chord) addSaw(out, i * 2 * sr, 2, midi(n), sr, 0.25, 0.08, 0.25);
    });
    return lowpass(out, 2600, sr);
  },
  // One stab, then room to hear what the effect leaves behind.
  stab(sr) {
    const out = new Float32Array(3 * sr);
    for (const n of [57, 60, 64, 67]) addSaw(out, 0, 0.16, midi(n), sr, 0.25, 0.003, 0.05);
    return lowpass(out, 3200, sr);
  },
  // Three oscillators, two slightly out of tune and one an octave down.
  bass(sr) {
    const out = new Float32Array(4 * sr);
    [[0, 33], [0.75, 33], [1, 45], [1.5, 36], [2, 31], [2.75, 31], [3, 43], [3.5, 34]].forEach(([t, n]) => {
      for (const hz of [midi(n), midi(n) * 1.004, midi(n - 12)]) addSaw(out, Math.round(t * sr), 0.48, hz, sr, 0.33, 0.004, 0.06);
    });
    return out;
  },
  clap(sr) {
    const noise = noiseMaker(9);
    return new Float32Array(Math.round(0.05 * sr)).map((_, i) => {
      const t = i / sr;
      return noise() * Math.exp(-t * 160) * Math.min(1, t * 4000);
    });
  },
};
export const renderSound = (name, sr) => normalise(LOOPS[name](sr), 0.5);

/* ---------- copies of a sound added together ---------- */

// How loud frequency f comes out when these copies are summed. taps: [{ gain, delay }], delay in seconds.
export function tapsMagnitude(taps, f) {
  let re = 0, im = 0;
  for (const { gain, delay } of taps) {
    re += gain * Math.cos(2 * Math.PI * f * delay);
    im -= gain * Math.sin(2 * Math.PI * f * delay);
  }
  return Math.hypot(re, im);
}

// A phaser: each stage turns the phase by up to half a cycle around fc, then the result meets the original.
export function phaserMagnitude(f, fc, stages, dry, wet) {
  const turn = -2 * stages * Math.atan(f / fc);
  return Math.hypot(dry + wet * Math.cos(turn), wet * Math.sin(turn));
}

/* ---------- reverbs ---------- */

// Every echo in a rectangular room, found by mirroring the speaker through the walls.
// Lengths in metres. reflect: how much of the sound a wall sends back, 0..1.
export function roomEchoes({ width, depth, from, to, reflect }, seconds, floor = 1e-4) {
  const far = seconds * SOUND;
  const echoes = [];
  const across = Math.ceil(far / (2 * width)) + 1;
  const along = Math.ceil(far / (2 * depth)) + 1;
  for (let i = -across; i <= across; i++)
    for (let j = -along; j <= along; j++)
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const x = 2 * i * width + sx * from.x;
        const y = 2 * j * depth + sy * from.y;
        const d = Math.hypot(x - to.x, y - to.y);
        if (d > far) continue;
        const bounces = Math.abs(2 * i - (sx < 0 ? 1 : 0)) + Math.abs(2 * j - (sy < 0 ? 1 : 0));
        const gain = reflect ** bounces / Math.max(d, 1);
        if (gain > floor) echoes.push({ x, y, time: d / SOUND, bounces, gain });
      }
  return echoes.sort((a, b) => a.time - b.time);
}

// Impulse responses are [left, right]. Bounced sound arrives duller and slightly smeared.
export function roomImpulse(echoes, to, seconds, sr) {
  const out = [0, 1].map(() => new Float32Array(Math.round(seconds * sr)));
  const jitter = noiseMaker(21);
  for (const e of echoes) {
    if (!e.bounces) continue; // the direct sound is the dry signal
    const at = Math.round((e.time - echoes[0].time) * (1 + (e.bounces > 2 ? jitter() * 0.03 : 0)) * sr);
    const side = (e.x - to.x) / (Math.hypot(e.x - to.x, e.y - to.y) || 1);
    const soft = Math.min(0.85, 0.25 + e.bounces * 0.04);
    let v = e.gain * (1 - soft);
    for (let k = 0; k < 24; k++, v *= soft) {
      if (at + k >= out[0].length || at + k < 0) break;
      out[0][at + k] += v * Math.sqrt((1 - side * 0.8) / 2);
      out[1][at + k] += v * Math.sqrt((1 + side * 0.8) / 2);
    }
  }
  return out;
}

// A dense wash. `build` is how long it takes to swell, `dark` how much faster the highs die.
function washImpulse(decay, sr, { build, bright, dark, gap }) {
  return [31, 47].map((seed) => {
    const noise = noiseMaker(seed);
    const out = new Float32Array(Math.round((decay * 1.1 + gap) * sr));
    let y = 0;
    for (let i = Math.round(gap * sr); i < out.length; i++) {
      const t = i / sr - gap;
      const hz = 400 + (bright - 400) * Math.exp((-dark * t) / decay);
      y += (noise() - y) * (1 - Math.exp((-2 * Math.PI * hz) / sr));
      out[i] = y * 0.001 ** (t / decay) * Math.min(1, t / build + 0.02);
    }
    return out;
  });
}
export const hallImpulse = (decay, sr) => washImpulse(decay, sr, { build: 0.06, bright: 7000, dark: 3, gap: 0.025 });
export const plateImpulse = (decay, sr) => washImpulse(decay, sr, { build: 0.002, bright: 16000, dark: 1.6, gap: 0 });

// A pulse sent down a coiled spring does not arrive whole. Low frequencies travel faster, so
// each trip turns a click into a quick rising chirp: the "drip" of a spring reverb.
export function springImpulse(decay, trip, sr) {
  const TOP = 4200; // nothing above this makes it along the coil
  const out = new Float32Array(Math.round(decay * 1.1 * sr));
  for (const [length, level] of [[trip, 1], [trip * 1.23, 0.8]]) {
    for (let k = 1; (2 * k - 1) * length < decay; k++) {
      const t0 = (2 * k - 1) * length;
      const start = Math.ceil(t0 * sr) + 1;
      const end = Math.min(out.length, start + Math.round(0.35 * sr));
      for (let i = start; i < end; i++) {
        const t = i / sr;
        const root = Math.sqrt(t * t - t0 * t0);
        const phase = 2 * Math.PI * TOP * (root - t0 * Math.acos(t0 / t));
        const spread = Math.min(1, Math.sqrt((t0 * t0) / (t * t * root)) * 0.12);
        const fade = Math.min(1, (end - i) / (0.05 * sr));
        out[i] += (k % 2 ? 1 : -1) * level * spread * fade * 0.001 ** (t / decay) * Math.cos(phase);
      }
    }
  }
  return [out, out];
}

/* ---------- distortion ---------- */

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

// What comes out for input x after turning it up by `gain`.
export const DRIVES = {
  saturator: (x, gain) => Math.tanh(x * gain),
  // Pushes the two halves of the wave differently, which adds even harmonics.
  tube: (x, gain) => (Math.tanh(x * gain + 0.6) - Math.tanh(0.6)) / (1 + Math.tanh(0.6)),
  // Clean at first, then a smooth but definite corner.
  overdrive: (x, gain) => {
    const v = Math.abs(x * gain) / 1.5;
    return Math.sign(x) * (v < 1 / 3 ? 2 * v : v < 2 / 3 ? (3 - (2 - 3 * v) ** 2) / 3 : 1);
  },
  distortion: (x, gain) => clamp(x * gain * 1.5, -1, 1),
  // So much gain that only "up" and "down" are left. It is biased off centre, so the two are
  // unequal, and once a note gets quiet it no longer crosses the line and cuts out.
  fuzz: (x, gain) => clamp((x - 0.05) * gain * 5, -0.65, 1),
  // Peaks that hit the ceiling turn round and come back down.
  fold: (x, gain) => Math.sin(x * gain * 1.4),
};

export function curveOf(fn, points = 4097) {
  return new Float32Array(points).map((_, i) => fn((2 * i) / (points - 1) - 1));
}

// The level change that keeps a driven sound about as loud as the clean one, so the
// learner compares the tone and is not fooled by the volume.
export function makeup(fn, amplitude = 0.35) {
  let sum = 0, mean = 0;
  const N = 256;
  for (let i = 0; i < N; i++) {
    const y = fn(amplitude * Math.sin((2 * Math.PI * i) / N));
    sum += y * y;
    mean += y;
  }
  return (amplitude * Math.SQRT1_2) / Math.max(1e-3, Math.sqrt(Math.max(0, sum / N - (mean / N) ** 2)));
}

/* ---------- bit crushing ---------- */

// Round to the nearest level that this many bits can store.
export function quantise(x, bits) {
  if (bits <= 1) return x >= 0 ? 0.5 : -0.5;
  const levels = 2 ** (bits - 1);
  return clamp(Math.round(x * levels) / levels, -1, 1);
}

// Where a tone lands after sampling at `rate`: anything above half the rate folds back down.
export function aliasOf(hz, rate) {
  const f = hz % rate;
  return f > rate / 2 ? rate - f : f;
}
