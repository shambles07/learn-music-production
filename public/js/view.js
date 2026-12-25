// How the page is arranged: theme, panel sizes, and which screens are shown, where and how big.
// The learner's choices are remembered and shared by all three courses.

import { h } from './ui.js';

const $ = (sel) => document.querySelector(sel);
const STORE = 'first-patch-view';
const IDS = ['wave', 'spectrum', 'spectrogram'];
const NAMES = { wave: 'Waveform', spectrum: 'Harmonics', spectrogram: 'Spectrogram' };
const desktop = matchMedia('(min-width: 921px)');

const DEFAULTS = {
  order: IDS, hidden: [], layout: 'row',         // row: side by side. stack: one on top, the rest below
  solo: null,                                    // the screen that fills the space of all three
  share: { wave: 1, spectrum: 1, spectrogram: 1 }, // relative widths
  top: 0.5,                                      // how much of the height the top screen gets
  lesson: null, height: { row: null, stack: null }, // pixels; null means "let the stylesheet decide"
  pinned: false, shortcuts: true,                // the list of shortcuts stays open; keys do things
  keys: { count: 17, height: null },             // how many keys are drawn, and how tall
  intro: 'first', introSeen: false,              // the opening screen: 'first' visit, 'always' or 'off'
  volume: 65, muted: false,
  midi: false, midiAsked: false,                 // use a MIDI controller; have we offered to?
  rack: { sides: {}, places: {} },               // which edge a module's jacks are on; where modules were dragged
};
export const KEY_COUNTS = [17, 25, 37, 49, 61];
export const SIDES = ['top', 'right', 'bottom', 'left'];

// Saved data may be from an older version, or edited by hand. Keep only what makes sense.
function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* unreadable or blocked: use defaults */ }
  const size = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  const order = Array.isArray(saved.order) && [...saved.order].sort().join() === [...IDS].sort().join() ? saved.order : IDS;
  const hidden = Array.isArray(saved.hidden) ? saved.hidden.filter((id) => IDS.includes(id)) : [];
  return {
    ...DEFAULTS, order, hidden,
    solo: IDS.includes(saved.solo) && !hidden.includes(saved.solo) ? saved.solo : null,
    layout: saved.layout === 'stack' ? 'stack' : 'row',
    share: Object.fromEntries(IDS.map((id) => [id, size(saved.share?.[id]) ?? 1])),
    top: Math.min(0.8, Math.max(0.2, size(saved.top) ?? 0.5)),
    lesson: size(saved.lesson),
    height: { row: size(saved.height?.row), stack: size(saved.height?.stack) },
    pinned: saved.pinned === true, shortcuts: saved.shortcuts !== false,
    intro: ['first', 'always', 'off'].includes(saved.intro) ? saved.intro : 'first', introSeen: saved.introSeen === true,
    volume: Number.isFinite(saved.volume) ? Math.min(100, Math.max(0, saved.volume)) : 65, muted: saved.muted === true,
    midi: saved.midi === true, midiAsked: saved.midiAsked === true,
    keys: { count: KEY_COUNTS.includes(saved.keys?.count) ? saved.keys.count : 17, height: size(saved.keys?.height) },
    rack: {
      sides: Object.fromEntries(Object.entries(saved.rack?.sides ?? {}).filter(([, s]) => SIDES.includes(s))),
      places: Object.fromEntries(Object.entries(saved.rack?.places ?? {}).filter(([, p]) =>
        size(p?.scale) && p.at && Object.values(p.at).every((xy) => Array.isArray(xy) && xy.length === 2 && xy.every(Number.isFinite)))),
    },
    theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : undefined,
  };
}

export const view = load();
export function saveView() {
  try { localStorage.setItem(STORE, JSON.stringify(view)); } catch { /* private browsing: not kept */ }
}

/* ---------- theme ---------- */

const root = document.documentElement;
function showTheme() {
  const dark = root.dataset.theme === 'dark';
  $('#theme').setAttribute('aria-pressed', dark);
}
export function toggleTheme() {
  view.theme = root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  saveView();
  showTheme();
}

