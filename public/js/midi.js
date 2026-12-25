// The MIDI page: a monitor that shows every byte, and one panel of controls per lesson.

import { buildShell } from './shell.js';
import { createCourse } from './course.js';
import { createKeyboard } from './keyboard.js';
import { Scopes } from './scopes.js';
import { screens } from './view.js';
import { MidiSynth, SOUND_NAMES } from './midi-synth.js';
import * as midi from './midi-codec.js';
import { MIDI_LESSONS } from './lessons-midi.js';
import { midiStatus } from './settings.js';
import { midiIn } from './midi-in.js';
import { h, knob, choice, knownParams, fitCanvas, css, waveColour, reducedMotion } from './ui.js';

const $ = (sel) => document.querySelector(sel);

const welcome = {
  title: 'The language every synth speaks',
  text: 'One cable, a few bytes, sixteen instruments. See exactly what a keyboard says when you play it, and why gear from 1983 still understands your laptop.',
  small: 'You can start here without the other courses. Turn your sound on.',
};
buildShell({
  page: 'midi',
  workspaces: [{ id: 'midi', label: 'MIDI workbench' }],
});

/* ---------- controls ---------- */

const whole = (v) => `${Math.round(v)}`;
const seven = (label, value, tip) => ({ label, min: 0, max: 127, value, fmt: whole, tip });
const CONTROLS = {
  'midi.velocity': { ...seven('Velocity', 100, 'How fast the key goes down, from 1 to 127. Synths usually turn it into loudness and brightness.'), min: 1 },
  'midi.channel': { label: 'Send on channel', value: 1, options: Array.from({ length: 16 }, (_, i) => [i + 1, `${i + 1}`, `Every message you play goes out on channel ${i + 1}.`]) },
  'knob.a': seven('A · CC 74', 64, 'Sends Control Change number 74.'),
  'knob.b': seven('B · CC 20', 64, 'Sends Control Change number 20, which has no agreed job.'),
  'knob.c': seven('C · CC 21', 64, 'Sends Control Change number 21, which has no agreed job.'),
  'bend.bits': { label: 'Resolution', value: '14', options: [['7', '7 bits', 'One byte: 64 steps down and 63 up.'], ['14', '14 bits', 'Two bytes: 8192 steps down and 8191 up. This is what MIDI really does.']] },
  'bend.range': { label: 'Range', value: 2, options: [[2, '±2', 'Two semitones each way. The usual setting.'], [12, '±12', 'One octave each way.'], [24, '±24', 'Two octaves each way.']] },
  'clock.tempo': { label: 'Tempo', min: 50, max: 200, value: 110, fmt: (v) => `${Math.round(v)} BPM`, tip: 'A faster tempo sends the clock messages closer together.' },
  'nrpn.number': { label: 'Parameter', value: '1', options: [['1', '1 Cutoff', 'On this synth, parameter 1 is the filter cutoff.'], ['2', '2 Vibrato speed', 'On this synth, parameter 2 is the speed of the vibrato.'], ['3', '3 Release', 'On this synth, parameter 3 is the release time.']] },
  'nrpn.value': { label: 'Value', min: 0, max: 16383, value: 8192, fmt: whole, tip: 'A 14-bit value, 0 to 16383. Every move sends four Control Changes.' },
  'family.pressure': seven('Pressure', 0, 'Sends Channel Pressure, as if you were leaning on the keys.'),
  'wire.channels': { label: 'Ten-note chord on', value: 1, options: [[1, '1 channel', '10 notes.'], [4, '4 channels', '40 notes.'], [16, '16 channels', '160 notes.']] },
  'wire.running': { label: 'Running status', value: 'off', options: [['off', 'Off', 'Every message has its own status byte.'], ['on', 'On', 'A status byte that repeats the last one is left out.']] },
  'wire.speed': { label: 'Cable', value: 'din', options: [['din', '5-pin MIDI', '31,250 bits per second, the same since 1983.'], ['usb', 'USB', 'Hundreds of times faster.']] },
};
const DEFAULTS = Object.fromEntries(Object.entries(CONTROLS).map(([k, c]) => [k, c.value]));
const KNOB_CC = { 'knob.a': 74, 'knob.b': 20, 'knob.c': 21 };

