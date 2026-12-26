// The sound. Cables in the rack are real Web Audio connections between the modules in module-sounds.js.
//
// Only built-in nodes are used, never AudioWorklet: browsers disable AudioWorklet on plain
// http:// addresses, which is exactly how this app is reached across a home network.

import { MODULES, controlSpec, jackSpec, idOf, typeOf, plain, feeds } from './modules.js';
import { noteToVolts, pushed, sumHarmonics } from './dsp.js';
import { createMaster, openAudio } from './master.js';
import { SOUNDS, createTools } from './module-sounds.js';

export const BEND_SEMITONES = 2; // how far the pitch wheel reaches, each way

export class Engine extends EventTarget {
  constructor(ctx = openAudio()) {
    super();
    this.ctx = ctx;
    this.params = {};        // 'vco.tune' -> value
    this.units = {};         // module id -> what module-sounds.js built for it
    this.io = {};            // 'vco.out' -> node
    this.cables = new Map(); // input key -> output key (an input holds one cable)
    this.held = [];          // keys currently down, newest last
    this.keyVolts = 0;
    this.bent = 0;
    this.modded = 0;
    this.pulsers = [];       // outputs that go up and down by themselves
    this.high = {};          // whether each of those is up, as far ahead as we have looked
    this.scanned = 0;
    this.moved = {};         // knobs with a cable in their own input -> where the voltage has put them

    this.master = createMaster(ctx);
    this.mix = this.master.mix;
    this.tools = createTools(ctx, ctx.createGain());
    this.rackBus = this.tools.bus;
    this.rackBus.gain.value = 0;
    this.labBus = this.tools.gain(0);
    this.rackBus.connect(this.mix);
    this.labBus.connect(this.mix);

    for (const type of Object.keys(MODULES)) this.add(type);
    this.#buildLab();
    setInterval(() => this.#scan(), 20);
  }

  get now() { return this.ctx.currentTime; }
  get gateOpen() { return this.held.length > 0; }
  #glide(param, value) { this.tools.glide(param, value); }
  #changed(detail) { this.dispatchEvent(new CustomEvent('change', { detail })); }

  /* ---------- modules ---------- */

  // Get a module ready, with every knob where it starts. The first of each kind is always there: 'vco'.
  // Others get a number: 'vco:2'. None is ever taken apart. Without cables it is silent and costs next to nothing.
  add(id) {
    const { controls } = MODULES[typeOf(id)];
    const knobs = Object.entries(controls).map(([name, c]) => [name, c.value]);
    if (this.units[id]) return knobs.forEach(([name, v]) => this.set(`${id}.${name}`, v));
    for (const [name, v] of knobs) this.params[`${id}.${name}`] = v;
    const unit = SOUNDS[typeOf(id)]?.(this.tools, {
      p: (name, t) => this.value(`${id}.${name}`, t),
      plugged: (name) => this.cables.has(`${id}.${name}`),
      level: (name, t) => this.inputLevel(`${id}.${name}`, t),
      control: (name, t) => this.#controlAt(`${id}.${name}`, t),
      running: () => this.running,
    }) ?? {}; // a note makes no sound
    this.units[id] = unit;
    for (const [name, node] of Object.entries(unit.io ?? {})) this.io[`${id}.${name}`] = node;
    for (const name of unit.pulses ?? []) this.pulsers.push(`${id}.${name}`);
    for (const [name, v] of knobs) unit.set?.(name, v, true);
    this.#follow(unit);
    if (typeOf(id) === 'keys') this.#showVolts(id);
  }
  // Every module of one kind.
  of(type) { return Object.keys(this.units).filter((id) => typeOf(id) === type); }

  set(key, value) {
    if (!(key in this.params) || this.params[key] === value) return;
    this.params[key] = value;
    this.#turned(key);
    this.#changed({ type: 'param', key, value });
  }
  // Where a knob stands at time t: what it is set to, moved by the voltage at its own input, if it has a cable.
  value(key, t) {
    const v = this.params[key];
    return this.cables.has(key) ? pushed(controlSpec(key), v, this.#controlAt(key, t)) : v;
  }
  // Tell a module that one of its knobs moved, by hand or by voltage.
  #turned(key) {
    const unit = this.units[idOf(key)];
    unit.set?.(key.split('.')[1], this.value(key), false);
    this.#follow(unit);
  }
  // Not before what has been planned already, and at the start of a block of samples: see #scan. The sound card has
  // a little sound ready, so a change for right now would come too late to be exact.
  #follow(unit) {
    const block = 128 / this.ctx.sampleRate;
    unit.follow?.(Math.ceil(Math.max(this.scanned, this.now + 0.03) / block - 0.01) * block);
  }