/* ---------- separators ---------- */

// A bar that can be dragged, or moved with the arrow keys. move(delta) gets pixels.
function separator(vertical, label, { begin, move, reset }) {
  const el = h('div', { class: `split ${vertical ? 'v' : 'h'}`, role: 'separator', tabindex: 0, 'aria-orientation': vertical ? 'vertical' : 'horizontal', 'aria-label': `${label}. Drag, or use the arrow keys. Double-click to reset` });
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('sizing');
    const from = vertical ? e.clientX : e.clientY;
    begin();
    const drag = (m) => move((vertical ? m.clientX : m.clientY) - from);
    el.addEventListener('pointermove', drag);
    el.addEventListener('lostpointercapture', () => {
      el.removeEventListener('pointermove', drag);
      document.body.classList.remove('sizing');
      saveView();
    }, { once: true });
  });
  el.addEventListener('keydown', (e) => {
    const by = (vertical ? { ArrowLeft: -16, ArrowRight: 16 } : { ArrowUp: -16, ArrowDown: 16 })[e.key];
    if (!by) return;
    e.preventDefault();
    begin();
    move(by);
    saveView();
  });
  el.addEventListener('dblclick', () => { reset(); saveView(); });
  return el;
}
const clamp = (v, low, high) => Math.min(Math.max(low, high), Math.max(low, v));

/* ---------- screens ---------- */

const GROW = 'M12 3H17V8M17 3L11.5 8.5M8 17H3V12M3 17L8.5 11.5';
const SHRINK = 'M11.5 3.5V8.5H16.5M17 3L11.5 8.5M8.5 16.5V11.5H3.5M3 17L8.5 11.5';
const figures = {};
// Every screen's canvas, including those switched off: they are not in the page, so the page cannot find them.
export const screens = () => Object.fromEntries(IDS.map((id) => [id, figures[id].querySelector('canvas')]));
const shown = () => (view.solo ? [view.solo] : view.order.filter((id) => !view.hidden.includes(id)));

// Between two screens that sit side by side.
function columnSplit(a, b) {
  let from;
  return separator(true, `Resize ${NAMES[a]} and ${NAMES[b]}`, {
    begin() { from = [a, b].map((id) => ({ px: figures[id].offsetWidth, share: view.share[id] })); },
    move(d) {
      const px = from[0].px + from[1].px;
      const total = from[0].share + from[1].share;
      const part = clamp((from[0].px + d) / px, 100 / px, 1 - 100 / px);
      view.share[a] = total * part;
      view.share[b] = total - view.share[a];
      sizeScreens();
    },
    reset() { for (const id of IDS) view.share[id] = 1; sizeScreens(); },
  });
}
function rowSplit() {
  let from;
  return separator(false, 'Resize the top and bottom screens', {
    begin() { from = { top: view.top, px: $('#scopes').clientHeight }; },
    move(d) { view.top = clamp(from.top + d / from.px, 0.2, 0.8); sizeScreens(); },
    reset() { view.top = 0.5; sizeScreens(); },
  });
}

function sizeScreens() {
  const { style } = $('#scopes');
  const ids = shown();
  const across = view.layout === 'stack' && ids.length > 1 ? ids.slice(1) : ids;
  const total = across.reduce((s, id) => s + view.share[id], 0) || 1;
  // Written out so a lone share below 1 still fills its row.
  ['--a', '--b', '--c'].forEach((name, i) => style.setProperty(name, `${(across[i] ? view.share[across[i]] / total : 0) * 10}fr`));
  style.setProperty('--t', `${view.top * 10}fr`);
  style.setProperty('--u', `${(1 - view.top) * 10}fr`);
  const px = view.height[view.layout];
  if (px) style.setProperty('--user-h', `${px}px`);
  else style.removeProperty('--user-h');
}

