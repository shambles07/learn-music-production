// What a module shows besides its knobs and jacks: small screens, readouts and lamps.
//
// FACES[type]({ id, body, engine, unit, p, controls, roomy }) puts them in the module's body once, and returns a function
// that brings them up to date every frame. unit: the module's sound (module-sounds.js). p(name): where one of its
// knobs stands. roomy: this is the Lab, where a module has all its parts.

import { MODULES, idOf, typeOf } from './modules.js';
import { clockHigh, hzToNoteName, filterMagnitude, harmonicAmp, lfoAt, noteToVolts, toNorm } from './dsp.js';
import { h, fitCanvas, css, reducedMotion, showPush, waveColour } from './ui.js';
import { waveIcon } from './icons.js';
import { view } from './view.js';

// A canvas between the buttons and the knobs. draw(g, w, ht) gets a context in CSS pixels.
function screen(body, draw) {
  const canvas = h('canvas', { class: 'screen', 'aria-hidden': 'true' });
  body.insertBefore(canvas, body.querySelector('.knobs'));
  return () => {
    if (!canvas.clientWidth) return; // minimized
    const { g, w, h: ht } = fitCanvas(canvas, false, Math.max(1, view.rack.zoom)); // sharp when zoomed in
    g.clearRect(0, 0, w, ht);
    draw(g, w, ht);
  };
}
// Listen in on a node.
function tapOf(engine, key, size = 2048) {
  const tap = engine.ctx.createAnalyser();
  tap.fftSize = size;
  engine.io[key].connect(tap);
  return { tap, data: new Float32Array(size) };
}

const envelope = ({ body, engine, unit }) => screen(body, (g, w, ht) => {
  const st = unit.stages();
  // Square-root widths keep a 5 ms attack visible beside a 4 s release.
  const parts = [['delay', st.delay], ['a', st.attack], ['h', st.hold], ['d', st.decay], ['s', st.oneShot ? 0 : 0.25], ['r', st.release]]
    .map(([stage, secs]) => ({ stage, letter: stage[0].toUpperCase(), secs, size: secs ? Math.sqrt(secs) + 0.12 : 0 }));
  const total = parts.reduce((s, p) => s + p.size, 0);
  const pad = 6;
  let x = pad;
  for (const p of parts) {
    p.x = x;
    p.w = (p.size / total) * (w - pad * 2);
    x += p.w;
  }
  const y = (v) => ht - 14 - v * (ht - 22);
  const level = [() => 0, (t) => t, () => 1,
    (t) => st.sustain + (1 - st.sustain) * Math.exp(-4.6 * t), () => st.sustain, (t) => st.sustain * Math.exp(-4.6 * t)];

  // Each stage in the colour of its own knob.
  g.lineWidth = 2;
  g.lineCap = 'round';
  parts.forEach((p, i) => {
    if (!p.w) return;
    g.beginPath();
    for (let k = 0; k <= 16; k++) g.lineTo(p.x + (p.w * k) / 16, y(level[i](k / 16)));
    g.strokeStyle = css(`--stage-${p.stage}`);
    g.stroke();
  });

  g.font = '600 10px system-ui, sans-serif';
  g.textAlign = 'center';
  for (const p of parts) {
    if (!p.w) continue;
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fillRect(p.x, 4, 1, ht - 16);
    g.fillStyle = css(`--stage-${p.stage}`);
    if (p.w > 8) g.fillText(p.letter, p.x + p.w / 2, ht - 3);
  }

  // The travelling dot: where this envelope is right now.
  const e = unit.state;
  let t = engine.now - e.t0;
  const v = unit.level();
  let at = null;
  if (e.open) {
    at = parts[4].x + parts[4].w;
    for (const i of [0, 1, 2, 3]) {
      if (t < parts[i].secs) {
        at = parts[i].x + (parts[i].w * t) / parts[i].secs;
        break;
      }
      t -= parts[i].secs;
    }
    if (at === parts[4].x + parts[4].w && !st.oneShot) at = parts[4].x + parts[4].w * Math.min(1, t);
    if (st.oneShot && v < 0.004) at = null;
  } else if (v > 0.004) at = parts[5].x + parts[5].w * Math.min(1, t / st.release);
  if (at !== null) {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(at, y(v), 4.5, 0, 7);
    g.fill();
  }
});

