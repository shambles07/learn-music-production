// Lab: a bench with no lesson. Choose modules, patch them however you like, and find it all as you left it.

import { MODULES, jackSpec, controlSpec } from './modules.js';
import { FULL, RECIPES } from './lessons.js';
import { LFO_RECIPES } from './lessons-lfo.js';
import { MODULAR_RECIPES, CLEAN } from './lessons-modular.js';
import { h } from './ui.js';
import { addShortcut, REDO } from './shortcuts.js';

const STORE = 'first-patch-lab';
const EXTRAS = ['everything', 'wheels']; // show every jack and knob, and the wheels
const GROUPS = {
  'Play and time': ['keys', 'clock', 'seq'],
  'Make a signal': ['vco', 'vco2', 'lfo'],
  'Shape it': ['vcf', 'fenv', 'vca', 'env', 'vca2'],
  'Combine and send': ['sum', 'ring', 'mult', 'atv', 'track'],
  Effects: ['drive', 'crush', 'chorus', 'flanger', 'phaser', 'echo', 'verb', 'stereo'],
};
const START = { modules: ['keys', 'vco', 'vcf', 'vca', 'env', 'out'], cables: [['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ['vca.out', 'out.in'], ['keys.pitch', 'vco.voct'], ['keys.gate', 'env.gate'], ['env.out', 'vca.cv']], params: {} };

const find = (list, ...names) => names.map((n) => list.find((r) => r.name === n));
export const LAB_RECIPES = [
  { name: 'Simple voice', why: 'Oscillator, filter, amplifier and one envelope. A good place to begin adding things.', cables: START.cables, params: CLEAN },
  ...find(RECIPES, 'Pluck', 'Slow pad').map((r) => ({ ...r, cables: FULL })),
  ...find(LFO_RECIPES, 'Wobble bass', 'Tremolo piano'),
  ...find(MODULAR_RECIPES, 'Bassline', 'Clockwork bells', 'Growl'),
  {
    name: 'Space echo', why: 'It plays itself. The sequencer runs a short pluck through drive, delay and reverb. Try the effects in another order.',
    cables: [['clock.x2', 'seq.clock'], ['seq.pitch', 'vco.voct'], ['seq.gate', 'env.gate'], ['env.out', 'vca.cv'], ['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ['vca.out', 'drive.in'], ['drive.out', 'echo.in'], ['echo.out', 'verb.in'], ['verb.out', 'out.in']],
    params: { ...CLEAN, 'vcf.cutoff': 900, 'vcf.res': 0.3, 'clock.tempo': 96, 'env.a': 0.003, 'env.d': 0.16, 'env.s': 0, 'env.r': 0.1, 'echo.time': 0.47, 'echo.fb': 0.5, 'echo.mix': 0.5, 'verb.mix': 0.35 },
  },
];

const defaults = () => Object.fromEntries(Object.entries(MODULES).flatMap(([id, m]) => Object.entries(m.controls).map(([n, c]) => [`${id}.${n}`, c.value])));
const inOrder = (ids) => Object.keys(MODULES).filter((id) => id === 'out' || ids.includes(id)); // the speaker always stays

// Saved data may be from an older version, or edited by hand. Keep only what still makes sense.
function load() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* unreadable or blocked: start fresh */ }
  if (!Array.isArray(saved?.modules)) return START;
  const modules = inOrder(saved.modules);
  const real = (key, dir) => typeof key === 'string' && modules.includes(key.split('.')[0]) && jackSpec(key)?.dir === dir;
  const valid = ([key, v]) => {
    const spec = MODULES[key.split('.')[0]] && controlSpec(key);
    return spec && (spec.options ? spec.options.some(([o]) => o === v) : Number.isFinite(v) && v >= spec.min && v <= spec.max);
  };
  return {
    modules,
    cables: Array.isArray(saved.cables) ? saved.cables.filter((c) => Array.isArray(c) && real(c[0], 'out') && real(c[1], 'in')) : [],
    params: Object.fromEntries(Object.entries(saved.params ?? {}).filter(valid)),
  };
}
const first = load();

export const LAB_LESSONS = [{
  id: 'lab', part: 'Lab', title: 'Your own rack', recipes: true, recipesTitle: 'Starting points', tasks: [],
  rack: { modules: [...first.modules, ...EXTRAS], cables: first.cables, params: { ...defaults(), ...first.params } },
  body: `
    <p>No tasks here. Put any module on the bench and patch it however you like. Your rack is saved in this browser.</p>
    <div id="picker"></div>`,
}];

export function createLab({ engine, rack, showKeyboard }) {
  let { modules } = first;
  const buttons = {};
  const now = () => ({ modules, cables: [...engine.cables].map(([to, from]) => [from, to]), params: { ...engine.params } });

  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(store, 300);
  };
  function store() {
    clearTimeout(timer);
    timer = 0;
    try { localStorage.setItem(STORE, JSON.stringify(now())); } catch { /* private browsing: not kept */ }
  }
  addEventListener('pagehide', () => timer && store());

  /* ---------- undo ---------- */

  const past = [];
  const future = [];
  let latest; // the bench after the last change
  const touched = new Set(); // what is changing right now
  let turning = { what: null, at: 0 }; // the knob turned last, and when

  // Everything that happens in one go is one step: taking a module away also takes its cables. So is one turn of a knob.
  function changed(what) {
    if (!touched.size) queueMicrotask(commit);
    touched.add(what);
  }
  function commit() {
    if (!touched.size) return; // it was an undo
    const what = [...touched].join();
    touched.clear();
    const same = what === turning.what && performance.now() - turning.at < 1000;
    turning = { what: what in engine.params ? what : null, at: performance.now() };
    if (!same) past.push(latest);
    if (past.length > 100) past.shift();
    future.length = 0;
    settle();
  }
  function settle() {
    latest = now();
    undo.disabled = !past.length;
    redo.disabled = !future.length;
    save();
  }
  function step(from, to) {
    to.push(latest);
    load(from.pop());
    touched.clear();
    turning.what = null;
    settle();
  }
  const undo = h('button', { type: 'button', onclick: () => step(past, future) }, 'Undo');
  const redo = h('button', { type: 'button', onclick: () => step(future, past) }, 'Redo');

  /* ---------- the bench ---------- */

  function show(ids) {
    modules = inOrder(ids);
    for (const [to, from] of [...engine.cables]) if ([to, from].some((key) => !modules.includes(key.split('.')[0]))) engine.disconnect(to);
    rack.show([...modules, ...EXTRAS], [], 'lab');
    showKeyboard(modules.includes('keys'));
    for (const [id, b] of Object.entries(buttons)) b.setAttribute('aria-pressed', modules.includes(id));
    changed('modules');
  }
  // Only what differs, so that undoing a knob does not interrupt the sound.
  function load({ modules: ids, cables, params }) {
    const want = new Map(cables.map(([from, to]) => [to, from]));
    for (const [to, from] of [...engine.cables]) if (want.get(to) !== from) engine.disconnect(to);
    for (const [k, v] of Object.entries({ ...defaults(), ...params })) engine.set(k, v);
    if (inOrder(ids).join() !== modules.join()) show(ids);
    for (const [to, from] of want) engine.connect(from, to);
  }
  const toggle = (id) => show(modules.includes(id) ? modules.filter((m) => m !== id) : [...modules, id]);
  rack.onRemove = toggle;

  document.querySelector('#picker').append(
    ...Object.entries(GROUPS).map(([name, ids]) => h('section', {}, h('h4', {}, name), h('div', { class: 'chips' }, ids.map((id) => (buttons[id] = h('button', {
      type: 'button', style: `--c: var(--m-${MODULES[id].kind})`, 'data-tip-title': MODULES[id].name, 'data-tip': MODULES[id].tip, 'aria-pressed': false, onclick: () => toggle(id),
    }, MODULES[id].name)))))),
    h('div', { class: 'bench-tools' }, undo, redo,
      h('button', { type: 'button', onclick: () => engine.setPatch([]) }, 'Unplug all'),
      h('button', { type: 'button', onclick: () => show([]) }, 'Empty the bench')));
  addShortcut({ group: 'Lab', label: 'Undo', combo: 'Mod+Z', run: () => undo.click(), when: () => past.length > 0, listed: () => true, repeat: true, at: undo });
  addShortcut({ group: 'Lab', label: 'Redo', combo: REDO, run: () => redo.click(), when: () => future.length > 0, listed: () => true, repeat: true, at: redo });

  show(modules);
  touched.clear();
  settle();
  engine.addEventListener('change', ({ detail: d }) => {
    if (d.type === 'param') changed(d.key);
    if (d.type === 'cable' || d.type === 'uncable') changed('cables');
  });

  return {
    // A recipe names its cables. The modules follow from those.
    start: ({ cables, params }) => load({ modules: cables.flat().map((key) => key.split('.')[0]), cables, params }),
  };
}