function showScreens() {
  const ids = shown();
  const box = $('#scopes');
  const parts = [];
  ids.forEach((id, i) => {
    if (i) parts.push(view.layout === 'stack' && i === 1 ? rowSplit() : columnSplit(ids[i - 1], id));
    parts.push(figures[id]);
  });
  box.replaceChildren(...parts);
  box.dataset.layout = ids.length > 1 || view.solo ? view.layout : 'row'; // a maximized screen keeps the height the three had
  box.classList.toggle('solo', !!view.solo);
  box.dataset.n = ids.length;
  box.hidden = $('#split-screens').hidden = !ids.length;
  for (const b of document.querySelectorAll('#screens [data-screen]')) b.setAttribute('aria-pressed', ids.includes(b.dataset.screen));
  for (const id of ids) {
    const button = figures[id].querySelector('button');
    button.hidden = ids.length < 2 && !view.solo; // already as big as it gets
    button.querySelector('path').setAttribute('d', view.solo ? SHRINK : GROW);
    button.setAttribute('aria-label', view.solo ? 'Show the other screens again' : `Maximize ${NAMES[id]}`);
    button.dataset.tipTitle = view.solo ? 'Restore' : 'Maximize';
    button.dataset.tip = view.solo ? 'Brings the other screens back. Double-clicking the screen does the same.' : 'Fills the space of all the screens with this one. Double-clicking the screen does the same.';
  }
  $('#layout').disabled = ids.length < 2;
  $('#layout').setAttribute('aria-pressed', view.layout === 'stack');
  sizeScreens();
}
function change(fn) {
  const at = document.activeElement;
  fn();
  showScreens();
  if (at !== document.activeElement && at.isConnected) at.focus({ preventScroll: true }); // it was taken out of the page and put back
  saveView();
}
// While one screen is maximized, the buttons choose which one. Choosing it again brings the others back.
export const toggleScreen = (id) => change(() => {
  if (view.solo) {
    view.solo = view.solo === id ? null : id;
    view.hidden = view.hidden.filter((x) => x !== id);
  } else view.hidden = view.hidden.includes(id) ? view.hidden.filter((x) => x !== id) : [...view.hidden, id];
});
export const toggleSolo = (id) => (view.solo || shown().length > 1) && change(() => { view.solo = view.solo ? null : id; });
export const toggleLayout = () => shown().length > 1 && change(() => { view.layout = view.layout === 'row' ? 'stack' : 'row'; });

function swap(a, b) {
  view.order = view.order.map((id) => (id === a ? b : id === b ? a : id));
}
function moveTo(id, end) {
  const rest = view.order.filter((x) => x !== id);
  view.order = end === 'first' ? [id, ...rest] : [...rest, id];
}

// Where a dragged screen would land: { rect, label, drop } or null.
function landing(id, x, y) {
  const box = $('#scopes').getBoundingClientRect();
  if (x < box.left || x > box.right || y < box.top - 60 || y > box.bottom) return null;
  const rect = (left, top, width, height) => ({ left, top, width, height });
  if (view.layout === 'row' && y < box.top + box.height * 0.3)
    return { rect: rect(box.left, box.top, box.width, box.height * 0.45), label: 'Put on top', drop() { view.layout = 'stack'; moveTo(id, 'first'); } };
  if (view.layout === 'stack') {
    const edge = box.width * 0.1;
    const side = x < box.left + edge ? 'first' : x > box.right - edge ? 'last' : null;
    if (side) {
      const wide = box.width / shown().length;
      return { rect: rect(side === 'first' ? box.left : box.right - wide, box.top, wide, box.height), label: 'Side by side', drop() { view.layout = 'row'; moveTo(id, side); } };
    }
  }
  for (const other of shown()) {
    if (other === id) continue;
    const r = figures[other].getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      return { rect: r, label: `Swap with ${NAMES[other]}`, drop() { swap(id, other); } };
  }
  return null;
}