  /* ---------- starting and stopping ---------- */

  // Only one of the two workspaces is heard at a time.
  useWorkspace(name) {
    this.workspace = name;
    this.#glide(this.labBus.gain, name === 'lab' ? 1 : 0);
    this.setRunning(true);
  }
  // Stopping silences the rack without touching its cables. Starting begins every clock from the top.
  setRunning(on) {
    if (!on) for (const src of this.pulsers) if (this.high[src]) this.#pulse(src, this.now, (this.high[src] = false));
    if (on && !this.running) {
      this.scanned = this.now;
      for (const unit of Object.values(this.units)) unit.rewind?.();
    }
    this.running = on;
    this.#glide(this.rackBus.gain, on && this.workspace === 'rack' ? 1 : 0);
  }
  setVolume(v) { this.master.setVolume(v); }

  // Does this patch sound without a key being held? Follow the cables back from the speakers.
  get droning() { return this.of('out').some((id) => this.#alive(`${id}.in`)); }
  get sounding() { return this.running && (this.gateOpen || this.droning); }
  #alive(input) {
    const from = this.cables.get(input);
    if (!from) return false;
    const [id, name] = from.split('.');
    const type = typeOf(id);
    const all = (...names) => names.every((n) => this.#alive(`${id}.${n}`));
    if (type === 'atv' && (this.params[`${id}.offset${name.at(-1)}`] > 0 || all(`offset${name.at(-1)}`))) return true; // an offset needs no input
    const passes = feeds(from);
    if (passes) return passes.every((k) => this.#alive(k));
    if (type === 'keys') return name === 'mod' ? this.modded > 0 : name === 'pitch' && this.volts > 0; // these two keep their voltage when no key is held
    if (type === 'sum') return ['in1', 'in2', 'in3'].some((n) => all(n));
    if (type === 'vca' || type === 'vca2') return all('in', 'cv');
    if (type === 'env' || type === 'fenv') return all('gate');
    if (type === 'seq') return all('clock');
    if (type !== 'track' && MODULES[type].jacks.in) return all('in');
    return true; // oscillators, LFO and clock run by themselves
  }

  /* ---------- everything that waits for a pulse ---------- */

  // Look slightly ahead for the moments a clock or LFO goes up or down, so notes can be placed exactly on them
  // however busy the page is. On the way, plan the speed of everything that has one, for each block of samples.
  #scan() {
    if (!this.running || this.workspace !== 'rack' || this.ctx.state !== 'running') return;
    const until = this.now + 0.07;
    const step = 128 / 3 / this.ctx.sampleRate; // close to a millisecond, and three make a block
    const sources = this.pulsers.map((src) => [src, this.units[idOf(src)], src.split('.')[1]]);
    const followers = Object.values(this.units).filter((unit) => unit.follow);
    let n = Math.ceil(Math.max(this.scanned, this.now) / step - 0.01);
    for (; n * step < until; n++) {
      const t = n * step;
      if (n % 3 === 0) for (const unit of followers) unit.follow(t);
      for (const [src, unit, name] of sources) {
        const high = unit.high(name, t);
        if (high === !!this.high[src]) continue;
        this.high[src] = high;
        this.#pulse(src, t, high);
      }
    }
    this.scanned = n * step;
    for (const to of this.cables.keys()) {
      if (!jackSpec(to).knob || this.moved[to] === this.value(to)) continue;
      this.moved[to] = this.value(to);
      this.units[idOf(to)].set?.(to.split('.')[1], this.moved[to], false);
    }
  }

  // An output went high or low at time t. Tell whatever is plugged into it.
  #pulse(from, t, high) {
    for (const [to, f] of [...this.cables]) {
      if (f !== from) continue;
      const id = idOf(to);
      const unit = this.units[id];
      if (typeOf(id) === 'mult') for (const n of ['a', 'b', 'c']) this.#pulse(`${id}.${n}`, t, high);
      else if (unit.gate) unit.gate(high, t);
      else if (unit.clocked) {
        const step = unit.clocked(high, t, to.split('.')[1]);
        if (step === undefined) continue; // an LFO
        this.#pulse(`${id}.gate`, t, high);
        if (high) this.#changed({ type: 'step', step, id });
      }
    }
  }

  /* ---------- keyboard ---------- */

  noteOn(note) {
    if (!this.running) this.setRunning(true);
    this.held = this.held.filter((n) => n !== note).concat(note);
    for (const unit of Object.values(this.units)) unit.retrigger?.();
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

  // Every keyboard module gives out the same voltages.
  #keys(name, change) { for (const id of this.of('keys')) change(this.io[`${id}.${name}`].offset, id); }
  #updateKeys(pressed) {
    if (this.gateOpen) {
      this.keyVolts = noteToVolts(this.held.at(-1));
      this.#keys('pitch', (offset) => offset.setValueAtTime(this.volts, this.now));
    }
    this.#keys('gate', (offset) => offset.setTargetAtTime(this.gateOpen ? 1 : 0, this.now, 0.001));
    if (pressed || !this.gateOpen) this.#keys('gate', (_, id) => this.#pulse(`${id}.gate`, this.now, this.gateOpen));
  }
  // A keyboard module that joins later.
  #showVolts(id) {
    for (const [name, v] of [['pitch', this.volts], ['gate', +this.gateOpen], ['mod', this.modded]]) this.io[`${id}.${name}`].offset.value = v;
  }

