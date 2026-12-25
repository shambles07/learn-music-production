// Small shared interface pieces: element builder, knobs, button groups, tooltips, toasts.

import { toNorm, fromNorm } from './dsp.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Size a canvas to its box at device resolution and return a context in CSS pixels.
// Resizing wipes a canvas; keep: stretch the old picture to the new size instead.
export function fitCanvas(canvas, keep = false) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const ht = canvas.clientHeight;
  const pw = Math.round(w * dpr);
  const ph = Math.round(ht * dpr);
  const resized = canvas.width !== pw || canvas.height !== ph;
  const g = canvas.getContext('2d');
  if (resized) {
    let past = null;
    if (keep && canvas.width && canvas.height && pw && ph) {
      past = new OffscreenCanvas(canvas.width, canvas.height);
      past.getContext('2d').drawImage(canvas, 0, 0);
    }
    canvas.width = pw;
    canvas.height = ph;
    if (past) g.drawImage(past, 0, 0, pw, ph);
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h: ht, dpr, resized };
}

/* ---------- wave colours ---------- */

// Every wave shape has its own colour, defined in the stylesheet. The screens are dark in both
// themes, so they always use the bright version.
const colours = new Map();
export function waveColour(wave) {
  const name = wave ? `--${wave}-lit` : '--odd';
  if (!colours.has(name)) colours.set(name, css(name));
  return colours.get(name);
}

/* ---------- scroll wheel ---------- */

// Point at a slider, knob or harmonic bar and scroll to change it. move(d): d is a share of the range.
const wheels = new WeakMap();
export const onWheel = (el, move) => wheels.set(el, move);
let wheelTime = 0;
let wheelOn = null;
addEventListener('wheel', (e) => {
  if (e.ctrlKey || e.metaKey) return; // zooming the page
  const el = e.target.closest?.('.knob, .well, .wheel, input[type=range]');
  // A scroll that began elsewhere is meant for the page, even if a knob passes under the pointer.
  if (e.timeStamp - wheelTime > 250) wheelOn = el;
  wheelTime = e.timeStamp;
  if (!wheelOn) return;
  e.preventDefault();
  if (el !== wheelOn) return;
  const px = (e.deltaY || e.deltaX) * [1, 32, 400][e.deltaMode];
  const d = (-Math.max(-120, Math.min(120, px)) / 100) * (e.shiftKey ? 0.008 : 0.04);
  if (!wheels.has(el)) wheels.set(el, wheelRange(el));
  wheels.get(el)(d);
}, { passive: false });

// Trackpads send many tiny steps. Add them up, so a control that moves in whole steps still moves.
export function gather(read, write) {
  let last = 0;
  let at = 0;
  return (d) => {
    if (performance.now() - last > 300) at = read();
    last = performance.now();
    at = Math.min(1, Math.max(0, at + d));
    write(at);
  };
}
const wheelRange = (el) => gather(
  () => (el.value - el.min) / (el.max - el.min),
  (n) => {
    el.value = +el.min + n * (el.max - el.min);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  },
);

/* ---------- controls ---------- */

// Every knob on the page: key -> { label, turn(0..1) }. A MIDI controller turns them through this.
export const knobs = new Map();

export function knob(key, spec, engine) {
  const dial = h('div', { class: 'dial' }, h('i'));
  const readout = h('output', { class: 'readout' });
  const el = h('div', {
    class: 'knob', role: 'slider', tabindex: 0, 'data-key': key, 'data-stage': spec.stage,
    'data-tip-title': spec.label, 'data-tip': `${spec.tip} Drag or scroll. Double-click to reset.`,
    'aria-label': spec.label, 'aria-valuemin': Math.min(spec.min, spec.max), 'aria-valuemax': Math.max(spec.min, spec.max),
  }, h('span', { class: 'label' }, spec.label), dial, readout);

  const show = () => {
    const v = engine.params[key];
    const text = spec.fmt(v, engine.params);
    dial.style.setProperty('--p', toNorm(spec, v));
    readout.textContent = text;
    el.setAttribute('aria-valuenow', +v.toPrecision(4));
    el.setAttribute('aria-valuetext', text);
  };
  const nudge = (n) => engine.set(key, fromNorm(spec, n));
  knobs.set(key, { label: spec.label, turn: nudge });
  onWheel(el, gather(() => toNorm(spec, engine.params[key]), nudge));

  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    let y = e.clientY;
    let n = toNorm(spec, engine.params[key]);
    document.body.classList.add('turning');
    const move = (m) => {
      n = Math.min(1, Math.max(0, n + (y - m.clientY) / (m.shiftKey ? 900 : 180)));
      y = m.clientY;
      nudge(n);
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      document.body.classList.remove('turning');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', end, { once: true });
  });
  el.addEventListener('dblclick', () => engine.set(key, spec.value));
  el.addEventListener('keydown', (e) => {
    const n = toNorm(spec, engine.params[key]);
    const step = e.shiftKey ? 0.004 : 0.02;
    if (e.key === 'Delete' || e.key === 'Backspace') return engine.set(key, spec.value);
    const to = {
      ArrowUp: n + step, ArrowRight: n + step, ArrowDown: n - step, ArrowLeft: n - step,
      PageUp: n + 0.1, PageDown: n - 0.1, Home: 0, End: 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    nudge(to);
  });
  return { el, show };
}

