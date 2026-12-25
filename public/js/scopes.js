// The three screens: waveform, harmonics (spectrum) and spectrogram.

import { fitCanvas, css } from './ui.js';
import { filterMagnitude } from './dsp.js';

const LOW = 30;
const HIGH = 16000;
const FLOOR = -92; // dB at the bottom of the screens
const CEIL = -8;
const SCROLL = 80; // spectrogram speed, px per second

const unit = (db) => Math.min(1, Math.max(0, (db - FLOOR) / (CEIL - FLOOR)));

// Dark blue -> violet -> red -> amber -> cream: brighter always means louder.
const HEAT = (() => {
  const stops = [[0, 11, 12, 15], [0.3, 52, 42, 122], [0.58, 209, 52, 91], [0.8, 255, 182, 39], [1, 255, 248, 214]];
  return Array.from({ length: 256 }, (_, i) => {
    const t = i / 255;
    const k = stops.findIndex((s) => s[0] >= t) || 1;
    const [a, b] = [stops[k - 1], stops[k]];
    const m = (t - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * m);
  });
})();

export class Scopes {
  constructor(engine, canvases) {
    this.engine = engine;
    this.canvases = canvases;
    const analyser = (fftSize, smoothing) => {
      const a = engine.ctx.createAnalyser();
      a.fftSize = fftSize;
      a.smoothingTimeConstant = smoothing;
      engine.mix.connect(a);
      return a;
    };
    this.fast = analyser(4096, 0);
    this.fine = analyser(8192, 0.55);
    this.wave = new Float32Array(this.fine.fftSize);
    this.fastDb = new Float32Array(this.fast.frequencyBinCount);
    this.fineDb = new Float32Array(this.fine.frequencyBinCount);
    this.level = 0;
    this.owed = 0;
    this.odd = css('--odd');
    this.even = css('--even');
  }

  // f0: the pitch being played, or null when there is no single one. filter: {plan, fc} to overlay, or null.
  // peak: how far an envelope can push fc, or null. colour: for the waveform. A hidden screen has no width and is skipped.
  tick(dt, f0, filter, colour) {
    this.fine.getFloatTimeDomainData(this.wave);
    this.fine.getFloatFrequencyData(this.fineDb);
    this.fast.getFloatFrequencyData(this.fastDb);
    let sum = 0;
    const n = 2048;
    for (let i = this.wave.length - n; i < this.wave.length; i++) sum += this.wave[i] ** 2;
    this.level = Math.sqrt(sum / n);
    const { wave, spectrum, spectrogram } = this.canvases;
    if (wave.clientWidth) this.#drawWave(f0, colour);
    if (spectrum.clientWidth) this.#drawSpectrum(f0, filter);
    if (spectrogram.clientWidth) this.#drawSpectrogram(dt);
  }

  #drawWave(f0, colour) {
    const { g, w, h } = fitCanvas(this.canvases.wave);
    const { wave } = this;
    const period = this.engine.ctx.sampleRate / (f0 ?? 100); // no single pitch: show 30 ms
    const span = Math.min(period * 3, wave.length * 0.7);

