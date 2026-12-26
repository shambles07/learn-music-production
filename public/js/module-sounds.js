// What is inside each module: the Web Audio nodes behind its jacks and knobs. The engine builds one of these for
// every module on the bench, so there can be several of the same kind.
//
// Each entry is a function (k, m). k: shared tools, see createTools. m: the module itself, with
//   m.p(name, t)        what one of its knobs stands at, with any voltage at its own input added
//   m.level(name, t)    the value at one of its inputs
//   m.control(name, t)  the same, but only for slow signals. A sound averages out to zero
//   m.plugged(name)     is there a cable in that input?
// t: a moment that may lie just ahead. Without one it is now.
// It returns the parts it has:
//   io               a node for each jack. Inputs are nodes too, so every cable is node -> node
//   set(name, value, immediate)   a knob was turned
//   level(name, t)   the value of an output, 0..1 (or volts for pitch). A sound reports its loudness
//   pulses           the outputs that go up and down by themselves, and high(name, t): is it up at that time?
//   follow(t)        plan what its knobs ask for at time t. For parts whose timing must be exact. It is asked for every
//                    block of 128 samples in turn, a little ahead, so what it knows and what is heard stay together
//   clocked(high, t, name)   one of its pulse inputs goes up or down at time t
//   rewind()         the sound is started again. retrigger(): a key was pressed

import { envStages, envOn, envOff, timeConstant, clockHigh, clockRatio, createRun, filterPlan, noteToVolts, trackShape, lfoShape, lfoTable, lfoAt, slewHz } from './dsp.js';
import { EFFECTS } from './modules.js';
import { createKit, UNITS } from './fx-units.js';

const linToDb = (q) => 20 * Math.log10(q);
// Saw and square carry far more energy than sine and triangle at the same height.
const WAVE_LEVEL = { sine: 0.8, triangle: 0.8, sawtooth: 0.5, square: 0.4 };
const LAP = 1024; // samples in the recordings that go round
const [FINE, REACH] = [2048, 2]; // the drawing of an LFO shape: points in each cycle, and how many laps it covers either side
const TRACK_VOLTS = 8; // the key tracker's curve covers this many volts either side of its pivot
const ECHO_MAX = 4; // seconds
const HANDOVER = 0.002; // seconds for a restarted oscillator to take over from the old one, so that it does not click

export function createTools(ctx, bus) {
  const recording = (...channels) => {
    const buffer = ctx.createBuffer(channels.length, LAP, ctx.sampleRate);
    channels.forEach((value, c) => buffer.copyToChannel(new Float32Array(LAP).map((_, i) => value(i / LAP)), c));
    return buffer;
  };
  const between = (lo, hi, v) => Math.max(lo, Math.min(hi, v));
  const k = {
    PULSE: recording((p) => +clockHigh(p)),
    // Where it is in its lap, twice. A recording smears the jump from the end back to the start, so the second
    // jumps halfway round instead, and the last two say how much of each to use.
    PLACE: recording((p) => p, (p) => (p < 0.5 ? p : p - 1), (p) => between(0, 1, 5 * Math.min(p, 1 - p) - 0.5), (p) => 1 - between(0, 1, 5 * Math.min(p, 1 - p) - 0.5)),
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
    // Moves a setting in exact steps: at time t it becomes v.
    stepper(param) {
      let last = param.value;
      return (v, t) => {
        if (v === last) return;
        param.setValueAtTime((last = v), Math.max(0, t - 0.5 / ctx.sampleRate)); // half a sample early, so rounding cannot make it late
      };
    },
    // A recording that goes round and round, and always knows where it is. phase(t) and rate(t) count its cycles.
    // laps: how many cycles the recording lasts. A source that plays cannot be moved, so for a jump another takes over.
    wheel(buffer) {
      const run = createRun();
      const speed = k.constant(0); // cycles per second, for every source
      const scale = k.gain(LAP / ctx.sampleRate);
      const out = k.gain();
      const setSpeed = k.stepper(speed.offset);
      speed.connect(scale);
      out.connect(k.effects.silent); // a browser stops whatever is not plugged in anywhere, and this has to keep turning
      let laps = 1;
      let playing = []; // the one that plays now, then those that will take over from it
      function play(t, phase) {
        const source = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate: 0 });
        scale.connect(source.playbackRate);
        source.connect(out);
        source.onended = () => { source.disconnect(); scale.disconnect(source.playbackRate); };
        source.start(t, ((((phase / laps) % 1) + 1) % 1) * buffer.duration);
        // Browsers listen to stop() only once. One that was already told to stop later has to be unplugged instead.
        const later = playing.filter((p) => p.t > t);
        for (const p of playing) if (p.t <= t) p === playing.at(-1) ? p.source.stop(t) : p.source.disconnect();
        if (later.length) source.stop(later[0].t);
        playing = [{ t, phase, source }, ...later];
      }
      play(ctx.currentTime, 0);
      return {
        out, phase: run.phase, rate: run.rate,
        get laps() { return laps; },
        turn(t, rate) { if (rate !== run.rate(Infinity)) setSpeed(rate, run.turn(t, rate)); },
        jump(t, phase) {
          run.jump(t, phase);
          play(t, phase);
        },
        setLaps(n) {
          if (n === laps) return;
          const { currentTime: t } = ctx;
          const later = playing.filter((p) => p.t > t);
          laps = n;
          scale.gain.value = LAP / n / ctx.sampleRate;
          play(t, run.phase(t));
          for (const p of later) play(p.t, p.phase);
        },
      };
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
    level: (_, t) => Math.max(0, Math.min(1, m.level('cv', t))) * m.level('in', t),
  };
};

