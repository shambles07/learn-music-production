// The settings panel at the top right, and the one-time question about MIDI controllers.

import { h, knobs } from './ui.js';
import { view, saveView, resize, closable, SIZES } from './view.js';
import { MOVES, SPEEDS, setCables, cableSample } from './cables.js';
import { midiIn, WHY_NOT } from './midi-in.js';
import { addEscape, setShortcuts } from './shortcuts.js';

const $ = (sel) => document.querySelector(sel);

// Connect button and status. Also used in the Lab and the MIDI lesson.
export function midiStatus() {
  const text = h('p', { 'aria-live': 'polite' });
  const button = h('button', { type: 'button', 'data-key': 'midi.connect', onclick: () => (midiIn.state === 'on' ? midiIn.disconnect() : midiIn.connect()) });
  const el = h('div', { class: 'midi-status' }, h('i', { 'aria-hidden': 'true' }), text, button);
  const show = () => {
    const { state, names } = midiIn;
    el.dataset.state = state === 'on' && !names.length ? 'waiting' : state;
    text.textContent = WHY_NOT[state] ?? {
      off: 'Play with your own keyboard, wheels and knobs. Your browser will ask for permission first.',
      asking: 'Look for the question from your browser, and choose Allow.',
      on: names.length ? `Connected: ${names.join(', ')}.` : 'Allowed. Now plug in a controller and switch it on.',
    }[state];
    button.textContent = state === 'on' ? 'Disconnect' : 'Connect a controller';
    button.disabled = state === 'asking';
    button.hidden = !midiIn.possible;
  };
  midiIn.addEventListener('change', show);
  show();
  return el;
}

const INTRO = [['first', 'First visit', 'Shows it once, and again if you clear this site’s data.'], ['always', 'Every visit', 'Shows it each time a page loads.'], ['off', 'Never', 'Goes straight to the lesson.']];

const KEYS = [[true, 'On', 'Single keys do things: Space plays, N goes to the next lesson, and the letters play the piano.'], [false, 'Off', 'Choose this if you dictate, or if your screen reader needs the letters. Click the piano, or Tab to it, to play it with the letters.']];

// A row of buttons of which one is chosen. options: [value, label, tip]
function picker(label, options, get, set) {
  const buttons = options.map(([value, name, tip]) => h('button', { type: 'button', 'data-tip': tip, 'data-tip-title': tip && name, onclick: () => { set(value); show(); } }, name));
  const show = () => options.forEach(([value], i) => buttons[i].setAttribute('aria-pressed', get() === value));
  show();
  return h('div', { class: 'options', role: 'group', 'aria-label': label }, buttons);
}
// what(v): the value in words
function slider(label, { min, max, tip }, what, get, set) {
  const out = h('output');
  const input = h('input', { type: 'range', min, max, step: 0.05, 'aria-label': label });
  const show = () => { input.value = get(); out.textContent = what(get()); input.setAttribute('aria-valuetext', out.textContent); };
  input.addEventListener('input', () => { set(+input.value); show(); });
  show();
  return { el: h('label', { class: 'slider', 'data-tip-title': label, 'data-tip': tip }, h('span', {}, label), input, out), show };
}

const percent = (v) => `${Math.round(v * 100)}%`;
function cableSettings() {
  const sliders = [
    slider('Slack', { min: 0, max: 3, tip: 'How much spare length the cables have. At zero they are pulled tight.' }, (v) => (v < 0.03 ? 'Tight' : percent(v)), () => view.cables.slack, (slack) => setCables({ slack })),
    slider('Thickness', { min: 0.4, max: 2.5, tip: 'How thick the cables are.' }, percent, () => view.cables.width, (width) => setCables({ width })),
    slider('Solidity', { min: 0.2, max: 1, tip: 'Turn this down to see the knobs behind the cables.' }, percent, () => view.cables.solid, (solid) => setCables({ solid })),
  ];
  const move = picker('Movement', MOVES, () => view.cables.move, (v) => setCables({ move: v }));
  const speed = picker('Speed', SPEEDS, () => view.cables.speed, (v) => setCables({ speed: v }));
  return [cableSample(), ...sliders.map((s) => s.el), h('h4', {}, 'Movement'), move, h('h4', {}, 'Speed'), speed];
}

