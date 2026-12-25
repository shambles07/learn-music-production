// The pictures on the effects page. Each view is { el, tick(dt) } and may have close().

import { h, fitCanvas, css, reducedMotion, rectOf, ui } from './ui.js';
import { roomEchoes } from './fx-dsp.js';

const COPY_COLOURS = ['#4cc9f0', '#7ee0a8', '#d79bff'];
const FONT = '600 11px system-ui, sans-serif';
const DIM = 'rgba(255,255,255,.12)';

const canvas = (label, cls = '') => h('canvas', { class: `screen ${cls}`, role: 'img', 'aria-label': label });
const figure = (title, note, tip, ...content) => h('figure', { class: 'view' },
  h('figcaption', { tabindex: 0, 'data-tip-title': title, 'data-tip': tip }, h('b', {}, title), ' ', h('span', {}, note)), ...content);

function listen(ctx, node, fftSize) {
  const a = ctx.createAnalyser();
  a.fftSize = fftSize;
  node.connect(a);
  return { data: new Float32Array(fftSize), read() { a.getFloatTimeDomainData(this.data); }, stop: () => node.disconnect(a) };
}
const msText = (s) => `${s < 0.01 ? (s * 1000).toFixed(1) : Math.round(s * 1000)} ms`;

/* ---------- lanes: the separate signals, one above the other ---------- */

const SIZE = 8192;
const COLUMNS = 700;

// Steady tones are frozen and shown cycle by cycle. Anything else scrolls past, newest at the right.
// staged: the signals are steps along one path, not copies to be added up.
export function lanes(engine, unit, { span = 3, cycles = 4, staged = false } = {}) {
  const { ctx } = engine;
  const lane = (label, node, colour, extra = {}) => ({
    label, colour, ...extra, tap: listen(ctx, node, SIZE), low: new Float32Array(COLUMNS), high: new Float32Array(COLUMNS),
  });
  const all = [
    lane('Original', unit.before ?? engine.input, css('--odd')),
    ...unit.taps.map((t, i) => lane(t.label, t.node, COPY_COLOURS[i], { on: t.on, late: t.late ?? unit.late })),
    lane('What you hear', engine.out, '#fff'),
  ];
  const el = canvas('The original signal, its copies, and the sum of them', 'lanes');
  let head = 0;
  let from = ctx.currentTime;

  function store() {
    // Add one min/max column per slice of time that has gone by since the last frame.
    const slice = span / COLUMNS;
    const due = Math.min(COLUMNS, Math.floor((ctx.currentTime - from) / slice));
    from += due * slice;
    if (ctx.currentTime - from > 1) from = ctx.currentTime;
    const per = slice * ctx.sampleRate;
    for (let c = 0; c < due; c++) {
      const end = SIZE - Math.floor((due - 1 - c) * per);
      for (const l of all) {
        let low = 0, high = 0;
        for (let i = Math.max(0, Math.floor(end - per)); i < end; i++) {
          const v = l.tap.data[i];
          if (v < low) low = v;
          if (v > high) high = v;
        }
        l.low[head] = low;
        l.high[head] = high;
      }
      head = (head + 1) % COLUMNS;
    }
  }

  return {
    el: staged
      ? figure('Signals', 'before and after', 'The original is on top, and what the effect turns it into is at the bottom.', el)
      : figure('Signals', 'each copy, then the sum', 'The original is on top, any copies are below it, and the last lane is everything added together. An arrow shows how late a copy is.', el),
    close: () => all.forEach((l) => l.tap.stop()),
    tick() {
      for (const l of all) l.tap.read();
      store();
      const { g, w, h: ht } = fitCanvas(el);
      const shown = all.filter((l) => !l.on || l.on());
      const each = ht / shown.length;
      const { hz } = engine;
      const seconds = hz ? cycles / hz : span;
      g.clearRect(0, 0, w, ht);
      g.font = FONT;
      g.textAlign = 'left';

      let start = 0;
      if (hz) {
        // Freeze the picture: find where the original last began a cycle, leaving room to draw.
        const { data } = shown[0].tap;
        const period = ctx.sampleRate / hz;
        const begin = Math.floor(SIZE - (cycles + 1) * period - 2);
        const n = Math.round(period * cycles);
        let re = 0, im = 0;
        for (let i = 0; i < n; i++) {
          const a = (2 * Math.PI * i) / period;
          re += data[begin + i] * Math.cos(a);
          im += data[begin + i] * Math.sin(a);
        }
        start = begin + (((1 - Math.atan2(re, im) / (2 * Math.PI)) % 1) * period);
        g.fillStyle = DIM;
        for (let c = 1; c < cycles; c++) g.fillRect((w * c) / cycles, 0, 1, ht);
      } else {
        g.fillStyle = DIM;
        for (let t = 0.5; t < span; t += 0.5) g.fillRect(w - (t / span) * w, 0, 1, ht);
      }

      shown.forEach((l, k) => {
        const mid = each * (k + 0.5);
        const y = (v) => mid - Math.max(-1, Math.min(1, v)) * each * 0.44;
        g.fillStyle = 'rgba(255,255,255,.2)';
        g.fillRect(0, mid, w, 1);
        if (k) g.fillRect(0, Math.round(each * k), w, 1);
        g.strokeStyle = g.fillStyle = l.colour;
        g.lineWidth = 2;
        g.lineJoin = 'round';
        g.beginPath();
        if (hz) {
          const samples = seconds * ctx.sampleRate;
          for (let x = 0; x <= w; x += 0.5) {
            const p = start + (x / w) * samples;
            const i = Math.floor(p);
            g.lineTo(x, y(l.tap.data[i] + ((l.tap.data[i + 1] ?? 0) - l.tap.data[i]) * (p - i)));
          }
          g.stroke();
        } else {
          for (let c = 0; c < COLUMNS; c++) {
            const i = (head + c) % COLUMNS;
            const top = y(l.high[i]);
            g.fillRect((c / COLUMNS) * w, top, w / COLUMNS + 0.4, Math.max(0.8, y(l.low[i]) - top));
          }
        }
        g.fillStyle = 'rgba(12,13,16,.72)';
        g.fillRect(6, each * k + 5, g.measureText(l.label).width + 12, 18);
        g.fillStyle = l.colour;
        g.fillText(l.label, 12, each * k + 18);

        const late = l.late?.();
        if (late > 0) {
          const x = Math.min(w - 4, (late / seconds) * w);
          const at = each * (k + 1) - 9;
          g.strokeStyle = g.fillStyle = '#fff';
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(0, at);
          g.lineTo(x, at);
          g.moveTo(x - 5, at - 4);
          g.lineTo(x, at);
          g.lineTo(x - 5, at + 4);
          g.stroke();
          const text = `${msText(late)} late`;
          const wide = g.measureText(text).width;
          g.fillText(text, x + 8 + wide < w ? x + 8 : x - wide - 10, x + 8 + wide < w ? at + 4 : at - 7);
        }
      });
    },
  };
}

