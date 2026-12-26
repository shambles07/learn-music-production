// Keyboard shortcuts, the panel that lists them, and what Escape closes. Each part of the app adds its own.
//
// The piano owns most plain letters (A to L, W to P, Z and X), so actions use the free ones,
// and anything about the view is Shift plus its initial.

import { h, typing } from './ui.js';
import { view, saveView, toggleSolo, closable } from './view.js';

const $ = (sel) => document.querySelector(sel);
const entries = [];
const groups = {};
const GROUPS = ['Listen', 'Lessons', 'Lab', 'Play the keys', 'Quiz', 'Whatever you reach with Tab', 'View'];
const SYMBOLS = { '−': '-', '+': '+=', '?': '?' };
const MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);
const MOD = MAC ? '⌘' : 'Ctrl';
export const REDO = MAC ? ['Mod+Shift+Z'] : ['Mod+Shift+Z', 'Mod+Y'];

/* ---------- which key is which ---------- */

// Plain letters go by where the key is, so the piano keeps its shape on every kind of keyboard. Everything
// else goes by what the key types, so that Shift+D is always the D. Not every alphabet has a D: then it is the place again.
function pressed(combo, e) {
  const parts = combo.split('+').filter(Boolean);
  const key = combo.at(-1) === '+' ? '+' : parts.pop();
  if (parts.includes('Mod') !== (MAC ? e.metaKey : e.ctrlKey) || (MAC ? e.ctrlKey : e.metaKey) || e.altKey) return false;
  if (SYMBOLS[key]) return SYMBOLS[key].includes(e.key);
  const shift = parts.includes('Shift');
  if (/\d/.test(key) && !shift && e.key === key) return true; // some keyboards need Shift to type a digit
  if (shift !== e.shiftKey) return false;
  if (key === 'Space' || /\d/.test(key)) return e.code === (key === 'Space' ? key : `Digit${key}`);
  return parts.length && /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() === key : e.code === `Key${key}`;
}

// What is printed on the plain letter keys here. Chrome and Edge can tell, on secure pages. Elsewhere, assume QWERTY.
let layout = null;
const codeOf = (key) => (key === ';' ? 'Semicolon' : /^[A-Z]$/.test(key) ? `Key${key}` : null);
export const printed = (key) => layout?.get(codeOf(key))?.toUpperCase() ?? key;
// Text that names a plain letter key, and corrects itself once the real one is known.
export const keyName = (key, tag = 'span') => h(tag, { 'data-letter': codeOf(key) && key }, printed(key));

/* ---------- adding one ---------- */

