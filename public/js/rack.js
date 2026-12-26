// The patch bay: modules, jacks, and the cables between them.

import { MODULES, SIGNALS, controlSpec, jackSpec, plain, typeOf } from './modules.js';
import { toNorm } from './dsp.js';
import { FACES } from './module-faces.js';
import { cablePath, extraDrop } from './cables.js';
import { view, saveView, SIDES, ZOOM } from './view.js';
import { addEscape, addShortcut } from './shortcuts.js';
import { h, knob, showPush, choice, toggle, toast, reducedMotion, rectOf, narrow, ui } from './ui.js';
import { icon, MODULE_ICONS, CLOSE, PENCIL, TURN, LESS, MORE, GRID as TIDY, SHRINK } from './icons.js';

const SVG = 'http://www.w3.org/2000/svg';
const SNAP = 46; // how close (px) a loose plug must be to jump into a jack
const NEAR = 16; // the same for the small input of a knob. There are many, and a plug must also have room to be dropped nowhere
const GRID = 11; // dropped modules line up to this
const HOME = 'bottom'; // the edge a module's jacks are on until someone turns it
const GAP = 6;
const LEAST = 0.55; // smaller than this, and the bench scrolls instead
const LONGEST = 40; // letters in the name of a module
// Left to right in the rack: what plays, then what makes the sound, then what shapes it.
const ORDER = ['keys', 'clock', 'seq', 'mult', 'track', 'lfo', 'atv', 'vco', 'vco2', 'sum', 'ring', 'vcf', 'fenv', 'vca', 'env', 'vca2', 'drive', 'crush', 'chorus', 'flanger', 'phaser', 'echo', 'verb', 'stereo', 'out', 'label', 'note'];
const inOrder = (ids) => [...ids].sort((a, b) => ORDER.indexOf(typeOf(a)) - ORDER.indexOf(typeOf(b)) || a.localeCompare(b));