  // The pitch wheel is added to the key's own voltage, as it is on a real keyboard. v: -1..1
  bend(v) {
    this.bent = v;
    this.#keys('pitch', (offset) => this.#glide(offset, this.volts));
    this.#changed({ type: 'bend', value: v });
  }
  get volts() { return this.keyVolts + (this.bent * BEND_SEMITONES) / 12; }
  // The modulation wheel. v: 0..1
  mod(v) {
    this.modded = v;
    this.#keys('mod', (offset) => this.#glide(offset, v));
    this.#changed({ type: 'mod', value: v });
  }

  /* ---------- cables ---------- */

  // What an output carries, and where it started. Some modules pass on what they are given, and their signal
  // is null while they have nothing. at(input): what arrives there.
  // sound: a voltage that can be fast enough to hear.
  trace(out, at = (input) => this.cables.has(input) && this.trace(this.cables.get(input))) {
    const { signal, scaled, sound } = jackSpec(out);
    if (signal) return { signal, sound, origin: out };
    const from = feeds(out);
    const sources = from.map(at).filter((s) => s?.signal);
    if (!sources.length) return { signal: null };
    if (from.length === 1 && !scaled) return sources[0];
    return { signal: sources.some((s) => s.signal === 'audio') ? 'audio' : 'cv', sound: sources.some((s) => s.sound), origin: out };
  }
  // The colour of a cable is the job it does, so an LFO used as a clock counts as a clock.
  cableSignal(from, to) { return jackSpec(to).clock ? 'clock' : this.trace(from).signal; }