/* ---------- response: which frequencies survive ---------- */

export function response(engine, unit) {
  const el = canvas('How much of each frequency gets through');
  const TOP = 4000;
  return {
    el: figure('What gets through', '0 to 4 kHz', 'Low frequencies on the left, high on the right. Where the curve touches the bottom, that frequency has cancelled itself out.', el),
    tick() {
      const { g, w, h: ht } = fitCanvas(el);
      const base = ht - 16;
      const y = (m) => base - Math.min(1, m / 2.1) * (base - 6);
      g.clearRect(0, 0, w, ht);
      g.font = FONT;
      g.textAlign = 'center';
      for (let k = 1; k < 4; k++) {
        g.fillStyle = DIM;
        g.fillRect((w * k) / 4, 0, 1, base);
        g.fillStyle = 'rgba(255,255,255,.6)';
        g.fillText(`${k}k`, (w * k) / 4, ht - 4);
      }
      g.beginPath();
      g.moveTo(0, base);
      for (let x = 0; x <= w; x++) g.lineTo(x, y(unit.response((x / w) * TOP)));
      g.lineTo(w, base);
      g.fillStyle = 'rgba(76,201,240,.25)';
      g.fill();
      g.beginPath();
      for (let x = 0; x <= w; x++) g.lineTo(x, y(unit.response((x / w) * TOP)));
      g.strokeStyle = css('--even');
      g.lineWidth = 2;
      g.stroke();
      const { hz } = engine;
      const count = hz && (engine.params['src.kind'] === 'sine' ? 1 : TOP / hz);
      for (let n = 1; n <= count; n++) { // where the harmonics of this note fall
        g.fillStyle = css('--odd');
        g.beginPath();
        g.arc((n * hz * w) / TOP, y(unit.response(n * hz)), 3, 0, 7);
        g.fill();
      }
    },
  };
}

