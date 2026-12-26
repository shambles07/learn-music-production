import test from 'node:test';
import assert from 'node:assert/strict';
import * as dsp from '../public/js/dsp.js';

const { clockRatio, createRun, lfoTable, noteName, pushed, readValue } = dsp;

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

test('key tracking follows the keys one to one, and each response bends as described', () => {
  for (const x of [-2, -1 / 12, 0, 1 / 12, 2]) assert.equal(dsp.trackShape('line', x), x);
  assert.deepEqual([-1, -1 / 12, 0, 1 / 12, 1].map((x) => dsp.trackShape('split', x)), [-1, -1, 1, 1, 1]);
  assert.deepEqual([-1.5, 0, 1.5].map((x) => dsp.trackShape('vee', x)), [1.5, 0, 1.5]);
});

test('an attenuverter knob is zero in the middle, full at both ends, and finest near zero', () => {
  const spec = { min: -1, max: 1, fine: true };
  assert.deepEqual([0, 0.5, 1].map((n) => dsp.fromNorm(spec, n) + 0), [-1, 0, 1]);
  for (const v of [-1, -0.38, -0.02, 0, 0.02, 0.58, 1]) near(dsp.fromNorm(spec, dsp.toNorm(spec, v)), v, 1e-9);
  assert.ok(dsp.fromNorm(spec, 0.52) < 0.002);
});

test('something that goes round keeps its place while its speed changes', () => {
  const run = createRun(2);
  run.turn(1, 4); // 2 cycles so far
  assert.equal(run.phase(1.5), 4);
  run.jump(1.5, 0);
  assert.equal(run.phase(1.75), 1);
  assert.equal(run.phase(0.5), 1); // the past stays as it was
  assert.equal(run.turn(1.2, 1), 1.5); // not before the last change
  assert.equal(run.phase(2.5), 1);
});

test('a jump also counts for the changes of speed planned after it, up to the next jump', () => {
  const run = createRun(1);
  run.turn(2, 2);
  run.jump(3, 0);
  run.jump(1, 0);
  assert.equal(run.phase(2), 1);
  assert.equal(run.phase(2.5), 2);
  assert.equal(run.phase(3.5), 1);
});

test('clock ratios: multiples to the right, divisions to the left', () => {
  assert.deepEqual([-3, -1, 0, 1, 3].map(clockRatio), [1 / 4, 1 / 2, 1, 2, 4]);
});

test('a slewed LFO is slower, and a very slow one stands still in the middle', () => {
  const at = (slew) => lfoTable('square', { slew }).data;
  assert.equal(Math.max(...at(0)), 1);
  assert.ok(Math.max(...at(0.1)) > 0.98 && at(0.1)[20] < 0);
  assert.ok(Math.max(...at(5)) < 0.1);
});

test('a volt doubles a frequency, and moves other knobs by a fixed amount', () => {
  assert.equal(pushed({ min: 1, max: 100, log: true }, 10, 1), 20);
  assert.equal(pushed({ min: 1, max: 100, log: true }, 10, 9), 100); // stops at the end
  assert.equal(pushed({ min: 0, max: 24, volt: 12 }, 3, 0.5), 9);
  assert.equal(pushed({ min: 48, max: 1, log: true }, 8, 1), 4); // a knob that runs backwards
  assert.equal(pushed({ min: 0, max: 360, volt: 360, wraps: true }, 90, -0.5), 270);
});

test('typed values', () => {
  const hz = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2)} kHz` : `${Math.round(v)} Hz`);
  const cutoff = { min: 30, max: 18000, log: true, fmt: hz };
  const read = (text, spec, now) => { const v = readValue(text, spec, now); return v === null ? v : +v.toPrecision(6); };
  assert.equal(read('440', cutoff, 200), 440);
  assert.equal(read('1.5', cutoff, 2000), 1500); // it reads kHz now
  assert.equal(read('900', cutoff, 2000), 900); // too much for kHz
  assert.equal(read('1.2k', cutoff, 200), 1200);
  assert.equal(read('99 kHz', cutoff, 200), 18000);
  assert.equal(read('loud', cutoff, 200), null);
  const secs = { min: 0.001, max: 4, log: true, fmt: (v) => (v < 1 ? `${v < 0.01 ? (v * 1000).toFixed(1) : Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`) };
  assert.equal(read('300', secs, 0.25), 0.3);
  assert.equal(read('1.5s', secs, 0.25), 1.5);
  assert.equal(read('250', secs, 2), 0.25);
  const amount = { min: -2, max: 2, fine: true, fmt: (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.round(Math.abs(v) * 100)}%` };
  assert.equal(read('-150', amount, 0), -1.5);
  assert.equal(read('+12.5%', amount, 0), 0.125);
  const ratio = { min: -15, max: 15, fmt: (v) => (Math.round(v) >= 0 ? `×${Math.round(v) + 1}` : `÷${1 - Math.round(v)}`) };
  assert.equal(clockRatio(read('/3', ratio, 0)), 1 / 3);
  assert.equal(clockRatio(read('x6', ratio, -3)), 6);
  assert.equal(clockRatio(read('5', ratio, -3)), 1 / 5);
  const drive = { min: 1, max: 40, log: true, fmt: (v) => `+${Math.round(20 * Math.log10(v))} dB` };
  assert.equal(Math.round(20 * Math.log10(read('20', drive, 1))), 20);
  const pivot = { min: 36, max: 72, fmt: (v) => noteName(Math.round(v)) };
  assert.equal(Math.round(read('c#3', pivot, 48)), 49);
});