const engine = new MidiSynth(DEFAULTS);
const keyboard = createKeyboard(engine);
const scopes = new Scopes(engine, screens());
const controls = Object.fromEntries(Object.entries(CONTROLS).map(([key, spec]) => [key, (spec.options ? choice : knob)(key, spec, engine)]));
const use = (...keys) => keys.map((k) => controls[k].el);
const button = (key, label, onclick, cls = 'push') => h('button', { type: 'button', class: cls, 'data-key': key, onclick }, label);
const card = (title, ...parts) => h('section', { class: 'module midi-card', style: '--c: var(--m-timing)' }, h('header', {}, h('h3', {}, title)), h('div', { class: 'body' }, parts));

/* ---------- the monitor ---------- */

const bytesEl = h('div', { class: 'bytes', 'data-key': 'midi.bytes' });
const nameEl = h('p', { class: 'msg-name', 'aria-live': 'off' });
const logEl = h('ol', { class: 'log', 'data-key': 'midi.log', 'aria-label': 'Messages, newest first' });
const LOG_ROWS = 9;
let log = [];
let fresh = false;

function remember(bytes, info) {
  const top = log[0];
  // A stream of the same kind of message, such as a moving wheel, takes one line and a count.
  const id = `${info.type}${info.channel ?? ''}${info.type === 'cc' ? bytes[1] : ''}`;
  if (top?.id === id && ['bend', 'clock', 'cc', 'pressure'].includes(info.type)) Object.assign(top, { bytes, info, count: top.count + 1 });
  else log = [{ id, bytes, info, count: 1 }, ...log].slice(0, LOG_ROWS);
  fresh = true;
}
function showLog() {
  fresh = false;
  logEl.replaceChildren(...log.map(({ bytes, info, count }) => h('li', {},
    h('code', {}, bytes.map((b, i) => h('b', { class: i && b < 128 ? 'byte-data' : 'byte-status' }, midi.hex(b)))),
    h('span', {}, `${info.type === 'cc' ? 'CC' : info.name}${info.type === 'clock' ? '' : ` · ${info.text}`}`),
    h('small', {}, `${count > 1 ? `×${count} ` : ''}${info.channel ? `ch ${info.channel}` : 'all'}`))));
  if (!log.length) return logEl.append(h('li', { class: 'empty' }, 'Nothing sent yet. Play a key.'));
  // Clocks arrive all the time, so show the last message that says something else.
  const { bytes, info } = log.find((l) => l.info.type !== 'clock') ?? log[0];
  nameEl.textContent = info.name;
  bytesEl.replaceChildren(...bytes.map((b, i) => {
    const status = b > 127;
    const bits = [...midi.binary(b)];
    const groups = status && b < 0xf0 ? [[bits.slice(0, 4), 'kind'], [bits.slice(4), 'chan']] : [[bits.slice(0, 1), status ? 'kind' : 'flag'], [bits.slice(1), status ? 'kind' : 'value']];
    return h('div', { class: `byte ${status ? 'is-status' : 'is-data'}` },
      h('strong', {}, midi.hex(b)),
      h('span', { class: 'bits' }, groups.map(([g, cls]) => h('i', { class: cls }, g.join('')))),
      h('small', {}, info.bytes[i]));
  }));
}

/* ---------- panels ---------- */

const node = (name, note) => h('div', { class: 'node' }, h('b', {}, name), h('small', {}, note));
let wires = [];
const wire = (label) => {
  const el = h('div', { class: 'wire-line' }, h('small', {}, label), h('i'));
  wires.push(el);
  return el;
};
const TARGETS = { cutoff: 'Cutoff', release: 'Release', level: 'Volume', vibrato: 'Vibrato' };
let targetRows = {};
const transportButtons = () => h('div', { class: 'pushes' },
  button('clock.start', 'Start', () => { if (engine.beat.on) engine.stopClock(); if (state.seen('msg:continue')) record('restarted'); engine.startClock(); check(); }),
  button('clock.stop', 'Stop', () => engine.stopClock()),
  button('clock.continue', 'Continue', () => engine.beat.on || engine.startClock(midi.CONTINUE)));