/* ---------- curve: how a drive bends the wave ---------- */

export function curve(engine, unit) {
  const el = canvas('Transfer curve: input level against output level');
  const tap = listen(engine.ctx, engine.input, 2048);
  let reach = 0;
  return {
    el: figure('The bend', 'in → out', 'Each input level runs along the bottom, and the curve shows the output level it becomes. A straight line changes nothing. The bright part is what your sound is using now.', el),
    close: () => tap.stop(),
    tick() {
      tap.read();
      reach = Math.max(reach * 0.95, tap.data.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
      const { g, w, h: ht } = fitCanvas(el);
      const X = (v) => w / 2 + v * (w / 2 - 6);
      const Y = (v) => ht / 2 - v * (ht / 2 - 10);
      g.clearRect(0, 0, w, ht);
      g.fillStyle = 'rgba(255,255,255,.2)';
      g.fillRect(w / 2, 0, 1, ht);
      g.fillRect(0, ht / 2, w, 1);
      g.setLineDash([4, 5]);
      g.strokeStyle = 'rgba(255,255,255,.35)';
      g.beginPath();
      g.moveTo(X(-1), Y(-1));
      g.lineTo(X(1), Y(1));
      g.stroke();
      g.setLineDash([]);
      const draw = (a, b, colour, wide) => {
        g.beginPath();
        for (let i = 0; i <= 200; i++) { const x = a + ((b - a) * i) / 200; g.lineTo(X(x), Y(unit.shape(x))); }
        g.strokeStyle = colour;
        g.lineWidth = wide;
        g.lineJoin = 'round';
        g.stroke();
      };
      draw(-1, 1, 'rgba(255,182,39,.45)', 2);
      if (reach > 0.01) draw(-reach, reach, css('--odd'), 4);
      g.font = FONT;
      g.fillStyle = 'rgba(255,255,255,.6)';
      g.textAlign = 'right';
      g.fillText('input', w - 6, ht / 2 + 14);
      g.textAlign = 'left';
      g.fillText('output', w / 2 + 6, 14);
    },
  };
}

/* ---------- stereo: left, right, and how much they agree ---------- */

export function stereo(engine) {
  const el = canvas('Left and right channels', 'lanes');
  const field = canvas('Stereo picture: a vertical line is mono, a wide cloud is stereo');
  const split = new ChannelSplitterNode(engine.ctx, { numberOfOutputs: 2 });
  const spread = new GainNode(engine.ctx, { channelCount: 2, channelCountMode: 'explicit' });
  engine.out.connect(spread).connect(split);
  const taps = [0, 1].map((i) => {
    const g = new GainNode(engine.ctx);
    split.connect(g, i);
    return listen(engine.ctx, g, 4096);
  });
  const SPAN = 2.5;
  const store = taps.map(() => new Float32Array(COLUMNS));
  let head = 0, owed = 0;
  return {
    el: h('div', { class: 'pair' },
      figure('Left and right', 'the last few seconds', 'What each speaker is being sent. If the two lanes match, the sound is mono.', el),
      figure('Stereo picture', 'wide or narrow?', 'Every dot compares left with right at one instant. A thin vertical line is mono, a tilted line is panned, and a wide cloud is stereo.', field)),
    close() { engine.out.disconnect(spread); },
    tick(dt) {
      for (const t of taps) t.read();
      owed += (dt / SPAN) * COLUMNS;
      const due = Math.floor(owed);
      owed -= due;
      const per = (SPAN / COLUMNS) * engine.ctx.sampleRate;
      for (let c = 0; c < due; c++) {
        const end = 4096 - Math.floor((due - 1 - c) * per);
        taps.forEach((t, k) => {
          let m = 0;
          for (let i = Math.max(0, Math.floor(end - per)); i < end; i++) m = Math.max(m, Math.abs(t.data[i]));
          store[k][head] = m;
        });
        head = (head + 1) % COLUMNS;
      }
      const { g, w, h: ht } = fitCanvas(el);
      g.clearRect(0, 0, w, ht);
      g.font = FONT;
      g.textAlign = 'left';
      ['Left', 'Right'].forEach((name, k) => {
        const mid = ht * (k * 0.5 + 0.25);
        g.fillStyle = COPY_COLOURS[k];
        for (let c = 0; c < COLUMNS; c++) {
          const v = Math.min(1, store[k][(head + c) % COLUMNS] * 1.5) * ht * 0.22;
          g.fillRect((c / COLUMNS) * w, mid - v, w / COLUMNS + 0.4, Math.max(1, v * 2));
        }
        g.fillText(name, 12, ht * k * 0.5 + 18);
      });
      const f = fitCanvas(field);
      const r = Math.min(f.w, f.h) * 1.5;
      f.g.fillStyle = 'rgba(14,16,19,.35)';
      f.g.fillRect(0, 0, f.w, f.h);
      f.g.fillStyle = css('--odd');
      for (let i = 4096 - 1200; i < 4096; i += 2) {
        const l = taps[0].data[i], rt = taps[1].data[i];
        f.g.fillRect(f.w / 2 + (rt - l) * r * 0.7, f.h / 2 - (l + rt) * r * 0.7, 1.7, 1.7);
      }
      f.g.font = FONT;
      f.g.fillStyle = 'rgba(255,255,255,.7)';
      f.g.textAlign = 'left';
      f.g.fillText('L', 8, 16);
      f.g.textAlign = 'right';
      f.g.fillText('R', f.w - 8, 16);
    },
  };
}

/* ---------- room: sound spreading and bouncing, slowed down ---------- */

// Fractions of the room. saved: where they were left, if that still makes sense.
export const roomSpots = (saved) => Object.fromEntries(Object.entries({ from: { x: 0.2, y: 0.5 }, to: { x: 0.75, y: 0.6 } }).map(([who, at]) => {
  const { x, y } = saved?.[who] ?? {};
  return [who, x > 0 && x < 1 && y > 0 && y < 1 ? { x, y } : at];
}));

// spots: { from, to }, kept up to date as they are dragged
export function room(engine, unit, spots) {
  const plan = canvas('Plan of the room, with sound waves spreading from the speaker');
  const chart = canvas('When each echo arrives', 'chart');
  const handles = [['from', 'Speaker', '🔊'], ['to', 'Listener', '👂']].map(([who, name, icon]) => {
    const b = h('button', {
      type: 'button', class: 'spot', 'data-key': `room.${who}`, 'aria-label': `${name}. Drag, or use the arrow keys, to move`,
      'data-tip-title': name, 'data-tip': 'Drag to move it around the room.',
    }, icon);
    const at = spots[who];
    const move = (x, y) => {
      at.x = Math.min(0.96, Math.max(0.04, x));
      at.y = Math.min(0.93, Math.max(0.07, y));
      engine.place(who, { ...at });
    };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.focus({ preventScroll: true });
      b.setPointerCapture(e.pointerId);
      document.body.classList.add('turning');
      const drag = (m) => move((m.clientX - floor.left) / floor.width, (m.clientY - floor.top) / floor.height);
      const box = rectOf(plan);
      const floor = { left: box.left + view.x * ui.size, top: box.top + view.y * ui.size, width: view.w * ui.size, height: view.h * ui.size };
      b.addEventListener('pointermove', drag);
      b.addEventListener('lostpointercapture', () => {
        b.removeEventListener('pointermove', drag);
        document.body.classList.remove('turning');
      }, { once: true });
    });
    b.addEventListener('keydown', (e) => {
      const [dx, dy] = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key] ?? [0, 0];
      if (!dx && !dy) return;
      e.preventDefault();
      move(at.x + dx, at.y + dy);
    });
    unit.place(who, { ...at });
    return { b, at };
  });
  const view = { x: 0, y: 0, w: 1, h: 1 };
  let clock = Infinity; // seconds of sound since the clap, slowed right down
  const onClap = ({ detail: d }) => { if (d.type === 'clap') clock = 0; };
  engine.addEventListener('change', onClap);
  let key = '', echoes = [];

  return {
    el: h('div', { class: 'pair room' },
      figure('The room', 'from above, in slow motion', 'Each ring is the clap spreading out. Rings that bounce off a wall come back as echoes. Drag the speaker and the listener.', h('div', { class: 'plan' }, plan, handles.map((x) => x.b))),
      figure('What the listener gets', 'one line per echo', 'Time runs left to right. The tall first line is the direct sound. Every other line is one path that bounced off the walls, and shorter lines are quieter.', chart)),
    close: () => engine.removeEventListener('change', onClap),
    tick(dt) {
      const r = unit.plan();
      const cross = r.width / 343;
      const window = cross * 5;
      const now = JSON.stringify(r);
      if (now !== key) {
        key = now;
        echoes = roomEchoes(r, window, 1e-3);
      }
      clock += (dt * cross) / 1.5; // the sound takes 1.5 s to cross any room

      const { g, w, h: ht } = fitCanvas(plan);
      const scale = Math.min((w - 20) / r.width, (ht - 20) / r.depth);
      Object.assign(view, { w: r.width * scale, h: r.depth * scale });
      view.x = (w - view.w) / 2;
      view.y = (ht - view.h) / 2;
      g.clearRect(0, 0, w, ht);
      g.save();
      g.translate(view.x, view.y);
      g.fillStyle = '#24272d';
      g.fillRect(0, 0, view.w, view.h);
      g.beginPath();
      g.rect(0, 0, view.w, view.h);
      g.clip();
      if (clock < window) {
        const radius = clock * 343 * scale;
        for (const e of echoes) {
          if (e.bounces > 4) continue;
          const strength = r.reflect ** e.bounces * Math.min(1, 1.4 - clock / window);
          if (strength < 0.03) continue;
          g.strokeStyle = e.bounces ? '#4cc9f0' : css('--odd');
          g.globalAlpha = Math.min(1, strength);
          g.lineWidth = e.bounces ? 2 : 3;
          g.beginPath();
          g.arc(e.x * scale, e.y * scale, Math.max(0, radius), 0, 7);
          g.stroke();
        }
        g.globalAlpha = 1;
      } else {
        // At rest: show the direct path and the four one-bounce paths.
        for (const e of echoes) {
          if (e.bounces > 1) continue;
          const t = r.to, f = r.from;
          g.strokeStyle = e.bounces ? 'rgba(76,201,240,.65)' : css('--odd');
          g.lineWidth = 2;
          g.setLineDash(e.bounces ? [6, 5] : []);
          g.beginPath();
          g.moveTo(f.x * scale, f.y * scale);
          if (e.bounces) {
            // The bounce point is where the line to the mirrored speaker crosses the wall.
            const k = e.x < 0 ? (0 - t.x) / (e.x - t.x) : e.x > r.width ? (r.width - t.x) / (e.x - t.x)
              : e.y < 0 ? (0 - t.y) / (e.y - t.y) : (r.depth - t.y) / (e.y - t.y);
            g.lineTo((t.x + (e.x - t.x) * k) * scale, (t.y + (e.y - t.y) * k) * scale);
          }
          g.lineTo(t.x * scale, t.y * scale);
          g.stroke();
        }
        g.setLineDash([]);
      }
      g.restore();
      g.strokeStyle = '#d5d8dc';
      g.lineWidth = 1 + r.reflect * 6;
      g.strokeRect(view.x, view.y, view.w, view.h);
      for (const { b, at } of handles) {
        b.style.left = `${view.x + at.x * view.w}px`;
        b.style.top = `${view.y + at.y * view.h}px`;
      }

      const c = fitCanvas(chart);
      const base = c.h - 18;
      c.g.clearRect(0, 0, c.w, c.h);
      c.g.font = FONT;
      c.g.textAlign = 'center';
      const step = [0.01, 0.02, 0.05, 0.1, 0.2].find((s) => window / s < 7);
      for (let t = step; t < window; t += step) {
        c.g.fillStyle = DIM;
        c.g.fillRect((t / window) * c.w, 0, 1, base);
        c.g.fillStyle = 'rgba(255,255,255,.6)';
        if (t < window - step / 3) c.g.fillText(`${Math.round(t * 1000)} ms`, (t / window) * c.w, c.h - 4);
      }
      const loudest = echoes[0]?.gain ?? 1;
      for (const e of echoes) {
        const x = (e.time / window) * c.w;
        const tall = Math.max(2, Math.sqrt(e.gain / loudest) * (base - 8));
        c.g.fillStyle = e.bounces ? '#4cc9f0' : css('--odd');
        c.g.globalAlpha = clock < window && e.time > clock ? 0.25 : 0.9;
        c.g.fillRect(x - 1, base - tall, 2, tall);
      }
      c.g.globalAlpha = 1;
      if (clock < window) {
        c.g.fillStyle = '#fff';
        c.g.fillRect((clock / window) * c.w, 0, 1.5, base);
      }
    },
  };
}

