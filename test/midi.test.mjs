import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../public/js/midi-codec.js';
import { clockHigh } from '../public/js/dsp.js';

test('messages are the bytes the lessons show', () => {
  assert.deepEqual(m.noteOn(1, 60, 100), [0x90, 60, 100]);
  assert.deepEqual(m.noteOff(16, 60), [0x8f, 60, 64]);
  assert.deepEqual(m.cc(2, 74, 127), [0xb1, 74, 127]);
  assert.deepEqual(m.pitchBend(1, 8192), [0xe0, 0, 64]);
  assert.deepEqual(m.pitchBend(1, 16383), [0xe0, 127, 127]);
  assert.deepEqual(m.nrpn(1, 300, 9000), [[0xb0, 99, 2], [0xb0, 98, 44], [0xb0, 6, 70], [0xb0, 38, 40]]);
  assert.equal(m.describe(m.noteOn(1, 60, 100)).text, 'C4, velocity 100');
  assert.equal(m.describe([0x90, 60, 0]).type, 'noteoff');
  assert.equal(m.describe(m.pitchBend(3, 0)).text, '-8192');
  assert.equal(m.describe(m.IDENTITY).bytes.length, m.IDENTITY.length);
});

test('pitch bend: 8192 steps down and 8191 up, or 64 and 63 with one byte', () => {
  assert.deepEqual([-1, 0, 1].map((v) => m.bendValue(v)), [0, 8192, 16383]);
  assert.deepEqual([-1, 0, 1].map((v) => m.bendValue(v, 7) >> 7), [0, 64, 127]);
  assert.equal(m.bendCents(0, 2), -200);
  assert.equal(m.bendStep(7, 24), 37.5);
});

test('a note takes about a millisecond, and running status saves a third', () => {
  const chord = Array.from({ length: 10 }, (_, i) => m.noteOn(1, 60 + i, 100));
  assert.ok(Math.abs(m.onWire([chord[0]])[0].end - 0.96) < 1e-9);
  assert.ok(Math.abs(m.onWire(chord).at(-1).end - 9.6) < 1e-9);
  assert.ok(Math.abs(m.onWire(chord, { runningStatus: true }).at(-1).end - 6.72) < 1e-9);
});

test('a clock is high for the first half of each pulse', () => {
  assert.deepEqual([0, 0.3, 0.6, 1.1].map((b) => clockHigh(b)), [true, true, false, true]);
  assert.deepEqual([0, 0.1, 0.2, 0.3].map((b) => clockHigh(b, 4)), [true, true, false, true]);
});

test('every message a controller can send has a description', () => {
  for (let status = 0x80; status < 0x100; status++) {
    const { name, bytes } = m.describe([status, 60, 100]);
    assert.ok(name && bytes.every(Boolean), status.toString(16));
  }
});