export const FACES = {
  keys({ body, engine }) {
    const volts = h('b');
    const lamp = h('b', { class: 'lamp' });
    body.append(h('dl', { class: 'meters' }, h('dt', {}, 'Pitch'), h('dd', {}, volts), h('dt', {}, 'Gate'), h('dd', {}, lamp)));
    return () => {
      volts.textContent = `${engine.volts < 0 ? '−' : ''}${Math.abs(engine.volts).toFixed(2)} V`;
      lamp.textContent = engine.gateOpen ? 'ON' : 'off';
      lamp.classList.toggle('on', engine.gateOpen);
    };
  },

  vco({ body, unit }) {
    const lcd = h('p', { class: 'lcd' });
    body.append(lcd);
    return () => {
      const hz = unit.hz();
      lcd.textContent = `${hz.toFixed(1)} Hz · ${hzToNoteName(hz)}`;
    };
  },

  out({ body }) {
    const cone = h('div', { class: 'cone', 'aria-hidden': 'true' }, h('i'));
    body.append(cone);
    return (level) => cone.style.setProperty('--push', reducedMotion.matches ? 0 : Math.min(1, level * 1.6));
  },

  mult({ body }) { body.append(h('div', { class: 'fan', role: 'img', 'aria-label': 'In goes to A, B and C', html: waveIcon('threefold') })); },

  seq({ unit, controls }) {
    let shown;
    return () => {
      const step = unit.step();
      if (step === shown) return;
      shown = step;
      for (let i = 0; i < 8; i++) controls[`s${i + 1}`].el.classList.toggle('now', i === step);
    };
  },

  // Dim bars: the harmonics the oscillator sends in. Bright bars: what the filter lets through.
  // The arrow and dashed line show how far a full envelope pushes the cutoff, and which way.
  vcf({ id, body, engine, unit, p, controls }) {
    const dial = controls.cutoff.el.querySelector('.dial');
    return screen(body, (g, w, ht) => {
      const plan = unit.plan();
      const [fc, rest, peak] = [unit.hz(), unit.rest(), unit.peak()];
      const [LOW, HIGH] = [30, 18000];
      const xOf = (f) => Math.max(0, Math.min(w, (Math.log(f / LOW) / Math.log(HIGH / LOW)) * w));
      const yOf = (db) => Math.min(ht + 4, ht * 0.42 - (db / 60) * ht);
      const gain = (f, cut) => 20 * Math.log10(filterMagnitude(plan, f, cut) + 1e-9);
      const curve = (cut) => {
        const at = [];
        for (let x = 0; x <= w; x += 2) at.push([x, yOf(gain(LOW * (HIGH / LOW) ** (x / w), cut))]);
        return at;
      };
      const line = (points, colour, dash = []) => {
        g.beginPath();
        for (const q of points) g.lineTo(...q);
        g.strokeStyle = colour;
        g.setLineDash(dash);
        g.stroke();
        g.setLineDash([]);
      };
      const [blue, green] = [css('--even'), css('--m-envelope')];

      const source = idOf(engine.cables.get(`${id}.in`) ?? '');
      if (typeOf(source) === 'vco') {
        const f0 = engine.units[source].hz();
        const wave = engine.params[`${source}.wave`];
        for (let n = 1; n * f0 < HIGH; n++) {
          const amp = Math.abs(wave === 'square' ? Math.sin(Math.PI * n * engine.params[`${source}.width`]) / n : harmonicAmp(wave, n));
          if (amp < 0.001) continue;
          const db = 20 * Math.log10(amp);
          const x = xOf(n * f0);
          const wide = Math.max(1, Math.min(4, (xOf((n + 1) * f0) - x) * 0.55));
          for (const [top, colour] of [[yOf(db), 'rgba(255,255,255,.17)'], [yOf(db + gain(n * f0, fc)), css('--odd')]]) {
            g.fillStyle = colour;
            g.fillRect(x - wide / 2, top, wide, Math.max(0, ht - top));
          }
        }
      }

      g.lineWidth = 1.5;
      if (peak) {
        const [from, to] = [curve(rest), curve(peak)];
        g.beginPath();
        for (const q of [...from, ...to.reverse()]) g.lineTo(...q);
        g.globalAlpha = 0.16;
        g.fillStyle = green;
        g.fill();
        g.globalAlpha = 1;
        line(to, green, [4, 3]);
        const [a, b] = [xOf(rest), xOf(peak)];
        const way = Math.sign(b - a);
        line([[a, 5], [a, 15]], green);
        line([[a, 10], [b, 10]], green);
        if (way) line([[b - way * 5, 6], [b, 10], [b - way * 5, 14]], green);
      }
      g.lineWidth = 2;
      line(curve(fc), blue);

      // The same push, as a ring around the Cutoff knob.
      const spec = MODULES.vcf.controls.cutoff;
      const turn = (f) => Math.max(0, Math.min(1, toNorm(spec, f)));
      const moved = !!peak || Math.abs(Math.log2(fc / p('cutoff'))) > 0.01;
      showPush(dial, turn(rest), turn(peak ?? rest), moved ? turn(fc) : undefined);
    });
  },

  // Left to right: the keyboard from C1 to C7. Up: the voltage that comes out.
  track: ({ id, body, engine, unit, p }) => screen(body, (g, w, ht) => {
    const [low, high] = [noteToVolts(24), noteToVolts(96)];
    const xOf = (v) => ((v - low) / (high - low)) * w;
    const yOf = (v) => ht / 2 - (Math.max(-4, Math.min(4, v)) / 4) * (ht / 2 - 7);
    g.fillStyle = 'rgba(255,255,255,.1)';
    for (let v = low; v <= high; v++) g.fillRect(xOf(v), 0, 1, ht);
    g.fillStyle = 'rgba(255,255,255,.28)';
    g.fillRect(0, ht / 2, w, 1);
    g.fillStyle = css('--accent');
    g.fillRect(xOf(noteToVolts(Math.round(p('pivot')))), 0, 1, ht);
    g.beginPath();
    for (let x = 0; x <= w; x++) g.lineTo(x, yOf(unit.volts(low + (x / w) * (high - low))));
    g.strokeStyle = '#6fc494';
    g.lineWidth = 2;
    g.stroke();
    if (!engine.cables.has(`${id}.in`)) return;
    const v = engine.inputLevel(`${id}.in`);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(xOf(v), yOf(unit.volts(v)), 4.5, 0, 7);
    g.fill();
  }),

  // The note, then its repeats, over two seconds.
  echo: ({ body, unit, p }) => screen(body, (g, w, ht) => {
    const gap = unit.seconds();
    const bar = (secs, level, colour) => {
      g.fillStyle = colour;
      g.fillRect(4 + (secs / 2) * (w - 8), ht - level * (ht - 20), 3, level * (ht - 20));
    };
    bar(0, 1, '#fff');
    for (let n = 1, level = p('mix'); n * gap <= 2 && level > 0.02; n++, level *= p('fb')) bar(n * gap, level, css('--m-timing'));
    g.font = '500 10px system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.fillText(`${Math.round(gap * 1000)} ms apart`, w - 5, 12);
  }),

  // Each output, one above the other, and where we are. In the Lab four beats, so that slow ones show too.
  clock: ({ body, engine, unit, roomy }) => screen(body, (g, w, ht) => {
    const lanes = Object.entries(unit.ratios).slice(0, roomy ? 5 : 3);
    const beats = roomy ? 4 : 1;
    const now = unit.phase();
    const begin = Math.floor(now / beats) * beats;
    const tall = ht / lanes.length;
    g.lineWidth = roomy ? 1.4 : 1.75;
    lanes.forEach(([, ratio], i) => {
      g.strokeStyle = css(i < 3 ? '--clock-lit' : '--odd');
      const speed = ratio();
      g.beginPath();
      for (let x = 0; x <= w; x += 0.5) g.lineTo(x, tall * i + (clockHigh((begin + (x / w) * beats) * speed) ? tall * 0.22 : tall * 0.84));
      g.stroke();
    });
    if (!engine.running) return;
    g.fillStyle = '#fff';
    g.fillRect(((now - begin) / beats) * w - 1, 0, 2, ht);
  }),

  // The real signals at A, B and the output.
  ring({ id, body, engine }) {
    const taps = ['a', 'b', 'out'].map((n) => tapOf(engine, `${id}.${n}`));
    return screen(body, (g, w, ht) => {
      for (const { tap, data } of taps) tap.getFloatTimeDomainData(data);
      const [a] = taps;
      const span = a.data.length / 2;
      // Start where A swings upward, so a steady sound gives a steady picture.
      let start = 0;
      while (start < span && !(a.data[start] <= 0 && a.data[start + 1] > 0)) start++;
      if (start === span) start = 0;
      const lane = ht / 3;
      taps.forEach(({ data }, i) => {
        const mid = lane * (i + 0.5);
        g.fillStyle = 'rgba(255,255,255,.14)';
        g.fillRect(12, mid, w, 1);
        g.beginPath();
        for (let x = 12; x <= w; x++) g.lineTo(x, mid - Math.max(-1, Math.min(1, data[start + Math.floor(((x - 12) / (w - 12)) * (span - 1))])) * lane * 0.42);
        g.strokeStyle = ['#ef8576', '#e2bd55', '#fff'][i];
        g.lineWidth = 1.5;
        g.stroke();
        g.font = '700 10px system-ui, sans-serif';
        g.textAlign = 'left';
        g.fillStyle = 'rgba(255,255,255,.75)';
        g.fillText(['A', 'B', '×'][i], 1, mid + 4);
      });
    });
  },

  // The last few seconds of both halves. Dim: what goes in. Bright: what comes out.
  atv({ id, body, engine, p, roomy }) {
    const passing = [1, 2].map((n) => ({ n, past: [], ...tapOf(engine, `${id}.in${n}`, 1024) }));
    let drawn = 0;
    return screen(body, (g, w, ht) => {
      const lane = ht / 2;
      const now = performance.now();
      const fresh = now - (drawn) >= 20;
      if (fresh) drawn = now;
      passing.forEach(({ n, tap, data, past }, i) => {
        if (fresh) {
          // Slow signals barely change within one reading and draw a line. Sound fills a band.
          tap.getFloatTimeDomainData(data);
          const last = past.at(-1)?.[3] ?? data[0]; // reach back to the last reading, so steep parts have no gaps
          past.push([Math.min(last, ...data), Math.max(last, ...data), p(`amt${n}`), data.at(-1), p(`offset${n}`)]);
        }
        past.splice(0, Math.max(0, past.length - Math.floor(w - 14)));
        const mid = lane * (i + 0.5);
        // In the Lab it can get larger than 1 volt. Then the picture shows more.
        const most = roomy ? Math.max(1, ...past.map(([low, high, amt, , offset]) => Math.max(-low, high, Math.abs(low * amt + offset), Math.abs(high * amt + offset)))) : 1;
        const range = [1, 2, 5, 10].find((v) => most <= v * 1.02) ?? 20;
        const yOf = (v) => mid - Math.max(-1, Math.min(1, v / range)) * lane * 0.42;
        g.fillStyle = 'rgba(255,255,255,.14)';
        g.fillRect(14, mid, w, 1);
        for (const [colour, scaled] of [['rgba(255,255,255,.3)', false], [css('--cv'), true]]) {
          g.fillStyle = colour;
          past.forEach(([low, high, amt, , offset], k) => {
            const [a, b] = scaled ? [yOf(low * amt + offset), yOf(high * amt + offset)] : [yOf(low), yOf(high)];
            g.fillRect(w - past.length + k, Math.min(a, b) - 0.75, 1, Math.abs(a - b) + 1.5);
          });
        }
        g.font = '700 10px system-ui, sans-serif';
        g.textAlign = 'left';
        g.fillStyle = 'rgba(255,255,255,.75)';
        g.fillText(n, 3, mid + 4);
        if (range > 1) g.fillText(`±${range} V`, 14, lane * i + 11);
      });
    });
  },

  lfo: ({ id, body, engine, unit, p }) => screen(body, (g, w, ht) => {
    const { table } = unit;
    const shown = p('shape') === 'random' ? 10 : 2; // cycles across the screen
    const at = unit.phase();
    const lap = Math.floor(at / shown) * shown + unit.turned(); // with Phase up, the picture begins further along the wave
    const y = (v) => ht / 2 - v * (ht / 2 - 7);
    const hz = unit.hz();
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.fillRect(0, ht / 2, w, 1);
    g.beginPath();
    for (let x = 0; x <= w; x += 0.5) g.lineTo(x, y(lfoAt(table, lap + (x / w) * shown)));
    g.strokeStyle = waveColour(p('shape'));
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.stroke();
    g.fillStyle = '#fff';
    if (hz < 25) { // faster than that, a dot only flickers
      g.beginPath();
      g.arc(((at / shown) % 1) * w, y(unit.level()), 4.5, 0, 7);
      g.fill();
    }
    // The knob does not tell the speed while a clock or a voltage sets it.
    if (!unit.synced() && !engine.cables.has(`${id}.rate`)) return;
    g.font = '600 10px system-ui, sans-serif';
    g.textAlign = 'right';
    const text = `${hz.toFixed(hz < 10 ? 2 : 0)} Hz`;
    g.clearRect(w - g.measureText(text).width - 9, 0, w, 14);
    g.fillText(text, w - 4, 10);
  }),

  env: envelope,
  fenv: envelope,
};
