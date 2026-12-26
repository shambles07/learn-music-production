// The harmonics lab: build waves out of sine waves before touching a synthesizer.

import { harmonicAmp, sumHarmonics, hzToNoteName } from './dsp.js';
import { h, fitCanvas, css, waveColour, onWheel, rectOf } from './ui.js';
import { waveIcon } from './icons.js';
import { EarTest } from './ear-test.js';

const MIN_HZ = 55;
const MAX_HZ = 880;
const WAVES = [['sine', 'Sine'], ['triangle', 'Triangle'], ['sawtooth', 'Sawtooth'], ['square', 'Square']];
const INTERVALS = [
  'the fundamental, the note you name', 'one octave up', 'an octave and a fifth up', 'two octaves up',
  'two octaves and a major third up', 'two octaves and a fifth up',
  'two octaves and a slightly flat minor seventh up', 'three octaves up', 'three octaves and a major second up',
  'three octaves and a major third up', 'three octaves and a note between the piano keys', 'three octaves and a fifth up',
  'three octaves and another note between the keys', 'three octaves and a slightly flat minor seventh up',
  'three octaves and a major seventh up', 'four octaves up',
];

export class Lab {
  constructor(root, engine, onEvent) {
    this.engine = engine;
    this.onEvent = onEvent; // tells the lesson what the learner did
    this.canvas = h('canvas', { class: 'screen lab-wave', 'data-key': 'lab.wave', 'aria-label': 'The wave you are building', role: 'img' });
    this.caption = h('p', { class: 'lab-caption', 'aria-live': 'polite' });
    this.playBtn = h('button', { type: 'button', class: 'play', 'data-key': 'lab.play', onclick: () => this.play(!this.playing) });
    this.hz = this.#slider('lab.hz', 'Frequency', 0, 1000, (v) => this.setHz(MIN_HZ * (MAX_HZ / MIN_HZ) ** (v / 1000)));
    this.amp = this.#slider('lab.amp', 'Amplitude', 0, 100, (v) => this.setAmp(v / 100));
    this.waves = h('div', { class: 'options wide', 'data-key': 'lab.waves', role: 'group', 'aria-label': 'Wave shape' });
    this.count = this.#slider('lab.count', 'Harmonics used', 1, 32, (v) => {
      this.used = v;
      this.useWave(this.wave ?? 'sawtooth');
    });
    this.bars = h('div', { class: 'bars' });
    this.ear = new EarTest(this, (total) => onEvent(`quiz:${total}`));
    this.board = h('div', { class: 'lab' },
      this.canvas, this.caption,
      h('div', { class: 'lab-controls' }, this.playBtn, this.hz.el, this.amp.el, this.count.el),
      this.waves, this.bars, this.ear.el);
    root.append(this.board);
    this.#dragWave();
    this.#paintBars();
  }

  #slider(key, label, min, max, set) {
    const input = h('input', { type: 'range', min, max, step: 1, oninput: () => set(+input.value) });
    const value = h('output');
    return { input, value, el: h('label', { class: 'slider', 'data-key': key }, h('span', { class: 'label' }, label), input, value) };
  }

  /* ---------- lesson setup ---------- */

  // bench: what snapshot() gave, to carry on from there
  open(config, bench) {
    this.config = config;
    this.canvas.classList.toggle('draggable', !!config.drag);
    this.amp.el.hidden = !config.drag;
    this.count.el.hidden = !config.count;
    this.waves.hidden = !config.waves;
    this.bars.hidden = !config.bars;
    this.ear.el.hidden = !config.quiz;

    this.waves.replaceChildren(...WAVES.map(([w, name]) =>
      h('button', { type: 'button', 'data-wave': w, onclick: () => this.useWave(w) }, h('span', { class: 'wave', html: waveIcon(w) }), name)));
    this.bars.classList.toggle('many', config.bars > 16);
    this.bars.replaceChildren(...(config.bars ? Array.from({ length: config.bars }, (_, i) => this.#bar(i)) : []));
    this.ear.reset();
    this.reset();
    const { f0, level, used, solo, wave, amps } = bench ?? {};
    if (amps?.length !== this.amps.length || ![f0, level, used, solo, ...amps].every(Number.isFinite) || amps.some((a) => Math.abs(a) > 1)) return;
    Object.assign(this, { used, solo, amps, wave: WAVES.some(([w]) => w === wave) ? wave : null });
    this.setHz(f0);
    this.setAmp(level);
  }
  // Nothing during the ear test, which borrows all of this for its mystery waves.
  snapshot() {
    const { f0, level, used, solo, wave, amps } = this;
    return this.ear.active ? null : { f0, level, used, solo, wave, amps };
  }
  close() {
    this.ear.leave();
    this.play(false);
  }

  #bar(i) {
    const n = i + 1;
    const well = h('div', {
      class: 'well', role: 'slider', tabindex: 0, 'data-i': i, 'aria-label': `Harmonic ${n} strength`,
      'aria-valuemin': 0, 'aria-valuemax': 100,
      onkeydown: (e) => {
        const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key];
        if (!step) return;
        e.preventDefault();
        this.setBar(i, Math.abs(this.amps[i]) + step);
      },
    }, h('i'));
    onWheel(well, (d) => this.setBar(i, Math.abs(this.amps[i]) + d));
    const number = this.config.solo
      ? h('button', { type: 'button', 'aria-label': `Hear harmonic ${n} alone`, 'aria-pressed': false, 'data-key': `lab.solo${n}`, onclick: () => this.setSolo(n) }, n)
      : h('span', {}, n);
    return h('div', { class: `bar ${n % 2 ? 'odd' : 'even'}`, 'data-key': `lab.h${n}` }, well, number);
  }

  // Draw across the bars in one stroke, like painting.
  #paintBars() {
    let painting = false;
    const paint = (e) => {
      const wells = [...this.bars.querySelectorAll('.well')];
      const i = wells.findIndex((w) => {
        const r = rectOf(w.parentElement);
        return e.clientX >= r.left && e.clientX < r.right;
      });
      if (i < 0) return;
      const r = rectOf(wells[i]);
      const v = (r.bottom - e.clientY) / r.height;
      this.setBar(i, v < 0.04 ? 0 : v);
    };
    this.bars.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.well')) return;
      painting = true;
      this.bars.setPointerCapture(e.pointerId);
      paint(e);
    });
    this.bars.addEventListener('pointermove', (e) => painting && paint(e));
    this.bars.addEventListener('lostpointercapture', () => (painting = false));
  }

  #dragWave() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.config.drag) return;
      this.canvas.setPointerCapture(e.pointerId);
      const from = { x: e.clientX, y: e.clientY, hz: this.f0, level: this.level };
      const move = (m) => {
        this.setHz(from.hz * 2 ** ((m.clientX - from.x) / 180));
        this.setAmp(Math.max(0.05, from.level + (from.y - m.clientY) / 160)); // never lose sight of the wave
      };
      this.canvas.addEventListener('pointermove', move);
      this.canvas.addEventListener('lostpointercapture', () => this.canvas.removeEventListener('pointermove', move), { once: true });
    });
  }

  /* ---------- actions ---------- */

  play(on) {
    this.playing = on;
    if (on) this.onEvent('play');
    this.#update();
  }
  setHz(hz) {
    this.f0 = Math.min(MAX_HZ, Math.max(MIN_HZ, hz));
    this.#update();
  }
  setAmp(v) {
    this.level = Math.min(1, Math.max(0, v));
    this.#update();
  }
  setBar(i, v) {
    this.solo = 0;
    this.wave = null;
    this.amps[i] = Math.min(1, Math.max(0, v)) * (Math.sign(this.amps[i]) || 1);
    this.#update();
  }
  setSolo(n) {
    this.solo = this.solo === n ? 0 : n;
    if (this.solo) this.onEvent(`solo:${n}`);
    if (!this.playing) return this.play(true);
    this.#update();
  }
  useWave(w) {
    this.wave = w;
    this.solo = 0;
    this.amps = this.amps.map((_, i) => (i < this.used ? harmonicAmp(w, i + 1) : 0));
    if (this.playing) this.onEvent(`wave:${w}`);
    this.#update();
  }

  #update() {
    const { engine } = this;
    const heard = this.solo ? this.amps.map((_, i) => +(i + 1 === this.solo)) : this.amps;
    engine.setLabHarmonics(heard);
    engine.setLabTone(this.f0, this.playing ? this.level * 0.9 : 0);

    this.playBtn.textContent = this.playing ? 'Stop' : 'Play sound';
    this.playBtn.setAttribute('aria-pressed', this.playing);
    this.hz.input.value = (1000 * Math.log(this.f0 / MIN_HZ)) / Math.log(MAX_HZ / MIN_HZ);
    this.hz.value.textContent = `${Math.round(this.f0)} Hz · ${hzToNoteName(this.f0)}`;
    this.amp.input.value = this.level * 100;
    this.amp.value.textContent = `${Math.round(this.level * 100)}%`;
    this.count.input.value = this.used;
    this.count.value.textContent = this.used;
    for (const b of this.waves.children) b.setAttribute('aria-pressed', b.dataset.wave === this.wave);
    [...this.bars.children].forEach((bar, i) => {
      const v = Math.abs(this.amps[i]);
      const well = bar.querySelector('.well');
      well.style.setProperty('--v', v);
      well.setAttribute('aria-valuenow', Math.round(v * 100));
      bar.classList.toggle('off', !!this.solo && this.solo !== i + 1);
      bar.querySelector('button')?.setAttribute('aria-pressed', this.solo === i + 1);
    });
    this.caption.textContent = this.#describe();
  }

  #describe() {
    if (this.solo) return `Harmonic ${this.solo}: ${Math.round(this.f0 * this.solo)} Hz, ${INTERVALS[this.solo - 1]}.`;
    if (this.config.drag) return `One cycle takes ${(1000 / this.f0).toFixed(1)} ms and repeats ${Math.round(this.f0)} times each second.`;
    const on = this.amps.map((a, i) => (Math.abs(a) > 0.001 ? i + 1 : 0)).filter(Boolean);
    if (!on.length) return 'Every harmonic is at zero, so there is nothing to hear.';
    if (on.length === 1) return `One sine wave at ${Math.round(this.f0 * on[0])} Hz.`;
    return `${on.length} sine waves added together. Bold line: the result. Thin lines: the ingredients.`;
  }

  /* ---------- for the ear test ---------- */

  // Play a shape without counting it as something the learner built.
  preview(wave, hz, level) {
    this.solo = 0;
    this.wave = null;
    this.previewing = wave;
    this.f0 = hz;
    this.level = level;
    this.amps = this.amps.map((_, i) => harmonicAmp(wave, i + 1));
    this.playing = true;
    this.#update();
  }
  // Back to how the lesson began.
  reset() {
    this.f0 = 110;
    this.level = 0.6;
    this.used = this.config.count ? 1 : 32;
    this.solo = 0;
    this.wave = 'sine';
    this.previewing = null;
    this.amps = Array.from({ length: this.config.bars ?? 1 }, (_, i) => harmonicAmp('sine', i + 1));
    this.playing = false;
    this.#update();
  }
  get colour() { return this.wave ?? this.previewing; }

  /* ---------- drawing ---------- */

  tick() {
    const { g, w, h: ht } = fitCanvas(this.canvas);
    g.clearRect(0, 0, w, ht);
    const mid = ht / 2;
    if (document.body.classList.contains('mystery')) {
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.font = `700 ${Math.min(96, ht * 0.6)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', w / 2, mid);
      return;
    }
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.fillRect(0, mid, w, 1);
    // The window shows a fixed stretch of time in the sine lesson, two cycles elsewhere.
    const cycles = this.config.drag ? this.f0 * 0.02 : 2;
    const amps = this.amps;
    let peak = 1;
    for (let i = 0; i < 128; i++) peak = Math.max(peak, Math.abs(sumHarmonics(amps, (i / 128) * 2 * Math.PI)));
    const size = (mid - 10) * (this.config.drag ? this.level : 0.95 / peak);
    const line = (f, colour, width, alpha) => {
      g.beginPath();
      for (let x = 0; x <= w; x += 1.5) g.lineTo(x, mid - size * f((x / w) * cycles * 2 * Math.PI));
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.globalAlpha = alpha;
      g.lineJoin = 'round';
      g.stroke();
      g.globalAlpha = 1;
    };
    const live = amps.filter((a) => Math.abs(a) > 0.001).length;
    if (live > 1) {
      amps.forEach((a, i) => {
        if (Math.abs(a) < 0.001) return;
        const on = this.solo === i + 1;
        line((p) => a * Math.sin((i + 1) * p), css(i % 2 ? '--even' : '--odd'), on ? 3 : 1.25, on ? 1 : this.solo ? 0.15 : 0.6);
      });
    }
    if (this.solo && live <= 1) line((p) => Math.sin(this.solo * p), css(this.solo % 2 ? '--odd' : '--even'), 3, 1);
    line((p) => sumHarmonics(amps, p), this.colour ? waveColour(this.colour) : '#fff', 3, this.solo ? 0.25 : 1);
  }
}
