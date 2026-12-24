// Keyboard shortcuts, and the panel that lists them. Each part of the app adds its own.
//
// The piano owns most plain letters (A to L, W to P, Z and X), so actions use the free ones,
// and anything about the view is Shift plus its initial.

import { h } from './ui.js';
import { view, saveView } from './view.js';

const $ = (sel) => document.querySelector(sel);
const entries = [];
const groups = {};
const GROUPS = ['Listen', 'Lessons', 'Play the keys', 'Quiz', 'View'];

// combo: 'Space', 'n', 'Shift+W', '1'... matched by key position, like the piano.
// keys: what to print, if not the combo. Without a label it works but is not listed. when(): is it available right now? repeat: allow holding it down.
export function addShortcut({ group, label, combo, keys = [combo], run, when = () => true, repeat = false }) {
  const row = h('li', {}, h('span', {}, label ?? ''), h('span', { class: 'combo' }, keys.map((k) => h('kbd', {}, k))));
  if (label) groups[group].append(row);
  const codes = [combo ?? []].flat().map((c) => {
    const shift = c.startsWith('Shift+');
    const key = shift ? c.slice(6) : c;
    const code = { Space: 'Space', '−': 'Minus', '=': 'Equal', '?': 'Slash' }[key] ?? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`);
    return { code, shift };
  });
  const entry = { row, codes, run, when, repeat };
  entries.push(entry);
  return () => flash(row);
}

function flash(row) {
  row.classList.remove('hit');
  void row.offsetWidth; // restart the animation if the key is pressed again quickly
  row.classList.add('hit');
}

export function initShortcuts() {
  const panel = $('#shortcuts');
  const button = $('#shortcuts-button');
  for (const g of GROUPS) {
    const list = (groups[g] = h('ul'));
    panel.append(h('section', {}, h('h3', {}, g), list));
  }

  let timer = 0;
  const show = () => {
    const pinned = view.pinned;
    document.body.classList.toggle('pinned', pinned);
    button.setAttribute('aria-pressed', pinned);
    $('#shortcuts-note').textContent = pinned ? 'Pinned. Click the keyboard icon to unpin.' : 'Click the keyboard icon to keep this open.';
  };
  const peek = (on) => {
    clearTimeout(timer);
    timer = setTimeout(() => document.body.classList.toggle('peeking', on), on ? 80 : 250);
  };
  for (const el of [button, panel]) {
    el.addEventListener('pointerenter', () => peek(true));
    el.addEventListener('pointerleave', () => peek(false));
  }
  button.addEventListener('focus', () => button.matches(':focus-visible') && peek(true));
  button.addEventListener('blur', () => peek(false));
  const pin = () => {
    view.pinned = !view.pinned;
    if (!view.pinned) {
      clearTimeout(timer);
      document.body.classList.remove('peeking');
    }
    saveView();
    show();
  };
  button.addEventListener('click', pin);
  addShortcut({ group: 'View', label: 'Pin this list', combo: ['Shift+K', 'Shift+?'], keys: ['Shift', 'K'], run: pin });
  show();

  // Capture, so a focused button does not also react. Enter still presses buttons.
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || $('#welcome').open) return;
    const hit = entries.find((s) => s.run && s.codes.some((c) => c.code === e.code && c.shift === e.shiftKey) && s.when());
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat && !hit.repeat) return;
    hit.run();
    flash(hit.row);
  }, true);
  // Browsers press a focused button when Space is released, so that has to be stopped too.
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !$('#welcome').open) e.preventDefault();
  }, true);
}