const status = midiStatus();
const plot = h('canvas', { class: 'screen plot', role: 'img', 'aria-label': 'A picture of what was just sent' });
const say = h('p', { class: 'say' });
let bends = []; // { t, cents }
let packet = null; // what the bandwidth lesson last sent
let ticks = [];
let steps = [];
let parts = {};

const PANELS = {
  rig: () => [h('div', { class: 'rig' }, node('Keyboard', 'says what you did'), wire('MIDI cable'), node('Synth', 'decides how it sounds'))],
  velocity: () => [card('Your keyboard', h('div', { class: 'knobs' }, use('midi.velocity')))],
  channels: () => [
    card('Your keyboard', use('midi.channel')),
    h('div', { class: 'parts' }, Object.entries(engine.parts).map(([ch, p]) => (parts[ch] = h('div', { class: 'node' }, h('b', {}, p.sound.name), h('small', {}, `listens on ${ch}`))))),
  ],
  map: () => [
    card('Your controller', h('div', { class: 'knobs' }, use('knob.a', 'knob.b', 'knob.c'))),
    card('The synth', h('div', { class: 'targets' }, Object.entries(TARGETS).map(([id, name]) => {
      const row = (targetRows[id] = { bar: h('i'), from: h('small'), learn: button(`learn.${id}`, 'Learn', () => { engine.learning = engine.learning === id ? null : id; showMap(); }) });
      return h('div', { class: 'target' }, h('b', {}, name), h('span', { class: 'meter' }, row.bar), row.from, row.learn);
    }))),
  ],
  bend: () => [
    h('div', { class: 'bend-tools' }, use('bend.bits', 'bend.range'), button('bend.sweep', 'Slow bend', () => {
      if (!engine.held.length) keyboard.holdLatest();
      engine.sweep();
      const { 'bend.bits': bits, 'bend.range': range } = engine.params;
      record(`swept:${bits}`);
      record(`swept:${bits}:${range}`);
      check();
    })), plot, say],
  clock: () => [
    card('The one in charge', h('div', { class: 'across' }, transportButtons(), h('div', { class: 'knobs' }, use('clock.tempo')))),
    card('The one that follows', h('p', { class: 'note' }, 'One beat, 24 clocks'), h('div', { class: 'ticks' }, (ticks = Array.from({ length: 24 }, (_, i) => h('i', { class: i % 6 ? '' : 'step' })))),
      h('p', { class: 'note' }, 'Pattern, 6 clocks per step'), h('div', { class: 'steps' }, (steps = Array.from({ length: 8 }, (_, i) => h('i', {}, i + 1))))),
  ],
  nrpn: () => [
    card('Send an NRPN', use('nrpn.number'), h('div', { class: 'knobs' }, use('nrpn.value'))),
    card('Send an RPN', h('p', { class: 'note' }, 'RPN 0: pitch bend range'), h('div', { class: 'pushes', 'data-key': 'nrpn.rpn' }, [2, 7, 12].map((n) => button(null, `±${n}`, () => {
      for (const m of midi.rpn(1, 0, n * 128)) engine.send(m);
      record('rpn');
      check();
    })))),
  ],
  family: () => [
    card('For one channel', h('div', { class: 'across' },
      h('div', { class: 'pushes', 'data-key': 'family.program' }, SOUND_NAMES.map((name, i) => button(null, `${i + 1} ${name}`, () => engine.send(midi.program(1, i))))),
      h('div', { class: 'knobs' }, use('family.pressure')))),
    card('For everybody, and the panic button', h('div', { class: 'pushes' },
      button('family.sysex', 'SysEx: who are you?', () => engine.send(midi.IDENTITY)),
      button('family.position', 'Song Position 16', () => engine.send(midi.songPosition(16))),
      button('family.panic', 'All Notes Off', () => { keyboard.setHold(false); engine.send(midi.cc(1, 123, 0)); record('panic'); check(); }))),
  ],
  wire: () => [h('div', { class: 'bend-tools' }, use('wire.channels', 'wire.running', 'wire.speed'), button('wire.go', 'Send chord', sendChord)), plot, say],
  yours: () => [
    h('div', { class: 'rig' }, node('Your controller', 'plays'), wire('USB'), node('This page', 'listens on all 16 channels')),
    card('Connection', status),
  ],
  studio: () => [
    h('div', { class: 'rig' }, node('Laptop', 'today'), wire('USB'), node('MIDI interface', 'a small box'), wire('5-pin MIDI'), node('Synth', '1983')),
    card('On the laptop', h('div', { class: 'across' }, transportButtons(), h('div', { class: 'knobs' }, use('knob.a', 'clock.tempo')))),
  ],
};

