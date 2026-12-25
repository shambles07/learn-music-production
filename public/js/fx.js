// The Effects page: sound sources, the effect being studied, its pictures, and the pedalboard.

import { buildShell } from './shell.js';
import { createCourse } from './course.js';
import { createKeyboard } from './keyboard.js';
import { FxEngine, SOURCES } from './fx-engine.js';
import { UNITS } from './fx-units.js';
import { Scopes } from './scopes.js';
import { screens } from './view.js';
import * as views from './fx-views.js';
import { FX_LESSONS, FX_RECIPES, BOARD } from './lessons-fx.js';
import { h, knob, choice, knownParams, waveColour } from './ui.js';

const $ = (sel) => document.querySelector(sel);

const welcome = {
  title: 'Copy it, delay it, feed it back',
  text: 'Echo, chorus, flanger, reverb: most famous effects are a sound added to late copies of itself. Take them apart here, then build a pedalboard.',
  small: 'Use headphones for this one, because some lessons are about left and right. Modulation is a good warm-up, since many effects contain an LFO.',
};
buildShell({
  page: 'fx',
  workspaces: [{ id: 'fx', label: 'Effects workbench' }],
});

const engine = new FxEngine();
const keyboard = createKeyboard(engine);
const scopes = new Scopes(engine, screens());
const defaults = { ...engine.params };

let shown = [];                       // the pictures of this lesson
let board = { order: BOARD, on: [] }; // the pedalboard
let spots;                            // where the speaker and the listener stand in the room

// What lesson tasks can ask about. See lessons-fx.js.
const state = {
  p: (key) => engine.params[key],
  get playing() { return engine.active; },
  strikes: 0,
  hardest: 0, // the strongest knock so far
  before: (a, b) => board.on.includes(a) && board.on.includes(b) && board.order.indexOf(a) < board.order.indexOf(b),
};

/* ---------- controls that stay the same in every lesson ---------- */

const play = h('button', { type: 'button', class: 'play', 'data-key': 'src.play', 'aria-pressed': false, onclick: () => engine.setPlaying(!engine.playing) }, 'Play');
const clap = h('button', { type: 'button', class: 'play clap', 'data-key': 'src.clap', onclick: () => engine.clap() }, 'Clap');
const controls = {}; // key -> { el, show, spec }
const make = (key, spec) => (controls[key] = { ...(spec.options ? choice : knob)(key, spec, engine), spec });

const source = make('src.kind', { label: 'Sound', options: Object.entries(SOURCES).map(([id, s]) => [id, s.label, s.tip]) });
const sourceButtons = Object.fromEntries(Object.keys(SOURCES).map((id, i) => [id, source.el.querySelectorAll('button')[i]]));

const panels = {};
for (const [id, u] of Object.entries(UNITS)) {
  const parts = Object.entries(u.controls).map(([name, spec]) => ({ spec, el: make(`${id}.${name}`, spec).el }));
  const pick = (wanted) => parts.filter((p) => !!p.spec.options === wanted).map((p) => p.el);
  panels[id] = h('div', { class: 'body' },
    pick(true).length ? h('div', { class: 'choices' }, pick(true)) : null,
    h('div', { class: 'knobs' }, pick(false)));
}
const card = (id, ...extra) => h('section', { class: `module fx-${id}`, 'aria-label': UNITS[id].name },
  h('header', { 'data-tip-title': UNITS[id].name, 'data-tip': UNITS[id].tip }, h('h3', {}, UNITS[id].name), ...extra), panels[id]);

/* ---------- a drawing of the signal path ---------- */