/* ---------- plate: a sheet of steel you can knock on ---------- */

export function plate(engine) {
  const W = 120, H = 56;
  const el = canvas('A steel plate. Click or press Enter to knock on it', 'touchable');
  el.tabIndex = 0;
  el.dataset.key = 'plate.sheet';
  el.setAttribute('role', 'button');
  let now = new Float32Array(W * H), before = new Float32Array(W * H), next = new Float32Array(W * H);
  const small = new OffscreenCanvas(W, H);
  const sg = small.getContext('2d');
  const image = sg.createImageData(W, H);
  const tap = listen(engine.ctx, engine.input, 256);
  const knock = (fx, fy, strength) => {
    const cx = fx * W, cy = fy * H;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) now[y * W + x] += strength * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 5);
    engine.strike('plate', strength * 0.5);
  };
  el.addEventListener('pointerdown', (e) => {
    const r = rectOf(el);
    knock((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, 1);
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    knock(0.3 + Math.random() * 0.4, 0.3 + Math.random() * 0.4, 1);
  });
  return {
    el: figure('The plate', 'knock on it', 'A steel sheet about 2 metres wide. Ripples race out, hit the edges and come back, over and over.', el),
    close: () => tap.stop(),
    tick() {
      tap.read();
      now[Math.round(H * 0.5) * W + Math.round(W * 0.5)] += tap.data[255] * 0.7; // the driver, shaking the middle
      const keep = 1 - 0.022 / engine.params['plate.decay'];
      for (let s = 0; s < 2; s++) {
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const a = now[y ? i - W : i], b = now[y < H - 1 ? i + W : i], c = now[x ? i - 1 : i], d = now[x < W - 1 ? i + 1 : i];
          next[i] = (2 * now[i] - before[i] + 0.32 * (a + b + c + d - 4 * now[i])) * keep;
        }
        [before, now, next] = [now, next, before];
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const slope = (now[x < W - 1 ? i + 1 : i] - now[x ? i - 1 : i]) + (now[y < H - 1 ? i + W : i] - now[y ? i - W : i]);
        const v = 118 + 26 * (x / W - y / H) + slope * 520;
        image.data.set([v * 0.94, v, v * 1.07, 255], i * 4);
      }
      sg.putImageData(image, 0, 0);
      const { g, w, h: ht } = fitCanvas(el);
      g.clearRect(0, 0, w, ht);
      const pad = 16;
      g.drawImage(small, pad, pad, w - pad * 2, ht - pad * 2);
      g.font = FONT;
      g.textAlign = 'center';
      for (const [fx, name, colour] of [[0.5, 'driver', css('--odd')], [0.16, 'left pickup', '#4cc9f0'], [0.84, 'right pickup', '#4cc9f0']]) {
        const x = pad + fx * (w - pad * 2), y = ht / 2;
        g.fillStyle = colour;
        g.beginPath();
        g.arc(x, y, 6, 0, 7);
        g.fill();
        g.fillStyle = '#0c0d10';
        g.fillText(name, x, y + 20);
      }
    },
  };
}

