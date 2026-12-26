// Every effect: its knobs, how its audio is wired, and what the screens should show about it.
// Native Web Audio nodes only (see README for why there is no AudioWorklet).
//
// A unit's build(kit) returns:
//   in, out        where sound enters and leaves
//   set(name, v)   apply one knob
//   taps           [{ label, node }] the extra signals worth drawing between "original" and "sum"
//   late()         how late the first copy is right now, in seconds (optional)
//   response(f)    how much of frequency f gets through right now (optional)

import {
  DRIVES, curveOf, makeup, quantise, tapsMagnitude, phaserMagnitude,
  hallImpulse, plateImpulse, springImpulse, roomImpulse, roomEchoes,
} from './fx-dsp.js';

const pct = (v) => `${Math.round(v * 100)}%`;
const ms = (v) => (v < 0.01 ? `${(v * 1000).toFixed(1)} ms` : v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
const hz = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${v < 10 ? v.toFixed(2) : Math.round(v)} Hz`);

const mix = (value = 0.5) => ({ label: 'Mix', min: 0, max: 1, value, fmt: pct, tip: 'The balance of dry (original) and wet (effect). 0% is only the original, 50% is equal parts, 100% is only the effect.' });
const rate = (value) => ({ label: 'Rate', min: 0.05, max: 8, log: true, value, fmt: hz, tip: 'How fast the LFO moves the delay.' });
const dryOf = (m) => Math.min(1, 2 * (1 - m));
const wetOf = (m) => Math.min(1, 2 * m);
const VERB_LEVEL = { room: 1.2, hall: 1.6, plate: 2.8, spring: 1.3 }; // set by measurement, so all four sound equally loud

/* ---------- building blocks ---------- */

export function createKit(ctx) {
  UNITS.crush.controls.divide.fmt = (v) => `${(ctx.sampleRate / Math.round(v) / 1000).toFixed(1)} kHz`; // depends on the sound card
  const silent = new GainNode(ctx, { gain: 0 });
  silent.connect(ctx.destination);
  const kit = {
    ctx,
    silent, // keeps whatever is connected to it running, unheard
    gain: (value = 1) => new GainNode(ctx, { gain: value }),
    delay: (max = 1) => new DelayNode(ctx, { maxDelayTime: max, delayTime: 0 }),
    glide: (param, value, smooth = 0.015) => param.setTargetAtTime(value, ctx.currentTime, smooth),

    // A sine LFO that also knows its own position, so the screens can follow it.
    // offsets: extra outputs that run ahead by this many cycles.
    sweep(offsets = [0]) {
      let at = 0, since = ctx.currentTime, speed = 1;
      const oscs = offsets.map((o) => {
        const a = 2 * Math.PI * o;
        const wave = ctx.createPeriodicWave(new Float32Array([0, Math.sin(a)]), new Float32Array([0, Math.cos(a)]), { disableNormalization: true });
        const osc = new OscillatorNode(ctx, { periodicWave: wave, frequency: speed });
        osc.connect(silent); // without a way out it would not start turning yet, and the pictures would run ahead of the sound
        osc.start();
        return osc;
      });
      const phase = () => at + (ctx.currentTime - since) * speed;
      return {
        outs: oscs,
        value: (i = 0) => Math.sin(2 * Math.PI * (phase() + offsets[i])),
        setRate(v) {
          at = phase();
          since = ctx.currentTime;
          speed = v;
          for (const o of oscs) o.frequency.setValueAtTime(v, ctx.currentTime);
        },
      };
    },

    // Dry and wet paths side by side. Wire the effect between `send` and `back`.
    split() {
      const u = { in: kit.gain(), out: kit.gain(), dry: kit.gain(), send: kit.gain(), back: kit.gain() };
      u.in.connect(u.dry).connect(u.out);
      u.in.connect(u.send);
      u.back.connect(u.out);
      u.mix = (m, level = 1) => {
        kit.glide(u.dry.gain, dryOf(m));
        kit.glide(u.back.gain, wetOf(m) * level);
      };
      return u;
    },

    // A reverb made from an impulse response. Changing it crossfades, so knobs do not click.
    room(make) {
      const input = kit.gain();
      const output = kit.gain();
      let live = null, timer = 0, ready = false;
      const build = () => {
        clearTimeout(timer);
        ready = true;
        const [l, r] = make(ctx.sampleRate);
        const buffer = ctx.createBuffer(2, l.length, ctx.sampleRate);
        buffer.copyToChannel(l, 0);
        buffer.copyToChannel(r, 1);
        const conv = new ConvolverNode(ctx, { buffer });
        const fade = kit.gain(0);
        input.connect(conv).connect(fade).connect(output);
        kit.glide(fade.gain, 1, 0.03);
        const old = live;
        live = { conv, fade };
        if (!old) return;
        kit.glide(old.fade.gain, 0, 0.03);
        setTimeout(() => { input.disconnect(old.conv); old.fade.disconnect(); }, 300);
      };
      return {
        input, output,
        // Reverbs take a moment to compute, so nothing is built until it is needed.
        wake: () => ready || build(),
        change: () => { if (!ready) return; clearTimeout(timer); timer = setTimeout(build, 90); },
      };
    },
  };
  return kit;
}

/* ---------- the effects ---------- */

// One copy, one delay. The seed of nearly everything else on the page.
const copier = (timeSpec, name) => ({
  name,
  tip: 'Copies the sound, makes the copy late, and adds the two together.',
  flow: { box: 'Delay', time: true },
  controls: {
    time: timeSpec,
    level: { label: 'Copy level', min: 0, max: 1, value: 1, fmt: pct, tip: 'How loud the copy is.' },
  },
  build(kit) {
    const input = kit.gain(), out = kit.gain(), late = kit.delay(1.1), copy = kit.gain();
    let time = 0, level = 1;
    input.connect(out);
    input.connect(late).connect(copy).connect(out);
    return {
      in: input, out, taps: [{ label: 'The copy', node: copy }],
      set(k, v) {
        if (k === 'time') kit.glide(late.delayTime, (time = v), 0.03);
        else kit.glide(copy.gain, (level = v));
      },
      late: () => time,
      response: (f) => tapsMagnitude([{ gain: 1, delay: 0 }, { gain: level, delay: time }], f),
    };
  },
});

const REPEATS = 10;

export const UNITS = {
  shift: copier({ label: 'Delay', min: 0, max: 0.01, value: 0, fmt: (v) => `${(v * 1000).toFixed(2)} ms`, tip: 'How late the copy is, in thousandths of a second.' }, 'Copy'),
  copy: copier({ label: 'Delay', min: 0.0003, max: 0.8, log: true, value: 0.3, fmt: ms, tip: 'How late the copy is. Sweep it slowly through the whole range.' }, 'Copy'),

  delay: {
    name: 'Delay',
    tip: 'Repeats the sound later. Feedback sends each repeat round again.',
    flow: { box: 'Delay', time: true, feedback: true },
    controls: {
      time: { label: 'Time', min: 0.03, max: 1, log: true, value: 0.375, fmt: ms, tip: 'The gap between repeats. Turning it while sound plays bends the pitch, like changing the speed of a tape.' },
      feedback: { label: 'Feedback', min: 0, max: 0.95, value: 0.45, fmt: pct, tip: 'How much of each repeat goes round again. More means more repeats.' },
      tone: { label: 'Tone', min: 400, max: 12000, log: true, value: 5000, fmt: hz, tip: 'A low-pass filter inside the loop. Each trip round gets a little darker, as on tape.' },
      mix: mix(0.4),
    },
    build(kit) {
      const u = kit.split();
      const late = kit.delay(1.1);
      const tone = new BiquadFilterNode(kit.ctx, { type: 'lowpass', Q: -3 });
      const loop = kit.gain(0);
      let time = 0;
      u.send.connect(late).connect(tone).connect(u.back);
      tone.connect(loop).connect(late);
      return {
        in: u.in, out: u.out, taps: [{ label: 'The repeats', node: u.back }],
        set(k, v) {
          if (k === 'time') kit.glide(late.delayTime, (time = v), 0.08);
          if (k === 'feedback') kit.glide(loop.gain, v);
          if (k === 'tone') kit.glide(tone.frequency, v);
          if (k === 'mix') u.mix(v);
        },
        late: () => time,
      };
    },
  },

  chorus: {
    name: 'Chorus',
    tip: 'Adds copies 15 to 30 milliseconds late, each drifting in and out of time.',
    flow: { box: 'Delay ~20 ms', lfo: true, copies: 3 },
    controls: {
      rate: rate(0.8),
      depth: { label: 'Depth', min: 0, max: 1, value: 0.5, fmt: pct, tip: 'How far the LFO moves each delay. More movement means more detuning.' },
      voices: { label: 'Copies', value: 3, options: [[1, '1', 'One copy. The classic guitar pedal.'], [2, '2', 'Two copies.'], [3, '3', 'Three copies. Thick, like an ensemble.']] },
      width: { label: 'Width', min: 0, max: 1, value: 0, fmt: pct, tip: 'Spreads the copies between the left and right speakers.' },
      mix: mix(0.5),
    },
    build(kit) {
      const u = kit.split();
      const lfo = kit.sweep([0, 1 / 3, 2 / 3]);
      const base = [0.015, 0.021, 0.028];
      const p = { depth: 0, voices: 3, mix: 0.5 };
      const voices = base.map((time, i) => {
        const late = kit.delay(0.05), move = kit.gain(0), level = kit.gain(0), lift = kit.gain(Math.SQRT2);
        const pan = new StereoPannerNode(kit.ctx);
        late.delayTime.value = time;
        lfo.outs[i].connect(move).connect(late.delayTime);
        u.send.connect(late).connect(level).connect(lift).connect(pan).connect(u.back);
        return { move, level, lift, pan };
      });
      const loud = () => 1 / Math.sqrt(p.voices);
      const lateness = (i) => base[i] + p.depth * 0.005 * lfo.value(i);
      return {
        in: u.in, out: u.out,
        taps: voices.map((v, i) => ({ label: `Copy ${i + 1}`, node: v.level, on: () => i < p.voices, late: () => lateness(i) })),
        set(k, v) {
          p[k] = v;
          if (k === 'rate') lfo.setRate(v);
          if (k === 'depth') for (const c of voices) kit.glide(c.move.gain, v * 0.005);
          if (k === 'voices') voices.forEach((c, i) => kit.glide(c.level.gain, i < v ? loud() : 0));
          if (k === 'width') voices.forEach((c, i) => {
            kit.glide(c.pan.pan, [-1, 1, 0][i] * v);
            // A centred pan control turns each side down by 3 dB. Undo that.
            kit.glide(c.lift.gain, i === 2 ? Math.SQRT2 : 1 + (1 - v) * (Math.SQRT2 - 1));
          });
          if (k === 'mix') u.mix(v, 1);
        },
        response: (f) => tapsMagnitude([{ gain: dryOf(p.mix), delay: 0 },
          ...base.slice(0, p.voices).map((_, i) => ({ gain: wetOf(p.mix) * loud(), delay: lateness(i) }))], f),
      };
    },
  },

  flanger: {
    name: 'Flanger',
    tip: 'One copy, under 10 milliseconds late, with the delay sweeping up and down.',
    flow: { box: 'Delay 0.5–10 ms', lfo: true, feedback: true },
    controls: {
      rate: rate(0.2),
      time: { label: 'Delay', min: 0.0005, max: 0.008, log: true, value: 0.0025, fmt: ms, tip: 'The centre of the sweep.' },
      depth: { label: 'Depth', min: 0, max: 1, value: 0.8, fmt: pct, tip: 'How far the LFO moves the delay around its centre.' },
      feedback: { label: 'Feedback', min: -0.8, max: 0.8, value: 0.5, fmt: pct, tip: 'Sends the copy round again, which sharpens the teeth of the comb. Negative feedback flips the wave each time, for a hollower sound.' },
      mix: mix(0.5),
    },
    build(kit) {
      const u = kit.split();
      const lfo = kit.sweep();
      const p = { time: 0.002, depth: 0, feedback: 0, mix: 0.5 };
      // Web Audio cannot run a feedback loop shorter than about 3 ms, so the loop is laid out
      // flat instead: ten delays in a row, each repeat quieter than the last by the same factor.
      const centre = new ConstantSourceNode(kit.ctx, { offset: p.time });
      centre.start();
      const move = kit.gain(0);
      lfo.outs[0].connect(move);
      let tail = u.send;
      const repeats = Array.from({ length: REPEATS }, () => {
        const late = kit.delay(0.02), level = kit.gain(0);
        centre.connect(late.delayTime);
        move.connect(late.delayTime);
        tail.connect(late).connect(level).connect(u.back);
        tail = late;
        return level;
      });
      const now = () => p.time * (1 + 0.85 * p.depth * lfo.value());
      // Negative feedback also flips the first copy. Otherwise the two would nearly cancel out
      // each other's effect and leave the sound unchanged.
      const levelOf = (i) => (p.feedback < 0 ? -1 : 1) * p.feedback ** i;
      const trim = () => 1 / (1 + 0.6 * Math.abs(p.feedback) / (1 - Math.abs(p.feedback)));
      return {
        in: u.in, out: u.out, taps: [{ label: 'The copy', node: u.back, late: now }],
        set(k, v) {
          p[k] = v;
          if (k === 'rate') lfo.setRate(v);
          if (k === 'time') kit.glide(centre.offset, v, 0.05);
          if (k === 'time' || k === 'depth') kit.glide(move.gain, p.time * 0.85 * p.depth, 0.05);
          if (k === 'feedback') {
            repeats.forEach((g, i) => kit.glide(g.gain, levelOf(i)));
            kit.glide(u.out.gain, trim());
          }
          if (k === 'mix') u.mix(v);
        },
        response: (f) => trim() * tapsMagnitude([{ gain: dryOf(p.mix), delay: 0 },
          ...repeats.map((_, i) => ({ gain: wetOf(p.mix) * levelOf(i), delay: now() * (i + 1) }))], f),
      };
    },
  },

  phaser: {
    name: 'Phaser',
    tip: 'Shifts the phase of a copy by a different amount at each frequency, then mixes it back in.',
    flow: { box: 'Phase shift', lfo: true },
    controls: {
      rate: { ...rate(0.35), tip: 'How fast the LFO sweeps the notches.' },
      centre: { label: 'Centre', min: 200, max: 2000, log: true, value: 700, fmt: hz, tip: 'The middle of the sweep.' },
      depth: { label: 'Depth', min: 0, max: 2.5, value: 1.5, fmt: (v) => `±${v.toFixed(1)} oct`, tip: 'How far the notches travel.' },
      stages: { label: 'Stages', value: 4, options: [[4, '4', 'Two notches. Warm and vowel-like.'], [8, '8', 'Four notches.'], [12, '12', 'Six notches. Watery and intense.']] },
      mix: mix(0.5),
    },
    build(kit) {
      const u = kit.split();
      const lfo = kit.sweep();
      const move = kit.gain(0);
      lfo.outs[0].connect(move);
      const p = { centre: 700, depth: 0, stages: 4, mix: 0.5 };
      // Each of these all-pass filters does the work of two classic stages.
      let tail = u.send;
      const taps = {};
      const passes = Array.from({ length: 6 }, (_, i) => {
        const f = new BiquadFilterNode(kit.ctx, { type: 'allpass', Q: 0.5, frequency: p.centre });
        move.connect(f.detune);
        tail = tail.connect(f);
        if (i % 2) tail.connect((taps[(i + 1) * 2] = kit.gain(0))).connect(u.back);
        return f;
      });
      return {
        in: u.in, out: u.out, taps: [{ label: 'Phase-shifted copy', node: u.back }],
        set(k, v) {
          p[k] = v;
          if (k === 'rate') lfo.setRate(v);
          if (k === 'centre') for (const f of passes) kit.glide(f.frequency, v);
          if (k === 'depth') kit.glide(move.gain, v * 1200);
          if (k === 'stages') for (const [n, g] of Object.entries(taps)) kit.glide(g.gain, +n === v ? 1 : 0);
          if (k === 'mix') u.mix(v);
        },
        response: (f) => phaserMagnitude(f, p.centre * 2 ** (p.depth * lfo.value()), p.stages, dryOf(p.mix), wetOf(p.mix)),
      };
    },
  },

  room: {
    name: 'Room',
    tip: 'Works out every echo between the walls of the room you see.',
    flow: { box: 'Thousands of delays', feedback: true },
    controls: {
      size: { label: 'Room size', min: 3, max: 30, log: true, value: 8, fmt: (v) => `${v.toFixed(v < 10 ? 1 : 0)} m`, tip: 'The length of the long wall.' },
      walls: { label: 'Walls', min: 0.2, max: 0.92, value: 0.75, fmt: (v) => (v < 0.4 ? 'curtains' : v < 0.65 ? 'wood' : v < 0.82 ? 'plaster' : 'tiles'), tip: 'How much sound bounces back. Curtains soak it up, tiles throw it back.' },
      mix: mix(0.5),
    },
    build(kit) {
      const u = kit.split();
      // Positions are fractions of the room, so they keep their place when it grows.
      const p = { size: 8, walls: 0.75, from: { x: 0.2, y: 0.5 }, to: { x: 0.75, y: 0.6 } };
      const plan = () => {
        const width = p.size, depth = p.size * 0.55;
        const spot = ({ x, y }) => ({ x: x * width, y: y * depth });
        return { width, depth, from: spot(p.from), to: spot(p.to), reflect: p.walls };
      };
      const SECONDS = 1.6;
      const verb = kit.room((sr) => {
        const r = plan();
        return roomImpulse(roomEchoes(r, SECONDS), r.to, SECONDS, sr);
      });
      u.send.connect(verb.input);
      verb.output.connect(u.back);
      return {
        in: u.in, out: u.out, taps: [{ label: 'The reflections', node: u.back }], wake: verb.wake, plan,
        set(k, v) {
          if (k === 'mix') return u.mix(v, VERB_LEVEL.room);
          p[k] = v;
          verb.change();
        },
        place(who, spot) {
          p[who] = spot;
          verb.change();
        },
      };
    },
  },

  plate: {
    name: 'Plate',
    tip: 'A hanging steel sheet, shaken at one point and listened to at two others.',
    flow: { box: 'Steel plate' },
    controls: {
      decay: { label: 'Decay', min: 0.4, max: 5, log: true, value: 2, fmt: (v) => `${v.toFixed(1)} s`, tip: 'How long the plate rings. A real one has a felt damper beside it that you wind closer.' },
      mix: mix(0.5),
    },
    build(kit) {
      const u = kit.split();
      let decay = 2;
      const verb = kit.room((sr) => plateImpulse(decay, sr));
      u.send.connect(verb.input);
      verb.output.connect(u.back);
      return {
        in: u.in, out: u.out, taps: [{ label: 'The plate', node: u.back }], wake: verb.wake, strikeAt: verb.input,
        set(k, v) {
          if (k === 'mix') return u.mix(v, VERB_LEVEL.plate);
          decay = v;
          verb.change();
        },
      };
    },
  },

  spring: {
    name: 'Spring',
    tip: 'A coiled spring in a box, shaken at one end and listened to at the other.',
    flow: { box: 'Coiled spring' },
    controls: {
      tension: { label: 'Tension', min: 0, max: 1, value: 0.5, fmt: pct, tip: 'A tighter spring carries the wave faster, so the bounces come closer together.' },
      decay: { label: 'Decay', min: 0.6, max: 4, log: true, value: 2.2, fmt: (v) => `${v.toFixed(1)} s`, tip: 'How long the spring keeps bouncing.' },
      mix: mix(0.5),
    },
    build(kit) {
      const u = kit.split();
      const p = { tension: 0.5, decay: 2.2 };
      const verb = kit.room((sr) => springImpulse(p.decay, 0.062 - 0.036 * p.tension, sr));
      const REST = 0.02;
      const wobble = kit.delay(0.06);
      wobble.delayTime.value = REST;
      u.send.connect(verb.input);
      verb.output.connect(wobble).connect(u.back);
      return {
        in: u.in, out: u.out, taps: [{ label: 'The spring', node: u.back }], wake: verb.wake, strikeAt: verb.input,
        set(k, v) {
          if (k === 'mix') return u.mix(v, VERB_LEVEL.spring);
          p[k] = v;
          verb.change();
        },
        // Moving the spring by hand bends the pitch of whatever is travelling through it.
        bend: (x) => kit.glide(wobble.delayTime, REST + Math.max(-1, Math.min(1, x)) * 0.015, 0.02),
      };
    },
  },

  drive: {
    name: 'Drive',
    tip: 'Turns the sound up until it no longer fits, and bends what sticks out.',
    flow: { box: 'Bend the wave', through: true },
    controls: {
      type: {
        label: 'Type', value: 'saturator', icons: true, options: [
          ['saturator', 'Saturator', 'Rounds the peaks gently and evenly, like tape or a transformer. Adds odd harmonics.'],
          ['tube', 'Tube', 'Bends one side more than the other, like a valve amp. Adds even harmonics too, which sound warm.'],
          ['overdrive', 'Overdrive', 'Clean when you play softly, gritty when you dig in. The sound of a pushed guitar amp.'],
          ['distortion', 'Distortion', 'Slices the peaks flat. Hard corners mean strong high harmonics.'],
          ['fuzz', 'Fuzz', 'So much gain that hardly anything but a lopsided square wave is left. Notes sputter as they fade.'],
          ['fold', 'Wavefolder', 'Peaks that hit the ceiling fold back down. Metallic, and a favourite in modular synths.'],
        ],
      },
      gain: { label: 'Drive', min: 1, max: 40, log: true, value: 3, fmt: (v) => `+${Math.round(20 * Math.log10(v))} dB`, tip: 'How hard the sound is pushed into the curve.' },
      tone: { label: 'Tone', min: 500, max: 16000, log: true, value: 12000, fmt: hz, tip: 'A low-pass filter after the drive, to tame the fizz.' },
    },
    build(kit) {
      const { ctx } = kit;
      const input = kit.gain(), out = kit.gain();
      const shaper = new WaveShaperNode(ctx, { oversample: '4x' });
      // The same oversampling with a straight line, so "before" and "after" line up on screen.
      const before = new WaveShaperNode(ctx, { oversample: '4x', curve: new Float32Array([-1, 0, 1]) });
      const block = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 12 }); // removes any constant offset
      const tone = new BiquadFilterNode(ctx, { type: 'lowpass', Q: -3 });
      input.connect(shaper).connect(block).connect(tone).connect(out);
      input.connect(before);
      const p = { type: 'saturator', gain: 1 };
      const shape = (x) => DRIVES[p.type](x, p.gain);
      return {
        in: input, out, taps: [], before, shape,
        set(k, v) {
          p[k] = v;
          if (k === 'tone') return kit.glide(tone.frequency, v);
          shaper.curve = curveOf(shape);
          kit.glide(out.gain, makeup(shape));
        },
      };
    },
  },

  // The front half of a Moog-style voice: oscillator mixer -> filter, with the drive in either place.
  heft: {
    name: 'Mixer and filter',
    tip: 'The oscillator mixer of a synth, pushed into its low-pass filter.',
    flow: { box: 'Drive → Filter', through: true },
    controls: {
      place: {
        label: 'Drive sits', value: 'before', options: [
          ['before', 'Before filter', 'The Matriarch way. The drive adds harmonics and the filter smooths them.'],
          ['after', 'After filter', 'Like a pedal after the synth. The new harmonics are left raw.'],
        ],
      },
      level: { label: 'Mixer level', min: 0, max: 1, value: 0.25, fmt: pct, tip: 'Oscillator volume. Past the middle it overdrives whatever comes next.' },
      cutoff: { label: 'Cutoff', min: 80, max: 6000, log: true, value: 420, fmt: hz, tip: 'The low-pass filter after (or before) the drive.' },
    },
    build(kit) {
      const { ctx } = kit;
      const input = kit.gain(), out = kit.gain();
      const line = new Float32Array([-1, 0, 1]);
      const first = new WaveShaperNode(ctx, { oversample: '2x' });
      const last = new WaveShaperNode(ctx, { oversample: '2x' });
      const filters = [0, 4].map((Q) => new BiquadFilterNode(ctx, { type: 'lowpass', Q }));
      input.connect(first).connect(filters[0]).connect(filters[1]).connect(last).connect(out);
      const p = { place: 'before', level: 0.25 };
      const shape = (x) => Math.tanh(x * 0.6 * 20 ** p.level);
      return {
        in: input, out, taps: [{ label: 'After the filter', node: filters[1], on: () => p.place === 'after' }, { label: 'After the drive', node: first, on: () => p.place === 'before' }], shape,
        set(k, v) {
          p[k] = v;
          if (k === 'cutoff') return filters.forEach((f) => kit.glide(f.frequency, v));
          const curve = curveOf(shape);
          first.curve = p.place === 'before' ? curve : line;
          last.curve = p.place === 'before' ? line : curve;
          kit.glide(out.gain, 1.3 * makeup(shape));
        },
      };
    },
  },

  crush: {
    name: 'Bitcrusher',
    tip: 'Stores the sound with too few numbers. No copy and no delay.',
    flow: { box: 'Round off', through: true },
    controls: {
      bits: { label: 'Bits', min: 1, max: 16, volt: 8, whole: true, value: 16, fmt: (v) => `${Math.round(v)} bit`, tip: 'How finely each measurement is stored. Each bit you remove halves the number of possible levels.' },
      divide: { label: 'Sample rate', min: 48, max: 1, log: true, whole: true, value: 1, tip: 'How often the wave is measured. Fewer measurements each second make wider steps.' },
      mix: mix(1),
    },
    build(kit) {
      const { ctx } = kit;
      const u = kit.split();
      // Sample and hold from a plain delay: if the delay grows by exactly one sample per
      // sample, the output stands still. Reset it every N samples and you have a staircase.
      const hold = kit.delay(0.01);
      const steps = new WaveShaperNode(ctx);
      u.send.connect(hold).connect(steps).connect(u.back);
      let ramp = null;
      return {
        in: u.in, out: u.out, taps: [],
        set(k, v) {
          if (k === 'mix') u.mix(v);
          if (k === 'bits') steps.curve = curveOf((x) => quantise(x, Math.round(v)), 65537);
          if (k === 'divide') {
            const n = Math.round(v);
            const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
            buffer.copyToChannel(new Float32Array(n).map((_, i) => i / ctx.sampleRate), 0);
            ramp?.stop();
            ramp?.disconnect();
            ramp = new AudioBufferSourceNode(ctx, { buffer, loop: true });
            ramp.connect(hold.delayTime);
            ramp.start();
          }
        },
      };
    },
  },

  stereo: {
    name: 'Stereo maker',
    tip: 'Takes one mono signal and gives the two speakers something different to say.',
    flow: { box: 'Make L and R differ', fork: true },
    controls: {
      how: {
        label: 'Method', value: 'mono', options: [
          ['mono', 'Mono', 'The same signal in both speakers. It seems to float in the middle.'],
          ['pan', 'Pan', 'Louder on one side. The position moves, but it is still a single point.'],
          ['haas', 'Short delay', 'One side a few milliseconds late. Your ears hear one wide sound.'],
          ['double', 'Chorus', 'A different drifting copy in each speaker.'],
          ['pingpong', 'Ping-pong', 'Echoes that bounce from left to right.'],
        ],
      },
      amount: { label: 'Amount', min: 0, max: 1, value: 0.7, fmt: pct, tip: 'How far the two sides differ.' },
      check: {
        label: 'Listen in', value: 'stereo', options: [
          ['stereo', 'Stereo', 'Two separate channels.'],
          ['mono', 'Mono check', 'Adds left and right together, like a phone speaker or a club system does.'],
        ],
      },
    },
    build(kit) {
      const { ctx } = kit;
      const input = kit.gain(), out = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' });
      const p = { how: 'mono', amount: 0.7 };
      const sides = () => {
        const join = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
        const left = kit.gain(), right = kit.gain();
        left.connect(join, 0, 0);
        right.connect(join, 0, 1);
        return { join, left, right };
      };
      const way = {};
      const add = (name, node) => node.connect((way[name] = kit.gain(name === 'mono' ? 1 : 0))).connect(out);

      add('mono', input);
      const pan = new StereoPannerNode(ctx);
      add('pan', input.connect(pan));

      const haas = sides(), haasLate = kit.delay(0.05);
      input.connect(haas.left);
      input.connect(haasLate).connect(haas.right);
      add('haas', haas.join);

      const twin = sides(), lfo = kit.sweep([0, 0.5]);
      const moves = [twin.left, twin.right].map((side, i) => {
        const late = kit.delay(0.05), move = kit.gain(0);
        late.delayTime.value = [0.013, 0.019][i];
        lfo.outs[i].connect(move).connect(late.delayTime);
        input.connect(side);
        input.connect(late).connect(side);
        side.gain.value = 0.7;
        return move;
      });
      lfo.setRate(0.6);
      add('double', twin.join);

      const pong = sides(), a = kit.delay(1), b = kit.delay(1), back = kit.gain(0), first = kit.gain(0);
      a.delayTime.value = b.delayTime.value = 0.25;
      input.connect(first).connect(a).connect(pong.left);
      a.connect(b).connect(pong.right);
      b.connect(back).connect(a);
      input.connect(pong.left);
      input.connect(pong.right);
      add('pingpong', pong.join);

      return {
        in: input, out, taps: [],
        set(k, v) {
          if (k === 'check') return void (out.channelCount = v === 'mono' ? 1 : 2);
          p[k] = v;
          if (k === 'how') for (const [name, g] of Object.entries(way)) kit.glide(g.gain, name === v ? 1 : 0);
          kit.glide(pan.pan, p.amount);
          kit.glide(haasLate.delayTime, p.amount * 0.025, 0.05);
          for (const m of moves) kit.glide(m.gain, p.amount * 0.005);
          kit.glide(first.gain, p.amount * 0.8);
          kit.glide(back.gain, p.amount * 0.65);
        },
      };
    },
  },

  // The all-rounder used on the pedalboard.
  verb: {
    name: 'Reverb',
    tip: 'Thousands of echoes, blurred into one tail.',
    flow: { box: 'Reverb' },
    controls: {
      type: { label: 'Type', value: 'hall', icons: true, options: [['hall', 'Hall', 'A large space. Swells in, then fades darkly.'], ['plate', 'Plate', 'Instant, bright and smooth.'], ['spring', 'Spring', 'Boingy and splashy.']] },
      decay: { label: 'Decay', min: 0.4, max: 6, log: true, still: true, value: 2.4, fmt: (v) => `${v.toFixed(1)} s`, tip: 'How long the tail takes to fade away.' },
      mix: mix(0.35),
    },
    build(kit) {
      const u = kit.split();
      const p = { type: 'hall', decay: 2.4, mix: 0.35 };
      const make = { hall: hallImpulse, plate: plateImpulse, spring: (decay, sr) => springImpulse(decay, 0.04, sr) };
      const verb = kit.room((sr) => make[p.type](p.decay, sr));
      u.send.connect(verb.input);
      verb.output.connect(u.back);
      return {
        in: u.in, out: u.out, taps: [{ label: 'The tail', node: u.back }], wake: verb.wake,
        set(k, v) {
          p[k] = v;
          u.mix(p.mix, VERB_LEVEL[p.type]);
          if (k !== 'mix') verb.change();
        },
      };
    },
  },
};
