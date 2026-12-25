// What is inside each module: the Web Audio nodes behind its jacks and knobs. The engine builds one of these for
// every module on the bench, so there can be several of the same kind.
//
// Each entry is a function (k, m). k: shared tools, see createTools. m: the module itself, with
//   m.p(name)        what one of its knobs is set to
//   m.level(name)    the present value at one of its inputs
//   m.control(name)  the same, but only for slow signals. A sound averages out to zero
// It returns the parts it has:
//   io               a node for each jack. Inputs are nodes too, so every cable is node -> node
//   set(name, value, immediate)   a knob was turned
//   level(name)      the present value of an output, 0..1 (or volts for pitch). A sound reports its loudness
//   pulses           the outputs that go up and down by themselves, and high(name, t): is it up at that time?
//   rewind()         the sound is started again. retrigger(): a key was pressed

import { envStages, envOn, envOff, timeConstant, clockHigh, filterPlan, noteToVolts, trackShape, lfoTable, lfoAt } from './dsp.js';
import { EFFECTS } from './modules.js';
import { createKit, UNITS } from './fx-units.js';

const linToDb = (q) => 20 * Math.log10(q);
// Saw and square carry far more energy than sine and triangle at the same height.
const WAVE_LEVEL = { sine: 0.8, triangle: 0.8, sawtooth: 0.5, square: 0.4 };
const BEAT = 2048; // samples in the recording of one beat
const TRACK_VOLTS = 8; // the key tracker's curve covers this many volts either side of its pivot
const ECHO_MAX = 4; // seconds
const HANDOVER = 0.002; // seconds for a restarted oscillator to take over from the old one, so that it does not click

export function createTools(ctx, bus) {
  const k = {
    ctx,
    bus, // where a speaker sends its sound
    effects: createKit(ctx),
    gain(value = 1) {
      const g = ctx.createGain();
      g.gain.value = value;
      return g;
    },
    constant(value) {
      const c = ctx.createConstantSource();
      c.offset.value = value;
      c.start();
      return c;
    },
    glide(param, value, immediate = false) {
      if (immediate) param.value = value;
      else param.setTargetAtTime(value, ctx.currentTime, 0.012);
    },
    // A gentle low-pass that rounds off sudden jumps.
    smooth(hz) {
      const f = ctx.createBiquadFilter();
      f.frequency.value = hz;
      f.Q.value = linToDb(0.5);
      return f;
    },
    // Lets 0 to 1 volt through and stops at both ends.
    limit() {
      const limit = ctx.createWaveShaper();
      limit.curve = new Float32Array([0, 0, 1]); // -1..1 in, and flat beyond
      return limit;
    },
    // A gain that halves for every 1200 cents that arrive, and doubles for every -1200.
    halving(cents) {
      const RANGE = 9600; // cents either side
      const shaper = ctx.createWaveShaper();
      shaper.curve = new Float32Array(16385).map((_, i) => 2 ** (((1 - i / 8192) * RANGE) / 1200) - 1);
      const scale = k.gain(1); // 1 + (2^-octaves - 1): still 1 when nothing is patched in
      cents.connect(k.gain(1 / RANGE)).connect(shaper).connect(scale.gain);
      return scale;
    },
  };
  return k;
}

// The part of an oscillator that spins. A running one cannot be wound back to the start of its cycle, so to
// restart, a new one takes its place. pulse: a node that says how late to run the copy that makes a pulse wave.
function spinner(k, m, cents, out, pulse) {
  let live = null;
  function shape() {
    const v = m.p('wave');
    live.osc.type = pulse && v === 'square' ? 'sawtooth' : v;
    if (pulse) live.copy.gain.value = v === 'square' ? -1 : 0; // 0 for every other shape
  }
  function begin() {
    const t = k.ctx.currentTime;
    if (live?.t === t) return; // several keys at once: it has only just begun
    const old = live;
    live = { t, osc: k.ctx.createOscillator(), fade: k.gain(1) };
    const { osc, fade } = live;
    osc.frequency.value = m.p('tune');
    cents.connect(osc.detune);
    osc.connect(fade).connect(out);
    if (pulse) {
      const late = (live.late = k.ctx.createDelay(1));
      late.delayTime.value = 0;
      pulse.connect(late.delayTime);
      osc.connect(late).connect((live.copy = k.gain(0))).connect(fade);
    }
    shape();
    osc.start(t);
    if (!old) return;
    fade.gain.setValueAtTime(0, t);
    fade.gain.linearRampToValueAtTime(1, t + HANDOVER);
    old.fade.gain.cancelScheduledValues(t);
    old.fade.gain.setValueAtTime(1, t);
    old.fade.gain.linearRampToValueAtTime(0, t + HANDOVER);
    old.osc.stop(t + HANDOVER * 2);
    old.osc.onended = () => {
      cents.disconnect(old.osc.detune);
      if (pulse) pulse.disconnect(old.late.delayTime);
      old.fade.disconnect();
    };
  }
  begin();
  return {
    set(name, v, immediate) {
      if (name === 'wave') {
        shape();
        k.glide(out.gain, WAVE_LEVEL[v], immediate);
      } else if (name === 'tune') k.glide(live.osc.frequency, v, immediate);
    },
    retrigger: () => m.p('restart') === 'on' && begin(),
  };
}

