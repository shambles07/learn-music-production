// The patching pages: Synthesis, Modulation and Modular teach the same synth with different lessons, and Lab has none.

import { buildShell } from './shell.js';
import { createCourse } from './course.js';
import { createKeyboard } from './keyboard.js';
import { Engine } from './engine.js';
import { Rack } from './rack.js';
import { Lab } from './lab.js';
import { Scopes } from './scopes.js';
import { screens } from './view.js';
import { LESSONS, RECIPES, FULL } from './lessons.js';
import { LFO_LESSONS, LFO_RECIPES, CLEAN } from './lessons-lfo.js';
import { MODULAR_LESSONS, MODULAR_RECIPES } from './lessons-modular.js';
import { LAB_LESSONS, LAB_RECIPES, createLab } from './lab-mode.js';
import { toast, waveColour } from './ui.js';

const $ = (sel) => document.querySelector(sel);

const { page } = document.body.dataset;
const course = {
  synth: {
    store: 'first-patch', lessons: LESSONS, recipes: RECIPES,
    welcome: {
      title: 'Build a synthesizer, one cable at a time',
      text: 'Start with the simplest sound there is. By the end you will have patched together a working synth, and you will know what every knob does.',
      small: 'Turn your sound on. Headphones are best, because small speakers lose the low notes.',
    },
  },
  lfo: {
    store: 'first-patch-lfo', lessons: LFO_LESSONS, recipes: LFO_RECIPES,
    welcome: {
      title: 'Make the knobs turn themselves',
      text: 'Vibrato, tremolo, wobble bass and computer bleeps are all one idea: a slow wave that moves a knob for you. That slow wave is an LFO.',
      small: 'It helps to have finished Synthesis first. Turn your sound on, and use headphones if you can.',
    },
  },
  modular: {
    store: 'first-patch-modular', lessons: MODULAR_LESSONS, recipes: MODULAR_RECIPES,
    welcome: {
      title: 'Any output, any input',
      text: 'Modular synths have no fixed route for the sound. Learn to read inputs and outputs, tell signals apart, keep time with a clock, and multiply one signal by another.',
      small: 'It helps to have finished Synthesis and Modulation first. Turn your sound on, and use headphones if you can.',
    },
  },
  lab: { store: 'first-patch-lab-progress', lessons: LAB_LESSONS, recipes: LAB_RECIPES },
}[page];

buildShell({
  page,
  workspaces: [{ id: 'lab', label: 'Harmonics lab' }, { id: 'rack', label: 'Synthesizer' }],
});

const engine = new Engine();
const keyboard = createKeyboard(engine);

// What lesson tasks can ask about. See lessons.js.
const state = {
  has: (from, to) => engine.hasCable(from, to),
  p: (key) => engine.params[key],
  notes: 0, // key presses in this lesson
  octave: () => [...pitched].some((n) => pitched.has(n + 12)),
  get playing() { return engine.sounding; },
  mod: () => engine.modded,
  kinds: () => [...new Set([...engine.cables].map(([to, from]) => engine.cableSignal(from, to)))], // cable colours in use
  fromHas: (from) => [...engine.cables.values()].includes(from),
};
let pitched = new Set(); // notes played while the keyboard was controlling the pitch
let lowSweep = false;

const transport = {
  playing: () => (engine.workspace === 'lab' ? lab.playing : engine.sounding),
  toggle() {
    if (engine.workspace === 'lab') return lab.play(!lab.playing);
    if (transport.playing()) {
      keyboard.setHold(false);
      engine.allNotesOff();
      return engine.setRunning(false);
    }
    engine.setRunning(true);
    if (engine.droning) return;
    if ($('#keyboard').hidden) toast('Nothing reaches the speaker yet. Plug in a cable first.');
    else keyboard.holdLatest();
  },
};

const { start, record, check } = createCourse({
  page, welcome: course.welcome, engine, state, transport, store: course.store, lessons: course.lessons, recipes: course.recipes,
  open(lesson) {
    pitched = new Set();
    state.notes = 0;
    $('#lab').hidden = !lesson.lab;
    $('#rack').hidden = !lesson.rack;
    $('#keyboard').hidden = !lesson.rack?.modules.includes('keys');
    keyboard.showWheels(!!lesson.rack?.modules.includes('wheels'));
    engine.useWorkspace(lesson.lab ? 'lab' : 'rack');
    if (lesson.lab) return lab.open(lesson.lab);
    for (const [k, v] of Object.entries({ ...CLEAN, ...lesson.rack.params })) engine.set(k, v); // nothing is left over from the lesson before
    engine.setPatch(lesson.rack.cables);
    rack.show(lesson.rack.modules, lesson.rack.hide);
  },
  close(lesson) {
    engine.allNotesOff();
    keyboard.setHold(false);
    rack.disarm();
    if (lesson.lab && lab.config) lab.close();
  },
  onRecipe(r) {
    if (free) return free.start(r);
    engine.setPatch(r.cables ?? FULL);
    for (const [k, v] of Object.entries(r.params)) engine.set(k, v);
  },
  onTask: (task) => rack.setGhost(...(task?.cable ?? [])),
  frame(dt, lesson) {
    const filter = lesson.rack && engine.filterInUse() ? { plan: engine.filterPlan(), fc: engine.cutoffHz(), peak: engine.cutoffPeak() } : null;
    // Two oscillators at once rarely share one harmonic series, so then the plain spectrum is drawn.
    const two = !lesson.lab && ((state.fromHas('vco2.out') && engine.params['vco2.tune'] > 20) || state.fromHas('crush.out'));
    scopes.tick(dt, lesson.lab ? lab.f0 : two ? null : engine.oscHz(), filter, waveColour(lesson.lab ? lab.colour : engine.params['vco.wave']));
    if (lesson.lab) {
      lab.tick();
      check();
    } else rack.tick(dt, scopes.level);
  },
});

const lab = (state.lab = new Lab($('#lab'), engine, record));
if (course.lessons.some((l) => l.lab?.quiz)) lab.ear.addShortcuts();
const rack = new Rack($('#rack'), engine, (tag) => {
  record(tag);
  check();
});
const scopes = new Scopes(engine, screens());

// Runs after the course's own listener, which records knob and button changes.
engine.addEventListener('change', ({ detail: d }) => {
  if (d.key === 'vcf.cutoff' && engine.sounding && engine.params['vcf.res'] > 0.4) {
    if (d.value < 300) lowSweep = true;
    if (d.value > 3000 && lowSweep) record('swept');
  }
  if (d.key === 'vco.width' && d.value < 0.15) record('thin');
  if (d.type === 'cable') {
    record('repatched');
    record(`patched:${d.from}`);
  }
  if (d.type === 'step' && !engine.cables.get('seq.clock')?.startsWith('clock.')) record('stepped:other');
  if (d.type === 'bend') {
    if (d.value > 0.9 && engine.gateOpen) record('bent');
    if (!d.value && state.seen('bent')) record('sprung');
  }
  if (d.type === 'note') {
    state.notes++;
    if (engine.hasCable('keys.pitch', 'vco.voct')) {
      pitched.add(d.note);
      record(`pitched:${d.note}`);
    }
    if (engine.hasCable('keys.gate', 'vca.cv')) record(`gated:${d.note}`);
  }
  if (engine.sounding) {
    record(`mode:${engine.params['vcf.mode']}`);
    record(`slope:${engine.params['vcf.slope']}`);
    record(`heard:${engine.params['lfo.shape']}`);
  }
  check(d.type === 'note');
});

start();
const free = page === 'lab' && createLab({ engine, rack, showKeyboard: (on) => { $('#keyboard').hidden = !on; } });
