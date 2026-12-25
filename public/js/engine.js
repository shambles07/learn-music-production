// The sound. Cables in the rack are real Web Audio connections between these modules.
//
// Only built-in nodes are used, never AudioWorklet: browsers disable AudioWorklet on plain
// http:// addresses, which is exactly how this app is reached across a home network.

import { MODULES, EFFECTS, jackSpec } from './modules.js';
import { envStages, envOn, envOff, timeConstant, clockHigh, filterPlan, noteToVolts, trackShape, sumHarmonics, lfoTable, lfoAt } from './dsp.js';
import { createMaster, openAudio } from './master.js';
import { createKit, UNITS } from './fx-units.js';

const linToDb = (q) => 20 * Math.log10(q);
// Saw and square carry far more energy than sine and triangle at the same height.
const WAVE_LEVEL = { sine: 0.8, triangle: 0.8, sawtooth: 0.5, square: 0.4 };


const CLOCKS = ['clock.x1', 'clock.x2', 'clock.x4'];
const PULSERS = [...CLOCKS, 'lfo.out']; // outputs that go up and down by themselves
const BEAT = 2048; // samples in the recording of one beat
const TRACK_VOLTS = 8; // the key tracker's curve covers this many volts either side of its pivot
const ECHO_MAX = 4; // seconds
export const BEND_SEMITONES = 2; // how far the pitch wheel reaches, each way

export class Engine extends EventTarget {
  constructor(ctx = openAudio()) {
    super();
    this.ctx = ctx;
    this.params = {};
    this.cables = new Map(); // input key -> output key (an input holds one cable)
    this.held = [];          // keys currently down, newest last
    this.keyVolts = 0;
    this.bent = 0;
    this.modded = 0;

    for (const [id, m] of Object.entries(MODULES))
      for (const [name, c] of Object.entries(m.controls)) this.params[`${id}.${name}`] = c.value;

    this.#buildMaster();
    this.#buildModules();
    this.#buildLab();
    for (const key of Object.keys(this.params)) this.#apply(key, true);
  }

  get now() { return this.ctx.currentTime; }
  get gateOpen() { return this.held.length > 0; }

