// The playable keyboard under the screens: computer keys, mouse and touch.
// The engine only needs noteOn(note), noteOff(note) and `held`, a list of sounding notes.
// If it also has bend(-1..1) and mod(0..1), the pitch and modulation wheels can be shown.

import { h, onWheel, reducedMotion, toast, typing, ui } from './ui.js';
import { addShortcut, keyName } from './shortcuts.js';
import { view, saveView, KEY_COUNTS } from './view.js';
import { playFrom } from './midi-in.js';

const $ = (sel) => document.querySelector(sel);
const KEY_CODES = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon'];
const KEY_LABELS = 'AWSEDFTGYHUJKOLP;';
const BLACK = [1, 3, 6, 8, 10];

export function createKeyboard(engine) {
  let octave = 0;
  let hold = false;
  let latest = 0; // the last key played, for starting the sound without choosing one
  const sources = new Map(); // what is pressing (a key code or pointer) -> note

  // The computer keys always play the same 17. A longer keyboard adds octaves on both sides of them.
  let keyEls = new Map(); // key number, counted from the A key -> element
  function buildKeys() {
    const { count } = view.keys;
    const first = -12 * Math.floor((count - 13) / 24);
    const isBlack = (n) => BLACK.includes(((n % 12) + 12) % 12);
    const ns = Array.from({ length: count }, (_, i) => first + i);
    const each = 100 / ns.filter((n) => !isBlack(n)).length; // width of a white key, %
    let white = 0;
    keyEls = new Map(ns.map((n) => {
      const black = isBlack(n);
      if (!black) white++;
      return [n, h('div', {
        class: black ? 'key black' : 'key', 'data-n': n,
        style: black ? `left: ${white * each}%; width: ${each * 0.6}%; margin-left: ${each * -0.3}%` : null,
      }, KEY_LABELS[n] ? keyName(KEY_LABELS[n]) : h('span'))];
    }));
    $('#keys').replaceChildren(...keyEls.values());
    $('#key-count').textContent = count;
    $('#fewer').disabled = count === KEY_COUNTS[0];
    $('#more').disabled = count === KEY_COUNTS.at(-1);
    showKeys();
  }
  function resizeKeys(by) {
    view.keys.count = KEY_COUNTS[KEY_COUNTS.indexOf(view.keys.count) + by] ?? view.keys.count;
    saveView();
    buildKeys();
  }

  // note: a MIDI note number. velocity: only controllers know it, and only some engines use it.
  function pressNote(source, note, velocity) {
    if (hold) for (const other of [...sources.keys()]) release(other, true);
    sources.set(source, note);
    latest = note - 48 - 12 * octave;
    engine.noteOn(note, velocity);
    showKeys();
  }
  const press = (source, n) => pressNote(source, 48 + 12 * octave + n);
  function release(source, force = false) {
    if (!sources.has(source) || (hold && !force)) return;
    const note = sources.get(source);
    sources.delete(source);
    if (![...sources.values()].includes(note)) engine.noteOff(note);
    showKeys();
  }
  function releaseAll() {
    for (const src of [...sources.keys()]) release(src, true);
  }
  function showKeys() {
    for (const [n, el] of keyEls) el.classList.toggle('down', engine.held.includes(48 + 12 * octave + n));
  }
  function setHold(on) {
    hold = on;
    $('#hold').setAttribute('aria-pressed', on);
    if (!on) releaseAll();
  }
  function shiftOctave(by) {
    octave = Math.min(2, Math.max(-2, octave + by));
    $('#octave').textContent = octave > 0 ? `+${octave}` : octave;
    showKeys();
  }

  $('#hold').addEventListener('click', () => setHold(!hold));
  $('#down').addEventListener('click', () => shiftOctave(-1));
  $('#up').addEventListener('click', () => shiftOctave(1));
  $('#fewer').addEventListener('click', () => resizeKeys(-1));
  $('#more').addEventListener('click', () => resizeKeys(1));
  buildKeys();

  const playable = () => !$('#keyboard').hidden && !$('dialog[open]');
  // With shortcuts switched off, the letters still play once the piano itself is focused.
  const listening = () => playable() && (view.shortcuts || document.activeElement === $('#keys'));
  const rows = { group: 'Play the keys', when: playable, inside: $('#keys') };
  const played = addShortcut({ ...rows, label: 'White notes', keys: ['A', '…', ';'] });
  const playedBlack = addShortcut({ ...rows, label: 'Black notes', keys: ['W', '…', 'P'] });
  addEventListener('keydown', (e) => {
    if (!listening() || typing() || e.metaKey || e.ctrlKey || e.altKey) return;
    const n = KEY_CODES.indexOf(e.code);
    // Firefox starts a search on the quote key, next to the last note, and would then swallow the rest of the tune.
    if (n >= 0 || e.code === 'Quote') e.preventDefault();
    if (n < 0 || e.repeat) return;
    press(e.code, n);
    (BLACK.includes(n % 12) ? playedBlack : played)();
  });
  addShortcut({ ...rows, label: 'Octave down', combo: 'Z', run: () => shiftOctave(-1), at: '#down' });
  addShortcut({ ...rows, label: 'Octave up', combo: 'X', run: () => shiftOctave(1), at: '#up' });
  addShortcut({ ...rows, label: 'Hold', combo: 'C', run: () => setHold(!hold), at: '#hold' });
  addEventListener('keyup', (e) => {
    // A Mac never says that a letter was let go while Cmd was down.
    if (e.key === 'Meta') for (const code of KEY_CODES) release(code);
    release(e.code);
  });
  addEventListener('blur', () => hold || releaseAll());

  // Slide across the on-screen keys to play a run.
  const keyAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('.key')?.dataset.n;
  $('#keys').addEventListener('pointerdown', (e) => {
    const n = keyAt(e);
    if (n === undefined) return;
    e.preventDefault();
    if (!view.shortcuts) $('#keys').focus({ preventScroll: true });
    $('#keys').setPointerCapture(e.pointerId);
    let current = n;
    press(e.pointerId, +n);
    const move = (m) => {
      if (m.pointerId !== e.pointerId) return;
      const k = keyAt(m);
      if (k === undefined || k === current) return;
      const old = sources.get(e.pointerId);
      current = k;
      press(e.pointerId, +k);
      if (old !== undefined && old !== sources.get(e.pointerId)) engine.noteOff(old);
      showKeys();
    };
    const up = (m) => {
      if (m.pointerId !== e.pointerId) return;
      release(e.pointerId);
      $('#keys').removeEventListener('pointermove', move);
      $('#keys').removeEventListener('lostpointercapture', up);
    };
    $('#keys').addEventListener('pointermove', move);
    $('#keys').addEventListener('lostpointercapture', up);
  });

  /* ---------- wheels ---------- */

  // Drag up and down. The pitch wheel has a spring, so letting go sends it back to the middle.
  function wheel({ id, name, tip, min, spring, move }) {
    const el = h('div', {
      class: 'wheel', role: 'slider', tabindex: 0, 'data-key': `wheel.${id}`, 'aria-label': name, 'aria-orientation': 'vertical',
      'aria-valuemin': min * 100, 'aria-valuemax': 100, 'data-tip-title': name, 'data-tip': tip,
    }, h('i'));
    let at = 0;
    let flight = 0;
    const set = (v) => {
      at = Math.min(1, Math.max(min, v));
      el.style.setProperty('--at', (at - min) / (1 - min));
      el.setAttribute('aria-valuenow', Math.round(at * 100));
      move(at);
    };
    const release = () => {
      cancelAnimationFrame(flight);
      if (!spring || !at) return;
      const from = at;
      const start = performance.now();
      const back = (t) => {
        const left = reducedMotion.matches ? 0 : Math.max(0, 1 - Math.max(0, t - start) / 110) ** 2;
        set(from * left);
        if (left) flight = requestAnimationFrame(back);
      };
      flight = requestAnimationFrame(back);
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      cancelAnimationFrame(flight);
      el.focus({ preventScroll: true });
      el.setPointerCapture(e.pointerId);
      document.body.classList.add('turning');
      const from = { y: e.clientY, at };
      const travel = (Math.max(40, el.clientHeight - 16) * ui.size) / (1 - min);
      const drag = (m) => set(from.at + (from.y - m.clientY) / travel);
      el.addEventListener('pointermove', drag);
      el.addEventListener('lostpointercapture', () => {
        el.removeEventListener('pointermove', drag);
        document.body.classList.remove('turning');
        release();
      }, { once: true });
    });
    const steps = { ArrowUp: 0.1, ArrowDown: -0.1 };
    el.addEventListener('keydown', (e) => {
      if (!steps[e.key]) return;
      e.preventDefault();
      cancelAnimationFrame(flight);
      set(at + steps[e.key]);
    });
    el.addEventListener('keyup', (e) => steps[e.key] && release());
    let idle = 0;
    onWheel(el, (d) => {
      cancelAnimationFrame(flight);
      set(at + d * 2);
      clearTimeout(idle);
      idle = setTimeout(release, 180);
    });
    return { el: h('div', { class: 'wheel-box' }, el, h('span', {}, id === 'bend' ? 'Pitch' : 'Mod')), set, turn: (v) => { cancelAnimationFrame(flight); set(v); } };
  }
  const wheels = engine.bend && {
    bend: wheel({ id: 'bend', name: 'Pitch wheel', min: -1, spring: true, move: (v) => engine.bend(v), tip: 'Bends the note up or down. A spring returns it to the middle, which is zero, when you let go.' }),
    mod: wheel({ id: 'mod', name: 'Modulation wheel', min: 0, spring: false, move: (v) => engine.mod(v), tip: 'Adds movement or brightness, whatever it is connected to. It stays where you leave it.' }),
  };
  if (wheels) $('#wheels').append(wheels.bend.el, wheels.mod.el);
  function showWheels(on) {
    $('#wheels').hidden = !on;
    for (const w of Object.values(wheels)) w.set(0);
  }

  // Browsers keep a page silent until someone clicks or types on it. A controller does not count.
  function wake() {
    if (engine.ctx.state === 'running') return;
    engine.ctx.resume();
    toast('Click anywhere on the page once to turn the sound on.');
  }
  playFrom({
    on(note, velocity) {
      if (!playable()) return;
      wake();
      pressNote(`midi${note}`, note, velocity);
    },
    off: (note) => release(`midi${note}`),
    releaseAll() {
      if (hold) return;
      releaseAll();
      engine.allNotesOff();
    },
    wheel: (id, v) => wheels?.[id].turn(v),
    direct(bytes) { // the MIDI page can also take a controller's own bytes
      const used = !!engine.fromDevice?.(bytes);
      if (used) {
        wake();
        showKeys();
      }
      return used;
    },
  });

  function holdLatest() {
    setHold(true);
    press('transport', latest);
  }
  return { setHold, holdLatest, showWheels };
}
