// A synth that hears nothing but MIDI bytes, and the things that send them: keys, wheels and a clock.
//
// The keyboard calls noteOn() and friends, those build messages, and the sound comes only from
// #receive(). If a message does not say it, the synth does not know it.

import * as midi from './midi-codec.js';
import { noteToHz } from './dsp.js';
import { createMaster, openAudio } from './master.js';

const SOUNDS = [
  { name: 'Keys', wave: 'sawtooth', level: 0.16, attack: 0.004, decay: 1.2, sustain: 0.55, cutoff: 1800 },
  { name: 'Bass', wave: 'square', level: 0.2, attack: 0.003, decay: 0.4, sustain: 0.6, cutoff: 500, shift: -12 },
  { name: 'Bells', wave: 'sine', level: 0.26, attack: 0.002, decay: 1.4, sustain: 0, cutoff: 9000, shift: 12 },
  { name: 'Drums', drums: true, level: 0.6 },
];
export const SOUND_NAMES = SOUNDS.map((s) => s.name);
const PATTERN = [36, null, 48, 36, null, 39, 43, 46]; // one step per sixteenth note
const STEP_TICKS = 6; // 24 clocks per quarter note, so 6 per sixteenth

export class MidiSynth extends EventTarget {
  constructor(defaults, ctx = openAudio()) {
    super();
    this.ctx = ctx;
    this.params = { ...defaults };
    this.held = [];
    this.sentOn = {}; // note -> channel
    this.master = createMaster(ctx);
    this.mix = this.master.mix;
    const noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
    this.noise = noise;
    this.wheel = { at: 0, to: 0, sent: midi.BEND_CENTRE, t: 0, sweep: null };
    this.modSent = 0;
    this.beat = { on: false, next: 0 };
    this.reset([1]);
    setInterval(() => this.#pump(), 15);
  }
  get now() { return this.ctx.currentTime; }
  #changed(detail) { this.dispatchEvent(new CustomEvent('change', { detail })); }
  setVolume(v) { this.master.setVolume(v); }
  set(key, value) {
    if (this.params[key] === value) return;
    this.params[key] = value;
    this.#changed({ type: 'param', key, value });
  }
  get channel() { return this.params['midi.channel']; }

  /* ---------- sending ---------- */

  send(bytes, at = this.now) {
    this.#receive(bytes, at);
    this.#changed({ type: 'midi', bytes, at });
  }
  noteOn(note, velocity = this.params['midi.velocity']) {
    this.held = this.held.filter((n) => n !== note).concat(note);
    this.sentOn[note] = this.channel; // a note must end on the channel it began on
    this.send(midi.noteOn(this.channel, note, Math.round(velocity)));
    this.#changed({ type: 'note', note });
  }
  noteOff(note) {
    if (!this.held.includes(note)) return;
    this.held = this.held.filter((n) => n !== note);
    this.send(midi.noteOff(this.sentOn[note], note));
  }
  // A real controller's messages. direct: 'all' passes them on exactly as they came. 'knobs' takes only
  // its knobs, for the synth on channel 1.
  fromDevice(bytes) {
    if (this.direct === 'knobs' && bytes[0] >> 4 === 0xb && ![1, 64].includes(bytes[1])) {
      this.send(midi.cc(1, bytes[1], bytes[2]));
      return true;
    }
    if (this.direct !== 'all') return false;
    if (bytes[0] >= 0xf8) return true; // clock and "still here" messages would bury everything else
    const kind = bytes[0] >> 4;
    const [, note, velocity] = bytes;
    if (kind === 0x8 || kind === 0x9) {
      this.held = this.held.filter((n) => n !== note);
      if (kind === 0x9 && velocity) {
        this.held.push(note);
        this.sentOn[note] = (bytes[0] & 15) + 1;
      }
    }
    this.send(bytes);
    this.#changed({ type: 'device', bytes });
    return true;
  }
  allNotesOff() {
    for (const n of [...this.held]) this.noteOff(n);
    // Whatever still sounds is waiting for a pedal or a Note Off that will not come.
    for (const part of Object.values(this.parts)) {
      part.pedal = false;
      for (const n of [...part.voices.keys()]) this.#stop(part, n, this.now);
    }
  }

  bend(v) {
    this.wheel.sweep = null;
    this.wheel.to = v;
  }
  // One slow, even push of the wheel, always the same, for comparing.
  sweep() { this.wheel.sweep = { t0: this.now + 0.05 }; }
  get sweeping() { return !!this.wheel.sweep; }
  mod(v) {
    const value = Math.round(v * 127);
    if (value === this.modSent) return;
    this.modSent = value;
    this.send(midi.cc(this.channel, 1, value));
  }

  startClock(message = midi.START) {
    this.send(message);
    this.beat = { on: true, next: this.now + 0.05 };
  }
  stopClock() {
    if (!this.beat.on) return;
    this.beat.on = false;
    this.send(midi.STOP);
  }

  // Wheel and clock messages are placed slightly ahead of time, so their spacing is exact.
  #pump() {
    if (this.ctx.state !== 'running') return;
    const { now, wheel, beat } = this;
    const until = now + 0.04;
    let t = Math.max(wheel.t, now);
    if (wheel.sweep || wheel.at !== wheel.to) {
      const from = wheel.at;
      const begin = t;
      for (; t < until; t += 0.001) { // a MIDI cable can carry about one bend per millisecond
        if (wheel.sweep) {
          const s = t - wheel.sweep.t0;
          wheel.at = s < 0 ? 0 : s < 4 ? s / 4 : Math.max(0, 1 - (s - 4) / 0.15);
          if (s > 4.2) [wheel.sweep, wheel.at, wheel.to] = [null, 0, 0];
        } else wheel.at = from + (wheel.to - from) * Math.min(1, (t - begin) / 0.012);
        const value = midi.bendValue(wheel.at, +this.params['bend.bits']);
        if (value === wheel.sent) continue;
        wheel.sent = value;
        this.send(midi.pitchBend(this.channel, value), t);
      }
      if (!wheel.sweep && Math.abs(wheel.at - wheel.to) < 1e-6) wheel.at = wheel.to;
    }
    wheel.t = Math.max(t, now);
    while (beat.on && beat.next < until) {
      this.send(midi.CLOCK, beat.next);
      beat.next += 60 / this.params['clock.tempo'] / 24;
    }
  }

