// Lab: a bench with no lesson. Choose modules, as many as you like, patch them, and save what you make.

import { MODULES, MOST, controlSpec, knownCables, idOf, isId, typeOf } from './modules.js';
import { FULL, RECIPES } from './lessons.js';
import { LFO_RECIPES } from './lessons-lfo.js';
import { MODULAR_RECIPES, CLEAN } from './lessons-modular.js';
import { createPatches } from './patches.js';
import { h, knownParams, toast } from './ui.js';
import { icon, MODULE_ICONS, UNDO, REDO as REDO_ICON, UNPLUG, BIN } from './icons.js';
import { addShortcut, REDO } from './shortcuts.js';
import { view, knownRack } from './view.js';

const STORE = 'first-patch-lab';
const EXTRAS = ['everything', 'wheels']; // show every jack and knob, and the wheels
// The list to choose modules from, with what each is good for in a few words.
const SHELVES = {
  'Play and time': {
    keys: 'Your keys as voltages: which note, and when.', clock: 'Steady pulses, like a metronome, at five speeds.', seq: 'Eight notes that play themselves.',
  },
  'Sound sources': {
    vco: 'Sine, triangle, saw or pulse. The raw material.', vco2: 'Fewer jacks, but it goes from very slow to very high.',
  },
  Modulation: {
    lfo: 'A slow wave that turns any knob for you.', env: 'Shapes the volume of each note.', fenv: 'The same module, set up to move a filter.',
  },
  'Filter and volume': {
    vcf: 'Takes harmonics away.', vca: 'A volume knob turned by a voltage.',
  },
  'Mix and route': {
    sum: 'Adds three sounds together.', ring: 'Multiplies two signals. With sounds: ring modulation.', mult: 'Copies one signal to three places.',
    atv: 'Makes a signal smaller or larger, flips it or shifts it.', track: 'A voltage that depends on the key you play.', out: 'Another way out to your speakers.',
  },
  Effects: {
    drive: 'Distortion, from warm to harsh.', crush: 'Fewer bits and a lower sample rate.', chorus: 'A second voice, slightly out of tune.', flanger: 'A sweeping, hollow whoosh.',
    phaser: 'Soft notches that drift through the sound.', echo: 'Repeats that fade away.', verb: 'A room around the sound.', stereo: 'Places or widens the sound between left and right.',
  },
  'Labels and notes': {
    label: 'A heading for part of your patch.', note: 'Room to write about the patch.',
  },
};
const START = { modules: ['keys', 'vco', 'vcf', 'vca', 'env', 'out'], cables: [['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ['vca.out', 'out.in'], ['keys.pitch', 'vco.voct'], ['keys.gate', 'env.gate'], ['env.out', 'vca.cv']], params: {} };

const find = (list, ...names) => names.map((n) => list.find((r) => r.name === n));
export const LAB_RECIPES = [
  { name: 'Simple voice', why: 'Oscillator, filter, amplifier and one envelope. A good place to begin adding things.', cables: START.cables, params: CLEAN },
  ...find(RECIPES, 'Pluck', 'Slow pad').map((r) => ({ ...r, cables: FULL })),
  ...find(LFO_RECIPES, 'Wobble bass', 'Tremolo piano'),
  ...find(MODULAR_RECIPES, 'Bassline', 'Clockwork bells'),
  ...find(MODULAR_RECIPES, 'Growl').map((r) => ({ ...r, why: 'Audio-rate modulation. The simple oscillator bends the first one 73 times a second, and new frequencies appear.' })),
  {
    name: 'Clocked wobble', why: 'A clock keeps the LFO in step with the notes. A second LFO, one turn every four beats, changes how many wobbles fit in a note. Look for the cable that goes into a knob.',
    cables: [['clock.x1', 'seq.clock'], ['seq.pitch', 'vco.voct'], ['seq.gate', 'env.gate'], ['env.out', 'vca.cv'], ['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ['vca.out', 'out.in'], ['clock.x1', 'lfo.clock'], ['lfo.out', 'vcf.lfo'], ['clock.a', 'lfo:2.clock'], ['lfo:2.out', 'atv.in1'], ['atv.out1', 'lfo.ratio']],
    params: { ...CLEAN, 'vco.wave': 'sawtooth', 'vco.tune': 65.406, 'vcf.cutoff': 380, 'vcf.res': 0.45, 'vcf.lfoamt': 2.2, 'clock.tempo': 132, 'clock.ra': -3, 'lfo.ratio': 2, 'lfo.phase': 270, 'lfo:2.shape': 'triangle', 'atv.amt1': 2, 'env.a': 0.005, 'env.d': 0.3, 'env.s': 0.9, 'env.r': 0.12, ...Object.fromEntries([0, 0, 3, 0, 7, 5, 3, -2].map((v, i) => [`seq.s${i + 1}`, v])) },
  },
  {
    name: 'Space echo', why: 'It plays itself. The sequencer runs a short pluck through drive, delay and reverb. Try the effects in another order.',
    cables: [['clock.x2', 'seq.clock'], ['seq.pitch', 'vco.voct'], ['seq.gate', 'env.gate'], ['env.out', 'vca.cv'], ['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ['vca.out', 'drive.in'], ['drive.out', 'echo.in'], ['echo.out', 'verb.in'], ['verb.out', 'out.in']],
    params: { ...CLEAN, 'vcf.cutoff': 900, 'vcf.res': 0.3, 'clock.tempo': 96, 'env.a': 0.003, 'env.d': 0.16, 'env.s': 0, 'env.r': 0.1, 'echo.time': 0.47, 'echo.fb': 0.5, 'echo.mix': 0.5, 'verb.mix': 0.35 },
  },
];

const inOrder = (ids) => [...new Set(['out', ...ids])]; // the first speaker always stays
const defaults = (ids) => Object.fromEntries(ids.flatMap((id) => Object.entries(MODULES[typeOf(id)].controls).map(([n, c]) => [`${id}.${n}`, c.value])));

// Saved data may be from an older version, or edited by hand. Keep only what still makes sense.
function known(saved) {
  if (!Array.isArray(saved?.modules)) return null;
  const modules = inOrder(saved.modules.filter(isId));
  const params = Object.entries(knownParams(saved.params, controlSpec)).filter(([key]) => modules.includes(idOf(key)));
  return { modules, cables: knownCables(saved.cables, modules), params: Object.fromEntries(params), ...knownRack(saved) };
}
const first = (() => {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORE)); } catch { /* unreadable or blocked: start fresh */ }
  // Older versions kept the places of the modules with those of the lessons.
  if (saved && !saved.places) saved = { ...saved, sides: view.rack.sides, places: { lab: view.rack.places.lab } };
  return { ...(known(saved) ?? { ...START, ...knownRack() }), patch: saved?.patch ?? null };
})();

export const LAB_LESSONS = [{
  id: 'lab', part: 'Lab', title: 'Your own rack', recipes: true, recipesTitle: 'Starting points', tasks: [],
  rack: { modules: [...first.modules, ...EXTRAS], cables: first.cables, params: { ...defaults(first.modules), ...first.params } },
  body: `
    <p>No tasks here. Add any module, as often as you like, and patch it however you want. The bench is kept in this browser as you go.</p>
    <p>A signal can turn any knob for you. Drop a cable on the knob, or in the small socket beside it.</p>
    <div id="picker"></div>`,
}];

export function createLab({ engine, rack, showKeyboard }) {
  let { modules, patch } = first; // patch: the saved patch this bench began as, if any
  const memory = ({ sides, names, notes, places }) => structuredClone({ sides, names, notes, places });
  rack.memory = memory(first);
  rack.remember = (what) => changed(what);
  const bench = () => ({
    modules, cables: [...engine.cables].map(([to, from]) => [from, to]).sort(),
    params: Object.fromEntries(Object.entries(engine.params).filter(([key]) => modules.includes(idOf(key)))),
    ...memory(rack.memory),
  });
  const now = () => ({ ...bench(), patch });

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
  let going = { what: null, at: 0 }; // the knob turned last, or the text written on, and when

  // Everything that happens in one go is one step: taking a module away also takes its cables. So is one turn of a knob.
  function changed(what) {
    if (!touched.size) queueMicrotask(commit);
    touched.add(what);
  }
  function commit() {
    if (!touched.size) return; // it was an undo
    const what = [...touched].join();
    touched.clear();
    const same = what === going.what && performance.now() - going.at < 1000;
    going = { what: what in engine.params || what.endsWith('.text') ? what : null, at: performance.now() };
    if (!same) past.push(latest);
    if (past.length > 100) past.shift();
    future.length = 0;
    settle();
  }
  function settle() {
    latest = now();
    undo.disabled = !past.length;
    redo.disabled = !future.length;
    patches.update(patch);
    save();
  }
  function step(from, to) {
    to.push(latest);
    load(from.pop());
    touched.clear();
    going.what = null;
    settle();
  }
  const button = (label, d, onclick) => h('button', { type: 'button', html: icon(d), onclick }, label);
  const undo = button('Undo', UNDO, () => step(past, future));
  const redo = button('Redo', REDO_ICON, () => step(future, past));

  /* ---------- the bench ---------- */

  function show(ids) {
    modules = inOrder(ids);
    for (const [to, from] of [...engine.cables]) if ([to, from].some((key) => !modules.includes(idOf(key)))) engine.disconnect(to);
    rack.show([...modules, ...EXTRAS], [], 'lab');
    showKeyboard(modules.some((id) => typeOf(id) === 'keys'));
    for (const [type, item] of Object.entries(items)) item.count(modules.filter((id) => kindOf(id) === type).length);
    changed('modules');
  }
  // Only what differs, so that undoing a knob does not interrupt the sound.
  function load(to) {
    const want = new Map(to.cables.map(([from, input]) => [input, from]));
    for (const [input, from] of [...engine.cables]) if (want.get(input) !== from) engine.disconnect(input);
    const ids = inOrder(to.modules);
    for (const id of ids) if (!engine.units[id]) engine.add(id);
    for (const [key, v] of Object.entries({ ...defaults(ids), ...to.params })) engine.set(key, v);
    rack.memory = memory({ ...knownRack(), ...to });
    patch = to.patch ?? null;
    show(ids);
    for (const [input, from] of want) engine.connect(from, input);
  }
  const kindOf = (id) => (id === 'vca2' ? 'vca' : typeOf(id)); // the lessons have a second amplifier with a name of its own
  function add(type) {
    const id = [type, type === 'vca' ? 'vca2' : `${type}:2`, ...Array.from({ length: MOST - 2 }, (_, i) => `${type}:${i + 3}`)].find((n) => !modules.includes(n));
    if (!id) return toast(`${MOST} of one kind is the most this bench can hold.`, 'warn');
    forget(id);
    engine.add(id);
    show([...modules, id]);
    rack.point(id);
  }
  function remove(id) {
    forget(id);
    show(modules.filter((m) => m !== id));
  }
  function forget(id) {
    const { sides, names, notes, places } = rack.memory;
    for (const part of [sides, names, notes, places.lab?.at ?? {}]) delete part[id];
  }
  rack.onRemove = remove;
  rack.onEmpty = () => find.select(); // a double click where nothing stands

  /* ---------- choosing modules ---------- */

  const items = {}; // type -> its line in the list
  function line(type, about) {
    const { name, inLab = name, tag, kind, tip } = MODULES[type];
    const badge = h('em');
    const el = h('button', { type: 'button', class: 'pick', 'data-type': type, style: `--c: var(--m-${kind})`, 'data-tip-title': inLab, 'data-tip': tip, onclick: () => add(type) },
      h('i', { 'aria-hidden': 'true', html: icon(MODULE_ICONS[type]) }), h('span', {}, h('b', {}, inLab), h('small', {}, about)), badge);
    const words = `${inLab} ${tag} ${about} ${tip}`.toLowerCase();
    items[type] = {
      el,
      matches: (query) => query.split(/\s+/).every((word) => words.includes(word)),
      count(n) {
        badge.textContent = n ? `×${n}` : '';
        el.setAttribute('aria-label', `Add ${inLab}. ${about}${n ? ` ${n} on the bench.` : ''}`);
      },
    };
    return el;
  }
  // One shelf is open at a time. While searching, every shelf that has something is.
  const shelves = Object.entries(SHELVES).map(([name, list], i) => ({
    types: Object.keys(list),
    el: h('details', { class: 'fold', name: 'shelf', open: i === 1 }, h('summary', {}, name, h('span', { class: 'count' }, Object.keys(list).length)),
      h('div', { class: 'shelf' }, Object.entries(list).map(([type, about]) => line(type, about)))),
  }));
  const none = h('p', { class: 'small', hidden: true }, 'No module like that.');
  const find = h('input', { type: 'search', placeholder: 'Find a module', 'aria-label': 'Find a module', autocomplete: 'off', spellcheck: 'false' });
  let was = shelves[1]; // the shelf to open again after a search
  let searching = false;
  function search() {
    const query = find.value.trim().toLowerCase();
    if (query && !searching) was = shelves.find((s) => s.el.open);
    searching = !!query;
    const hits = new Set(Object.keys(items).filter((type) => items[type].matches(query)));
    for (const s of shelves) {
      if (query) s.el.removeAttribute('name');
      s.el.open = query ? true : s === was;
      s.el.hidden = !s.types.some((type) => hits.has(type));
      if (!query) s.el.setAttribute('name', 'shelf');
    }
    for (const [type, item] of Object.entries(items)) item.el.hidden = !hits.has(type);
    none.hidden = !!hits.size;
  }
  find.addEventListener('input', search);
  find.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const hit = find.value.trim() && Object.keys(items).find((type) => !items[type].el.hidden);
      if (hit) add(hit);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (!find.value) return find.blur();
      find.value = '';
      search();
    }
  });

  /* ---------- saved patches ---------- */

  const patches = createPatches({
    bench,
    open(p) {
      const saved = known(p.bench);
      if (!saved) return toast('That patch cannot be read.', 'warn');
      load({ ...saved, patch: p.id });
      toast(`Opened “${p.name}”. Undo brings back what was here.`);
    },
    onSaved(id) {
      patch = id ?? null;
      settle();
    },
  });

  document.querySelector('#picker').append(
    patches.el,
    h('div', { class: 'bench-tools' }, undo, redo,
      button('Unplug all', UNPLUG, () => engine.setPatch([])),
      button('Empty the bench', BIN, () => load({ modules: [], cables: [] }))),
    h('section', { id: 'shelves' }, h('h3', {}, 'Add a module'), find, shelves.map((s) => s.el), none));
  const list = { group: 'Lab', repeat: true, listed: () => true };
  addShortcut({ ...list, label: 'Undo', combo: 'Mod+Z', run: () => undo.click(), when: () => past.length > 0, at: undo });
  addShortcut({ ...list, label: 'Redo', combo: REDO, run: () => redo.click(), when: () => future.length > 0, at: redo });
  addShortcut({ group: 'Lab', label: 'Save the patch', combo: 'Mod+S', run: () => patches.save(), always: true });
  addShortcut({ group: 'Lab', label: 'Find a module', combo: 'Shift+A', run: () => find.select(), at: find });

  show(modules);
  touched.clear();
  settle();
  engine.addEventListener('change', ({ detail: d }) => {
    if (d.type === 'param') changed(d.key);
    if (d.type === 'cable' || d.type === 'uncable') changed('cables');
  });

  return {
    // A recipe names its cables. The modules follow from those.
    start: ({ cables, params }) => load({ modules: cables.flat().map(idOf), cables, params }),
  };
}