function sendChord() {
  const { 'wire.channels': channels, 'wire.running': running, 'wire.speed': speed } = engine.params;
  const chord = [48, 52, 55, 59, 60, 64, 67, 71, 72, 76];
  const list = Array.from({ length: channels }, (_, c) => chord.map((n) => midi.noteOn(c + 1, n, channels > 4 ? 45 : 90))).flat();
  const times = midi.onWire(list, { runningStatus: running === 'on', byteMs: speed === 'usb' ? midi.BYTE_MS / 384 : midi.BYTE_MS });
  const t0 = engine.now + 0.06;
  // Each note sounds when its last byte has arrived.
  list.forEach((m, i) => engine.send(m, t0 + times[i].end / 1000));
  for (const m of list) engine.send(midi.noteOff((m[0] & 15) + 1, m[1]), t0 + times.at(-1).end / 1000 + 0.35);
  packet = { times, list, t0, ms: times.at(-1).end };
  const bytes = times.reduce((s, t) => s + t.size, 0);
  say.textContent = `${list.length} notes, ${bytes} bytes. The last note arrives ${packet.ms < 20 ? packet.ms.toFixed(1) : Math.round(packet.ms)} ms after the first byte leaves.`;
  record(`wire:${channels}`);
  if (running === 'on' && speed === 'din') record(`wire:${channels}:running`);
  if (speed === 'usb') record(`wire:${channels}:usb`);
  check();
}

function showMap() {
  const part = engine.parts[1];
  for (const [id, row] of Object.entries(targetRows)) {
    const number = Object.entries(engine.map).find(([, t]) => t === id)?.[0];
    row.bar.style.width = `${part.value[id] * 100}%`;
    row.from.textContent = engine.learning === id ? 'move a knob…' : number ? `CC ${number}` : 'not mapped';
    row.learn.setAttribute('aria-pressed', engine.learning === id);
  }
}

/* ---------- drawing ---------- */