  // Returns why a cable is not allowed, or null when it is fine.
  refusal(from, to, { signal, sound, origin } = this.trace(from)) {
    const { accepts, knob } = jackSpec(to);
    const pulse = accepts.includes('gate') && !accepts.includes('cv');
    if (signal && !accepts.includes(signal) && !(pulse && plain(origin) === 'lfo.out') && !(sound && accepts.includes('audio'))) {
      if (knob) return 'That is a sound, and it moves too fast for a knob to follow. Try an LFO, an envelope or another slow signal.';
      if (pulse) return 'That input waits for an on/off signal. Try a gate, a clock or an LFO.';
      return 'That is a control voltage, not a sound. You cannot hear it directly, but it can move a knob.';
    }
    // What goes into a module like the multiple comes out again, so check where it would end up.
    for (const [next, f] of this.cables) {
      if (!signal || !feeds(f)?.includes(to)) continue;
      const arriving = (input) => (input === to ? { signal, sound, origin } : this.cables.has(input) && this.trace(this.cables.get(input)));
      const no = this.refusal(f, next, this.trace(f, arriving));
      if (no) return no;
    }
    if (this.#reaches(to, from)) return 'That would feed a module back into itself. Signals here flow one way.';
    return null;
  }
  // Does what goes into this input ever come out of that output?
  #reaches(input, output) {
    const id = idOf(input);
    return Object.entries(MODULES[typeOf(id)].jacks).some(([name, j]) => {
      const out = `${id}.${name}`;
      if (j.dir !== 'out' || (j.from && ![...j.from, ...(j.with ?? [])].includes(input.split('.')[1]))) return false;
      return out === output || [...this.cables].some(([to, from]) => from === out && this.#reaches(to, output));
    });
  }

  hasCable(from, to) { return this.cables.get(to) === from; }

  connect(from, to) {
    if (this.hasCable(from, to)) return;
    this.disconnect(to);
    this.units[idOf(to)].wake?.();
    if (this.io[to]) this.io[from].connect(this.io[to]); // the input of a knob has no node: see #scan
    this.cables.set(to, from);
    // A key that is already down starts an envelope it has just been connected to.
    for (const [gate, unit] of this.#gates()) {
      const source = this.cables.get(gate);
      if (source && !unit.state.gate && this.gateOpen && plain(this.trace(source).origin ?? '') === 'keys.gate') unit.gate(true);
    }
    this.#changed({ type: 'cable', from, to });
  }

  disconnect(to) {
    const from = this.cables.get(to);
    if (!from) return;
    if (this.io[to]) this.io[from].disconnect(this.io[to]);
    this.cables.delete(to);
    if (jackSpec(to).knob) {
      delete this.moved[to];
      this.#turned(to);
    }
    for (const [gate, unit] of this.#gates()) if (!this.#fed(gate)) unit.gate(false); // never leave a note stuck
    if (['seq.clock', 'mult.in'].includes(plain(to)))
      for (const id of this.of('seq')) {
        if (this.#fed(`${id}.clock`)) continue;
        this.units[id].close();
        this.#pulse(`${id}.gate`, this.now, false);
      }
    this.#changed({ type: 'uncable', from, to });
  }

  // The envelopes, by the input that starts them.
  #gates() { return Object.entries(this.units).filter(([, unit]) => unit.gate).map(([id, unit]) => [`${id}.gate`, unit]); }
  // Is there anything at the far end of this input's cable?
  #fed(input) {
    const from = this.cables.get(input);
    if (!from) return false;
    const id = idOf(from);
    if (typeOf(id) === 'mult') return this.#fed(`${id}.in`);
    return plain(from) !== 'seq.gate' || this.#fed(`${id}.clock`);
  }

  setPatch(cables) {
    for (const to of [...this.cables.keys()]) this.disconnect(to);
    for (const [from, to] of cables) this.connect(from, to);
  }

  /* ---------- live readings for the screens ---------- */

  // The value of an output, 0..1 (or volts for pitch). Audio reports its loudness. t: now, or a moment just ahead.
  outputLevel(key, t) {
    const [id, name] = key.split('.');
    if (typeOf(id) === 'keys') return { pitch: this.volts, gate: +this.gateOpen, mod: this.modded }[name];
    return this.units[id].level(name, t);
  }
  inputLevel(key, t) {
    const from = this.cables.get(key);
    return from ? this.outputLevel(from, t) : 0;
  }
  // Slow control voltage at an input. Audio used as modulation averages out to zero.
  #controlAt(key, t) {
    const from = this.cables.get(key);
    return from && this.trace(from).signal !== 'audio' ? this.outputLevel(from, t) : 0;
  }
  // The filter that the speaker hears last, if any.
  filterInUse() {
    for (const speaker of this.of('out')) {
      let key = this.cables.get(`${speaker}.in`);
      while (key) {
        const id = idOf(key);
        if (typeOf(id) === 'vcf') return this.cables.has(`${id}.in`) ? id : null;
        key = this.cables.get(`${id}.in`);
      }
    }
    return null;
  }

  /* ---------- harmonics lab ---------- */

  #buildLab() {
    this.labOsc = this.ctx.createOscillator();
    this.labLevel = this.tools.gain(0);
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