const amplifier = (k, m) => {
  const io = { in: k.gain(0), cv: k.gain(), out: k.gain(0) }; // the gain of `in` is moved only by the CV input
  io.cv.connect(k.limit()).connect(io.in.gain);
  io.in.connect(io.out);
  return {
    io,
    set: (_, v, immediate) => k.glide(io.out.gain, v, immediate),
    level: () => Math.max(0, Math.min(1, m.level('cv'))) * m.level('in'),
  };
};

const envelope = (k, m) => {
  const out = k.constant(0);
  const { offset } = out;
  const stages = () => envStages(Object.fromEntries(['shape', 'delay', 'a', 'h', 'd', 's', 'r'].map((n) => [n, m.p(n)])));
  // The same description drives both the audio schedule and the moving dot on screen.
  // open: not releasing. gate: is its key still down? A one-shot shape stays open without one.
  const e = { open: false, gate: false, t0: -Infinity, from: 0, stages: stages() };
  const now = () => k.ctx.currentTime;
  const level = (t = now()) => (e.open ? envOn : envOff)(stages(), e.from, Math.max(0, t - e.t0));

  function gate(open, t = now(), from = level(t)) {
    const st = stages();
    e.gate = open;
    if (!open && (!e.open || st.oneShot)) return;
    offset.cancelScheduledValues(t);
    offset.setValueAtTime(from, t);
    if (open) {
      const start = t + st.delay;
      const peak = start + st.attack;
      offset.setValueAtTime(from, start);
      offset.linearRampToValueAtTime(1, peak);
      offset.setTargetAtTime(st.sustain, peak + st.hold, timeConstant(st.decay));
    } else {
      offset.setTargetAtTime(0, t, timeConstant(st.release));
    }
    Object.assign(e, { open, t0: t, from, stages: st });
  }
  return {
    io: { gate: k.gain(), out }, // the gate is a socket only: see Engine.#pulse
    state: e, stages, gate, level: () => level(),
    // Let knob moves be heard on a note that is already sounding.
    set(_, v, immediate) {
      if (immediate) return;
      const st = stages();
      const t = now();
      const was = e.stages;
      e.stages = st;
      // It was a one-shot, and its key is long gone. The new shape would hold its sustain level for ever.
      if (e.open && !e.gate && !st.oneShot) return void gate(false, t, envOn(was, e.from, Math.max(0, t - e.t0)));
      if (!e.open || t - e.t0 < st.delay + st.attack + st.hold) return;
      offset.cancelScheduledValues(t);
      offset.setTargetAtTime(st.sustain, t, 0.03);
    },
  };
};