function drawBends() {
  const { g, w, h: ht } = fitCanvas(plot);
  const { now } = engine;
  const range = engine.params['bend.range'] * 100;
  const SECONDS = 4.6;
  while (bends.length > 2 && bends[1].t < now - SECONDS) bends.shift();
  const y = (c) => ht / 2 - (c / range) * (ht / 2 - 10);
  g.clearRect(0, 0, w, ht);
  g.fillStyle = 'rgba(255,255,255,.2)';
  g.fillRect(0, ht / 2, w, 1);
  g.font = '600 11px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,.7)';
  g.fillText(`+${range / 100} semitones`, 8, 16);
  g.fillText('zero', 8, ht / 2 - 5);
  g.fillText(`−${range / 100}`, 8, ht - 7);
  g.beginPath();
  let last = 0;
  for (const b of bends) {
    if (b.t > now) break;
    const x = w - ((now - b.t) / SECONDS) * w;
    g.lineTo(x, y(last)); // straight across, then a jump: this is what the receiver really does
    g.lineTo(x, y(b.cents));
    last = b.cents;
  }
  g.lineTo(w, y(last));
  g.strokeStyle = css('--odd');
  g.lineWidth = 2;
  g.stroke();
}
function drawPacket() {
  const { g, w, h: ht } = fitCanvas(plot);
  g.clearRect(0, 0, w, ht);
  const span = 170;
  const x = (ms) => 12 + (ms / span) * (w - 24);
  g.font = '600 11px system-ui, sans-serif';
  g.textAlign = 'center';
  for (let ms = 0; ms <= 160; ms += 20) {
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fillRect(x(ms), 0, 1, ht - 20);
    g.fillStyle = 'rgba(255,255,255,.7)';
    g.fillText(ms ? ms : '0 ms', x(ms), ht - 6);
  }
  g.textAlign = 'left';
  if (!packet) return g.fillText('Each block will be one note on the cable', 20, ht / 2);
  packet.times.forEach(({ start, end }, i) => {
    const ch = packet.list[i][0] & 15;
    g.fillStyle = `hsl(${(ch * 137) % 360} 75% 66%)`;
    g.fillRect(x(start), 14, Math.max(1, x(end) - x(start) - 0.6), ht - 46);
  });
  const gone = (engine.now - packet.t0) * 1000;
  if (gone > 0 && gone < span) {
    g.fillStyle = '#fff';
    g.fillRect(x(gone), 0, 2, ht - 20);
  }
}

/* ---------- lessons ---------- */

const state = {
  p: (key) => engine.params[key],
  get playing() { return engine.active; },
  connected: () => midiIn.names.length > 0,
  octave: () => [...notes].some((n) => notes.has(n + 12)),
};
let notes = new Set();
let opening = false; // the page is setting itself up: do not send anything
const hasClock = (l) => ['clock', 'studio'].includes(l.midi.panel);
let current = MIDI_LESSONS[0];

const transport = {
  playing: () => engine.active || engine.sweeping,
  toggle() {
    if (transport.playing()) {
      keyboard.setHold(false);
      engine.allNotesOff();
      engine.bend(0);
      return engine.stopClock();
    }
    if (hasClock(current)) $('[data-key="clock.start"]').click();
    else if (current.midi.panel === 'wire') sendChord();
    else keyboard.holdLatest();
  },
};

const { start, record, check } = createCourse({
  page: 'midi', welcome, engine, state, transport, store: 'first-patch-midi', lessons: MIDI_LESSONS,
  open(lesson, bench) {
    current = lesson;
    const m = lesson.midi;
    opening = true;
    for (const [k, v] of Object.entries({ ...DEFAULTS, ...m.params, ...knownParams(bench?.params, (key) => CONTROLS[key]) })) engine.set(k, v);
    opening = false;
    engine.reset(m.listen, m.sounds);
    engine.direct = { yours: 'all', map: 'knobs' }[m.panel];
    if (m.panel === 'studio' || m.panel === 'yours') engine.map[74] = 'cutoff';
    if (m.panel === 'bend') engine.parts[1].range = engine.params['bend.range'];
    engine.restore(bench?.setup);
    notes = new Set();
    [log, bends, packet, wires, parts, targetRows, ticks, steps] = [[], [{ t: 0, cents: 0 }], null, [], {}, {}, [], []];
    say.textContent = '';
    $('#midi').hidden = $('#keyboard').hidden = false;
    keyboard.showWheels(!!m.wheels);
    nameEl.textContent = 'Waiting for a message';
    bytesEl.replaceChildren(h('p', { class: 'note' }, 'Play a key to see its bytes here.'));
    showLog();
    $('#midi').replaceChildren(h('div', { class: 'midi-bench' },
      h('div', { class: 'monitor' }, h('div', { class: 'last' }, nameEl, bytesEl), logEl),
      h('div', { class: `panel p-${m.panel}` }, PANELS[m.panel]())));
    if (m.panel === 'map') showMap();
  },
  close() {
    keyboard.setHold(false);
    engine.allNotesOff();
    engine.stopClock();
  },
  snapshot: () => ({ params: engine.params, setup: engine.setup() }),
  frame(dt) {
    if (fresh) showLog();
    const { panel } = current.midi;
    if (panel === 'bend') drawBends();
    if (panel === 'wire') drawPacket();
    if (panel === 'channels') for (const [ch, el] of Object.entries(parts)) el.classList.toggle('lit', engine.now - engine.parts[ch].lastHeard < 0.25);
    if (ticks.length) {
      const { tick, on } = engine.playing;
      ticks.forEach((el, i) => el.classList.toggle('on', tick >= 0 && i <= tick % 24));
      steps.forEach((el, i) => el.classList.toggle('on', tick >= 0 && i === Math.floor(tick / 6) % 8));
      steps[0].parentElement.classList.toggle('stopped', !on);
    }
    scopes.tick(dt, engine.hz, null, waveColour({ Keys: 'sawtooth', Bass: 'square', Bells: 'sine' }[engine.parts[engine.channel]?.sound.name]));
  },
});