// combo: 'Space', 'N', 'Shift+W', 'Mod+Z' (Cmd or Ctrl), '1'... or several that do the same.
// keys: what to print, if not the combo. Without a label it works but is not listed. repeat: allow holding it down.
// when(): is it available right now? listed(): does it belong in the list on this page and lesson?
// at: the button that does the same, or its selector. It flashes too, its tooltip names the key, and holding Shift shows it.
// inside: still works in this element when shortcuts are switched off. always: also works while writing.
export function addShortcut({ group, label, combo = [], keys, run, when = () => true, listed = when, repeat = false, at, inside, always = false }) {
  const combos = [combo].flat();
  const plain = !/\+./.test(combos[0] ?? '');
  keys ??= plain ? [combos[0]] : combos[0].split('+').map((k) => (k === 'Mod' ? MOD : k));
  const row = h('li', {}, h('span', {}, label ?? ''), h('span', { class: 'combo' }, keys.map((k) => (plain ? keyName(String(k), 'kbd') : h('kbd', {}, k)))));
  if (label) groups[group].append(row);
  const button = typeof at === 'string' ? $(at) : at;
  if (button && /^(Shift\+|\?)/.test(combos[0])) button.dataset.shift = keys.at(-1);
  entries.push({ row, combos, keys, plain, run, when, listed, repeat, button, inside, always });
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

// Shortcuts of one key can be switched off, for people who dictate or whose screen reader needs the letters.
const works = (s) => view.shortcuts || /Mod/.test(s.combos[0]) || s.inside?.contains(document.activeElement);

// Tooltips and screen readers name the key of a button.
function nameKeys() {
  for (const { button, combos, keys, plain } of entries) {
    if (!button) continue;
    const on = view.shortcuts || /Mod/.test(combos[0]);
    const text = keys.map((k) => (plain ? printed(k) : k)).join(MAC && keys[0] === MOD ? '' : '+');
    if (on) button.dataset.keys = text;
    else delete button.dataset.keys;
    if (on) button.setAttribute('aria-keyshortcuts', plain ? text : combos[0].replace('Mod', MAC ? 'Meta' : 'Control'));
    else button.removeAttribute('aria-keyshortcuts');
  }
}
navigator.keyboard?.getLayoutMap?.().then((map) => {
  layout = map;
  for (const el of document.querySelectorAll('[data-letter]')) el.textContent = printed(el.dataset.letter);
  nameKeys();
}, () => { /* not allowed here: QWERTY */ });

/* ---------- Escape ---------- */

// close() returns whether there was anything to close. The one added last goes first, and one press closes one thing.
const closers = [];
export const addEscape = (close) => closers.unshift(close);

/* ---------- the panel ---------- */

let show = () => {};
export function setShortcuts(on) {
  view.shortcuts = on;
  saveView();
  show();
}

export function initShortcuts() {
  const panel = $('#shortcuts');
  const button = $('#shortcuts-button');
  const pinButton = $('#pin');
  for (const g of GROUPS) {
    const list = (groups[g] = h('ul'));
    panel.append(h('section', {}, h('h3', {}, g), list));
  }

  let timer = 0;
  const open = () => view.pinned || document.body.classList.contains('peeking');
  // List only what does something here. A click or a key may have changed that.
  const update = () => { if (open()) for (const s of entries) s.row.hidden = !s.listed(); };
  for (const type of ['click', 'keyup']) addEventListener(type, () => setTimeout(update));
  addEventListener('load', () => { nameKeys(); update(); });

  show = () => {
    const { pinned, shortcuts } = view;
    document.body.classList.toggle('pinned', pinned);
    document.body.classList.toggle('no-shortcuts', !shortcuts);
    for (const b of [button, pinButton]) b.setAttribute('aria-pressed', pinned);
    $('#shortcuts-note').hidden = shortcuts;
    nameKeys();
    update();
  };
  const peek = (on) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      document.body.classList.toggle('peeking', on);
      update();
    }, on ? 80 : 250);
  };
  const unpeek = () => {
    clearTimeout(timer);
    document.body.classList.remove('peeking');
  };
  for (const el of [button, panel]) {
    el.addEventListener('pointerenter', () => peek(true));
    el.addEventListener('pointerleave', () => peek(false));
  }
  button.addEventListener('focus', () => button.matches(':focus-visible') && peek(true));
  button.addEventListener('blur', () => peek(false));
  const pin = () => {
    view.pinned = !view.pinned;
    if (!view.pinned) unpeek();
    saveView();
    show();
  };
  button.addEventListener('click', pin);
  // With the pin itself the list stays while the mouse is on it, so that you see the pin come out.
  pinButton.addEventListener('click', () => {
    pin();
    document.body.classList.add('peeking');
  });
  closable(panel, 'the list of shortcuts', () => { if (view.pinned) pin(); unpeek(); });
  addShortcut({ group: 'View', label: 'Pin this list', combo: ['?', 'Shift+K'], run: pin, at: button });
  addShortcut({ group: 'View', label: 'Close or cancel', keys: ['Esc'] });
  const focused = (label, keys, what) => addShortcut({ group: 'Whatever you reach with Tab', label, keys, listed: () => [...document.querySelectorAll(what)].some((el) => el.offsetWidth) });
  focused('Press a button', ['Space'], 'button');
  focused('Turn a knob', ['↑', '↓'], '.knob');
  focused('Turn it slowly', ['Shift', '↑', '↓'], '.knob');
  focused('Type a value', ['0', '…', '9'], '.knob');
  focused('Reset a knob', ['Delete'], '.knob');
  focused('Pick up or plug in a cable', ['Enter'], '.jack');
  focused('Unplug a cable', ['Delete'], '.jack');
  focused('Move a module', ['←', '→', '↑', '↓'], '.bench .module');
  focused('Rename a module', ['Enter'], '.bench .module');
  focused('Remove a module', ['Delete'], '.open-bench .module');
  show();

  // The lowest layer first: a maximized screen, then the list while it floats.
  addEscape(() => !!view.solo && (toggleSolo(), true));
  addEscape(() => {
    const was = document.body.matches('.peeking:not(.pinned)');
    if (was) unpeek();
    return was;
  });

  // While Shift is down, every button with a Shift shortcut shows its key. Mouse moves are checked as well,
  // because Shift can be pressed or let go while another window has the keyboard.
  const shift = (e) => document.body.classList.toggle('shifting', view.shortcuts && !typing() && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !$('#welcome').open);
  for (const type of ['keydown', 'keyup', 'pointermove']) addEventListener(type, shift, true);
  for (const type of ['blur', 'pagehide']) addEventListener(type, () => document.body.classList.remove('shifting'));

  // A click leaves a button focused, and Space should still play then. Someone moving with Tab expects Space
  // to press the button they are on, as it does everywhere else.
  let tabbing = false;
  let taken = false;
  addEventListener('pointerdown', () => { tabbing = false; }, true);

  // Capture, so a focused button does not also react.
  addEventListener('keydown', (e) => {
    if (e.key === 'Tab') tabbing = true;
    if (document.querySelector('dialog[open]')) return;
    const writing = typing(); // then every key belongs to the text, except for the few that count always
    // An open settings panel closes by itself.
    if (e.key === 'Escape' && !writing) return void (document.querySelector(':popover-open') || closers.some((close) => close()));
    if (e.code === 'Space') {
      taken = false;
      if (tabbing && document.activeElement.matches('button')) return;
    }
    // The newest first: a digit answers the quiz before it does anything else.
    const hit = entries.findLast((s) => s.run && (!writing || s.always) && s.combos.some((c) => pressed(c, e)) && works(s) && s.when());
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    taken = e.code === 'Space';
    if (e.repeat && !hit.repeat) return;
    hit.run();
    flash(hit.row);
    if (hit.button) flash(hit.button);
  }, true);
  // Browsers press a focused button when Space is released, so that has to be stopped too.
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && taken) e.preventDefault();
  }, true);
}
