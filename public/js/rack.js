// The patch bay: modules, jacks, and the cables between them.

import { MODULES, SIGNALS, jackSpec } from './modules.js';
import { hzToNoteName, filterMagnitude, harmonicAmp, lfoAt, noteToVolts, toNorm } from './dsp.js';
import { view, saveView, SIDES } from './view.js';
import { addEscape } from './shortcuts.js';
import { h, knob, choice, toast, fitCanvas, css, reducedMotion, waveColour } from './ui.js';

const SVG = 'http://www.w3.org/2000/svg';
const SNAP = 46; // how close (px) a loose plug must be to jump into a jack
const GRID = 11; // dropped modules line up to this
const HOME = 'bottom'; // the edge a module's jacks are on until someone turns it
const GAP = 6;
// Left to right in the rack: what plays, then what makes the sound, then what shapes it.
const ORDER = ['keys', 'clock', 'seq', 'mult', 'track', 'lfo', 'atv', 'vco', 'vco2', 'sum', 'ring', 'vcf', 'fenv', 'vca', 'env', 'vca2', 'drive', 'crush', 'chorus', 'flanger', 'phaser', 'echo', 'verb', 'stereo', 'out'];

const jackAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('.jack')?.dataset.key;

export class Rack {
  // onEvent(tag): tells the lesson what the learner did
  constructor(root, engine, onEvent = () => {}) {
    this.engine = engine;
    this.onEvent = onEvent;
    this.controls = {};
    this.jacks = {};
    this.modules = {};
    this.cables = new Map(); // input key -> drawn cable
    this.armed = null;
    this.drag = null;
    this.ghost = null;

    const row = h('div', { class: 'row' });
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.setAttribute('class', 'cables');
    this.svg.setAttribute('aria-hidden', 'true');
    this.bench = h('div', { class: 'bench' }, row, this.svg);
    this.space = h('div', { class: 'bench-space' }, this.bench); // takes up the room the scaled bench needs
    this.view = h('div', { class: 'bench-view' }, this.space);
    this.legend = h('ul', { class: 'legend', 'aria-label': 'What the colours and labels mean' });
    this.shrink = h('button', { type: 'button', 'data-key': 'rack.mini', 'aria-pressed': false, 'data-tip-title': 'Minimize', 'data-tip': 'Shrink every module to its name and its jacks, to see how the patch is wired.', onclick: () => this.#miniAll() }, 'Minimize');
    this.tidy = h('button', { type: 'button', 'data-key': 'rack.tidy', 'data-tip-title': 'Tidy up', 'data-tip': 'Put these modules back where they started.', onclick: () => this.#tidy() }, 'Tidy up');
    this.root = root;
    this.scale = 1;
    root.append(h('div', { class: 'rack-bar' }, this.legend, this.shrink, this.tidy), this.view);
    for (const id of ORDER) row.append((this.modules[id] = this.#module(id, MODULES[id])));

    this.ghostPath = this.#path('ghost');
    this.loosePath = this.#path('loose');

    engine.addEventListener('change', ({ detail: d }) => {
      if (d.type === 'param') this.#showParam(d.key);
      if (d.type === 'cable') this.#addCable(d.from, d.to);
      if (d.type === 'uncable') this.#removeCable(d.to);
    });
    for (const key of Object.keys(this.controls)) this.#showParam(key);
    new ResizeObserver(() => requestAnimationFrame(() => this.#fit())).observe(this.view);
    addEscape(() => this.disarm());
  }

  /* ---------- building ---------- */

  #module(id, m) {
    const body = h('div', { class: 'body' });
    for (const [name, spec] of Object.entries(m.controls)) {
      const key = `${id}.${name}`;
      const c = (spec.options ? choice : knob)(key, spec, this.engine);
      this.controls[key] = c;
      if (spec.options) (body.querySelector('.choices') ?? body.appendChild(h('div', { class: 'choices' }))).append(c.el);
      else (body.querySelector('.knobs') ?? body.appendChild(h('div', { class: 'knobs' }))).append(c.el);
    }
    if (m.tag === 'EG' || ['vcf', 'lfo', 'clock', 'ring', 'track', 'echo', 'atv'].includes(id)) {
      const screen = h('canvas', { class: 'screen', 'aria-hidden': 'true' });
      body.insertBefore(screen, body.querySelector('.knobs'));
      (this.screens ??= {})[id] = screen;
    }
    if (id === 'ring')
      this.taps = ['a', 'b', 'out'].map((n) => {
        const tap = this.engine.ctx.createAnalyser();
        this.engine.io[`ring.${n}`].connect(tap);
        return { tap, data: new Float32Array(tap.fftSize) };
      });
    if (id === 'atv')
      this.passing = [1, 2].map((n) => {
        const tap = this.engine.ctx.createAnalyser();
        tap.fftSize = 1024;
        this.engine.io[`atv.in${n}`].connect(tap);
        return { n, tap, data: new Float32Array(tap.fftSize), past: [] };
      });
    if (id === 'vcf') {
      this.cutoffDial = this.controls['vcf.cutoff'].el.querySelector('.dial');
      this.cutoffDial.append(h('b', { class: 'reach' }), h('b', { class: 'at' }));
    }
    if (id === 'mult') body.append(h('p', { class: 'note' }, 'In → A, B, C'));
    if (id === 'vco') body.append((this.pitchReadout = h('p', { class: 'lcd' })));
    if (id === 'keys') {
      this.keyVolts = h('b');
      this.gateLamp = h('b', { class: 'lamp' });
      body.append(h('dl', { class: 'meters' }, h('dt', {}, 'Pitch'), h('dd', {}, this.keyVolts), h('dt', {}, 'Gate'), h('dd', {}, this.gateLamp)));
    }
    if (id === 'out') body.append((this.cone = h('div', { class: 'cone', 'aria-hidden': 'true' }, h('i'))));

    const jacks = h('div', { class: 'jacks' }, Object.entries(m.jacks).map(([name, j]) => this.#jack(`${id}.${name}`, j, m)));
    const tool = (label, icon, onclick) => h('button', { type: 'button', 'aria-label': `${label} ${m.name}`, title: label, onclick }, icon);
    const header = h('header', { tabindex: 0, 'data-key': `${id}.title`, 'data-tip-title': m.name, 'data-tip': `${m.tip} Drag this bar to move the module.` },
      h('h3', {}, m.name), h('span', { class: 'tag' }, m.tag),
      h('div', { class: 'module-tools' }, tool('Turn', '↻', () => this.#turn(id)), tool('Shrink or grow', '–', () => this.#mini(id)),
        id === 'out' ? null : h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${m.name}`, title: 'Remove', onclick: () => this.onRemove(id) }, '×')));
    const el = h('section', { class: `module m-${id}`, hidden: true, 'aria-label': m.name, 'data-side': view.rack.sides[id] ?? HOME, style: `--c: var(--m-${m.kind})` }, header, body, jacks);
    header.addEventListener('pointerdown', (e) => this.#carry(id, e));
    header.addEventListener('keydown', (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.onRemove && id !== 'out' && e.target === header) {
        const next = this.ids[this.ids.indexOf(id) + 1]; // the speaker is last, so there always is one
        this.onRemove(id);
        this.modules[next].querySelector('header').focus();
        return;
      }
      const by = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
      if (!by || e.target !== header) return;
      e.preventDefault();
      this.#loosen();
      const [x, y] = this.#places.at[id];
      this.#drop(id, x + by[0] * GRID, y + by[1] * GRID);
    });
    return el;
  }

  /* ---------- arranging ---------- */

  // Modules sit side by side in the rack until one is dragged. From then on every module on this bench has a
  // place of its own, remembered for each set of modules.
  get #places() { return view.rack.places[this.layout]; }

  #turn(id) {
    const el = this.modules[id];
    const side = SIDES[(SIDES.indexOf(el.dataset.side) + 1) % 4];
    el.dataset.side = view.rack.sides[id] = side;
    saveView();
    this.#fit();
    this.onEvent('turned');
  }
  #mini(id, on = !this.modules[id].classList.contains('mini')) {
    this.modules[id].classList.toggle('mini', on);
    this.modules[id].querySelector('.module-tools button:nth-child(2)').textContent = on ? '+' : '–';
    this.#showMini();
    this.#fit();
  }
  get #allMini() { return this.ids.every((id) => this.modules[id].classList.contains('mini')); }
  #miniAll() {
    const on = !this.#allMini;
    for (const id of this.ids) this.#mini(id, on);
    this.onEvent(on ? 'shrunk' : 'grown');
  }
  #showMini() {
    const on = this.#allMini;
    this.shrink.setAttribute('aria-pressed', on);
    this.shrink.textContent = on ? 'Show knobs' : 'Minimize';
  }
  #tidy() {
    delete view.rack.places[this.layout];
    for (const id of this.ids) {
      delete view.rack.sides[id];
      this.modules[id].dataset.side = HOME;
    }
    saveView();
    this.#arrange();
  }
  // From rows to free places, without anything appearing to move.
  #loosen() {
    if (this.#places) return;
    const box = this.view.getBoundingClientRect();
    const at = {};
    for (const id of this.ids) {
      const r = this.modules[id].getBoundingClientRect();
      at[id] = [(r.left - box.left + this.view.scrollLeft) / this.scale, (r.top - box.top + this.view.scrollTop) / this.scale];
    }
    view.rack.places[this.layout] = { scale: this.scale, at };
    this.#arrange();
  }
  // Find room for modules that were added after others had been dragged. One that was here earlier goes back
  // where it was, unless something else stands there now. before: the modules shown until now, if any.
  #settle(before) {
    const places = this.#places;
    if (!places) return;
    const box = (id, [x, y] = places.at[id]) => ({ x, y, r: x + this.modules[id].offsetWidth, b: y + this.modules[id].offsetHeight });
    const added = this.ids.filter((id) => !places.at[id] || (before && !before.includes(id)));
    const there = this.ids.filter((id) => !added.includes(id)).map((id) => box(id));
    const free = (p) => there.every((q) => p.r <= q.x || q.r <= p.x || p.b <= q.y || q.b <= p.y);
    const limit = Math.max(this.view.clientWidth / 0.7, ...there.map((q) => q.r)); // wider than this, and everything gets too small
    for (const id of added) {
      const old = places.at[id];
      if (!old || !free(box(id, old))) {
        // Beside another module, the highest and leftmost gap first. Otherwise on a new row.
        const spots = there.map((q) => [q.r + GAP, q.y]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
        const left = Math.min(...there.map((q) => q.x));
        places.at[id] = spots.find((p) => box(id, p).r <= limit && free(box(id, p)))
          ?? (there.length ? [left, Math.max(...there.map((q) => q.b)) + 16] : [GRID, GRID]);
      }
      there.push(box(id));
    }
    if (added.length) saveView();
  }
  #arrange() {
    const places = this.#places;
    this.bench.classList.toggle('free', !!places);
    this.tidy.disabled = !places && this.ids.every((id) => this.modules[id].dataset.side === HOME);
    for (const id of this.ids) {
      if (places) this.#put(id, ...places.at[id]);
      else Object.assign(this.modules[id].style, { left: '', top: '' });
    }
    this.#fit();
  }
  #put(id, x, y) {
    this.modules[id].style.left = `${x}px`;
    this.modules[id].style.top = `${y}px`;
  }
  #drop(id, x, y) {
    const { at } = this.#places;
    at[id] = [Math.round(x / GRID) * GRID, Math.round(y / GRID) * GRID];
    // Dropped past the top or left edge: make room by moving everything else instead.
    const shift = [0, 1].map((k) => Math.max(0, GRID - Math.min(...Object.values(at).map((p) => p[k]))));
    for (const p of Object.values(at)) for (const k of [0, 1]) p[k] += shift[k];
    saveView();
    this.#arrange();
    this.onEvent('moved');
  }
  #carry(id, e) {
    if (e.button || e.target.closest('button')) return;
    const start = { x: e.clientX, y: e.clientY };
    let from = null;
    let to = null;
    const abort = new AbortController();
    const on = (type, fn) => window.addEventListener(type, (m) => m.pointerId === e.pointerId && fn(m), { signal: abort.signal });
    const end = () => {
      abort.abort();
      document.body.classList.remove('moving');
      if (to) this.#drop(id, ...to);
    };
    on('pointermove', (m) => {
      const d = [m.clientX - start.x, m.clientY - start.y];
      if (!from) {
        if (Math.hypot(...d) < 5) return;
        this.#loosen();
        from = this.#places.at[id];
        document.body.classList.add('moving');
        for (const el of Object.values(this.modules)) el.style.zIndex = '';
        this.modules[id].style.zIndex = 1;
      }
      to = [from[0] + d[0] / this.scale, from[1] + d[1] / this.scale];
      this.#put(id, ...to);
      this.#measure();
    });
    on('pointerup', end);
    on('pointercancel', end);
  }

  #jack(key, j, m) {
    const el = h('button', {
      type: 'button', class: `jack ${j.dir}`, 'data-key': key,
      'aria-label': `${m.name} ${j.label} ${j.dir === 'in' ? 'input' : 'output'}`,
      'data-tip-title': `${j.label} (${j.dir === 'in' ? 'input' : 'output'})`, 'data-tip': j.tip,
    }, h('span', {}, j.label), h('i'));
    el.addEventListener('pointerdown', (e) => this.#grab(key, e));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) this.#press(key);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.engine.cables.has(key)) {
        this.engine.disconnect(key);
        toast('Unplugged');
      }
    });
    this.jacks[key] = el;
    return el;
  }

  #path(cls, parent = this.svg) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('class', cls);
    parent.append(p);
    return p;
  }

  #showParam(key) {
    this.controls[key].show();
    const [id, name] = key.split('.');
    if (id === 'lfo') this.controls['lfo.phase'].el.classList.toggle('idle', this.engine.params['lfo.retrig'] === 'off');
    if (name === 'shape')
      for (const [n, spec] of Object.entries(MODULES[id].controls))
        if (spec.shapes) this.controls[`${id}.${n}`].el.hidden = !spec.shapes.includes(this.engine.params[key]);
  }

  // ids: the modules on the bench, plus any other parts that something `needs`. hide: controls not taught yet.
  // layout: the name to remember dragged modules under. Every set of modules has its own, unless given.
  show(ids, hide = [], layout = null) {
    const same = layout && layout === this.layout;
    const before = same ? this.ids : null;
    this.ids = ORDER.filter((id) => ids.includes(id));
    this.layout = layout ?? this.ids.join();
    this.bench.classList.toggle('open-bench', !!this.onRemove);
    const missing = (spec) => !!spec.needs && !ids.includes('everything') && !spec.needs.some((id) => ids.includes(id));
    for (const [id, el] of Object.entries(this.modules)) {
      el.hidden = !ids.includes(id);
      // Some parts only make sense once another module is on the bench.
      const { controls, jacks } = MODULES[id];
      for (const [n, spec] of Object.entries(controls)) if (spec.needs || !spec.shapes) this.controls[`${id}.${n}`].el.hidden = missing(spec) || hide.includes(`${id}.${n}`);
      for (const [n, spec] of Object.entries(jacks)) if (spec.needs) this.jacks[`${id}.${n}`].hidden = missing(spec);
    }
    this.bench.classList.toggle('with-lfo', !missing(MODULES.vco.jacks.fm));
    this.bench.classList.toggle('with-key', !missing(MODULES.vcf.jacks.key));
    this.disarm();
    this.#settle(before);
    if (same) this.#showMini();
    else for (const id of this.ids) this.#mini(id, false);
    const signals = new Set(this.ids.flatMap((id) => Object.values(MODULES[id].jacks).map((j) => j.signal)));
    this.legend.replaceChildren(
      ...Object.entries(SIGNALS).filter(([s]) => signals.has(s)).map(([s, name]) => this.#legendItem(s, 'wire-key', name, `--c: var(--${s})`)),
      this.#legendItem('in', 'jack-key', 'Input'), this.#legendItem('out', 'jack-key out', 'Output'));
    this.#spotlight(null);
    this.#arrange();
  }

  // Point at an entry in the colour key to pick out the cables and jacks it stands for.
  #legendItem(what, cls, name, style) {
    const el = h('li', {}, h('button', { type: 'button', class: cls, style, onclick: () => this.#spotlight(what) }, name));
    el.addEventListener('pointerenter', () => this.#spotlight(what));
    el.addEventListener('pointerleave', () => this.#spotlight(null));
    el.addEventListener('focusin', () => this.#spotlight(what));
    el.addEventListener('focusout', () => this.#spotlight(null));
    return el;
  }
  // what: a kind of signal, 'in' or 'out', or null for none
  #spotlight(what) {
    this.lit = what;
    this.bench.classList.toggle('spotlit', !!what);
    for (const c of this.cables.values()) c.g.classList.toggle('lit', ['in', 'out', c.signal].includes(what));
    for (const [key, el] of Object.entries(this.jacks))
      el.classList.toggle('lit', el.classList.contains('plugged') && (el.dataset.signal === what || jackSpec(key).dir === what));
  }

  // Shrink or grow the whole bench so every jack is on screen without scrolling. This uses a
  // transform and not CSS zoom, because Safari reports the wrong positions for zoomed elements.
  #fit() {
    const { bench, view: box, root } = this;
    if (root.hidden || !this.ids) return;
    const phone = matchMedia('(max-width: 920px)').matches; // there the page scrolls, so only the width matters
    const places = this.#places;
    const pad = 16;
    const sizes = this.ids.map((id) => [this.modules[id].offsetWidth, this.modules[id].offsetHeight]);
    const [W, H] = [box.clientWidth, box.clientHeight];
    let size = this.#wrap(sizes, 1, pad);
    if (places) {
      size = [0, 1].map((k) => pad + Math.max(...this.ids.map((id, i) => places.at[id][k] + sizes[i][k])));
      this.scale = Math.min(places.scale, Math.max(0.5, phone ? W / size[0] : Math.min(W / size[0], H / size[1])));
      size = [Math.max(size[0], W / this.scale), phone ? size[1] : Math.max(size[1], H / this.scale)];
    } else {
      // One row if it fits well, otherwise as many as make the modules largest.
      this.scale = 0;
      for (let rows = 1; rows <= Math.min(4, sizes.length); rows++) {
        const fit = this.#wrap(sizes, rows, pad);
        const scale = Math.min(1.2, phone ? W / fit[0] : Math.min(W / fit[0], H / fit[1]));
        if (scale > this.scale * 1.05 && !(phone && this.scale >= 0.8)) [this.scale, size] = [scale, fit];
      }
      this.scale = Math.max(this.scale, 0.55);
    }
    bench.style.width = `${size[0]}px`;
    bench.style.height = `${size[1]}px`;
    bench.style.transform = `scale(${this.scale})`;
    this.space.style.width = `${Math.floor(size[0] * this.scale)}px`;
    this.space.style.height = `${Math.floor(size[1] * this.scale)}px`;
    this.#measure();
  }
  // The narrowest bench that holds the modules in this many rows.
  #wrap(sizes, rows, pad) {
    const lay = (max) => {
      const lines = [];
      for (const [w, ht] of sizes) {
        const line = lines.at(-1);
        if (line && line.w + GAP + w <= max) Object.assign(line, { w: line.w + GAP + w, h: Math.max(line.h, ht) });
        else lines.push({ w, h: ht });
      }
      return lines;
    };
    let max = Math.max(...sizes.map(([w]) => w));
    while (lay(max).length > rows) max += 4;
    const lines = lay(max);
    return [max + pad * 2 + 1, lines.reduce((sum, l) => sum + l.h, 0) + (lines.length - 1) * 16 + pad * 2];
  }

  /* ---------- positions and cables ---------- */

  #measure() {
    const b = this.bench.getBoundingClientRect();
    this.points = {};
    for (const [key, el] of Object.entries(this.jacks)) {
      const r = el.querySelector('i').getBoundingClientRect();
      if (r.width) this.points[key] = this.#local(r.left + r.width / 2, r.top + r.height / 2, b);
    }
  }

  // Page position -> position on the bench, whatever its scale.
  #local(x, y, b = this.bench.getBoundingClientRect()) {
    return { x: (x - b.left) / this.scale, y: (y - b.top) / this.scale };
  }

  #curve(a, b, sag) {
    return `M${a.x} ${a.y}C${a.x + (b.x - a.x) * 0.15} ${a.y + sag} ${b.x - (b.x - a.x) * 0.15} ${b.y + sag} ${b.x} ${b.y}`;
  }
  #sag(a, b) { return Math.min(46, 16 + Math.abs(b.x - a.x) * 0.12); }

  #addCable(from, to) {
    const g = document.createElementNS(SVG, 'g');
    this.svg.insertBefore(g, this.ghostPath);
    const c = { from, g, paths: ['shade', 'wire', 'flow'].map((cls) => this.#path(cls, g)) };
    c.stretch = reducedMotion.matches ? 1 : 0.2; // springs out to its resting droop
    c.speed = 0;
    this.cables.set(to, c);
    this.#markPlugged();
  }
  #removeCable(to) {
    this.cables.get(to)?.g.remove();
    this.cables.delete(to);
    this.#markPlugged();
  }
  #markPlugged() {
    const used = new Set([...this.engine.cables].flat());
    const colour = (signal) => (signal ? `var(--${signal})` : '');
    for (const [key, el] of Object.entries(this.jacks)) {
      el.classList.toggle('plugged', used.has(key));
      const from = this.engine.cables.get(key);
      const signal = jackSpec(key).dir === 'out' ? this.engine.trace(key).signal : from && this.engine.cableSignal(from, key);
      el.style.setProperty('--c', colour(signal));
      el.dataset.signal = signal || '';
    }
    for (const [id, m] of Object.entries(MODULES))
      for (const [n, spec] of Object.entries(m.controls))
        if (spec.scales) this.controls[`${id}.${n}`].el.classList.toggle('idle', !this.engine.cables.has(`${id}.${spec.scales}`));
    // What a multiple passes on depends on what is plugged into it, so look at every cable again.
    for (const [to, c] of this.cables) {
      c.signal = this.engine.cableSignal(c.from, to);
      c.g.style.setProperty('--c', colour(c.signal));
    }
    this.#spotlight(this.lit);
  }

  setGhost(from, to) { this.ghost = from ? { from, to } : null; }

  /* ---------- patching ---------- */

  #inOut(a, b) { return jackSpec(a).dir === 'out' ? [a, b] : [b, a]; }

  #connect(a, b) {
    if (jackSpec(a).dir === jackSpec(b).dir) {
      toast(`Both of those are ${jackSpec(a).dir}puts. A cable runs from an output to an input.`, 'warn');
      this.onEvent(`refused:${jackSpec(a).dir}`);
      return false;
    }
    const [from, to] = this.#inOut(a, b);
    const no = this.engine.refusal(from, to);
    if (no) {
      toast(no, 'warn');
      return false;
    }
    this.engine.connect(from, to);
    return true;
  }

  #mark(fixed) {
    for (const [key, el] of Object.entries(this.jacks)) {
      const fits = fixed && jackSpec(key).dir !== jackSpec(fixed).dir && !this.engine.refusal(...this.#inOut(fixed, key));
      el.classList.toggle('fits', !!fits);
      el.classList.toggle('dim', !!fixed && !fits && key !== fixed);
    }
    document.body.classList.toggle('patching', !!fixed);
  }

  // Click-then-click patching: also how the keyboard does it.
  #press(key) {
    if (!this.armed) {
      this.armed = key;
      this.jacks[key].classList.add('armed');
      this.#mark(key);
      toast('Now choose where the other end goes. Esc cancels.');
      return;
    }
    const first = this.armed;
    this.disarm();
    if (first !== key) this.#connect(first, key);
  }
  // Let go of the cable, if one was picked up.
  disarm() {
    if (!this.armed) return false;
    this.jacks[this.armed].classList.remove('armed');
    this.armed = null;
    this.#mark(null);
    return true;
  }

  #grab(key, e) {
    if (e.button) return;
    e.preventDefault();
    this.jacks[key].focus({ preventScroll: true });
    if (this.armed) return this.#press(key);

    this.#measure();
    const pulledFrom = this.engine.cables.get(key); // an occupied input: pull its plug out
    const fixed = pulledFrom ?? key;
    const start = { x: e.clientX, y: e.clientY };
    const drag = (this.drag = { fixed, at: this.points[key], target: null, moved: false, hides: pulledFrom ? key : null });
    const abort = new AbortController();
    const on = (type, fn) => window.addEventListener(type, (m) => m.pointerId === e.pointerId && fn(m), { signal: abort.signal });
    const stop = () => {
      abort.abort();
      this.drag = null;
      this.#mark(null);
    };

    on('pointermove', (m) => {
      if (!drag.moved && Math.hypot(m.clientX - start.x, m.clientY - start.y) < 6) return;
      if (!drag.moved) this.#mark(fixed);
      drag.moved = true;
      const p = this.#local(m.clientX, m.clientY);
      // Pointing right at a jack means that one, even if it does not fit: dropping there explains why.
      const on = jackAt(m);
      drag.target = on && this.jacks[on].classList.contains('fits') ? on : null;
      let best = on ? 0 : SNAP;
      for (const [k, q] of Object.entries(this.points)) {
        const dist = Math.hypot(q.x - p.x, q.y - p.y);
        if (dist < best && this.jacks[k].classList.contains('fits')) [best, drag.target] = [dist, k];
      }
      drag.at = drag.target ? this.points[drag.target] : p;
    });
    on('pointerup', (m) => {
      stop();
      if (!drag.moved) return pulledFrom ? undefined : this.#press(key);
      const over = drag.target ?? jackAt(m);
      if (over === key) return;
      if (over && over !== fixed) {
        if (this.#connect(fixed, over) && pulledFrom) this.engine.disconnect(key);
      } else if (pulledFrom) this.engine.disconnect(key);
    });
    on('pointercancel', stop);
  }

  /* ---------- every frame ---------- */

  tick(dt, level) {
    const { engine, points } = this;
    if (!points) return;
    for (const [to, c] of this.cables) {
      const a = points[c.from];
      const b = points[to];
      c.g.style.display = a && b && this.drag?.hides !== to ? '' : 'none';
      if (!a || !b) continue;
      if (Math.abs(1 - c.stretch) > 0.001 || Math.abs(c.speed) > 0.001) {
        c.speed += ((1 - c.stretch) * 180 - c.speed * 9) * dt;
        c.stretch += c.speed * dt;
      }
      const d = this.#curve(a, b, this.#sag(a, b) * c.stretch);
      for (const p of c.paths) p.setAttribute('d', d);
      const live = c.from === 'keys.pitch' ? +engine.gateOpen : Math.abs(engine.outputLevel(c.from));
      c.paths[2].style.opacity = live.toFixed(2);
    }
    const { drag, ghost } = this;
    const from = drag?.moved && points[drag.fixed];
    this.loosePath.setAttribute('d', from ? this.#curve(from, drag.at, this.#sag(from, drag.at)) : '');
    if (from) {
      const signal = jackSpec(drag.fixed).dir === 'out' && engine.trace(drag.fixed).signal;
      this.loosePath.style.stroke = signal ? `var(--${signal})` : 'var(--idle)';
    }
    const g = ghost && !drag?.moved && points[ghost.from] && points[ghost.to];
    this.ghostPath.setAttribute('d', g ? this.#curve(points[ghost.from], g, this.#sag(points[ghost.from], g)) : '');

    const hz = engine.oscHz();
    this.pitchReadout.textContent = `${hz.toFixed(1)} Hz · ${hzToNoteName(hz)}`;
    this.keyVolts.textContent = `${engine.volts < 0 ? '−' : ''}${Math.abs(engine.volts).toFixed(2)} V`;
    this.gateLamp.textContent = engine.gateOpen ? 'ON' : 'off';
    this.gateLamp.classList.toggle('on', engine.gateOpen);
    this.cone.style.setProperty('--push', reducedMotion.matches ? 0 : Math.min(1, level * 1.6));

    const step = engine.seqStep();
    if (step !== this.step) {
      this.step = step;
      for (let i = 0; i < 8; i++) this.controls[`seq.s${i + 1}`].el.classList.toggle('now', i === step);
    }

    for (const [id, canvas] of Object.entries(this.screens)) {
      if (this.modules[id].hidden || !canvas.clientWidth) continue;
      if (id === 'vcf') this.#drawFilter(canvas);
      else if (id === 'lfo') this.#drawLfo(canvas);
      else if (id === 'clock') this.#drawClock(canvas);
      else if (id === 'ring') this.#drawProduct(canvas);
      else if (id === 'atv') this.#drawScaled(canvas);
      else if (id === 'track') this.#drawTracking(canvas);
      else if (id === 'echo') this.#drawEchoes(canvas);
      else this.#drawEnvelope(canvas, id);
    }
  }

  // Dim bars: the harmonics the oscillator sends in. Bright bars: what the filter lets through.
  // The arrow and dashed line show how far a full envelope pushes the cutoff, and which way.
  #drawFilter(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    const { engine } = this;
    const { params: p } = engine;
    const plan = engine.filterPlan();
    const [fc, rest, peak] = [engine.cutoffHz(), engine.cutoffRest(), engine.cutoffPeak()];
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
    g.clearRect(0, 0, w, ht);

    if (engine.hasCable('vco.out', 'vcf.in')) {
      const f0 = engine.oscHz();
      const wave = p['vco.wave'];
      for (let n = 1; n * f0 < HIGH; n++) {
        const amp = Math.abs(wave === 'square' ? Math.sin(Math.PI * n * p['vco.width']) / n : harmonicAmp(wave, n));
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
    const ends = [turn(rest), turn(peak ?? rest)].sort((x, y) => x - y);
    const moved = !!peak || Math.abs(Math.log2(fc / p['vcf.cutoff'])) > 0.01;
    this.cutoffDial.classList.toggle('pushed', moved);
    for (const [name, v] of [['--from', ends[0]], ['--to', ends[1]], ['--at', turn(fc)]]) this.cutoffDial.style.setProperty(name, v.toFixed(4));
  }

  // Left to right: the keyboard from C1 to C7. Up: the voltage that comes out.
  #drawTracking(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    const { engine } = this;
    const [low, high] = [noteToVolts(24), noteToVolts(96)];
    const xOf = (v) => ((v - low) / (high - low)) * w;
    const yOf = (v) => ht / 2 - (Math.max(-4, Math.min(4, v)) / 4) * (ht / 2 - 7);
    g.clearRect(0, 0, w, ht);
    g.fillStyle = 'rgba(255,255,255,.1)';
    for (let v = low; v <= high; v++) g.fillRect(xOf(v), 0, 1, ht);
    g.fillStyle = 'rgba(255,255,255,.28)';
    g.fillRect(0, ht / 2, w, 1);
    g.fillStyle = css('--accent');
    g.fillRect(xOf(noteToVolts(Math.round(engine.params['track.pivot']))), 0, 1, ht);
    g.beginPath();
    for (let x = 0; x <= w; x++) g.lineTo(x, yOf(engine.trackVolts(low + (x / w) * (high - low))));
    g.strokeStyle = '#6fc494';
    g.lineWidth = 2;
    g.stroke();
    if (!engine.cables.has('track.in')) return;
    const v = engine.inputLevel('track.in');
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(xOf(v), yOf(engine.trackVolts(v)), 4.5, 0, 7);
    g.fill();
  }

  // The note, then its repeats, over two seconds.
  #drawEchoes(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    const { params: p } = this.engine;
    const gap = this.engine.echoSeconds();
    const bar = (secs, level, colour) => {
      g.fillStyle = colour;
      g.fillRect(4 + (secs / 2) * (w - 8), ht - level * (ht - 20), 3, level * (ht - 20));
    };
    g.clearRect(0, 0, w, ht);
    bar(0, 1, '#fff');
    for (let n = 1, level = p['echo.mix']; n * gap <= 2 && level > 0.02; n++, level *= p['echo.fb']) bar(n * gap, level, css('--m-timing'));
    g.font = '500 10px system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillStyle = 'rgba(255,255,255,.75)';
    g.fillText(`${Math.round(gap * 1000)} ms apart`, w - 5, 12);
  }

  // One beat of each output, one above the other, and where we are in it.
  #drawClock(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    const beat = ((this.engine.clockPhase() % 1) + 1) % 1;
    g.clearRect(0, 0, w, ht);
    g.strokeStyle = css('--clock-lit');
    g.lineWidth = 1.75;
    [1, 2, 4].forEach((n, i) => {
      const base = (ht / 3) * (i + 1) - 4;
      const top = base - ht / 3 + 8;
      g.beginPath();
      g.moveTo(0, base);
      for (let k = 0; k < n; k++) {
        const [x, half] = [(k / n) * w, w / n / 2];
        g.lineTo(x, base);
        g.lineTo(x, top);
        g.lineTo(x + half, top);
        g.lineTo(x + half, base);
      }
      g.lineTo(w, base);
      g.stroke();
    });
    if (!this.engine.running) return;
    g.fillStyle = '#fff';
    g.fillRect(beat * w - 1, 0, 2, ht);
  }

  // The real signals at A, B and the output.
  #drawProduct(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    g.clearRect(0, 0, w, ht);
    for (const { tap, data } of this.taps) tap.getFloatTimeDomainData(data);
    const [a] = this.taps;
    const span = a.data.length / 2;
    // Start where A swings upward, so a steady sound gives a steady picture.
    let start = 0;
    while (start < span && !(a.data[start] <= 0 && a.data[start + 1] > 0)) start++;
    if (start === span) start = 0;
    const lane = ht / 3;
    this.taps.forEach(({ data }, i) => {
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
  }

  // The last few seconds of both halves. Dim: what goes in. Bright: what comes out.
  #drawScaled(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    const lane = ht / 2;
    const now = performance.now();
    const fresh = now - (this.passedAt ?? 0) >= 20;
    if (fresh) this.passedAt = now;
    g.clearRect(0, 0, w, ht);
    this.passing.forEach(({ n, tap, data, past }, i) => {
      if (fresh) {
        // Slow signals barely change within one reading and draw a line. Sound fills a band.
        tap.getFloatTimeDomainData(data);
        const last = past.at(-1)?.[3] ?? data[0]; // reach back to the last reading, so steep parts have no gaps
        past.push([Math.min(last, ...data), Math.max(last, ...data), this.engine.params[`atv.amt${n}`], data.at(-1), this.engine.params[`atv.offset${n}`]]);
      }
      past.splice(0, Math.max(0, past.length - Math.floor(w - 14)));
      const mid = lane * (i + 0.5);
      const yOf = (v) => mid - Math.max(-1, Math.min(1, v)) * lane * 0.42;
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
    });
  }

  #drawLfo(canvas) {
    const { g, w, h: ht } = fitCanvas(canvas);
    const { engine } = this;
    const { table } = engine.lfo;
    const random = engine.params['lfo.shape'] === 'random';
    // With Retrigger on, the picture begins where each note will begin.
    const begin = random || engine.params['lfo.retrig'] === 'off' ? 0 : engine.params['lfo.phase'] / 360;
    const shown = random ? 10 : 2; // cycles across the screen
    const at = engine.lfoPhase() - begin;
    const lap = Math.floor(at / shown) * shown + begin;
    const y = (v) => ht / 2 - v * (ht / 2 - 7);
    g.clearRect(0, 0, w, ht);
    g.fillStyle = 'rgba(255,255,255,.14)';
    g.fillRect(0, ht / 2, w, 1);
    g.beginPath();
    for (let x = 0; x <= w; x += 0.5) g.lineTo(x, y(lfoAt(table, lap + (x / w) * shown)));
    g.strokeStyle = waveColour(engine.params['lfo.shape']);
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.stroke();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(((((at % shown) + shown) % shown) / shown) * w, y(engine.lfoValue()), 4.5, 0, 7);
    g.fill();
  }

  #drawEnvelope(canvas, id) {
    const { g, w, h: ht } = fitCanvas(canvas);
    g.clearRect(0, 0, w, ht);
    const st = this.engine.stages(id);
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
    const e = this.engine.envs[id];
    let t = this.engine.now - e.t0;
    const v = this.engine.envLevel(id);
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
  }
}
