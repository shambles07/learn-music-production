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
// at: the button that does the same. It flashes too, and holding Shift shows the key on it.
export function addShortcut({ group, label, combo, keys = [combo], run, when = () => true, repeat = false, at }) {
  const row = h('li', {}, h('span', {}, label ?? ''), h('span', { class: 'combo' }, keys.map((k) => h('kbd', {}, k))));
  if (label) groups[group].append(row);
  const codes = [combo ?? []].flat().map((c) => {
    const shift = c.startsWith('Shift+');
    const key = shift ? c.slice(6) : c;
    const code = { Space: 'Space', '−': 'Minus', '=': 'Equal', '?': 'Slash' }[key] ?? (/\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`);
    return { code, shift };
  });
  if (at && codes[0].shift) $(at).dataset.shift = keys.at(-1);
  const entry = { row, codes, run, when, repeat, at };
  entries.push(entry);
  return () => flash(row);
}

const fading = new WeakMap();
function flash(el) {
  clearTimeout(fading.get(el));
  el.classList.remove('hit');
  void el.offsetWidth; // restart the animation if the key is pressed again quickly
  el.classList.add('hit');
  fading.set(el, setTimeout(() => el.classList.remove('hit'), 900)); // or it would play again whenever it is next shown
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
  addShortcut({ group: 'View', label: 'Pin this list', combo: ['Shift+K', 'Shift+?'], keys: ['Shift', 'K'], run: pin, at: '#shortcuts-button' });
  show();

  // While Shift is down, every button with a Shift shortcut shows its key. Mouse moves are checked as well,
  // because Shift can be pressed or let go while another window has the keyboard.
  const shift = (e) => document.body.classList.toggle('shifting', e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !$('#welcome').open);
  for (const type of ['keydown', 'keyup', 'pointermove']) addEventListener(type, shift, true);
  for (const type of ['blur', 'pagehide']) addEventListener(type, () => document.body.classList.remove('shifting'));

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
    if (hit.at) flash($(hit.at));
  }, true);
  // Browsers press a focused button when Space is released, so that has to be stopped too.
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !$('#welcome').open) e.preventDefault();
  }, true);
}