function draggable(id, el) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button || !desktop.matches || shown().length < 2) return;
    const start = { x: e.clientX, y: e.clientY };
    let target = null;
    let tag = null, zone = null;
    const stop = new AbortController();
    const on = (type, fn) => window.addEventListener(type, fn, { signal: stop.signal });
    const end = () => {
      stop.abort();
      tag?.remove();
      zone?.remove();
      el.classList.remove('lifted');
      document.body.classList.remove('moving');
    };
    on('pointermove', (m) => {
      if (!tag) {
        if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < 6) return;
        tag = h('div', { class: 'drag-tag' }, NAMES[id]);
        zone = h('div', { class: 'drop-zone', hidden: true }, h('span'));
        document.body.append(zone, tag);
        document.body.classList.add('moving');
        el.classList.add('lifted');
      }
      tag.style.transform = `translate(${m.clientX + 12}px, ${m.clientY + 12}px)`;
      target = landing(id, m.clientX, m.clientY);
      zone.hidden = !target;
      if (!target) return;
      for (const k of ['left', 'top', 'width', 'height']) zone.style[k] = `${target.rect[k]}px`;
      zone.firstChild.textContent = target.label;
    });
    on('pointerup', () => {
      const { drop } = tag && target ? target : {};
      end();
      if (drop) change(drop);
    });
    on('pointercancel', end);
    on('keydown', (k) => k.key === 'Escape' && end());
  });
  // The same thing from the keyboard, with a screen's title focused.
  el.querySelector('figcaption').addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const other = by && shown()[shown().indexOf(id) + by];
    if (!other) return;
    e.preventDefault();
    change(() => swap(id, other));
  });
}

/* ---------- start ---------- */

export function initView() {
  for (const id of IDS) {
    figures[id] = $(`#${id}`).closest('figure');
    draggable(id, figures[id]);
    figures[id].addEventListener('dblclick', () => toggleSolo(id));
    const button = figures[id].querySelector('button');
    for (const type of ['pointerdown', 'dblclick']) button.addEventListener(type, (e) => e.stopPropagation()); // not a drag, and already clicked twice
    button.addEventListener('click', () => toggleSolo(id));
  }

  const main = $('main');
  const setLesson = () => (view.lesson ? main.style.setProperty('--lesson-w', `${view.lesson}px`) : main.style.removeProperty('--lesson-w'));
  let from;
  const left = separator(true, 'Resize the lesson panel', {
    begin() { from = $('#lesson').offsetWidth; },
    move(d) { view.lesson = clamp(from + d, 260, Math.min(720, innerWidth - 560)); setLesson(); },
    reset() { view.lesson = null; setLesson(); },
  });
  $('#lesson').after(left);
  setLesson();

  const bottom = separator(false, 'Resize the screens', {
    begin() { from = $('#scopes').offsetHeight; }, // the height it is given includes its border
    move(d) {
      const room = $('#stage').clientHeight - $('#keyboard').offsetHeight - 180;
      view.height[view.layout] = clamp(from - d, 90, room);
      sizeScreens();
    },
    reset() { view.height[view.layout] = null; sizeScreens(); },
  });
  bottom.id = 'split-screens';
  $('#scopes').before(bottom);

  const setKeys = () => (view.keys.height ? $('#keyboard').style.setProperty('--keys-h', `${view.keys.height}px`) : $('#keyboard').style.removeProperty('--keys-h'));
  const above = separator(false, 'Resize the keyboard', {
    begin() { from = $('#keys').clientHeight; },
    move(d) {
      view.keys.height = clamp(from - d, 48, $('#stage').clientHeight - $('#scopes').offsetHeight - 200);
      setKeys();
    },
    reset() { view.keys.height = null; setKeys(); },
  });
  above.id = 'split-keys';
  $('#keyboard').before(above);
  setKeys();

  for (const b of document.querySelectorAll('#screens [data-screen]')) b.addEventListener('click', () => toggleScreen(b.dataset.screen));
  $('#layout').addEventListener('click', toggleLayout);
  $('#theme').addEventListener('click', toggleTheme);
  showTheme();
  showScreens();
}