  #gain(value = 1) {
    const g = this.ctx.createGain();
    g.gain.value = value;
    return g;
  }
  #constant(value) {
    const c = this.ctx.createConstantSource();
    c.offset.value = value;
    c.start();
    return c;
  }
  #glide(param, value, immediate = false) {
    if (immediate) param.value = value;
    else param.setTargetAtTime(value, this.now, 0.012);
  }
  #changed(detail) { this.dispatchEvent(new CustomEvent('change', { detail })); }

  /* ---------- master ---------- */

  #buildMaster() {
    this.master = createMaster(this.ctx);
    this.mix = this.master.mix;
    this.rackBus = this.#gain(0);
    this.labBus = this.#gain(0);
    this.rackBus.connect(this.mix);
    this.labBus.connect(this.mix);
  }

  // Only one of the two workspaces is heard at a time.
  useWorkspace(name) {
    this.workspace = name;
    this.#glide(this.labBus.gain, name === 'lab' ? 1 : 0);
    this.setRunning(true);
  }
  // Stopping silences the rack without touching its cables. Starting begins the clock from the top.
  setRunning(on) {
    if (!on) for (const src of PULSERS) if (this.high[src]) this.#pulse(src, this.now, (this.high[src] = false));
    if (on && !this.running) {
      this.scanned = this.now;
      this.seq = { step: -1, past: [] };
      this.#runClock(0);
    }
    this.running = on;
    this.#glide(this.rackBus.gain, on && this.workspace === 'rack' ? 1 : 0);
  }
  // Does this patch sound without a key being held? Follow the cables back from the speaker.
  get droning() { return this.#alive('out.in'); }
  get sounding() { return this.running && (this.gateOpen || this.droning); }
  #alive(input) {
    const from = this.cables.get(input);
    if (!from) return false;
    const passes = jackSpec(from).from;
    if (from.startsWith('atv.') && this.params[`atv.offset${from.at(-1)}`] > 0) return true; // an offset needs no input
    if (passes) return passes.every((k) => this.#alive(k));
    if (from === 'keys.mod') return this.modded > 0; // these two keep their voltage when no key is held
    if (from === 'keys.pitch') return this.volts > 0;
    const [id] = from.split('.');
    if (id === 'sum') return [1, 2, 3].some((n) => this.#alive(`sum.in${n}`));
    if (this.effects[id]) return this.#alive(`${id}.in`);
    const needs = {
      keys: null, vca: ['vca.in', 'vca.cv'], vca2: ['vca2.in', 'vca2.cv'], vcf: ['vcf.in'],
      env: ['env.gate'], fenv: ['fenv.gate'], seq: ['seq.clock'], echo: ['echo.in'],
    };
    return !(id in needs) || !!needs[id]?.every((k) => this.#alive(k)); // oscillators, LFO and clock run by themselves
  }
  setVolume(v) { this.master.setVolume(v); }

  /* ---------- modules ---------- */

  #buildModules() {
    const { ctx } = this;
    // Points where cables attach. Inputs are nodes too, so every cable is node -> node.
    const io = (this.io = {});

    this.pitchCv = io['keys.pitch'] = this.#constant(0);
    this.gateCv = io['keys.gate'] = this.#constant(0);
    io['keys.mod'] = this.#constant(0);

    this.osc = ctx.createOscillator();
    const cents = this.#gain();
    io['vco.voct'] = this.#gain(1200); // volts -> cents: 1 V = 1 octave
    io['vco.fm'] = this.#gain(1200); // the same: a second V/Oct input
    io['vco.voct'].connect(cents);
    io['vco.fm'].connect(cents);
    cents.connect(this.osc.detune);
    io['vco.out'] = this.#gain();
    this.osc.connect(io['vco.out']);
    this.osc.start();
    this.#buildPulse(cents);

    this.osc2 = ctx.createOscillator();
    io['vco2.voct'] = this.#gain(1200);
    io['vco2.voct'].connect(this.osc2.detune);
    io['vco2.out'] = this.#gain();
    this.osc2.connect(io['vco2.out']);
    this.osc2.start();

    // Multiplying is what a gain node does: whatever arrives at its gain scales what goes through.
    io['ring.a'] = this.#gain(0);
    io['ring.b'] = this.#gain();
    io['ring.b'].connect(io['ring.a'].gain);
    io['ring.out'] = this.#gain();
    io['ring.a'].connect(io['ring.out']);

    io['mult.in'] = this.#gain();
    for (const n of ['a', 'b', 'c']) io['mult.in'].connect((io[`mult.${n}`] = this.#gain()));

    io['vcf.in'] = this.#gain();
    io['vcf.env'] = this.#gain(0); // 0..1 -> cents, scaled by Env amt
    io['vcf.lfo'] = this.#gain(0);
    io['vcf.key'] = this.#gain(0);
    this.cutoffCv = this.#gain();
    io['vcf.key'].connect(this.cutoffCv);
    io['vcf.env'].connect(this.cutoffCv);
    io['vcf.lfo'].connect(this.cutoffCv);
    io['vcf.out'] = this.#gain();
    this.filterNodes = [];

    for (const id of ['vca', 'vca2']) {
      io[`${id}.in`] = this.#gain(0); // its gain is moved only by the CV input
      io[`${id}.cv`] = this.#gain();
      io[`${id}.out`] = this.#gain(0); // Level
      io[`${id}.cv`].connect(this.#limit()).connect(io[`${id}.in`].gain);
      io[`${id}.in`].connect(io[`${id}.out`]);
    }

    // Attenuverters: a gain that may be negative, then a steady voltage on top.
    this.scaler = {};
    this.offset = {};
    for (const n of [1, 2]) {
      io[`atv.out${n}`] = this.#gain();
      (io[`atv.in${n}`] = this.#gain()).connect((this.scaler[n] = this.#gain(0))).connect(io[`atv.out${n}`]);
      (this.offset[n] = this.#constant(0)).connect(io[`atv.out${n}`]);
    }

    // Key tracker: measure from the pivot, bend to shape, then scale.
    io['track.in'] = this.#gain();
    this.pivot = this.#constant(0);
    this.trackCurve = ctx.createWaveShaper();
    const toCurve = this.#gain(1 / TRACK_VOLTS);
    io['track.in'].connect(toCurve);
    this.pivot.connect(toCurve);
    io['track.out'] = this.#gain(0);
    toCurve.connect(this.trackCurve).connect(io['track.out']);

    // Delay. Its Time input is smoothed a little, so a new note slides the time and does not click.
    io['echo.in'] = this.#gain();
    io['echo.out'] = this.#gain();
    io['echo.cv'] = ctx.createBiquadFilter();
    io['echo.cv'].frequency.value = 12;
    io['echo.cv'].Q.value = linToDb(0.5);
    this.echo = ctx.createDelay(ECHO_MAX);
    this.echo.delayTime.value = 0;
    this.echoTime = this.#constant(0.3);
    this.echoTime.connect(this.#halving(io['echo.cv'].connect(this.#gain(-1200)))).connect(this.echo.delayTime);
    this.echoFeedback = this.#gain(0);
    this.echoMix = this.#gain(0);
    io['echo.in'].connect(io['echo.out']);
    io['echo.in'].connect(this.echo).connect(this.echoMix).connect(io['echo.out']);
    this.echo.connect(this.echoFeedback).connect(this.echo);

    io['sum.out'] = this.#gain();
    this.levels = [1, 2, 3].map((n) => (io[`sum.in${n}`] = this.#gain()).connect(this.#gain(0)));
    for (const level of this.levels) level.connect(io['sum.out']);

    const kit = createKit(ctx);
    this.effects = Object.fromEntries(EFFECTS.map((id) => [id, UNITS[id].build(kit)]));
    for (const [id, unit] of Object.entries(this.effects)) Object.assign(io, { [`${id}.in`]: unit.in, [`${id}.out`]: unit.out });

    this.envs = {};
    for (const id of ['env', 'fenv']) {
      io[`${id}.out`] = this.#constant(0);
      io[`${id}.gate`] = this.#gain(); // a socket only: gates are acted on in #updateKeys
      // The same description drives both the audio schedule and the moving dot on screen.
      // open: not releasing. gate: is its key still down? A one-shot shape stays open without one.
      this.envs[id] = { open: false, gate: false, t0: -Infinity, from: 0, stages: this.stages(id) };
    }

    // The LFO is a looping recording of its own shape. The small low-pass rounds off
    // sudden jumps by about a millisecond, so square waves do not click.
    io['lfo.out'] = ctx.createBiquadFilter();
    io['lfo.out'].frequency.value = 400;
    io['lfo.out'].Q.value = linToDb(0.5);
    this.lfo = { t0: 0, from: 0, rate: 1 };

    // One buffer, one beat long, with a channel for each clock output.
    this.clockOut = ctx.createChannelSplitter(3);
    CLOCKS.forEach((key, i) => this.clockOut.connect((io[key] = this.#gain()), i));
    this.clockBeat = ctx.createBuffer(3, BEAT, ctx.sampleRate);
    CLOCKS.forEach((key, i) => this.clockBeat.copyToChannel(new Float32Array(BEAT).map((_, k) => +clockHigh(k / BEAT, 2 ** i)), i));
    this.clock = { t0: 0, from: 0, rate: 2 };

    io['seq.clock'] = this.#gain(); // a socket only, like the envelope gates
    io['seq.pitch'] = this.#constant(0);
    io['seq.gate'] = this.#constant(0);
    this.seq = { step: -1, past: [] };

    this.high = {}; // whether each pulsing output is up, as far ahead as we have looked
    this.scanned = 0;
    setInterval(() => this.#scan(), 20);

    io['out.in'] = this.#gain();
    io['out.in'].connect(this.rackBus);
  }

  // Web Audio has no pulse width control, but a pulse wave is a saw minus a late copy of itself,
  // and the pulse is as wide as the copy is late: delay = width × one period. The period is
  // worked out in the audio thread so the width holds steady while the pitch is modulated.
  // Width and the PWM input add up. Past 0% or 100% there is no pulse, as on a real oscillator.
  #buildPulse(cents) {
    this.period = this.#constant(1 / 130);
    this.width = this.#constant(0.5);
    this.io['vco.pwm'] = this.#gain();
    const limit = this.#limit();
    this.width.connect(limit);
    this.io['vco.pwm'].connect(limit);
    const pulseWidth = this.#gain(0);
    limit.connect(pulseWidth.gain);
    const late = this.ctx.createDelay(1);
    late.delayTime.value = 0;
    this.period.connect(this.#halving(cents)).connect(pulseWidth).connect(late.delayTime);
    this.lateSaw = this.#gain(0); // -1 for a pulse wave, 0 for every other shape
    this.osc.connect(late).connect(this.lateSaw).connect(this.io['vco.out']);
  }

  // Lets 0 to 1 volt through and stops at both ends.
  #limit() {
    const limit = this.ctx.createWaveShaper();
    limit.curve = new Float32Array([0, 0, 1]); // -1..1 in, and flat beyond
    return limit;
  }

  // A gain that halves for every 1200 cents that arrive, and doubles for every -1200.
  #halving(cents) {
    const RANGE = 9600; // cents either side
    const curve = new Float32Array(16385).map((_, i) => 2 ** (((1 - i / 8192) * RANGE) / 1200) - 1);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = curve;
    const scale = this.#gain(1); // 1 + (2^-octaves - 1): still 1 when nothing is patched in
    cents.connect(this.#gain(1 / RANGE)).connect(shaper).connect(scale.gain);
    return scale;
  }

  set(key, value) {
    if (this.params[key] === value) return;
    this.params[key] = value;
    this.#apply(key, false);
    this.#changed({ type: 'param', key, value });
  }

  #apply(key, immediate) {
    const v = this.params[key];
    const { io } = this;
    switch (key) {
      case 'vco.wave':
        this.osc.type = v === 'square' ? 'sawtooth' : v;
        this.lateSaw.gain.value = v === 'square' ? -1 : 0;
        return this.#glide(io['vco.out'].gain, WAVE_LEVEL[v], immediate);
      case 'vco.tune':
        this.#glide(this.period.offset, 1 / v, immediate);
        return this.#glide(this.osc.frequency, v, immediate);
      case 'vco2.wave':
        this.osc2.type = v;
        return this.#glide(io['vco2.out'].gain, WAVE_LEVEL[v], immediate);
      case 'vco2.tune': return this.#glide(this.osc2.frequency, v, immediate);
      case 'clock.tempo': return this.#runClock(this.clockPhase());
      case 'vco.width': return this.#glide(this.width.offset, v, immediate);
      case 'atv.amt1': return this.#glide(this.scaler[1].gain, v, immediate);
      case 'atv.amt2': return this.#glide(this.scaler[2].gain, v, immediate);
      case 'atv.offset1': return this.#glide(this.offset[1].offset, v, immediate);
      case 'atv.offset2': return this.#glide(this.offset[2].offset, v, immediate);
      case 'vca.level': return this.#glide(io['vca.out'].gain, v, immediate);
      case 'vca2.level': return this.#glide(io['vca2.out'].gain, v, immediate);
      case 'vcf.mode':
      case 'vcf.slope': return this.#buildFilter();
      case 'vcf.cutoff':
        for (const n of this.filterNodes) this.#glide(n.frequency, v, immediate);
        return;
      case 'vcf.res': return this.#tuneFilter(immediate);
      case 'vcf.amt': return this.#glide(io['vcf.env'].gain, v * 1200, immediate);
      case 'vcf.lfoamt': return this.#glide(io['vcf.lfo'].gain, v * 1200, immediate);
      case 'vcf.track': return this.#glide(io['vcf.key'].gain, v * 1200, immediate);
      case 'track.amount': return this.#glide(io['track.out'].gain, v, immediate);
      case 'track.pivot': return this.#glide(this.pivot.offset, -noteToVolts(Math.round(v)), immediate);
      case 'track.shape':
        this.trackCurve.curve = new Float32Array(4097).map((_, i) => trackShape(v, (i / 2048 - 1) * TRACK_VOLTS));
        return;
      case 'echo.time': return this.#glide(this.echoTime.offset, v, immediate);
      case 'echo.fb': return this.#glide(this.echoFeedback.gain, v, immediate);
      case 'echo.mix': return this.#glide(this.echoMix.gain, v, immediate);
      case 'lfo.rate':
      case 'lfo.shape':
      case 'lfo.width':
      case 'lfo.slew': return this.#runLfo(this.lfoPhase());
    }
    const [id, name] = key.split('.');
    if (id === 'sum') return this.#glide(this.levels[name.at(-1) - 1].gain, v, immediate);
    this.effects[id]?.set(name, v);
    if (this.envs[id] && !immediate) this.#envParamChanged(id);
  }

  /* ---------- filter ---------- */

  filterPlan() {
    const p = this.params;
    return filterPlan(p['vcf.mode'], p['vcf.slope'], p['vcf.res']);
  }

  #biquad(type, q) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = this.params['vcf.cutoff'];
    f.Q.value = type === 'bandpass' ? q : linToDb(q); // Web Audio wants dB for low/high pass
    this.cutoffCv.connect(f.detune);
    this.filterNodes.push(f);
    return f;
  }

  #buildFilter() {
    const input = this.io['vcf.in'];
    input.disconnect();
    this.cutoffCv.disconnect();
    for (const n of this.filterNodes) n.disconnect();
    this.filterNodes = [];
    this.resonant = [];

    const plan = this.filterPlan();
    let tail = input;
    for (const stage of plan.stages) {
      if (stage.order === 2) {
        const f = this.#biquad(plan.mode, stage.q);
        tail.connect(f);
        this.resonant.push(f);
        tail = f;
      } else {
        // There is no one-pole node, but a one-pole filter equals a two-pole filter with
        // Q = 0.5 plus half of a band-pass with Q = 0.5: w/(s+w) = (w² + sw)/(s+w)².
        const sum = this.#gain();
        const half = this.#gain(0.5);
        tail.connect(this.#biquad(plan.mode, 0.5)).connect(sum);
        tail.connect(this.#biquad('bandpass', 0.5)).connect(half).connect(sum);
        tail = sum;
      }
    }
    tail.connect(this.io['vcf.out']);
    this.io['vcf.out'].gain.value = plan.gain;
  }

  #tuneFilter(immediate) {
    const plan = this.filterPlan();
    const qs = plan.stages.filter((s) => s.order === 2).map((s) => s.q);
    this.resonant.forEach((f, i) => this.#glide(f.Q, f.type === 'bandpass' ? qs[i] : linToDb(qs[i]), immediate));
    this.#glide(this.io['vcf.out'].gain, plan.gain, immediate);
  }

  /* ---------- LFO and what it moves ---------- */

  // Position in cycles since the table began. For the random shape one cycle is one step.
  lfoPhase(t = this.now) {
    const { t0, from, rate } = this.lfo;
    return from + (t - t0) * rate;
  }
  lfoValue() { return lfoAt(this.lfo.table, this.lfoPhase()); }

  // (Re)start the LFO at a position in its cycle.
  #runLfo(phase) {
    const p = this.params;
    const table = lfoTable(p['lfo.shape'], { width: p['lfo.width'], slew: p['lfo.slew'] * p['lfo.rate'] });
    const { data, perCycle } = table;
    const { sampleRate } = this.ctx;
    const buffer = this.ctx.createBuffer(1, data.length, sampleRate);
    buffer.copyToChannel(data, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = (p['lfo.rate'] * perCycle) / sampleRate;
    src.connect(this.io['lfo.out']);
    const t = this.now;
    src.start(t, ((phase * perCycle) % data.length) / sampleRate);
    this.lfo.source?.stop(t);
    this.lfo = { source: src, table, t0: t, from: phase, rate: p['lfo.rate'] };
  }

  #retrigger() {
    if (this.params['lfo.retrig'] !== 'on') return;
    // A random LFO has no fixed cycle to return to, so each key simply starts a fresh step.
    const step = this.params['lfo.shape'] === 'random' ? Math.floor(Math.random() * 200) : 0;
    this.#runLfo(step + this.params['lfo.phase'] / 360);
  }

  /* ---------- clock, sequencer, and everything that waits for a pulse ---------- */

  // Position in beats.
  clockPhase(t = this.now) {
    const { t0, from, rate } = this.clock;
    return from + (t - t0) * rate;
  }
  #runClock(phase) {
    const rate = this.params['clock.tempo'] / 60;
    const src = this.ctx.createBufferSource();
    src.buffer = this.clockBeat;
    src.loop = true;
    src.playbackRate.value = (rate * BEAT) / this.ctx.sampleRate;
    src.connect(this.clockOut);
    const t = this.now;
    src.start(t, ((phase % 1) * BEAT) / this.ctx.sampleRate);
    this.clock.source?.stop(t);
    this.clock = { source: src, t0: t, from: phase, rate };
  }

  #isHigh(key, t) {
    if (key === 'lfo.out') return lfoAt(this.lfo.table, this.lfoPhase(t)) > 0;
    return clockHigh(this.clockPhase(t), 2 ** CLOCKS.indexOf(key));
  }

  // Look slightly ahead for the moments a clock or LFO goes up or down, so notes can be placed
  // exactly on them however busy the page is.
  #scan() {
    if (!this.running || this.workspace !== 'rack' || this.ctx.state !== 'running') return;
    const until = this.now + 0.07;
    let t = Math.max(this.scanned, this.now);
    for (; t < until; t += 0.001)
      for (const src of PULSERS) {
        const high = this.#isHigh(src, t);
        if (high === !!this.high[src]) continue;
        this.high[src] = high;
        this.#pulse(src, t, high);
      }
    this.scanned = t;
  }

  // An output went high or low at time t. Tell whatever is plugged into it.
  #pulse(from, t, high) {
    for (const [to, f] of [...this.cables]) {
      if (f !== from) continue;
      const [id, jack] = to.split('.');
      if (to === 'mult.in') for (const n of ['a', 'b', 'c']) this.#pulse(`mult.${n}`, t, high);
      else if (jack === 'gate') this.#envGate(id, high, t);
      else if (to === 'seq.clock') this.#clockSequencer(t, high);
    }
  }
  #clockSequencer(t, high) {
    const { seq, io } = this;
    if (high) {
      seq.step = (seq.step + 1) % 8;
      seq.past = [...seq.past.slice(-8), { t, step: seq.step }];
      io['seq.pitch'].offset.setValueAtTime(this.#stepVolts(seq.step), t);
    }
    io['seq.gate'].offset.setTargetAtTime(+high, t, 0.001);
    this.#pulse('seq.gate', t, high);
    if (high) this.#changed({ type: 'step', step: seq.step });
  }
  // Without a clock no pulse will come to end the step it was on.
  #closeSequencer() {
    const { offset } = this.io['seq.gate'];
    offset.cancelScheduledValues(this.now);
    offset.setTargetAtTime(0, this.now, 0.001);
    this.#pulse('seq.gate', this.now, false);
  }
  #stepVolts(step) { return Math.round(this.params[`seq.s${step + 1}`]) / 12; }
  // The step being heard now, or -1 before the first.
  seqStep() { return this.seq.past.findLast((p) => p.t <= this.now)?.step ?? -1; }

  /* ---------- envelopes ---------- */

  stages(id) {
    const g = (n) => this.params[`${id}.${n}`];
    return envStages({ shape: g('shape'), delay: g('delay'), a: g('a'), h: g('h'), d: g('d'), s: g('s'), r: g('r') });
  }

  envLevel(id, t = this.now) {
    const e = this.envs[id];
    return (e.open ? envOn : envOff)(this.stages(id), e.from, Math.max(0, t - e.t0));
  }

  #envGate(id, open, t = this.now, from = this.envLevel(id, t)) {
    const st = this.stages(id);
    const e = this.envs[id];
    e.gate = open;
    if (!open && (!e.open || st.oneShot)) return;
    const { offset } = this.io[`${id}.out`];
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

  // Let knob moves be heard on a note that is already sounding.
  #envParamChanged(id) {
    const e = this.envs[id];
    const st = this.stages(id);
    const t = this.now;
    const was = e.stages;
    e.stages = st;
    // It was a one-shot, and its key is long gone. The new shape would hold its sustain level for ever.
    if (e.open && !e.gate && !st.oneShot) return this.#envGate(id, false, t, envOn(was, e.from, Math.max(0, t - e.t0)));
    if (!e.open || t - e.t0 < st.delay + st.attack + st.hold) return;
    const { offset } = this.io[`${id}.out`];
    offset.cancelScheduledValues(t);
    offset.setTargetAtTime(st.sustain, t, 0.03);
  }

  /* ---------- keyboard ---------- */

  noteOn(note) {
    if (!this.running) this.setRunning(true);
    this.held = this.held.filter((n) => n !== note).concat(note);
    this.#retrigger();
    this.#updateKeys(true);
    this.#changed({ type: 'note', note });
  }
  noteOff(note) {
    if (!this.held.includes(note)) return;
    this.held = this.held.filter((n) => n !== note);
    this.#updateKeys(false);
    this.#changed({ type: 'noteoff', note });
  }
  allNotesOff() { for (const n of [...this.held]) this.noteOff(n); }

  #updateKeys(pressed) {
    if (this.gateOpen) {
      this.keyVolts = noteToVolts(this.held.at(-1));
      this.pitchCv.offset.setValueAtTime(this.volts, this.now);
    }
    this.gateCv.offset.setTargetAtTime(this.gateOpen ? 1 : 0, this.now, 0.001);
    if (pressed || !this.gateOpen) this.#pulse('keys.gate', this.now, this.gateOpen);
  }

  // The pitch wheel is added to the key's own voltage, as it is on a real keyboard. v: -1..1
  bend(v) {
    this.bent = v;
    this.#glide(this.pitchCv.offset, this.volts);
    this.#changed({ type: 'bend', value: v });
  }
  get volts() { return this.keyVolts + (this.bent * BEND_SEMITONES) / 12; }
  // The modulation wheel. v: 0..1
  mod(v) {
    this.modded = v;
    this.#glide(this.io['keys.mod'].offset, v);
    this.#changed({ type: 'mod', value: v });
  }

  /* ---------- cables ---------- */

  // What an output carries, and where it started. Some modules pass on what they are given, and their signal
  // is null while they have nothing. at(input): what arrives there.
  trace(out, at = (input) => this.cables.has(input) && this.trace(this.cables.get(input))) {
    const { signal, from, scaled } = jackSpec(out);
    if (signal) return { signal, origin: out };
    const sources = from.map(at).filter((s) => s?.signal);
    if (!sources.length) return { signal: null };
    if (from.length === 1 && !scaled) return sources[0];
    return { signal: sources.some((s) => s.signal === 'audio') ? 'audio' : 'cv', origin: out };
  }
  // The colour of a cable is the job it does, so an LFO used as a clock counts as a clock.
  cableSignal(from, to) { return jackSpec(to).clock ? 'clock' : this.trace(from).signal; }

  // Returns why a cable is not allowed, or null when it is fine.
  refusal(from, to, { signal, origin } = this.trace(from)) {
    const { accepts } = jackSpec(to);
    const pulse = accepts.includes('gate') && !accepts.includes('cv');
    if (signal && !accepts.includes(signal) && !(pulse && origin === 'lfo.out')) {
      if (pulse) return 'That input waits for an on/off signal. Try a gate, a clock or an LFO.';
      return 'That is a control voltage, not a sound. You cannot hear it directly, but it can move a knob.';
    }
    // What goes into a module like the multiple comes out again, so check where it would end up.
    for (const [next, f] of this.cables) {
      if (!signal || !jackSpec(f).from?.includes(to)) continue;
      const arriving = (input) => (input === to ? { signal, origin } : this.cables.has(input) && this.trace(this.cables.get(input)));
      const no = this.refusal(f, next, this.trace(f, arriving));
      if (no) return no;
    }
    if (this.#reaches(to, from)) return 'That would feed a module back into itself. Signals here flow one way.';
    return null;
  }
  // Does what goes into this input ever come out of that output?
  #reaches(input, output) {
    const [id] = input.split('.');
    return Object.entries(MODULES[id].jacks).some(([name, j]) => {
      const out = `${id}.${name}`;
      if (j.dir !== 'out' || (j.from && !j.from.includes(input))) return false;
      return out === output || [...this.cables].some(([to, from]) => from === out && this.#reaches(to, output));
    });
  }

  hasCable(from, to) { return this.cables.get(to) === from; }

  connect(from, to) {
    if (this.hasCable(from, to)) return;
    this.disconnect(to);
    this.effects[to.split('.')[0]]?.wake?.(); // reverbs are only worked out once something uses them
    this.io[from].connect(this.io[to]);
    this.cables.set(to, from);
    // A key that is already down starts an envelope it has just been connected to.
    for (const [id, e] of Object.entries(this.envs)) {
      const gate = this.cables.get(`${id}.gate`);
      if (gate && !e.gate && this.gateOpen && this.trace(gate).origin === 'keys.gate') this.#envGate(id, true);
    }
    this.#changed({ type: 'cable', from, to });
  }

  disconnect(to) {
    const from = this.cables.get(to);
    if (!from) return;
    this.io[from].disconnect(this.io[to]);
    this.cables.delete(to);
    for (const id of Object.keys(this.envs)) if (!this.#fed(`${id}.gate`)) this.#envGate(id, false); // never leave a note stuck
    if (['seq.clock', 'mult.in'].includes(to) && !this.#fed('seq.clock')) this.#closeSequencer();
    this.#changed({ type: 'uncable', from, to });
  }

  // Is there anything at the far end of this input's cable?
  #fed(input) {
    const from = this.cables.get(input);
    return !!from && (from.startsWith('mult.') ? this.#fed('mult.in') : from !== 'seq.gate' || this.#fed('seq.clock'));
  }

  setPatch(cables) {
    for (const to of [...this.cables.keys()]) this.disconnect(to);
    for (const [from, to] of cables) this.connect(from, to);
  }

  /* ---------- live readings for the screens ---------- */

  // The present value of an output, 0..1 (or volts for pitch). Audio reports its loudness.
  outputLevel(key) {
    switch (key) {
      case 'keys.pitch': return this.volts;
      case 'keys.gate': return this.gateOpen ? 1 : 0;
      case 'keys.mod': return this.modded;
      case 'clock.x1':
      case 'clock.x2':
      case 'clock.x4': return this.running ? +this.#isHigh(key, this.now) : 0;
      case 'seq.pitch': return this.seqStep() < 0 ? 0 : this.#stepVolts(this.seqStep());
      case 'seq.gate': return this.seqStep() < 0 ? 0 : this.inputLevel('seq.clock') > 0 ? 1 : 0;
      case 'mult.a':
      case 'mult.b':
      case 'mult.c': return this.inputLevel('mult.in');
      case 'ring.out': return this.inputLevel('ring.a') * this.inputLevel('ring.b');
      case 'atv.out1': return this.params['atv.amt1'] * this.inputLevel('atv.in1') + this.params['atv.offset1'];
      case 'atv.out2': return this.params['atv.amt2'] * this.inputLevel('atv.in2') + this.params['atv.offset2'];
      case 'track.out': return this.trackVolts(this.#controlAt('track.in'));
      case 'echo.out': return this.inputLevel('echo.in');
      case 'env.out': return this.envLevel('env');
      case 'fenv.out': return this.envLevel('fenv');
      case 'lfo.out': return this.lfoValue(); // -1..1
      case 'vco.out':
      case 'vco2.out': return 1;
      case 'vcf.out': return this.inputLevel('vcf.in');
      case 'vca.out':
      case 'vca2.out': {
        const [id] = key.split('.');
        return Math.max(0, Math.min(1, this.inputLevel(`${id}.cv`))) * this.inputLevel(`${id}.in`);
      }
      case 'sum.out': return Math.min(1, [1, 2, 3].reduce((sum, n) => sum + this.params[`sum.level${n}`] * this.inputLevel(`sum.in${n}`), 0));
    }
    const [id] = key.split('.');
    return this.effects[id] ? this.inputLevel(`${id}.in`) : 0;
  }
  inputLevel(key) {
    const from = this.cables.get(key);
    return from ? this.outputLevel(from) : 0;
  }
  // Slow control voltage at an input. Audio used as modulation averages out to zero.
  #controlAt(key) {
    const from = this.cables.get(key);
    return from && this.trace(from).signal !== 'audio' ? this.outputLevel(from) : 0;
  }
  oscHz() {
    return this.params['vco.tune'] * 2 ** (this.#controlAt('vco.voct') + this.#controlAt('vco.fm'));
  }
  cutoffHz() {
    const p = this.params;
    return this.cutoffRest() * 2 ** (p['vcf.amt'] * this.#controlAt('vcf.env') + p['vcf.lfoamt'] * this.#controlAt('vcf.lfo'));
  }
  // Where the cutoff sits for this key while nothing else pushes it.
  cutoffRest() { return this.params['vcf.cutoff'] * 2 ** (this.params['vcf.track'] * this.#controlAt('vcf.key')); }
  // Where a full envelope pushes it, or null when no envelope amount is in play.
  cutoffPeak() { return this.cables.has('vcf.env') && this.params['vcf.amt'] ? this.cutoffRest() * 2 ** this.params['vcf.amt'] : null; }
  // What the key tracker gives for a voltage at its input.
  trackVolts(v) {
    const p = this.params;
    return p['track.amount'] * trackShape(p['track.shape'], v - noteToVolts(Math.round(p['track.pivot'])));
  }
  echoSeconds() { return Math.min(ECHO_MAX, this.params['echo.time'] * 2 ** this.#controlAt('echo.cv')); }
  filterInUse() {
    let key = this.cables.get('out.in');
    while (key) {
      if (key === 'vcf.out') return this.cables.has('vcf.in');
      key = this.cables.get(`${key.split('.')[0]}.in`);
    }
    return false;
  }

  /* ---------- harmonics lab ---------- */

  #buildLab() {
    this.labOsc = this.ctx.createOscillator();
    this.labLevel = this.#gain(0);
    this.labOsc.connect(this.labLevel).connect(this.labBus);
    this.labOsc.start();
  }
  setLabHarmonics(amps) {
    let peak = 1;
    for (let i = 0; i < 256; i++) peak = Math.max(peak, Math.abs(sumHarmonics(amps, (i / 256) * 2 * Math.PI)));
    const imag = new Float32Array([0, ...amps.map((a) => a / peak)]);
    this.labOsc.setPeriodicWave(
      this.ctx.createPeriodicWave(new Float32Array(imag.length), imag, { disableNormalization: true }),
    );
  }
  setLabTone(hz, level) {
    this.#glide(this.labOsc.frequency, hz);
    this.#glide(this.labLevel.gain, level);
  }
}