export function initSettings({ playIntro, restart }) {
  const panel = $('#settings');
  const intro = INTRO.map(([value, label, tip]) => h('button', { type: 'button', 'data-tip': tip, 'data-tip-title': label, onclick: () => { view.intro = value; saveView(); show(); } }, label));
  const keys = KEYS.map(([on, label, tip]) => h('button', { type: 'button', 'data-tip': tip, 'data-tip-title': label, onclick: () => { setShortcuts(on); show(); } }, label));
  const learn = h('button', { type: 'button', onclick: () => { panel.hidePopover(); midiIn.learn(true); } }, 'Link a knob');
  const clear = h('button', { type: 'button', onclick: () => midiIn.clearMap() }, 'Forget all links');
  const note = h('p', { class: 'small' });
  // Clicking a knob closes the panel, so linking has a bar of its own.
  const step = h('p', { 'aria-live': 'polite' });
  const bar = h('div', { id: 'linking', hidden: true }, step, h('button', { type: 'button', onclick: () => midiIn.learn(false) }, 'Done'));
  document.body.append(bar);
  const links = h('div', { class: 'links' }, note, h('div', { class: 'row-buttons' }, learn, clear));
  const show = () => {
    INTRO.forEach(([value], i) => intro[i].setAttribute('aria-pressed', view.intro === value));
    KEYS.forEach(([on], i) => keys[i].setAttribute('aria-pressed', view.shortcuts === on));
    if (view.shortcuts) $('#keys').removeAttribute('tabindex');
    else $('#keys').tabIndex = 0;
    const { state, names, learning, picked, map } = midiIn;
    links.hidden = state !== 'on';
    clear.disabled = !map.size;
    note.textContent = `${map.size || 'No'} ${map.size === 1 ? 'knob is' : 'knobs are'} linked to your controller.`;
    bar.hidden = !learning;
    step.textContent = picked ? `${knobs.get(picked).label}: now move a knob or slider on your controller.` : 'Click a knob on the screen.';
    $('#settings-button').classList.toggle('connected', state === 'on' && names.length > 0);
    document.body.classList.toggle('linking', learning);
  };
  midiIn.addEventListener('change', show);
  addEscape(() => midiIn.learning && (midiIn.learn(false), true));

  // The ticks cannot be brought back, so the button asks once more.
  const startOver = h('button', { type: 'button', onclick: () => {
    const n = restart.done();
    if (n && !startOver.dataset.sure) {
      startOver.dataset.sure = true;
      startOver.textContent = `Yes, clear ${n} finished lesson${n === 1 ? '' : 's'}`;
      return;
    }
    panel.hidePopover();
    restart.run();
  } });
  const calm = () => { delete startOver.dataset.sure; startOver.textContent = 'Start over'; };
  panel.addEventListener('toggle', calm);
  calm();

  panel.append(
    h('h2', {}, 'Settings'),
    h('section', {}, h('h3', {}, 'Size of the interface'), picker('Size of the interface', SIZES.map((v) => [v, percent(v)]), () => view.size, resize)),
    h('section', {}, h('h3', {}, 'Cables'), cableSettings()),
    h('section', { id: 'midi-settings' }, h('h3', {}, 'MIDI controller'), midiStatus(), links),
    h('section', {}, h('h3', {}, 'Opening screen'), h('div', { class: 'options' }, intro),
      h('div', { class: 'row-buttons' }, h('button', { type: 'button', onclick: () => { panel.hidePopover(); playIntro(); } }, 'Play it now'))),
    h('section', {}, h('h3', {}, 'Keyboard shortcuts'), h('div', { class: 'options' }, keys)),
    restart ? h('section', {}, h('h3', {}, 'This course'), h('p', { class: 'small' }, 'Clears your ticks for this course and goes back to lesson 1.'),
      h('div', { class: 'row-buttons' }, startOver)) : '');
  closable(panel, 'settings', () => panel.hidePopover());
  show();
}

// Ask once whether there is a controller, and only where the browser could use one.
export function offerMidi() {
  if (!midiIn.possible || view.midi || view.midiAsked) return;
  const close = () => { view.midiAsked = true; saveView(); card.remove(); };
  const card = h('aside', { id: 'midi-offer', 'aria-label': 'MIDI controller' },
    h('h2', {}, 'Have a MIDI keyboard?'),
    h('p', {}, 'You can play this site with it. Your browser will ask for permission.'),
    h('div', { class: 'row-buttons' },
      h('button', { type: 'button', class: 'main', onclick: () => { close(); midiIn.connect(); $('#settings').showPopover(); $('#midi-settings').scrollIntoView(); } }, 'Connect it'),
      h('button', { type: 'button', onclick: close }, 'Not now')));
  document.body.append(card);
  addEscape(() => card.isConnected && (close(), true));
}