for (const c of Object.values(controls)) c.show();

engine.addEventListener('change', ({ detail: d }) => {
  const { key, value } = d;
  controls[key]?.show();
  if (key && !opening) {
    if (KNOB_CC[key]) sendIfNew(key, midi.cc(1, KNOB_CC[key], Math.round(value)));
    if (key === 'family.pressure') sendIfNew(key, midi.pressure(1, Math.round(value)));
    if (key === 'nrpn.value') {
      for (const m of midi.nrpn(1, +engine.params['nrpn.number'], Math.round(value))) engine.send(m);
      record(`nrpn:${engine.params['nrpn.number']}`);
    }
    if (key === 'bend.range') engine.parts[1].range = value;
    if (key.startsWith('bend.') && current.midi.panel === 'bend') showStep();
  }
  if (d.type === 'midi') {
    const info = midi.describe(d.bytes);
    remember(d.bytes, info);
    record(`msg:${info.type}`);
    if (info.type === 'bend') {
      bends.push({ t: d.at, cents: midi.bendCents(d.bytes[1] + d.bytes[2] * 128, engine.params['bend.range']) });
      if (engine.wheel.at > 0.9 && engine.held.length && !engine.sweeping) record('bent');
      if (engine.wheel.sent === midi.BEND_CENTRE && state.seen('bent')) record('sprung');
      showStep(d.bytes);
    }
    if (!reducedMotion.matches && info.type !== 'bend')
      for (const w of wires) if (w.lastChild.getAnimations().length < 3) w.lastChild.animate([{ left: '0%', opacity: 1 }, { left: '100%', opacity: 1 }], { duration: 260 });
  }
  if (d.type === 'note') {
    notes.add(d.note);
    record(`note:${d.note}`);
  }
  if (d.type === 'device') {
    const [status, , value] = d.bytes;
    const kind = status >> 4;
    if (kind === 0x9 && value) record(value < 50 ? 'soft' : value > 90 ? 'hard' : 'medium');
    if (kind === 0xb || kind === 0xe) record('moved');
  }
  if (d.type === 'learned') record(`learned:${d.target}`);
  if (d.type === 'moved') {
    record(`moved:${d.target}`);
    if (engine.held.length) record(`heard:${d.target}`);
  }
  if ((d.type === 'learned' || d.type === 'moved') && current.midi.panel === 'map') showMap();
  if (!opening) check(d.type === 'note');
});
const lastSent = {};
function sendIfNew(key, bytes) {
  const id = bytes.join();
  if (lastSent[key] === id) return;
  lastSent[key] = id;
  engine.send(bytes);
}
function showStep(bytes = midi.pitchBend(1, midi.BEND_CENTRE)) {
  const { 'bend.bits': bits, 'bend.range': range } = engine.params;
  const step = midi.bendStep(+bits, range);
  say.textContent = `Coarse byte ${bytes[2]}, fine byte ${bytes[1]}. Together: ${bytes[1] + bytes[2] * 128}. One step moves the pitch ${step < 1 ? step.toFixed(2) : step.toFixed(1)} cents.`;
}

midiIn.addEventListener('change', () => check());
start();