/* ---------- spring: grab it, stretch it, let go ---------- */

export function spring(engine, unit) {
  const N = 90;
  const el = canvas('A reverb spring. Drag it and let go, or press Enter to flick it', 'touchable');
  el.tabIndex = 0;
  el.dataset.key = 'spring.coil';
  el.setAttribute('role', 'button');
  // Displacement and speed of points along the spring, in pixels. The ends are fixed.
  const x = new Float32Array(N), y = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N);
  const tap = listen(engine.ctx, engine.input, 256);
  let grab = null; // { i, dx, dy }
  let size = { w: 1, h: 1 };
  let scraped = 0;

  const flick = (i, force) => {
    for (let k = 1; k < N - 1; k++) vy[k] += force * Math.exp(-((k - i) ** 2) / 14);
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('turning');
    const r = rectOf(el);
    const zoom = r.width / el.clientWidth;
    const local = (m) => ({ px: (m.clientX - r.left) / zoom, py: (m.clientY - r.top) / zoom });
    const p = local(e);
    const i = Math.min(N - 3, Math.max(2, Math.round(((p.px - 40) / (size.w - 80)) * (N - 1))));
    grab = { i, dx: x[i], dy: y[i] };
    engine.strike('spring', 0.08);
    let last = p;
    const move = (m) => {
      const q = local(m);
      grab.dx = Math.max(-size.w * 0.3, Math.min(size.w * 0.3, q.px - p.px));
      grab.dy = Math.max(-size.h * 0.42, Math.min(size.h * 0.42, q.py - p.py));
      const speed = Math.hypot(q.px - last.px, q.py - last.py);
      last = q;
      // Dragging makes the coils rattle against each other.
      if (speed > 5 && performance.now() - scraped > 70) {
        scraped = performance.now();
        engine.strike('spring', Math.min(0.18, speed / 250));
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', () => {
      el.removeEventListener('pointermove', move);
      document.body.classList.remove('turning');
      const pull = Math.min(1, Math.hypot(grab.dx, grab.dy) / (size.h * 0.4));
      if (pull < 0.04) flick(grab.i, 14);
      engine.strike('spring', Math.max(0.2, pull));
      grab = null;
    }, { once: true });
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    flick(N * 0.35, 22);
    engine.strike('spring', 0.6);
  });

  return {
    el: figure('The spring', 'grab it, stretch it, let go', 'Click or touch the coil, pull it, and release. The wobble you make bends the sound that is travelling along it.', el),
    close() { tap.stop(); unit.bend(0); },
    tick(dt) {
      tap.read();
      const { g, w, h: ht } = fitCanvas(el);
      size = { w, h: ht };
      const tension = engine.params['spring.tension'];
      const pull = 0.16 + tension * 0.3;
      const steps = Math.max(1, Math.round(dt * 60 * 8));
      const keep = 1 - 0.0042 / engine.params['spring.decay'];
      const shake = reducedMotion.matches ? 0 : tap.data[255] * 1.6;
      for (let s = 0; s < steps; s++) {
        vy[2] += shake / 8; // the driver shakes the left end in time with the music
        for (let i = 1; i < N - 1; i++) {
          vx[i] = (vx[i] + pull * (x[i - 1] + x[i + 1] - 2 * x[i])) * keep;
          vy[i] = (vy[i] + pull * (y[i - 1] + y[i + 1] - 2 * y[i])) * keep;
        }
        for (let i = 1; i < N - 1; i++) { x[i] += vx[i]; y[i] += vy[i]; }
        if (grab) {
          x[grab.i] += (grab.dx - x[grab.i]) * 0.3;
          y[grab.i] += (grab.dy - y[grab.i]) * 0.3;
          vx[grab.i] = vy[grab.i] = 0;
        }
      }
      unit.bend((y[N - 14] / ht) * 5 + (x[N - 14] / w) * 8);

      g.clearRect(0, 0, w, ht);
      const left = 40, right = w - 40, mid = ht / 2;
      const radius = Math.min(24, ht * 0.11);
      const at = (t) => {
        const p = t * (N - 1), i = Math.min(N - 2, Math.floor(p)), f = p - i;
        return [left + t * (right - left) + x[i] + (x[i + 1] - x[i]) * f, mid + y[i] + (y[i + 1] - y[i]) * f];
      };
      // The coil, back strands first and front strands over them.
      const turns = Math.round((34 + tension * 14) * Math.min(1, w / 700));
      const points = [];
      const total = turns * 24;
      for (let k = 0; k <= total; k++) {
        const t = k / total, a = t * turns * 2 * Math.PI;
        const [cx, cy] = at(t);
        points.push([cx + Math.cos(a) * radius * 0.42, cy + Math.sin(a) * radius, Math.cos(a) > 0]);
      }
      g.lineCap = g.lineJoin = 'round';
      for (const [front, colour, wide] of [[false, '#6b727c', 3], [true, '#e4e6e9', 4]]) {
        g.strokeStyle = colour;
        g.lineWidth = wide;
        g.beginPath();
        let down = false;
        for (let k = 0; k < points.length; k++) {
          const show = points[k][2] === front || points[k + 1]?.[2] === front;
          if (show && down) g.lineTo(points[k][0], points[k][1]);
          else if (show) g.moveTo(points[k][0], points[k][1]);
          down = show;
        }
        g.stroke();
      }
      g.font = FONT;
      g.textAlign = 'center';
      for (const [px, colour, name] of [[left - 14, css('--odd'), 'driver'], [right + 14, '#4cc9f0', 'pickup']]) {
        g.fillStyle = colour;
        g.fillRect(px - 9, mid - 34, 18, 68);
        g.fillText(name, Math.max(24, Math.min(w - 24, px)), mid + 52);
      }
    },
  };
}