export const SOUNDS = {
  keys: (k) => ({ io: { pitch: k.constant(0), gate: k.constant(0), mod: k.constant(0) } }), // the engine moves these

  // Web Audio has no pulse width control, but a pulse wave is a saw minus a late copy of itself,
  // and the pulse is as wide as the copy is late: delay = width × one period. The period is
  // worked out in the audio thread so the width holds steady while the pitch is modulated.
  // Width and the PWM input add up. Past 0% or 100% there is no pulse, as on a real oscillator.
  vco(k, m) {
    const io = { voct: k.gain(1200), fm: k.gain(1200), pwm: k.gain(), out: k.gain() }; // volts -> cents: 1 V = 1 octave
    const cents = k.gain();
    io.voct.connect(cents);
    io.fm.connect(cents);
    const period = k.constant(1 / 130);
    const width = k.constant(0.5);
    const limit = k.limit();
    width.connect(limit);
    io.pwm.connect(limit);
    const pulse = k.gain(0);
    limit.connect(pulse.gain);
    period.connect(k.halving(cents)).connect(pulse);
    const wave = spinner(k, m, cents, io.out, pulse);
    return {
      io,
      set(name, v, immediate) {
        if (name === 'width') return k.glide(width.offset, v, immediate);
        if (name === 'tune') k.glide(period.offset, 1 / v, immediate);
        wave.set(name, v, immediate);
      },
      retrigger: wave.retrigger,
      level: () => 1,
      hz: () => m.p('tune') * 2 ** (m.control('voct') + m.control('fm')),
    };
  },
  vco2(k, m) {
    const io = { voct: k.gain(1200), out: k.gain() };
    return { io, ...spinner(k, m, io.voct, io.out), level: () => 1 };
  },

  // Multiplying is what a gain node does: whatever arrives at its gain scales what goes through.
  ring(k, m) {
    const io = { a: k.gain(0), b: k.gain(), out: k.gain() };
    io.b.connect(io.a.gain);
    io.a.connect(io.out);
    return { io, level: () => m.level('a') * m.level('b') };
  },

  mult(k, m) {
    const io = { in: k.gain(), a: k.gain(), b: k.gain(), c: k.gain() };
    for (const n of ['a', 'b', 'c']) io.in.connect(io[n]);
    return { io, level: () => m.level('in') };
  },

  vcf(k, m) {
    const io = { in: k.gain(), env: k.gain(0), lfo: k.gain(0), key: k.gain(0), out: k.gain() }; // volts -> cents, scaled by their knobs
    const cutoff = k.gain();
    for (const n of ['key', 'env', 'lfo']) io[n].connect(cutoff);
    let nodes = [];
    let resonant = [];
    const plan = () => filterPlan(m.p('mode'), m.p('slope'), m.p('res'));

    function biquad(type, q) {
      const f = k.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = m.p('cutoff');
      f.Q.value = type === 'bandpass' ? q : linToDb(q); // Web Audio wants dB for low/high pass
      cutoff.connect(f.detune);
      nodes.push(f);
      return f;
    }
    function build() {
      io.in.disconnect();
      cutoff.disconnect();
      for (const n of nodes) n.disconnect();
      nodes = [];
      resonant = [];
      const { mode, stages, gain } = plan();
      let tail = io.in;
      for (const stage of stages) {
        if (stage.order === 2) {
          const f = biquad(mode, stage.q);
          tail.connect(f);
          resonant.push(f);
          tail = f;
        } else {
          // There is no one-pole node, but a one-pole filter equals a two-pole filter with
          // Q = 0.5 plus half of a band-pass with Q = 0.5: w/(s+w) = (w² + sw)/(s+w)².
          const sum = k.gain();
          const half = k.gain(0.5);
          tail.connect(biquad(mode, 0.5)).connect(sum);
          tail.connect(biquad('bandpass', 0.5)).connect(half).connect(sum);
          tail = sum;
        }
      }
      tail.connect(io.out);
      io.out.gain.value = gain;
    }
    function tune(immediate) {
      const { stages, gain } = plan();
      const qs = stages.filter((s) => s.order === 2).map((s) => s.q);
      resonant.forEach((f, i) => k.glide(f.Q, f.type === 'bandpass' ? qs[i] : linToDb(qs[i]), immediate));
      k.glide(io.out.gain, gain, immediate);
    }
    // Where the cutoff sits for this key while nothing else pushes it.
    const rest = () => m.p('cutoff') * 2 ** (m.p('track') * m.control('key'));
    return {
      io, plan, rest,
      set(name, v, immediate) {
        if (name === 'mode' || name === 'slope') build();
        else if (name === 'cutoff') for (const n of nodes) k.glide(n.frequency, v, immediate);
        else if (name === 'res') tune(immediate);
        else k.glide(io[{ amt: 'env', lfoamt: 'lfo', track: 'key' }[name]].gain, v * 1200, immediate);
      },
      level: () => m.level('in'),
      hz: () => rest() * 2 ** (m.p('amt') * m.control('env') + m.p('lfoamt') * m.control('lfo')),
      // Where a full envelope pushes it, or null when no envelope amount is in play.
      peak: () => (m.plugged('env') && m.p('amt') ? rest() * 2 ** m.p('amt') : null),
    };
  },

  vca: amplifier,
  vca2: amplifier,
  env: envelope,
  fenv: envelope,

  // A gain that may be negative, then a steady voltage on top. Twice.
  atv(k, m) {
    const io = {};
    const knobs = {};
    for (const n of [1, 2]) {
      io[`out${n}`] = k.gain();
      (io[`in${n}`] = k.gain()).connect((knobs[`amt${n}`] = k.gain(0))).connect(io[`out${n}`]);
      (knobs[`offset${n}`] = k.constant(0)).connect(io[`out${n}`]);
    }
    return {
      io,
      set: (name, v, immediate) => k.glide(knobs[name].gain ?? knobs[name].offset, v, immediate),
      level: (name) => m.p(`amt${name.at(-1)}`) * m.level(`in${name.at(-1)}`) + m.p(`offset${name.at(-1)}`),
    };
  },

  // Measure from the pivot, bend to shape, then scale.
  track(k, m) {
    const io = { in: k.gain(), out: k.gain(0) };
    const pivot = k.constant(0);
    const curve = k.ctx.createWaveShaper();
    const toCurve = k.gain(1 / TRACK_VOLTS);
    io.in.connect(toCurve);
    pivot.connect(toCurve);
    toCurve.connect(curve).connect(io.out);
    // What it gives for a voltage at its input.
    const volts = (v) => m.p('amount') * trackShape(m.p('shape'), v - noteToVolts(Math.round(m.p('pivot'))));
    return {
      io, volts,
      set(name, v, immediate) {
        if (name === 'amount') k.glide(io.out.gain, v, immediate);
        else if (name === 'pivot') k.glide(pivot.offset, -noteToVolts(Math.round(v)), immediate);
        else curve.curve = new Float32Array(4097).map((_, i) => trackShape(v, (i / 2048 - 1) * TRACK_VOLTS));
      },
      level: () => volts(m.control('in')),
    };
  },

  // Its Time input is smoothed a little, so a new note slides the time and does not click.
  echo(k, m) {
    const io = { in: k.gain(), cv: k.smooth(12), out: k.gain() };
    const line = k.ctx.createDelay(ECHO_MAX);
    line.delayTime.value = 0;
    const time = k.constant(0.3);
    const fb = k.gain(0);
    const mix = k.gain(0);
    time.connect(k.halving(io.cv.connect(k.gain(-1200)))).connect(line.delayTime);
    io.in.connect(io.out);
    io.in.connect(line).connect(mix).connect(io.out);
    line.connect(fb).connect(line);
    const knobs = { time: time.offset, fb: fb.gain, mix: mix.gain };
    return {
      io,
      set: (name, v, immediate) => k.glide(knobs[name], v, immediate),
      level: () => m.level('in'),
      seconds: () => Math.min(ECHO_MAX, m.p('time') * 2 ** m.control('cv')),
    };
  },

  sum(k, m) {
    const io = { out: k.gain() };
    const levels = [1, 2, 3].map((n) => (io[`in${n}`] = k.gain()).connect(k.gain(0)));
    for (const level of levels) level.connect(io.out);
    return {
      io,
      set: (name, v, immediate) => k.glide(levels[name.at(-1) - 1].gain, v, immediate),
      level: () => Math.min(1, [1, 2, 3].reduce((sum, n) => sum + m.p(`level${n}`) * m.level(`in${n}`), 0)),
    };
  },

  // A looping recording of its own shape. The small low-pass rounds off sudden jumps by about
  // a millisecond, so square waves do not click.
  lfo(k, m) {
    const out = k.smooth(400);
    let run = { t0: 0, from: 0, rate: 1 };
    // Position in cycles since the table began. For the random shape one cycle is one step.
    const phase = (t = k.ctx.currentTime) => run.from + (t - run.t0) * run.rate;
    // (Re)start at a position in its cycle.
    function start(from) {
      const table = lfoTable(m.p('shape'), { width: m.p('width'), slew: m.p('slew') * m.p('rate') });
      const { data, perCycle } = table;
      const { sampleRate, currentTime: t } = k.ctx;
      const buffer = k.ctx.createBuffer(1, data.length, sampleRate);
      buffer.copyToChannel(data, 0);
      const source = k.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = (m.p('rate') * perCycle) / sampleRate;
      source.connect(out);
      source.start(t, ((from * perCycle) % data.length) / sampleRate);
      run.source?.stop(t);
      run = { source, table, t0: t, from, rate: m.p('rate') };
    }
    const value = (t) => lfoAt(run.table, phase(t));
    return {
      io: { out }, phase,
      get table() { return run.table; },
      set: (name) => ['rate', 'shape', 'width', 'slew'].includes(name) && start(phase()),
      level: () => value(), // -1..1
      pulses: ['out'],
      high: (_, t) => value(t) > 0,
      retrigger() {
        if (m.p('retrig') !== 'on') return;
        // A random LFO has no fixed cycle to return to, so each key simply starts a fresh step.
        const step = m.p('shape') === 'random' ? Math.floor(Math.random() * 200) : 0;
        start(step + m.p('phase') / 360);
      },
    };
  },

  // One buffer, one beat long, with a channel for each output.
  clock(k, m) {
    const outs = ['x1', 'x2', 'x4'];
    const io = Object.fromEntries(outs.map((n) => [n, k.gain()]));
    const split = k.ctx.createChannelSplitter(3);
    const beat = k.ctx.createBuffer(3, BEAT, k.ctx.sampleRate);
    outs.forEach((n, i) => {
      split.connect(io[n], i);
      beat.copyToChannel(new Float32Array(BEAT).map((_, s) => +clockHigh(s / BEAT, 2 ** i)), i);
    });
    let run = { t0: 0, from: 0, rate: 2 };
    const phase = (t = k.ctx.currentTime) => run.from + (t - run.t0) * run.rate; // in beats
    function start(from) {
      const rate = m.p('tempo') / 60;
      const { sampleRate, currentTime: t } = k.ctx;
      const source = k.ctx.createBufferSource();
      source.buffer = beat;
      source.loop = true;
      source.playbackRate.value = (rate * BEAT) / sampleRate;
      source.connect(split);
      source.start(t, ((from % 1) * BEAT) / sampleRate);
      run.source?.stop(t);
      run = { source, t0: t, from, rate };
    }
    const high = (name, t) => clockHigh(phase(t), 2 ** outs.indexOf(name));
    return {
      io, phase, high, pulses: outs,
      set: () => start(phase()),
      rewind: () => start(0),
      level: (name) => (m.running() ? +high(name, k.ctx.currentTime) : 0),
    };
  },

  seq(k, m) {
    const io = { clock: k.gain(), pitch: k.constant(0), gate: k.constant(0) }; // the clock is a socket only, like the gate of an envelope
    let step = -1;
    let past = [];
    const volts = (n) => Math.round(m.p(`s${n + 1}`)) / 12;
    // The step being heard now, or -1 before the first.
    const at = () => past.findLast((s) => s.t <= k.ctx.currentTime)?.step ?? -1;
    return {
      io, step: at,
      // Its clock went up or down at time t. Returns the step it moved to.
      clocked(high, t) {
        if (high) {
          step = (step + 1) % 8;
          past = [...past.slice(-8), { t, step }];
          io.pitch.offset.setValueAtTime(volts(step), t);
        }
        io.gate.offset.setTargetAtTime(+high, t, 0.001);
        return step;
      },
      // Without a clock no pulse will come to end the step it was on.
      close() {
        io.gate.offset.cancelScheduledValues(k.ctx.currentTime);
        io.gate.offset.setTargetAtTime(0, k.ctx.currentTime, 0.001);
      },
      rewind() {
        step = -1;
        past = [];
      },
      level: (name) => (at() < 0 ? 0 : name === 'pitch' ? volts(at()) : +(m.level('clock') > 0)),
    };
  },

  out(k) {
    const io = { in: k.gain() };
    io.in.connect(k.bus);
    return { io };
  },

  // Reverbs are only worked out once something uses them: wake().
  ...Object.fromEntries(EFFECTS.map((id) => [id, (k, m) => {
    const unit = UNITS[id].build(k.effects);
    return { io: { in: unit.in, out: unit.out }, set: (name, v) => unit.set(name, v), wake: unit.wake, level: () => m.level('in') };
  }])),
};
