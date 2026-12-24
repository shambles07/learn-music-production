import test from 'node:test';
import assert from 'node:assert/strict';
import * as fx from '../public/js/fx-dsp.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);
const SR = 48000;

// Strength of one frequency in a signal.
function tone(data, hz, sr = SR) {
  let re = 0, im = 0;
  for (let i = 0; i < data.length; i++) {
    re += data[i] * Math.cos((2 * Math.PI * hz * i) / sr);
    im += data[i] * Math.sin((2 * Math.PI * hz * i) / sr);
  }
  return (2 * Math.hypot(re, im)) / data.length;
}
const sine = (hz, amp, n = SR) => new Float32Array(n).map((_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));

test('a copy half a cycle late cancels, a whole cycle late doubles', () => {
  const two = (delay) => [{ gain: 1, delay: 0 }, { gain: 1, delay }];
  near(fx.tapsMagnitude(two(0.0025), 200), 0, 1e-9);
  near(fx.tapsMagnitude(two(0.005), 200), 2, 1e-9);
});

test('a phaser with N stages has N/2 notches, and a flanger’s are evenly spaced', () => {
  const notches = (mag) => {
    const found = [];
    for (let f = 2; f < 20000; f += 1) if (mag(f) < mag(f - 1) && mag(f) <= mag(f + 1) && mag(f) < 0.1) found.push(f);
    return found;
  };
  assert.equal(notches((f) => fx.phaserMagnitude(f, 800, 4, 1, 1)).length, 2);
  assert.equal(notches((f) => fx.phaserMagnitude(f, 800, 8, 1, 1)).length, 4);
  const comb = notches((f) => fx.tapsMagnitude([{ gain: 1, delay: 0 }, { gain: 1, delay: 0.001 }], f)).slice(0, 4);
  assert.deepEqual(comb, [500, 1500, 2500, 3500]);
});

test('room echoes: direct sound first, one bounce per wall, bigger rooms answer later', () => {
  const room = (k) => fx.roomEchoes({ width: 6 * k, depth: 4 * k, from: { x: k, y: 2 * k }, to: { x: 5 * k, y: 2 * k }, reflect: 0.8 }, 0.5);
  const small = room(1);
  near(small[0].time, 4 / 343, 1e-9);
  assert.equal(small[0].bounces, 0);
  assert.equal(small.filter((e) => e.bounces === 1).length, 4);
  assert.equal(small.filter((e) => e.bounces === 2).length, 8);
  near(small.find((e) => e.bounces === 1).time, Math.hypot(4, 4) / 343, 1e-9);
  assert.ok(room(3)[1].time > small[1].time * 2.5);
});

test('reverbs fade by 60 dB over their decay time', () => {
  const level = (d, t) => Math.sqrt(d.slice((t - 0.04) * SR, (t + 0.04) * SR).reduce((s, v) => s + v * v, 0) / (0.08 * SR));
  for (const [name, make] of [['plate', fx.plateImpulse], ['hall', fx.hallImpulse]]) {
    const [left, right] = make(2, SR);
    const fall = 20 * Math.log10(level(left, 0.3) / level(left, 1.3));
    assert.ok(fall > 28 && fall < 42, `${name} fell ${fall} dB in one second`);
    assert.notDeepEqual(left.slice(5000, 5010), right.slice(5000, 5010));
  }
});

test('a spring turns a click into a rising chirp', () => {
  const [d] = fx.springImpulse(2, 0.035, SR);
  assert.ok(d.every(Number.isFinite));
  assert.ok(d.slice(0, 0.034 * SR).every((v) => v === 0), 'silent until the first trip is done');
  const crossings = (a, b) => { let n = 0; for (let i = a * SR; i < b * SR; i++) if (d[i | 0] * d[(i | 0) + 1] < 0) n++; return n / (b - a) / 2; };
  assert.ok(crossings(0.0355, 0.0375) < crossings(0.0385, 0.0405), 'pitch rises');
});

test('drives add the harmonics the lesson claims', () => {
  const after = (type, gain) => {
    const out = sine(200, 0.35, 4800).map((x) => fx.DRIVES[type](x, gain));
    return [1, 2, 3, 5].map((n) => tone(out, 200 * n) / tone(out, 200));
  };
  for (const type of ['saturator', 'overdrive', 'distortion']) {
    const [, h2, h3] = after(type, 6);
    near(h2, 0, 1e-3, `${type} even`);
    assert.ok(h3 > 0.05, `${type} odd`);
  }
  assert.ok(after('tube', 4)[1] > 0.05, 'tube adds even harmonics');
  assert.ok(after('fuzz', 10)[1] > 0.05, 'fuzz is lopsided');
  assert.ok(after('distortion', 8)[3] > after('saturator', 8)[3], 'hard corners are brighter');
  assert.ok(after('saturator', 0.3)[2] < 0.01, 'gentle drive is nearly clean');
});

test('makeup keeps loudness steady', () => {
  for (const type of Object.keys(fx.DRIVES))
    for (const gain of [1, 4, 20]) {
      const k = fx.makeup((x) => fx.DRIVES[type](x, gain));
      const out = sine(100, 0.35, 4800).map((x) => k * fx.DRIVES[type](x, gain));
      const mean = out.reduce((s, v) => s + v, 0) / out.length;
      near(Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0) / out.length), 0.35 * Math.SQRT1_2, 0.01, `${type} ×${gain}`);
    }
});

test('bit depth sets the number of levels, and aliases fold back', () => {
  const levels = (bits) => new Set(sine(50, 0.999, 960).map((x) => fx.quantise(x, bits))).size;
  assert.equal(levels(1), 2);
  assert.equal(levels(3), 9);
  assert.ok(levels(8) > 200);
  assert.equal(fx.aliasOf(5000, 6000), 1000);
  assert.equal(fx.aliasOf(1000, 6000), 1000);
});

test('every test sound is finite and the pluck is in tune', () => {
  for (const name of ['noise', 'riff', 'beat', 'chords', 'stab', 'bass', 'clap']) {
    const d = fx.renderSound(name, SR);
    assert.ok(d.every(Number.isFinite), name);
    near(d.reduce((m, v) => Math.max(m, Math.abs(v)), 0), 0.5, 1e-6, name);
  }
  const p = fx.pluck(220, 1, SR).slice(4800, 28800);
  const best = [214, 217, 220, 223, 226].sort((a, b) => tone(p, b) - tone(p, a))[0];
  assert.equal(best, 220);
});