const wavePath = {
  sine: 'M2 9C6 -1 10 -1 14 9S22 19 26 9',
  triangle: 'M2 9L8 2L20 16L26 9',
  sawtooth: 'M2 16L14 2V16L26 2V16',
  square: 'M2 16V2H14V16H26V2',
  sawup: 'M2 16L14 2V16L26 2V16',
  sawdown: 'M2 16V2L14 16V2L26 16',
  random: 'M2 11H7V4H12V14H17V7H22V2H26',
};
export const waveIcon = (wave) =>
  `<svg viewBox="0 0 28 18" aria-hidden="true"><path d="${wavePath[wave]}"/></svg>`;

export function choice(key, spec, engine) {
  const buttons = spec.options.map(([value, label, tip]) => {
    const b = h('button', {
      type: 'button', 'data-tip-title': label, 'data-tip': tip, 'data-wave': spec.icons ? value : null,
      onclick: () => engine.set(key, value),
    }, spec.icons ? h('span', { class: 'wave', html: waveIcon(value) }) : null, label);
    return [value, b];
  });
  const el = h('div', { class: 'choice', role: 'group', 'aria-label': spec.label, 'data-key': key },
    h('span', { class: 'label' }, spec.label), h('div', { class: 'options' }, buttons.map(([, b]) => b)));
  const show = () => {
    for (const [value, b] of buttons) b.setAttribute('aria-pressed', engine.params[key] === value);
  };
  return { el, show };
}

/* ---------- tooltips ---------- */

// Anything with a tip, or with a shortcut to name. A button that opens a panel shows that instead.
const TIPS = '[data-tip], [data-keys]:not([aria-controls])';

export function initTooltips() {
  const title = h('strong');
  const body = h('span');
  const tip = h('div', { class: 'tooltip', role: 'tooltip', id: 'tooltip', hidden: true }, title, body);
  document.body.append(tip);
  let owner = null;
  let timer = 0;

  const hide = () => {
    clearTimeout(timer);
    owner?.removeAttribute('aria-describedby');
    owner = null;
    tip.hidden = true;
  };
  const show = (el) => {
    if (document.body.matches('.turning, .patching, .sizing, .moving')) return;
    owner = el;
    title.textContent = el.dataset.tipTitle ?? '';
    body.textContent = [el.dataset.tip, el.dataset.keys && `Shortcut: ${el.dataset.keys}.`].filter(Boolean).join(' ');
    if (el.dataset.stage) tip.dataset.stage = el.dataset.stage;
    else delete tip.dataset.stage;
    tip.hidden = false;
    el.setAttribute('aria-describedby', 'tooltip');
    const r = el.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const above = r.top - t.height - 10;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
    tip.style.top = `${above > 8 ? above : Math.min(innerHeight - t.height - 8, r.bottom + 10)}px`;
  };

  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest?.(TIPS);
    if (el === owner) return;
    hide();
    if (el) timer = setTimeout(show, 350, el);
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest?.(TIPS);
    hide();
    if (el?.matches(':focus-visible')) show(el);
  });
  // A tap has no hover, so a tap on an explained word opens its tooltip at once.
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('.term');
    if (!el) return;
    hide();
    show(el);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', hide);
  return { visible: () => !tip.hidden };
}

/* ---------- toast ---------- */

const toastEl = h('div', { class: 'toast', role: 'status' });
let toastTimer = 0;
export const clearToast = () => toastEl.classList.remove('show');
export function toast(message, kind = '') {
  if (!toastEl.isConnected) document.body.append(toastEl);
  toastEl.textContent = message;
  toastEl.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(clearToast, 3800);
}