const envelope = (k, m) => {
  const out = k.constant(0);
  const { offset } = out;
  const stages = (t) => envStages(Object.fromEntries(['shape', 'delay', 'a', 'h', 'd', 's', 'r'].map((n) => [n, m.p(n, t)])));
  // The same description drives both the audio schedule and the moving dot on screen.
  // open: not releasing. gate: is its key still down? A one-shot shape stays open without one.
  const e = { open: false, gate: false, t0: -Infinity, from: 0, stages: stages() };
  const now = () => k.ctx.currentTime;
  const level = (t = now()) => (e.open ? envOn : envOff)(e.stages, e.from, Math.max(0, t - e.t0));

  function gate(open, t = now(), from = level(t)) {
    const st = stages(t);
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
    state: e, stages, gate, level: (_, t) => level(t),
    // A new sustain level or shape is heard on a note that is already sounding. The times count from the next one.
    set(name, v, immediate) {
      if (immediate || (name !== 's' && name !== 'shape')) return;
      const st = stages();
      const t = now();
      // It was a one-shot, and its key is long gone. The new shape would hold its sustain level for ever.
      if (e.open && !e.gate && !st.oneShot) return void gate(false, t);
      e.stages = st;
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
    return { io, level: (_, t) => m.level('a', t) * m.level('b', t) };
  },

  mult(k, m) {
    const io = { in: k.gain(), a: k.gain(), b: k.gain(), c: k.gain() };
    for (const n of ['a', 'b', 'c']) io.in.connect(io[n]);
    return { io, level: (_, t) => m.level('in', t) };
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
      level: (name, t) => m.p(`amt${name.at(-1)}`, t) * m.level(`in${name.at(-1)}`, t) + m.p(`offset${name.at(-1)}`, t),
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
    const volts = (v, t) => m.p('amount', t) * trackShape(m.p('shape'), v - noteToVolts(Math.round(m.p('pivot', t))));
    return {
      io, volts,
      set(name, v, immediate) {
        if (name === 'amount') k.glide(io.out.gain, v, immediate);
        else if (name === 'pivot') k.glide(pivot.offset, -noteToVolts(Math.round(v)), immediate);
        else curve.curve = new Float32Array(4097).map((_, i) => trackShape(v, (i / 2048 - 1) * TRACK_VOLTS));
      },
      level: (_, t) => volts(m.control('in', t), t),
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

  // A wheel says where it is in its cycle, and a drawing of the shape turns that into a voltage. So the wave can slide,
  // change its speed or start again at any moment. A pulse has no drawing: a ramp is compared with the width.
  lfo(k, m) {
    const wheel = k.wheel(k.PLACE);
    const parts = k.ctx.createChannelSplitter(4);
    const shift = k.constant(0);
    const setShift = k.stepper(shift.offset);
    const [plain, pulse] = [k.gain(), k.gain(-1000)]; // the comparing makes an edge a thousandth of a cycle wide
    const width = k.constant(0);
    const setWidth = k.stepper(width.offset);
    const straight = k.ctx.createWaveShaper();
    straight.curve = new Float32Array([-1, 1]); // cuts off whatever is above or below
    const out = k.smooth(400); // rounds off jumps, so that they do not click
    const drawings = [0, 1].map((i) => {
      const place = k.gain(1 / REACH);
      const drawing = k.ctx.createWaveShaper();
      const share = k.gain(0);
      parts.connect(place, i);
      shift.connect(place);
      parts.connect(share.gain, i + 2);
      place.connect(drawing).connect(share);
      share.connect(plain);
      share.connect(pulse);
      return drawing;
    });
    wheel.out.connect(parts);
    width.connect(straight);
    pulse.connect(straight);

    const cycle = (cycles) => cycles - Math.floor(cycles);
    const turned = (t) => m.p('phase', t) / 360;
    // The shape as a table: for the random one always, for the others only when they are smoothed. The sound is
    // planned ahead of the picture, so keep a few.
    const tables = new Map();
    function tableAt(t) {
      const shape = m.p('shape');
      const [width, slew] = [shape === 'square' ? +m.p('width', t).toFixed(2) : 0.5, +(m.p('slew', t) * wheel.rate(t ?? Infinity)).toPrecision(2)];
      const key = [shape, width, slew].join();
      if (!tables.has(key)) tables.set(key, lfoTable(shape, { width, slew }));
      if (tables.size > 8) tables.delete(tables.keys().next().value);
      return tables.get(key);
    }
    const value = (t = k.ctx.currentTime) => {
      const [shape, at] = [m.p('shape'), wheel.phase(t) + turned(t)];
      return shape === 'random' || m.p('slew', t) ? lfoAt(tableAt(t), at) : lfoShape(shape, cycle(at), m.p('width', t));
    };
    let drawn = null;
    function draw() {
      const shape = m.p('shape');
      const random = shape === 'random' && tableAt();
      if (drawn === (random || shape)) return;
      drawn = random || shape;
      const laps = random ? random.data.length / random.perCycle : 1;
      const points = random ? random.data.length : FINE;
      const curve = new Float32Array(points * REACH * 2 + 1).map((_, i) => {
        const at = (i / points - REACH) * laps;
        return random ? lfoAt(random, at) : lfoShape(shape === 'square' ? 'sawup' : shape, cycle(at));
      });
      for (const d of drawings) d.curve = curve;
      wheel.setLaps(laps);
      shiftBy = 1 / laps;
      for (const node of [plain, straight]) node.disconnect();
      (shape === 'square' ? straight : plain).connect(out);
    }
    let shiftBy = 1; // a whole turn, in laps

    // Keeping time with a clock: beat: when its last pulse came. pace: cycles per second, once two pulses have told.
    // aim: where in its cycles the wave should be when the next one comes.
    let beat = -Infinity, pace = null, aim = null, counted = 1;
    const loose = () => { [beat, pace, aim] = [-Infinity, null, null]; };
    const start = () => (m.p('shape') === 'random' ? Math.floor(Math.random() * 200) : 0); // the random one has no fixed cycle to go back to

    let cut = 0;
    return {
      io: { clock: k.gain(), reset: k.gain(), out }, // these two are sockets only, like the gate of an envelope
      phase: (t = k.ctx.currentTime) => wheel.phase(t), turned,
      get table() { return tableAt(); },
      hz: () => wheel.rate(k.ctx.currentTime),
      synced: () => pace !== null,
      set: (name) => name === 'shape' && draw(),
      follow(t) {
        if (beat > 0 && !m.plugged('clock')) loose();
        wheel.turn(t, pace ?? m.p('rate', t));
        const rate = wheel.rate(Infinity);
        const random = m.p('shape') === 'random';
        if (random) draw();
        setShift(turned(t) * shiftBy, t);
        setWidth(1000 * (2 * m.p('width', t) - 1), t);
        // Fast waves need more room, and Slew leaves less. The random shape has its slew drawn in.
        const slew = random ? 0 : m.p('slew', t);
        const hz = Math.min(slew ? slewHz(slew) : Infinity, Math.max(400, rate * 20), k.ctx.sampleRate * 0.45);
        if (Math.abs(hz / cut - 1) > 0.01) out.frequency.setTargetAtTime((cut = hz), t, 0.005);
      },
      clocked(high, t, input) {
        if (!high) return;
        if (input === 'reset') {
          wheel.jump(t, start());
          aim = null;
          return;
        }
        const ratio = clockRatio(m.p('ratio', t));
        const gap = t - beat;
        beat = t;
        if (gap > 10) { // the first one, or the first in a long time
          aim = start();
          wheel.jump(t, aim);
          pace = null;
        } else {
          const whole = Math.min(1, ratio); // pulses fall on whole cycles, or on equal parts of one
          const here = wheel.phase(t);
          if (aim === null || ratio !== counted) aim = Math.round(here / whole) * whole;
          // A little off is made up for before the next pulse. More than that takes a jump.
          if (pace === null || Math.abs(here - aim) > whole / 4) wheel.jump(t, aim);
          pace = Math.min(1100, (aim + ratio - wheel.phase(t)) / gap);
        }
        counted = ratio;
        aim += ratio;
      },
      level: (_, t) => value(t), // -1..1
      pulses: ['out'],
      high: (_, t) => value(t) > 0,
      rewind: loose,
      retrigger: () => m.p('retrig') === 'on' && wheel.jump(k.ctx.currentTime, start()),
    };
  },

  // A wheel for each output. They all start together and never drift apart, because their speeds are exact multiples.
  clock(k, m) {
    const ratios = { x1: () => 1, x2: () => 2, x4: () => 4, a: (t) => clockRatio(m.p('ra', t)), b: (t) => clockRatio(m.p('rb', t)) };
    const wheels = Object.fromEntries(Object.keys(ratios).map((n) => [n, k.wheel(k.PULSE)]));
    const was = {};
    const high = (name, t) => clockHigh(wheels[name].phase(t));
    return {
      io: Object.fromEntries(Object.entries(wheels).map(([n, { out }]) => [n, out])),
      phase: (t = k.ctx.currentTime) => wheels.x1.phase(t), // in beats
      ratios, high, pulses: Object.keys(ratios),
      follow(t) {
        const beats = m.p('tempo', t) / 60; // per second
        for (const [n, wheel] of Object.entries(wheels)) {
          const ratio = ratios[n](t);
          wheel.turn(t, beats * ratio);
          if (ratio !== was[n]) wheel.jump(t, wheels.x1.phase(t) * ratio);
          was[n] = ratio;
        }
      },
      rewind() { for (const wheel of Object.values(wheels)) wheel.jump(k.ctx.currentTime, 0); },
      level: (name, t = k.ctx.currentTime) => (m.running() ? +high(name, t) : 0),
    };
  },

  seq(k, m) {
    const io = { clock: k.gain(), pitch: k.constant(0), gate: k.constant(0) }; // the clock is a socket only, like the gate of an envelope
    const setPitch = k.stepper(io.pitch.offset);
    let step = -1;
    let past = [];
    const volts = (n, t) => Math.round(m.p(`s${n + 1}`, t)) / 12;
    // The step being heard at that time, or -1 before the first.
    const at = (t = k.ctx.currentTime) => past.findLast((s) => s.t <= t)?.step ?? -1;
    return {
      io, step: at,
      follow: (t) => step >= 0 && setPitch(volts(step, t), t),
      // Its clock went up or down at time t. Returns the step it moved to.
      clocked(high, t) {
        if (high) {
          step = (step + 1) % 8;
          past = [...past.slice(-8), { t, step }];
          setPitch(volts(step, t), t);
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
      level: (name, t) => (at(t) < 0 ? 0 : name === 'pitch' ? volts(at(t), t) : +(m.level('clock', t) > 0)),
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