function flowChart({ box, time, feedback, lfo, copies = 1, through, fork }) {
  const y = 26, low = 82, wide = 148, x = 216;
  const line = (d, cls = '') => `<path class="${cls}" d="${d}"/>`;
  const label = (tx, ty, text, cls = '') => `<text x="${tx}" y="${ty}" class="${cls}">${text}</text>`;
  const rect = (ry) => `<rect x="${x - wide / 2}" y="${ry - 16}" width="${wide}" height="32" rx="7"/>`;
  const ends = `${label(18, y + 5, 'In')}${label(414, y + 5, 'Out')}`;
  if (fork) {
    const paths = line(`M36 ${low / 2 + 8}H${x - wide / 2}`) + line(`M${x + wide / 2} ${low / 2 + 8}H330V22H376`, 'copy') + line(`M330 ${low / 2 + 8}V76H376`, 'copy');
    return h('div', { class: 'flow-chart', html: `<svg viewBox="0 0 432 98" role="img" aria-label="Signal path: one signal in, separate left and right out">${paths}${rect(low / 2 + 8)}${label(x, low / 2 + 13, box, 'in')}${label(18, low / 2 + 13, 'In')}${label(400, 27, 'Left')}${label(403, 81, 'Right')}</svg>` });
  }
  const art = through
    ? line(`M36 ${y}H${x - wide / 2}M${x + wide / 2} ${y}H390`) + rect(y) + label(x, y + 5, box, 'in') + label(x, 74, 'one path, no copy', 'note')
    : line(`M36 ${y}H390`) + line(`M88 ${y}V${low}H${x - wide / 2}M${x + wide / 2} ${low}H344V${y + 11}`, 'copy')
      + Array.from({ length: copies }, (_, i) => rect(low + (copies - 1 - i) * 5 - (copies - 1) * 2)).join('') + label(x, low + 5 - (copies - 1) * 2, box, 'in')
      + `<circle cx="88" cy="${y}" r="4.5" class="dot"/><circle cx="344" cy="${y}" r="11" class="sum"/>` + label(344, y + 5, '+', 'plus')
      + label(130, y - 8, 'original', 'note')
      + (feedback ? line(`M314 ${low}V${low + 32}H118V${low + 4}`, 'loop') + label(x, low + 28, 'feedback', 'note') : '')
      + (lfo ? line(`M${x} 50V${low - 17}`, 'mod') + label(x + 4, 47, 'LFO', 'note') : '');
  return h('div', { class: 'flow-chart', html: `<svg viewBox="0 0 432 ${through ? 84 : 122}" role="img" aria-label="Signal path: ${through ? `in, ${box}, out` : `the original, plus a copy through ${box}${feedback ? ' with feedback' : ''}${lfo ? ', moved by an LFO' : ''}`}">
    <defs><marker id="tip" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z"/></marker></defs>${art}${ends}</svg>` });
}

/* ---------- the pedalboard ---------- */

function applyBoard() {
  engine.setChain(board.order.filter((id) => board.on.includes(id)));
  for (const id of BOARD) {
    const p = pedals[id];
    const on = board.on.includes(id);
    p.el.classList.toggle('off', !on);
    p.power.setAttribute('aria-pressed', on);
    p.power.textContent = on ? 'On' : 'Off';
    p.earlier.disabled = board.order[0] === id;
    p.later.disabled = board.order.at(-1) === id;
    p.el.style.order = board.order.indexOf(id);
  }
  check();
}
function shift(id, by) {
  const order = [...board.order];
  const i = order.indexOf(id);
  order.splice(i, 1);
  order.splice(i + by, 0, id);
  board = { ...board, order };
  applyBoard();
}
const pedals = {};
function showBoard() {
  for (const id of BOARD) {
    const name = UNITS[id].name;
    const power = h('button', { type: 'button', 'aria-label': `${name} on or off`, onclick: () => {
      board = { ...board, on: board.on.includes(id) ? board.on.filter((x) => x !== id) : [...board.on, id] };
      applyBoard();
    } });
    const earlier = h('button', { type: 'button', 'aria-label': `Move ${name} earlier`, onclick: () => shift(id, -1) }, '←');
    const later = h('button', { type: 'button', 'aria-label': `Move ${name} later`, onclick: () => shift(id, 1) }, '→');
    const el = card(id, h('div', { class: 'pedal-tools', 'data-key': `board.${id}` }, earlier, power, later));
    pedals[id] = { el, power, earlier, later };
  }
  return h('div', { class: 'board' }, BOARD.map((id) => pedals[id].el));
}

/* ---------- lessons ---------- */

const transport = {
  playing: () => engine.active,
  toggle() {
    if (!engine.active) return engine.setPlaying(true);
    keyboard.setHold(false);
    engine.allNotesOff();
    engine.setPlaying(false);
  },
};