  /* ---------- receiving ---------- */

  // listening: which channels have a sound. sounds: channel -> index in SOUNDS
  reset(listening, sounds = {}) {
    for (const c of Object.values(this.parts ?? {})) {
      for (const v of c.voices.values()) this.#release(v, this.now, 0.02);
      c.vibrato.stop(this.now + 0.1);
      c.bend.stop(this.now + 0.1);
      c.bright.stop(this.now + 0.1);
    }
    this.learning = null;
    this.map = { 1: 'vibrato', 7: 'level' }; // controller number -> what it moves
    this.playing = { on: false, tick: -1 };
    this.wheel = { at: 0, to: 0, sent: midi.BEND_CENTRE, t: 0, sweep: null };
    this.modSent = 0;
    this.parts = Object.fromEntries(listening.map((ch) => [ch, this.#part(SOUNDS[sounds[ch] ?? 0])]));
  }
  // Everything that messages have set up, and putting it back.
  setup() {
    const parts = Object.entries(this.parts).map(([ch, p]) => [ch, { sound: SOUNDS.indexOf(p.sound), range: p.range, pressure: p.pressure, ...p.value }]);
    return { map: this.map, parts: Object.fromEntries(parts) };
  }
  restore(saved) {
    const targets = Object.keys(Object.values(this.parts)[0].value);
    if (saved?.map) this.map = Object.fromEntries(Object.entries(saved.map).filter(([, t]) => targets.includes(t)));
    for (const [ch, part] of Object.entries(this.parts)) {
      const was = saved?.parts?.[ch] ?? {};
      part.sound = SOUNDS[was.sound] ?? part.sound;
      if (was.range >= 0 && was.range < 128) part.range = was.range;
      for (const t of [...targets, 'pressure']) {
        const wheel = t === 'vibrato' && this.map[1] === t; // it starts at the bottom again
        if (was[t] >= 0 && was[t] <= 1 && !wheel) this.#move(part, t, was[t], this.now);
      }
    }
  }
  #part(sound) {
    const { ctx } = this;
    const out = ctx.createGain();
    out.connect(this.mix);
    const bend = ctx.createConstantSource();
    bend.offset.value = 0;
    bend.start();
    const bright = ctx.createConstantSource(); // cents added to every voice's filter
    bright.offset.value = 0;
    bright.start();
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    vibrato.connect(depth);
    vibrato.start();
    return {
      sound, out, bend, bright, vibrato, depth, voices: new Map(), pedal: false, kept: new Set(), range: 2, select: null, coarse: 0, lastHeard: -9,
      value: { cutoff: 0.5, release: 0.25, vibrato: 0, level: 1, speed: 0.5 }, pressure: 0, lastBend: midi.BEND_CENTRE,
    };
  }

  #receive(bytes, at) {
    const [first, a, b] = bytes;
    if (first >= 0xf8) return this.#realtime(first, at);
    if (first >= 0xf0) return;
    const part = this.parts[(first & 15) + 1];
    if (!part) return; // nobody listens on this channel
    part.lastHeard = at;
    const kind = first >> 4;
    if (kind === 0x9 && b) this.#play(part, a, b, at);
    else if (kind === 0x8 || kind === 0x9) part.pedal ? part.kept.add(a) : this.#stop(part, a, at);
    else if (kind === 0xb) this.#control(part, a, b, at);
    else if (kind === 0xc) part.sound = SOUNDS[a % SOUNDS.length];
    else if (kind === 0xd) this.#move(part, 'pressure', a / 127, at);
    else if (kind === 0xe) {
      part.lastBend = a + b * 128;
      part.bend.offset.setValueAtTime(midi.bendCents(part.lastBend, part.range), at);
    }
  }
  #control(part, number, value, at) {
    if (number === 120 || number === 123) return [...part.voices.keys()].forEach((n) => this.#stop(part, n, at));
    if (number === 64) { // the sustain pedal keeps notes that were let go
      part.pedal = value >= 64;
      if (!part.pedal) for (const n of [...part.kept]) this.#stop(part, n, at);
      return;
    }
    // Choosing a registered or non-registered parameter, then giving it a value in two halves.
    if (number === 99 || number === 101) return (part.select = { rpn: number === 101, number: value * 128 });
    if (number === 98 || number === 100) return part.select && (part.select.number = (part.select.number & ~127) + value);
    if (number === 6) part.coarse = value;
    if (number === 6 || number === 38) {
      if (!part.select) return;
      const full = part.coarse * 128 + (number === 38 ? value : 0);
      if (part.select.rpn) return part.select.number === 0 && (part.range = part.coarse);
      const target = { 1: 'cutoff', 2: 'speed', 3: 'release' }[part.select.number];
      return target && this.#move(part, target, full / 16383, at);
    }
    if (this.learning) {
      for (const [n, t] of Object.entries(this.map)) if (t === this.learning) delete this.map[n];
      this.map[number] = this.learning;
      this.#changed({ type: 'learned', target: this.learning, number });
      this.learning = null;
    }
    if (this.map[number]) this.#move(part, this.map[number], value / 127, at);
  }
  // Move one of the synth's own settings, 0..1.
  #move(part, target, v, at) {
    if (target === 'pressure') part.pressure = v;
    else part.value[target] = v;
    const glide = (p, x) => p.setTargetAtTime(x, at, 0.008);
    if (target === 'cutoff' || target === 'pressure') glide(part.bright.offset, (part.value.cutoff - 0.5) * 7200 + part.pressure * 2400);
    if (target === 'level') glide(part.out.gain, v ** 2);
    if (target === 'vibrato') glide(part.depth.gain, v * 60);
    if (target === 'speed') glide(part.vibrato.frequency, 1 + v * 11);
    this.#changed({ type: 'moved', target, value: v });
  }
  #realtime(byte, at) {
    const { playing } = this;
    if (byte === midi.START[0]) this.playing = { on: true, tick: -1 };
    if (byte === midi.CONTINUE[0]) playing.on = true;
    if (byte === midi.STOP[0]) playing.on = false;
    if (byte !== midi.CLOCK[0] || !playing.on) return;
    playing.tick++;
    if (playing.tick % STEP_TICKS) return;
    const note = PATTERN[(playing.tick / STEP_TICKS) % PATTERN.length];
    const part = Object.values(this.parts)[0];
    if (note === null || !part) return;
    const v = this.#voice(part, note + 12, 90, at);
    this.#release(v, at + (60 / this.params['clock.tempo'] / 4) * 0.7, 0.08);
  }

  /* ---------- voices ---------- */

  #play(part, note, velocity, at) {
    this.#stop(part, note, at);
    if (part.sound.drums) return this.#drum(part, note, velocity, at);
    part.voices.set(note, this.#voice(part, note, velocity, at));
  }
  #stop(part, note, at) {
    part.kept.delete(note);
    const v = part.voices.get(note);
    if (!v) return;
    part.voices.delete(note);
    this.#release(v, at, 0.05 + part.value.release ** 2 * 3);
  }
  #voice(part, note, velocity, at) {
    const { ctx } = this;
    const { sound } = part;
    const osc = ctx.createOscillator();
    osc.type = sound.wave;
    osc.frequency.value = noteToHz(note + (sound.shift ?? 0));
    part.bend.connect(osc.detune);
    part.depth.connect(osc.detune);
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = Math.min(12000, sound.cutoff * (0.5 + velocity / 127));
    filter.Q.value = 4;
    part.bright.connect(filter.detune);
    const amp = ctx.createGain();
    const peak = sound.level * (velocity / 127) ** 1.4;
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(peak, at + sound.attack);
    amp.gain.setTargetAtTime(peak * sound.sustain, at + sound.attack, sound.decay / 4);
    osc.connect(filter).connect(amp).connect(part.out);
    osc.start(at);
    return { osc, amp };
  }
  #release({ osc, amp }, at, seconds) {
    amp.gain.cancelScheduledValues(at);
    amp.gain.setTargetAtTime(0, at, seconds / 4);
    osc.stop(at + seconds * 2);
  }
  #drum(part, note, velocity, at) {
    const { ctx } = this;
    const amp = ctx.createGain();
    const kind = note % 12 < 4 ? 'kick' : note % 12 < 8 ? 'snare' : 'hat';
    const long = { kick: 0.3, snare: 0.18, hat: 0.06 }[kind];
    amp.gain.setValueAtTime(part.sound.level * (velocity / 127), at);
    amp.gain.exponentialRampToValueAtTime(0.001, at + long);
    amp.connect(part.out);
    let src;
    if (kind === 'kick') {
      src = ctx.createOscillator();
      src.frequency.setValueAtTime(160, at);
      src.frequency.exponentialRampToValueAtTime(45, at + 0.12);
      src.connect(amp);
    } else {
      src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = kind === 'hat' ? 'highpass' : 'bandpass';
      filter.frequency.value = kind === 'hat' ? 7000 : 1800;
      src.connect(filter).connect(amp);
    }
    src.start(at);
    src.stop(at + long);
  }

  /* ---------- for the screens ---------- */

  get active() { return this.held.length > 0 || this.beat.on || Object.values(this.parts).some((p) => p.kept.size); }
  // The pitch, when there is exactly one.
  get hz() {
    const part = this.parts[this.channel];
    if (this.held.length !== 1 || this.beat.on || !part || part.sound.drums) return null;
    return noteToHz(this.held[0] + (part.sound.shift ?? 0)) * 2 ** (midi.bendCents(part.lastBend, part.range) / 1200);
  }
}
