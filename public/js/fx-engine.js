// Sound for the effects page: something to listen to, sent through a chain of effects.

import { createMaster, openAudio } from './master.js';
import { createKit, UNITS } from './fx-units.js';
import { renderSound, pluck } from './fx-dsp.js';

// Steady tones have a pitch, so the screens can freeze them. The others are loops.
export const SOURCES = {
  sine: { label: 'Sine', hz: 200, level: 0.5, tip: 'One pure 200 Hz tone. Each cycle lasts exactly 5 ms.' },
  saw: { label: 'Saw', hz: 110, level: 0.35, tip: 'A steady 110 Hz saw, with every harmonic.' },
  noise: { label: 'Noise', level: 0.4, tip: 'Every frequency at once, so nothing an effect removes can hide.' },
  riff: { label: 'Guitar', level: 0.9, tip: 'A plucked string riff.' },
  chords: { label: 'Chords', level: 0.8, tip: 'Three slow synth chords.' },
  stab: { label: 'Stab', level: 0.9, tip: 'One short chord, then silence, so you can hear what is left behind.' },
  beat: { label: 'Drums', level: 0.9, tip: 'A simple drum loop.' },
  bass: { label: 'Bass', level: 0.8, tip: 'Three oscillators playing a bass line, with no filter yet.' },
};

const PLUCK_NOTE = 60;

export class FxEngine extends EventTarget {
  constructor(ctx = openAudio()) {
    super();
    this.ctx = ctx;
    this.master = createMaster(ctx);
    this.mix = this.master.mix;
    this.params = { 'src.kind': 'sine' };
    this.playing = false;
    this.held = [];
    this.voices = new Map();
    this.sounds = {};
    this.chain = [];

    const kit = createKit(ctx);
    this.kit = kit;
    this.input = new GainNode(ctx, { channelCount: 1, channelCountMode: 'explicit' }); // every source here is mono
    this.send = kit.gain(); // only this is rewired, so the screens can stay attached to `input`
    this.input.connect(this.send);
    this.out = kit.gain();
    this.out.connect(this.mix);
    this.units = {};
    for (const [id, spec] of Object.entries(UNITS)) {
      this.units[id] = spec.build(kit);
      for (const [name, c] of Object.entries(spec.controls)) {
        this.params[`${id}.${name}`] = c.value;
        this.units[id].set(name, c.value);
      }
    }
  }

  get now() { return this.ctx.currentTime; }
  get active() { return this.playing || this.held.length > 0; }
  // The pitch to freeze the screens on, if what is playing has one.
  get hz() { return this.held.length ? null : SOURCES[this.params['src.kind']].hz ?? null; }

  setVolume(v) { this.master.setVolume(v); }
  #changed(detail) { this.dispatchEvent(new CustomEvent('change', { detail })); }

  set(key, value) {
    if (this.params[key] === value) return;
    this.params[key] = value;
    if (key === 'src.kind') {
      if (this.playing) this.#startSource();
    } else {
      const [id, name] = key.split('.');
      this.units[id].set(name, value);
    }
    this.#changed({ type: 'param', key, value });
  }

  /* ---------- things to listen to ---------- */

  #buffer(name, make) {
    return (this.sounds[name] ??= (() => {
      const data = make(this.ctx.sampleRate);
      const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.copyToChannel(data, 0);
      return b;
    })());
  }

  #startSource() {
    this.#stopSource();
    const kind = this.params['src.kind'];
    const { hz, level } = SOURCES[kind];
    const node = hz
      ? new OscillatorNode(this.ctx, { type: kind === 'saw' ? 'sawtooth' : 'sine', frequency: hz })
      : new AudioBufferSourceNode(this.ctx, { buffer: this.#buffer(kind, (sr) => renderSound(kind, sr)), loop: true });
    const fade = this.kit.gain(0);
    this.kit.glide(fade.gain, level, 0.008);
    node.connect(fade).connect(this.input);
    node.start();
    this.source = { node, fade };
  }
  #stopSource() {
    if (!this.source) return;
    this.kit.glide(this.source.fade.gain, 0, 0.01);
    this.source.node.stop(this.now + 0.08);
    this.source = null;
  }
  setPlaying(on) {
    if (this.playing === on) return;
    this.playing = on;
    if (on) this.#startSource();
    else this.#stopSource();
    this.#changed({ type: 'play', on });
  }

  // The keyboard plays plucked strings, as many at once as you like.
  noteOn(note, velocity = 127) {
    this.noteOff(note, true);
    const node = new AudioBufferSourceNode(this.ctx, {
      buffer: this.#buffer('pluck', (sr) => pluck(440 * 2 ** ((PLUCK_NOTE - 69) / 12), 3, sr)), playbackRate: 2 ** ((note - PLUCK_NOTE) / 12),
    });
    const level = this.kit.gain((0.8 * velocity) / 127);
    node.connect(level).connect(this.input);
    node.start();
    this.voices.set(note, { node, level });
    this.held.push(note);
    this.#changed({ type: 'note', note });
  }
  noteOff(note, silent = false) {
    const v = this.voices.get(note);
    if (!v) return;
    this.kit.glide(v.level.gain, 0, 0.06);
    v.node.stop(this.now + 0.4);
    this.voices.delete(note);
    this.held = this.held.filter((n) => n !== note);
    if (!silent) this.#changed({ type: 'noteoff', note });
  }
  allNotesOff() { for (const n of [...this.held]) this.noteOff(n); }

  clap() {
    this.#burst(this.input, 1.6);
    this.#changed({ type: 'clap' });
  }
  // Move the speaker ('from') or the listener ('to') in the room.
  place(who, spot) {
    this.units.room.place(who, spot);
    this.#changed({ type: 'place', who });
  }
  // Knock directly on a spring or a plate. strength 0..1.
  strike(id, strength) {
    this.#burst(this.units[id].strikeAt, 0.3 + strength * 3);
    this.#changed({ type: 'strike', id, strength });
  }
  #burst(target, level) {
    const node = new AudioBufferSourceNode(this.ctx, { buffer: this.#buffer('clap', (sr) => renderSound('clap', sr)) });
    node.connect(this.kit.gain(level)).connect(target);
    node.start();
  }

  /* ---------- the chain ---------- */

  // Dips the sound for a moment while the cables move, so there is no click.
  setChain(ids) {
    for (const id of ids) this.units[id].wake?.();
    this.kit.glide(this.out.gain, 0, 0.004);
    clearTimeout(this.rewiring);
    this.rewiring = setTimeout(() => {
      this.send.disconnect();
      for (const id of this.chain) {
        this.units[id].out.disconnect();
        this.units[id].out.connect(this.kit.silent); // its echoes die away unheard, and do not wait for its return
      }
      this.chain = ids;
      let tail = this.send;
      for (const id of ids) {
        tail.connect(this.units[id].in);
        tail = this.units[id].out;
        tail.disconnect();
      }
      tail.connect(this.out);
      this.kit.glide(this.out.gain, 1, 0.01);
    }, 25);
  }
}