const { start, record, check } = createCourse({
  page: 'fx', welcome, engine, state, transport, store: 'first-patch-fx', lessons: FX_LESSONS, recipes: FX_RECIPES,
  open({ fx }, bench) {
    for (const [k, v] of Object.entries({ ...defaults, ...fx.params, 'src.kind': fx.kind, ...knownParams(bench?.params, (key) => controls[key]?.spec) })) engine.set(k, v);
    Object.assign(state, { strikes: 0, hardest: 0 });
    for (const [id, b] of Object.entries(sourceButtons)) b.hidden = !fx.kinds.includes(id);
    clap.hidden = !fx.clap;
    $('#fx').hidden = $('#keyboard').hidden = false;

    const bar = h('div', { class: 'source' }, play, clap, source.el);
    let content;
    if (fx.board) {
      const was = bench?.board;
      const whole = Array.isArray(was?.order) && Array.isArray(was.on) && [...was.order].sort().join() === [...BOARD].sort().join();
      board = whole ? was : { order: BOARD, on: ['drive', 'verb'] };
      content = [bar, showBoard()];
    } else {
      const unit = engine.units[fx.unit];
      engine.setChain([fx.unit]);
      spots = views.roomSpots(bench?.spots);
      const maker = {
        lanes: () => views.lanes(engine, unit, { ...fx, staged: !!UNITS[fx.unit].flow.through }), response: () => views.response(engine, unit), curve: () => views.curve(engine, unit),
        stereo: () => views.stereo(engine), room: () => views.room(engine, unit, spots), plate: () => views.plate(engine), spring: () => views.spring(engine, unit),
      };
      shown = fx.views.map((v) => maker[v]());
      content = [bar, h('div', { class: 'study' }, flowChart(UNITS[fx.unit].flow), card(fx.unit)), h('div', { class: `views v-${fx.views.join('-')}` }, shown.map((v) => v.el))];
    }
    $('#fx').replaceChildren(h('div', { class: 'bench-fx' }, content));
    if (fx.board) applyBoard();
  },
  close() {
    engine.allNotesOff();
    keyboard.setHold(false);
    engine.setPlaying(false);
    for (const v of shown) v.close?.();
    shown = [];
  },
  snapshot: ({ fx }) => ({ params: engine.params, ...(fx.board ? { board } : { spots }) }),
  onRecipe(r) {
    for (const [k, v] of Object.entries({ ...defaults, ...r.params, 'src.kind': r.kind })) engine.set(k, v);
    board = { order: r.order ?? BOARD, on: r.on };
    applyBoard();
    engine.setPlaying(true);
  },
  frame(dt, lesson) {
    for (const v of shown) v.tick(dt);
    // Aliases do not line up with the harmonics, so the crusher needs the plain spectrum.
    scopes.tick(dt, lesson.fx.unit === 'crush' ? null : engine.hz, null, waveColour(engine.held.length ? null : { sine: 'sine', saw: 'sawtooth' }[engine.params['src.kind']]));
  },
});

for (const c of Object.values(controls)) c.show();

let sawEnds = new Set();
engine.addEventListener('change', ({ detail: d }) => {
  const { params } = engine;
  controls[d.key]?.show();
  if (d.type === 'play') {
    play.textContent = d.on ? 'Stop' : 'Play';
    play.setAttribute('aria-pressed', d.on);
  }
  if (d.key === 'src.kind') sawEnds = new Set();
  if (d.key === 'shift.time' && params['src.kind'] === 'saw' && engine.active) {
    if (d.value < 0.003) sawEnds.add('low');
    if (d.value > 0.006) sawEnds.add('high');
    if (sawEnds.size === 2) record('sweptsaw');
  }
  if (d.type === 'note') record('note');
  if (d.type === 'clap') {
    record('clap');
    if (params['room.size'] >= 20) record('clap:big');
    if (params['room.size'] < 5 && params['room.walls'] >= 0.82) record('clap:bathroom');
  }
  if (d.type === 'strike') {
    if (d.strength >= 0.2) state.strikes++;
    state.hardest = Math.max(state.hardest, d.strength);
    if (d.id === 'spring' && engine.active && d.strength > 0.1) record('bothered');
    if (d.id === 'spring' && params['spring.tension'] > 0.8 && d.strength >= 0.2) record('tight');
  }
  if (d.type === 'place') {
    const { from, to } = engine.units.room.plan();
    if (Math.hypot(from.x - to.x, from.y - to.y) < params['room.size'] * 0.14) record('close');
  }
  check(d.type === 'note');
});

start();