    // Lock the picture still: measure the phase of the fundamental and start on its upswing.
    const begin = wave.length - Math.ceil(span + period) - 2;
    const count = Math.round(Math.max(1, Math.floor(span / period)) * period);
    let re = 0;
    let im = 0;
    for (let i = 0; i < count; i++) {
      const a = (2 * Math.PI * i) / period;
      re += wave[begin + i] * Math.cos(a);
      im += wave[begin + i] * Math.sin(a);
    }
    const turn = Math.atan2(re, im) / (2 * Math.PI); // phase of a sine, in cycles
    const start = begin + (((1 - turn) % 1) * period);

    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.09)';
    g.fillRect(0, h / 2, w, 1);
    for (const k of [1, 2]) g.fillRect((w * k) / 3, 0, 1, h);
    g.beginPath();
    for (let x = 0; x <= w; x++) {
      const p = Math.max(0, start) + (x / w) * span;
      const i = Math.floor(p);
      const v = wave[i] + ((wave[i + 1] ?? wave[i]) - wave[i]) * (p - i);
      g.lineTo(x, h / 2 - v * h * 0.46);
    }
    g.strokeStyle = colour;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.stroke();
  }

  #drawSpectrum(f0, filter) {
    const { g, w, h } = fitCanvas(this.canvases.spectrum);
    const base = h - 15;
    const xOf = (f) => (Math.log(f / LOW) / Math.log(HIGH / LOW)) * w;
    const binHz = this.engine.ctx.sampleRate / this.fine.fftSize;
    g.clearRect(0, 0, w, h);
    g.font = '600 10px system-ui, sans-serif';
    g.textAlign = 'center';
    for (const [f, t] of [[100, '100'], [1000, '1k'], [10000, '10k']]) {
      g.fillStyle = 'rgba(255,255,255,.09)';
      g.fillRect(xOf(f), 0, 1, base);
      g.fillStyle = 'rgba(255,255,255,.6)';
      g.fillText(t, xOf(f), h - 4);
    }

    if (!f0) {
      g.beginPath();
      g.moveTo(0, base);
      for (let x = 0; x <= w; x++) {
        const bin = (LOW * (HIGH / LOW) ** (x / w)) / binHz;
        const next = (LOW * (HIGH / LOW) ** ((x + 1) / w)) / binHz;
        let db = -200;
        for (let i = Math.floor(bin); i <= Math.max(bin, next - 1); i++) db = Math.max(db, this.fineDb[i]);
        g.lineTo(x, base - unit(db) * (base - 6));
      }
      g.lineTo(w, base);
      g.fillStyle = this.odd;
      g.fill();
    }

    let lastLabel = -20;
    for (let n = 1; f0 && n * f0 < HIGH; n++) {
      const x = xOf(n * f0);
      const bin = Math.round((n * f0) / binHz);
      const top = unit(Math.max(this.fineDb[bin - 1] ?? -200, this.fineDb[bin], this.fineDb[bin + 1])) * (base - 14);
      if (top < 1) continue;
      const wide = Math.max(1, Math.min(7, (xOf((n + 1) * f0) - x) * 0.6));
      g.fillStyle = n % 2 ? this.odd : this.even;
      g.fillRect(x - wide / 2, base - top, wide, top);
      if (x - lastLabel > 13) {
        g.fillText(n, x, base - top - 4);
        lastLabel = x;
      }
    }

    for (const [fc, colour] of filter ? [[filter.peak, css('--m-envelope')], [filter.fc, '#fff']] : []) {
      if (!fc) continue;
      g.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const f = LOW * (HIGH / LOW) ** (x / w);
        const db = 20 * Math.log10(filterMagnitude(filter.plan, f, fc) + 1e-9);
        g.lineTo(x, Math.min(base, base * 0.3 - (db / (CEIL - FLOOR)) * base));
      }
      g.strokeStyle = colour;
      g.lineWidth = 1.5;
      g.setLineDash([5, 4]);
      g.stroke();
      g.setLineDash([]);
    }
  }

  #drawSpectrogram(dt) {
    const canvas = this.canvases.spectrogram;
    const { g, dpr, resized } = fitCanvas(canvas, true);
    const { width: W, height: H } = canvas;
    if (!W || !H) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (resized) {
      g.globalCompositeOperation = 'destination-over'; // behind whatever history was kept
      g.fillStyle = `rgb(${HEAT[0]})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      this.column = g.createImageData(1, H);
    }
    this.owed += dt * SCROLL * dpr;
    const step = Math.min(W, Math.floor(this.owed));
    if (step < 1) return;
    this.owed -= step;
    const binHz = this.engine.ctx.sampleRate / this.fast.fftSize;
    const px = this.column.data;
    for (let y = 0; y < H; y++) {
      const pos = (LOW * (HIGH / LOW) ** (1 - y / H)) / binHz;
      const i = Math.floor(pos);
      const db = this.fastDb[i] + (this.fastDb[i + 1] - this.fastDb[i]) * (pos - i);
      const c = HEAT[Math.round(unit(Number.isFinite(db) ? db : -200) * 255)];
      px.set([c[0], c[1], c[2], 255], y * 4);
    }
    g.drawImage(canvas, -step, 0);
    for (let x = W - step; x < W; x++) g.putImageData(this.column, x, 0);
  }
}
