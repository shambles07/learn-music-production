import test from 'node:test';
import assert from 'node:assert/strict';
import * as dsp from '../public/js/dsp.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);
const db = (x) => 20 * Math.log10(x);

test('one volt is one octave', () => {
  near(dsp.noteToVolts(60) - dsp.noteToVolts(48), 1, 1e-12);
  assert.equal(dsp.hzToNoteName(440), 'A4');
  assert.equal(dsp.hzToNoteName(130.813), 'C3');
});

test('wave shapes have the harmonics the lessons claim', () => {
  const present = (w) => [1, 2, 3, 4, 5, 6].filter((n) => dsp.harmonicAmp(w, n) !== 0);
  assert.deepEqual(present('sine'), [1]);
  assert.deepEqual(present('triangle'), [1, 3, 5]);
  assert.deepEqual(present('square'), [1, 3, 5]);
  assert.deepEqual(present('sawtooth'), [1, 2, 3, 4, 5, 6]);
});

test('ear test levels: same average level, and none too loud', () => {
  near(dsp.waveRms('sine'), Math.SQRT1_2, 1e-3);
  near(dsp.waveRms('triangle'), 1 / Math.sqrt(3), 0.01);
  for (const w of ['sine', 'triangle', 'sawtooth', 'square']) assert.ok(0.42 / dsp.waveRms(w) <= 1, w);
});

for (const slope of [6, 12, 18, 24]) {
  test(`${slope} dB/oct slopes`, () => {
    const oct = (mode, f) => {
      const p = dsp.filterPlan(mode, slope, 0);
      return db(dsp.filterMagnitude(p, f, 1000) / dsp.filterMagnitude(p, f * 2, 1000));
    };
    near(oct('lowpass', 16000), slope, 0.1, 'lowpass');
    near(oct('highpass', 31.25), -slope, 0.1, 'highpass');
    near(oct('bandpass', 16000), slope, 0.1, 'bandpass above');
    near(oct('bandpass', 31.25), -slope, 0.1, 'bandpass below');
    for (const mode of ['lowpass', 'highpass'])
      near(db(dsp.filterMagnitude(dsp.filterPlan(mode, slope, 0), 1000, 1000)), -3, 0.05, 'cutoff level');
  });
}

test('envelope passes through its stages', () => {
  const p = { delay: 0.5, a: 1, h: 2, d: 1, s: 0.5, r: 1 };
  const at = (shape, t) => dsp.envOn(dsp.envStages({ ...p, shape }), 0, t);
  near(at('ADSR', 0.5), 0.5, 1e-9);
  near(at('ADSR', 1), 1, 1e-9);
  near(at('ADSR', 9), 0.5, 1e-6);
  near(at('AHDSR', 2.9), 1, 1e-9);
  near(at('DAHDSR', 0.4), 0, 1e-9);
  near(at('AR', 9), 1, 1e-9);
  near(at('AD', 9), 0, 1e-6);
  near(dsp.envOff(dsp.envStages({ ...p, shape: 'ADSR' }), 0.5, 1), 0.005, 1e-9);
});

test('knob scaling round-trips', () => {
  for (const spec of [{ min: 30, max: 18000, log: true }, { min: -6, max: 6 }])
    for (const n of [0, 0.3, 1]) near(dsp.toNorm(spec, dsp.fromNorm(spec, n)), n, 1e-9);
});

test('LFO shapes start where the lesson says', () => {
  const at = (shape, p, o) => dsp.lfoAt(dsp.lfoTable(shape, o), p);
  near(at('sine', 0.25), 1, 1e-3);
  near(at('triangle', 0.25), 1, 2e-3);
  near(at('sawup', 0), -1, 1e-3);
  near(at('sawdown', 0), 1, 1e-3);
  near(at('sawdown', 0.5), 0, 1e-3);
  assert.equal(at('square', 0.3, { width: 0.25 }), -1);
  near(at('sine', 7.25), 1, 1e-3, 'later cycles');
});

test('slew limits how fast the random LFO moves', () => {
  const biggest = (slew) => {
    const { data } = dsp.lfoTable('random', { slew });
    let m = Math.abs(data[0] - data.at(-1)); // including where the loop joins
    for (let i = 1; i < data.length; i++) m = Math.max(m, Math.abs(data[i] - data[i - 1]));
    return m;
  };
  assert.ok(biggest(0) > 1, 'no slew jumps');
  near(biggest(1), 2 / 128, 1e-6, 'one step to cross the range');
  near(biggest(4), 2 / 512, 1e-6, 'four steps to cross the range');
});