export class Rack {
  // onEvent(tag): tells the lesson what the learner did
  constructor(root, engine, onEvent = () => {}) {
    this.engine = engine;
    this.onEvent = onEvent;
    this.modules = {};       // id -> { el, header, title, controls, parts to read out loud, draw }. Built when first needed, and kept
    this.controls = {};      // of all modules together
    this.jacks = {};
    this.ids = [];           // the modules on the bench
    this.cables = new Map(); // input key -> drawn cable
    this.armed = null;
    this.drag = null;
    this.ghost = null;
    // How the bench is arranged: { sides, names, notes, places }. The Lab puts its own here.
    this.memory = view.rack;
    this.remember = () => saveView(); // called with what changed

    this.row = h('div', { class: 'row' });
    this.svg = document.createElementNS(SVG, 'svg');
    this.svg.setAttribute('class', 'cables');
    this.svg.setAttribute('aria-hidden', 'true');
    this.bench = h('div', { class: 'bench' }, this.row, this.svg);
    this.space = h('div', { class: 'bench-space' }, this.bench); // takes up the room the scaled bench needs
    this.view = h('div', { class: 'bench-view' }, this.space);
    this.legend = h('ul', { class: 'legend', 'aria-label': 'What the colours and labels mean' });
    this.shrink = h('button', { type: 'button', 'data-key': 'rack.mini', 'aria-pressed': false, 'data-tip-title': 'Minimize', 'data-tip': 'Shrink every module to its name and its jacks, to see how the patch is wired.', html: icon(SHRINK), onclick: () => this.#miniAll() }, h('span'));
    this.tidy = h('button', { type: 'button', 'data-key': 'rack.tidy', 'data-tip-title': 'Tidy up', 'data-tip': 'Put these modules back where they started.', html: icon(TIDY), onclick: () => this.#tidy() }, 'Tidy up');
    this.root = root;
    this.scale = 1;
    root.append(h('div', { class: 'rack-bar' }, this.legend, this.#zoomTools(), this.shrink, this.tidy), this.view);

    this.ghostPath = this.#path('ghost');
    this.loosePath = this.#path('loose');

    engine.addEventListener('change', ({ detail: d }) => {
      if (d.type === 'param') this.#showParam(d.key);
      if (d.type === 'cable') this.#addCable(d.from, d.to);
      if (d.type === 'uncable') this.#removeCable(d.to);
    });
    new ResizeObserver(() => requestAnimationFrame(() => this.#fit())).observe(this.view);
    addEventListener('cables', () => this.#fit());
    this.bench.addEventListener('animationend', () => this.#measure()); // a module that has just popped up is at its full size now
    this.view.addEventListener('dblclick', (e) => e.target.matches('.bench-view, .bench-space, .bench, .row') && this.onEmpty?.());
    addEscape(() => this.disarm());
  }

  /* ---------- building ---------- */

  #build(id) {
    const m = MODULES[typeOf(id)];
    const { engine } = this;
    const body = h('div', { class: 'body' });
    const controls = {};
    const group = (cls) => body.querySelector(`.${cls}`) ?? body.appendChild(h('div', { class: cls }));
    for (const [name, spec] of Object.entries(m.controls)) {
      const key = `${id}.${name}`;
      const kind = spec.toggle ? toggle : spec.options ? choice : knob;
      const { el } = (controls[name] = this.controls[key] = kind(key, spec, engine));
      const own = this.roomy && jackSpec(key);
      if (spec.toggle) body.append(el);
      else group(spec.options ? 'choices' : 'knobs').append(own ? h('div', { class: 'slot' }, el, this.#jack(key, own)) : el);
    }
    if (m.text) body.append(this.#paper(id, m));
    const draw = FACES[typeOf(id)]?.({ id, body, engine, controls, unit: engine.units[id], p: (name) => engine.value(`${id}.${name}`), roomy: this.roomy });

    const jacks = h('div', { class: 'jacks' }, Object.entries(m.jacks).map(([name, j]) => this.#jack(`${id}.${name}`, j)));
    const tool = (cls, label, d, onclick) => h('button', { type: 'button', class: cls, 'data-label': label, title: label, html: icon(d), onclick });
    const title = h('h3');
    const tools = h('div', { class: 'module-tools' }, tool('rename', 'Rename', PENCIL, () => this.#rename(id)), m.text ? null : tool('turn', 'Turn', TURN, () => this.#turn(id)),
      tool('size', 'Shrink or grow', LESS, () => this.#mini(id)), id === 'out' ? null : tool('remove', 'Remove', CLOSE, () => this.onRemove(id)));
    const header = h('header', { tabindex: 0, 'data-key': `${id}.title`, 'data-tip': `${m.tip} Drag this bar to move the module. Double-click it to change the name.` },
      h('span', { class: 'glyph', html: icon(MODULE_ICONS[typeOf(id)]) }), title, m.lamp ? h('i', { class: 'led', 'aria-hidden': 'true' }) : null, h('span', { class: 'tag' }, m.tag), tools);
    const el = h('section', { class: `module m-${typeOf(id)}`, style: `--c: var(--m-${m.kind})` }, header, body, jacks);
    header.addEventListener('dblclick', (e) => e.target.closest('button, input') || this.#rename(id));
    header.addEventListener('pointerdown', (e) => this.#carry(id, e));
    header.addEventListener('keydown', (e) => {
      if (e.target !== header) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.onRemove && id !== 'out') {
        const at = this.ids.indexOf(id);
        const next = this.ids[at + 1] ?? this.ids[at - 1]; // the first speaker always stays, so there is one
        this.onRemove(id);
        this.modules[next].header.focus();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        return this.#rename(id);
      }
      const by = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
      if (!by) return;
      e.preventDefault();
      this.#loosen();
      const [x, y] = this.#places.at[id];
      this.#drop(id, x + by[0] * GRID, y + by[1] * GRID);
    });
    this.modules[id] = { el, header, title, controls, draw, led: header.querySelector('.led') };
    for (const name of Object.keys(m.controls)) this.#showParam(`${id}.${name}`);
    return el;
  }

  // Something to write on. It grows with the text.
  #paper(id, m) {
    const el = h('textarea', { class: 'paper', rows: 1, placeholder: m.text, spellcheck: 'false', maxlength: 4000, 'data-key': `${id}.text` });
    el.addEventListener('input', () => {
      if (el.value) this.memory.notes[id] = el.value;
      else delete this.memory.notes[id];
      this.remember(`${id}.text`);
      this.#growPaper(el);
      this.#fit();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || (e.key === 'Enter' && typeOf(id) === 'label')) {
        e.preventDefault();
        el.blur();
      }
    });
    return el;
  }
  #growPaper(el) {
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }

  /* ---------- names ---------- */

  // What a module is called: the name it was given, or else its own, with a number if it is not the first.
  nameOf(id) {
    const m = MODULES[typeOf(id)];
    const number = id.split(':')[1];
    return this.memory.names[id] ?? `${(this.onRemove && m.inLab) || m.name}${number ? ` ${number}` : ''}`;
  }
  #showName(id) {
    const { el, header, title } = this.modules[id];
    const name = this.nameOf(id);
    if (title.isConnected) title.textContent = name;
    el.setAttribute('aria-label', name);
    header.dataset.tipTitle = name;
    for (const b of header.querySelectorAll('[data-label]')) b.setAttribute('aria-label', `${b.dataset.label} ${name}`);
    for (const j of el.querySelectorAll('.jack')) j.setAttribute('aria-label', `${name} ${j.dataset.tipTitle}`);
    el.querySelector('.paper')?.setAttribute('aria-label', `Text on ${name}`);
  }
  // Type a new name in the title bar. An empty one brings the module's own name back.
  #rename(id) {
    const { header, title } = this.modules[id];
    if (!title.isConnected) return;
    const input = h('input', { class: 'new-name', type: 'text', maxlength: LONGEST, 'aria-label': 'Name of this module', spellcheck: 'false' });
    input.value = this.nameOf(id);
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      const focused = document.activeElement === input;
      input.replaceWith(title);
      header.classList.remove('naming');
      if (keep && name !== this.nameOf(id)) {
        delete this.memory.names[id];
        if (name && name !== this.nameOf(id)) this.memory.names[id] = name;
        this.remember(`${id}.name`);
      }
      this.#showName(id);
      this.#fit(); // a minimized module is as wide as its name
      if (focused) header.focus({ preventScroll: true });
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'Escape') finish(e.key === 'Enter');
    });
    input.addEventListener('blur', () => finish(true));
    title.replaceWith(input);
    header.classList.add('naming');
    input.focus({ preventScroll: true });
    input.select();
  }

  /* ---------- arranging ---------- */

  // Modules sit side by side in the rack until one is dragged. From then on every module on this bench has a
  // place of its own, remembered for each set of modules.
  get #places() { return this.memory.places[this.layout]; }

  #turn(id) {
    const { el } = this.modules[id];
    const side = SIDES[(SIDES.indexOf(el.dataset.side) + 1) % 4];
    el.dataset.side = this.memory.sides[id] = side;
    this.remember('sides');
    this.#fit();
    this.onEvent('turned');
  }
  #isMini(id) { return this.modules[id].el.classList.contains('mini'); }
  #setMini(id, on) {
    this.modules[id].el.classList.toggle('mini', on);
    this.modules[id].header.querySelector('.size path').setAttribute('d', on ? MORE : LESS);
  }
  #mini(id) {
    this.#setMini(id, !this.#isMini(id));
    this.#showMini();
    this.#fit();
  }
  get #allMini() { return this.ids.every((id) => MODULES[typeOf(id)].text || this.#isMini(id)); }
  #miniAll() {
    const on = !this.#allMini;
    for (const id of this.ids) if (!MODULES[typeOf(id)].text) this.#setMini(id, on);
    this.#showMini();
    this.#fit();
    this.onEvent(on ? 'shrunk' : 'grown');
  }
  #showMini() {
    const on = this.#allMini;
    this.shrink.setAttribute('aria-pressed', on);
    this.shrink.querySelector('span').textContent = on ? 'Show knobs' : 'Minimize';
  }
  #tidy() {
    delete this.memory.places[this.layout];
    for (const id of this.ids) {
      delete this.memory.sides[id];
      this.modules[id].el.dataset.side = HOME;
    }
    this.remember('places');
    this.#arrange();
  }
  // From rows to free places, without anything appearing to move.
  #loosen() {
    if (this.#places) return;
    const box = rectOf(this.view);
    const at = {};
    for (const id of this.ids) {
      const r = rectOf(this.modules[id].el);
      at[id] = [((r.left - box.left) / ui.size + this.view.scrollLeft) / this.scale, ((r.top - box.top) / ui.size + this.view.scrollTop) / this.scale];
    }
    this.memory.places[this.layout] = { scale: this.fitted, at, v: 2 };
    this.#arrange();
  }
  // Find room for modules that were added after others had been dragged. One that was here earlier goes back
  // where it was, unless something else stands there now. before: the modules shown until now, if any.
  #settle(before) {
    const places = this.#places;
    if (!places) return;
    const box = (id, [x, y] = places.at[id]) => ({ x, y, r: x + this.modules[id].el.offsetWidth, b: y + this.modules[id].el.offsetHeight });
    if (!places.v) this.#makeRoom(places, box);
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
    if (added.length) this.remember('places');
  }
  // These places were saved when modules were smaller. Keep the arrangement, and move things along where they would
  // now overlap.
  #makeRoom(places, box) {
    const { at } = places;
    for (const id of Object.keys(at)) at[id] = [at[id][0], (at[id][1] * 400) / 384];
    const ids = this.ids.filter((id) => at[id] && !MODULES[typeOf(id)].text).sort((a, b) => at[a][0] - at[b][0]);
    ids.forEach((id, i) => {
      for (const left of ids.slice(0, i).map((other) => box(other))) {
        const own = box(id);
        if (own.x < left.r && own.y + 40 < left.b && left.y + 40 < own.b) at[id] = [left.r + GAP, own.y];
      }
    });
    places.v = 2;
    this.remember('places');
  }
  #arrange() {
    const places = this.#places;
    this.bench.classList.toggle('free', !!places);
    this.tidy.disabled = !places && this.ids.every((id) => this.modules[id].el.dataset.side === HOME);
    for (const id of this.ids) {
      if (places) this.#put(id, ...places.at[id]);
      else Object.assign(this.modules[id].el.style, { left: '', top: '' });
    }
    this.#fit();
  }
  #put(id, x, y) { Object.assign(this.modules[id].el.style, { left: `${x}px`, top: `${y}px` }); }
  #drop(id, x, y) {
    const { at } = this.#places;
    at[id] = [Math.round(x / GRID) * GRID, Math.round(y / GRID) * GRID];
    // Dropped past the top or left edge: make room by moving everything else instead.
    const shift = [0, 1].map((k) => Math.max(0, GRID - Math.min(...Object.values(at).map((p) => p[k]))));
    for (const p of Object.values(at)) for (const k of [0, 1]) p[k] += shift[k];
    this.remember('places');
    this.#arrange();
    this.onEvent('moved');
  }
  #carry(id, e) {
    if (e.button || e.target.closest('button, input')) return;
    const { el } = this.modules[id];
    const start = { x: e.clientX, y: e.clientY };
    let from = null;
    let to = null;
    const abort = new AbortController();
    const on = (type, fn) => window.addEventListener(type, (m) => m.pointerId === e.pointerId && fn(m), { signal: abort.signal });
    const end = () => {
      abort.abort();
      document.body.classList.remove('moving');
      el.classList.remove('carried');
      if (to) this.#drop(id, ...to);
    };
    on('pointermove', (m) => {
      const d = [m.clientX - start.x, m.clientY - start.y];
      if (!from) {
        if (Math.hypot(...d) < 5) return;
        this.#loosen();
        from = this.#places.at[id];
        document.body.classList.add('moving');
        for (const other of Object.values(this.modules)) other.el.style.zIndex = '';
        el.style.zIndex = 1;
        el.classList.add('carried');
      }
      to = d.map((v, k) => from[k] + v / (this.scale * ui.size));
      this.#put(id, ...to);
      this.#measure();
    });
    on('pointerup', end);
    on('pointercancel', end);
  }

  #jack(key, j) {
    const el = h('button', {
      type: 'button', class: `jack ${j.dir}${j.knob ? ' socket' : ''}`, 'data-key': key,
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
    this.controls[key]?.show();
    const [id, name] = key.split('.');
    const parts = this.modules[id]?.controls;
    if (!parts) return;
    const { controls } = MODULES[typeOf(id)];
    parts.phase?.el.classList.toggle('idle', !this.roomy && this.engine.params[`${id}.retrig`] === 'off');
    if (name === 'shape')
      for (const [n, spec] of Object.entries(controls))
        if (spec.shapes) parts[n].el.hidden = !spec.shapes.includes(this.engine.params[key]);
  }

  // ids: the modules on the bench, plus any other parts that something `needs`. hide: controls not taught yet.
  // layout: the name to remember dragged modules under. Every set of modules has its own, unless given.
  show(ids, hide = [], layout = null) {
    const same = layout && layout === this.layout;
    const before = same ? this.ids : null;
    this.ids = inOrder(ids.filter((id) => MODULES[typeOf(id)]));
    this.layout = layout ?? this.ids.join();
    this.bench.classList.toggle('open-bench', !!this.onRemove);
    const kinds = new Set(ids.map(typeOf));
    this.roomy = kinds.has('everything'); // the Lab
    const missing = (spec) => !!spec.needs && !this.roomy && !spec.needs.some((k) => kinds.has(k));
    for (const [id, { el }] of Object.entries(this.modules)) el.hidden = !this.ids.includes(id);
    let last = null;
    for (const id of this.ids) {
      if (!this.modules[id]) {
        this.#build(id);
        if (last) last.after(this.modules[id].el);
        else this.row.prepend(this.modules[id].el);
      }
      const { el, controls: parts } = this.modules[id];
      last = el;
      el.dataset.side = this.memory.sides[id] ?? HOME;
      this.#showName(id);
      const paper = el.querySelector('.paper');
      if (paper && paper.value !== (this.memory.notes[id] ?? '')) paper.value = this.memory.notes[id] ?? '';
      if (paper) this.#growPaper(paper);
      // Some parts only make sense once another module is on the bench.
      const { controls, jacks } = MODULES[typeOf(id)];
      for (const [n, spec] of Object.entries(controls)) if (spec.needs || !spec.shapes) parts[n].el.hidden = missing(spec) || hide.includes(`${id}.${n}`);
      for (const [n, spec] of Object.entries(jacks)) if (spec.needs) this.jacks[`${id}.${n}`].hidden = missing(spec);
      if (!same || !before.includes(id)) this.#setMini(id, false);
    }
    this.bench.classList.toggle('with-lfo', !missing(MODULES.vco.jacks.fm));
    this.bench.classList.toggle('with-key', !missing(MODULES.vcf.jacks.key));
    this.disarm();
    this.#settle(before);
    this.#showMini();
    const signals = new Set(this.ids.flatMap((id) => Object.values(MODULES[typeOf(id)].jacks).map((j) => j.signal)));
    this.legend.replaceChildren(
      ...Object.entries(SIGNALS).filter(([s]) => signals.has(s)).map(([s, name]) => this.#legendItem(s, 'wire-key', name, `--c: var(--${s})`)),
      this.#legendItem('in', 'jack-key', 'Input'), this.#legendItem('out', 'jack-key out', 'Output'));
    this.#markPlugged();
    this.#spotlight(null);
    this.#arrange();
  }
  // Bring a module into view and make it stand out for a moment.
  point(id) {
    const { el } = this.modules[id];
    if (!narrow()) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    el.classList.remove('new');
    void el.offsetWidth; // restart the animation
    el.classList.add('new');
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

  /* ---------- zoom ---------- */

  #zoomTools() {
    const button = (key, label, tip, text, to) => h('button', { type: 'button', 'data-key': `rack.${key}`, 'aria-label': label, 'data-tip-title': label, 'data-tip': tip, onclick: () => this.zoom(to()) }, text);
    const less = button('out', 'Zoom out', 'Makes the modules smaller. The rest of the page stays as it is.', '−', () => view.rack.zoom / 1.2);
    const more = button('in', 'Zoom in', 'Makes the modules larger. Pinch, or hold Ctrl or Cmd and scroll, to do the same.', '+', () => view.rack.zoom * 1.2);
    this.zoomed = button('zoom', 'Fit the modules', 'How large the modules are. 100% fits them all in view. Click to go back to that.', '100%', () => 1);
    const list = { group: 'View', when: () => !this.root.hidden };
    addShortcut({ ...list, label: 'Zoom in on the modules', combo: 'Shift+I', repeat: true, at: more, run: () => more.click() });
    addShortcut({ ...list, label: 'Zoom out', combo: 'Shift+O', repeat: true, at: less, run: () => less.click() });
    addShortcut({ ...list, label: 'Fit the modules', combo: 'Shift+0', at: this.zoomed, run: () => this.zoomed.click() });
    // Pinching a trackpad arrives as scrolling with Ctrl held.
    this.view.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const px = e.deltaY * [1, 32, 400][e.deltaMode];
      this.zoom(view.rack.zoom * Math.exp(-Math.max(-60, Math.min(60, px)) / 150), e);
    }, { passive: false });
    return h('div', { class: 'zoom', role: 'group', 'aria-label': 'Zoom' }, less, this.zoomed, more);
  }
  // at: the point that stays where it is, a mouse event. Without one, the middle of the view.
  zoom(to, at) {
    const box = rectOf(this.view);
    const x = at ? (at.clientX - box.left) / ui.size : this.view.clientWidth / 2;
    const y = at ? (at.clientY - box.top) / ui.size : this.view.clientHeight / 2;
    const spot = rectOf(this.bench);
    const [bx, by] = [(x - (spot.left - box.left) / ui.size) / this.scale, (y - (spot.top - box.top) / ui.size) / this.scale];
    const near = Math.abs(to - 1) < 0.03 ? 1 : to;
    view.rack.zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, near));
    saveView();
    this.#fit();
    const now = rectOf(this.bench);
    this.view.scrollLeft += (now.left - box.left) / ui.size + bx * this.scale - x;
    this.view.scrollTop += (now.top - box.top) / ui.size + by * this.scale - y;
  }

  // Shrink or grow the whole bench so every jack is on screen without scrolling, then apply the zoom. This uses a
  // transform and not CSS zoom, because Safari reports the wrong positions for zoomed elements.
  #fit() {
    const { bench, view: box, root } = this;
    if (root.hidden || !this.ids.length) return;
    const phone = narrow(); // there the page scrolls, so only the width matters
    const places = this.#places;
    const pad = 16;
    const drop = extraDrop();
    const sizes = this.ids.map((id) => [this.modules[id].el.offsetWidth, this.modules[id].el.offsetHeight]);
    const [W, H] = [box.clientWidth, box.clientHeight];
    const { zoom } = view.rack;
    let size = this.#wrap(sizes, 1, pad);
    if (places) {
      size = [0, 1].map((k) => pad + Math.max(...this.ids.map((id, i) => places.at[id][k] + sizes[i][k])));
      size[1] += drop;
      this.fitted = Math.min(places.scale, Math.max(LEAST, phone ? W / size[0] : Math.min(W / size[0], H / size[1])));
      this.scale = this.fitted * zoom;
      size = [Math.max(size[0], W / this.scale), phone ? size[1] : Math.max(size[1], H / this.scale)];
    } else {
      // One row if it fits well, otherwise as many as make the modules largest.
      let best = 0;
      for (let rows = 1; rows <= Math.min(5, sizes.length); rows++) {
        const fit = this.#wrap(sizes, rows, pad);
        fit[1] += drop;
        const scale = Math.min(1.2, phone ? W / fit[0] : Math.min(W / fit[0], H / fit[1]));
        if (scale > best * 1.05 && !(phone && best >= 0.8)) [best, size] = [scale, fit];
      }
      this.fitted = Math.max(best, LEAST);
      this.scale = this.fitted * zoom;
    }
    this.zoomed.textContent = `${Math.round(zoom * 100)}%`;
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
    const b = rectOf(this.bench);
    this.points = {};
    for (const [key, el] of Object.entries(this.jacks)) {
      const r = rectOf(el.querySelector('i'));
      if (r.width) this.points[key] = this.#local(r.left + r.width / 2, r.top + r.height / 2, b);
      else if (jackSpec(key).knob && this.engine.cables.has(key)) { // its module is minimized: the cable goes into the title bar
        const bar = rectOf(el.closest('.module').querySelector('header'));
        if (bar.width) this.points[key] = this.#local(bar.left + 6, bar.bottom, b);
      }
    }
  }

  // Page position -> position on the bench, whatever its scale.
  #local(x, y, b = rectOf(this.bench)) {
    const scale = this.scale * ui.size;
    return { x: (x - b.left) / scale, y: (y - b.top) / scale };
  }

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
    for (const [id, { controls }] of Object.entries(this.modules))
      for (const [n, { scales, instead }] of Object.entries(MODULES[typeOf(id)].controls)) {
        const plugged = (name) => this.engine.cables.has(`${id}.${name}`);
        if (scales || instead) controls[n].el.classList.toggle('idle', scales ? !plugged(scales) : plugged(instead));
        if (this.jacks[`${id}.${n}`] && !plugged(n)) showPush(controls[n].el.querySelector('.dial'));
      }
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
    // Some inputs do nothing until their amount is up. The lessons say so themselves.
    const [id, name] = to.split('.');
    const amount = this.roomy && Object.entries(MODULES[typeOf(id)].controls).find(([n, c]) => c.scales === name && !this.engine.params[`${id}.${n}`]);
    if (amount) toast(`Plugged in. Now turn ${amount[1].label} to let it through.`);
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
    const jackAt = (at) => { // anywhere on a knob counts as its input
      const key = document.elementFromPoint(at.clientX, at.clientY)?.closest('.jack, .knob')?.dataset.key;
      if (!key || this.jacks[key]) return key;
      const [id, name] = key.split('.');
      const own = this.roomy && Object.entries(MODULES[typeOf(id)].jacks).find(([, j]) => j.moves === name);
      return own ? `${id}.${own[0]}` : undefined;
    };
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
        if (dist < Math.min(best, jackSpec(k).knob ? NEAR : SNAP) && this.jacks[k].classList.contains('fits')) [best, drag.target] = [dist, k];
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
      const d = cablePath(a, b, c.stretch);
      for (const p of c.paths) p.setAttribute('d', d);
      const live = plain(c.from) === 'keys.pitch' ? +engine.gateOpen : Math.min(1, Math.abs(engine.outputLevel(c.from)));
      c.paths[2].style.setProperty('--live', live.toFixed(2));
      if (jackSpec(to).knob) {
        const [set, now] = [engine.params[to], engine.value(to)].map((v) => toNorm(controlSpec(to), v));
        const dial = this.controls[to].el.querySelector('.dial');
        dial.style.setProperty('--push', `var(--${c.signal || 'idle'})`);
        showPush(dial, set, now, now);
      }
    }
    const { drag, ghost } = this;
    const from = drag?.moved && points[drag.fixed];
    this.loosePath.setAttribute('d', from ? cablePath(from, drag.at) : '');
    if (from) {
      const signal = jackSpec(drag.fixed).dir === 'out' && engine.trace(drag.fixed).signal;
      this.loosePath.style.stroke = signal ? `var(--${signal})` : 'var(--idle)';
    }
    const g = ghost && !drag?.moved && points[ghost.from] && points[ghost.to];
    this.ghostPath.setAttribute('d', g ? cablePath(points[ghost.from], g) : '');
    for (const id of this.ids) {
      const { draw, led } = this.modules[id];
      draw?.(level);
      if (led) led.style.setProperty('--lit', `${Math.round(100 * Math.max(0, Math.min(1, engine.outputLevel(`${id}.${MODULES[typeOf(id)].lamp}`))))}%`);
    }
  }
}
