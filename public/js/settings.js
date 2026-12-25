// The settings panel at the top right, and the one-time question about MIDI controllers.

import { h, knobs } from './ui.js';
import { view, saveView } from './view.js';
import { midiIn, WHY_NOT } from './midi-in.js';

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

export function initSettings({ playIntro, restart }) {
  const panel = $('#settings');
  const intro = INTRO.map(([value, label, tip]) => h('button', { type: 'button', 'data-tip': tip, 'data-tip-title': label, onclick: () => { view.intro = value; saveView(); show(); } }, label));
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

  panel.append(
    h('h2', {}, 'Settings'),
    h('section', {}, h('h3', {}, 'MIDI controller'), midiStatus(), links),
    h('section', {}, h('h3', {}, 'Opening screen'), h('div', { class: 'options' }, intro),
      h('div', { class: 'row-buttons' }, h('button', { type: 'button', onclick: () => { panel.hidePopover(); playIntro(); } }, 'Play it now'))),
    restart ? h('section', {}, h('h3', {}, 'This course'), h('p', { class: 'small' }, 'Clears your ticks for this course and goes back to lesson 1.'),
      h('div', { class: 'row-buttons' }, h('button', { type: 'button', onclick: () => { panel.hidePopover(); restart(); } }, 'Start over'))) : '');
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
      h('button', { type: 'button', class: 'main', onclick: () => { close(); midiIn.connect(); $('#settings').showPopover(); } }, 'Connect it'),
      h('button', { type: 'button', onclick: close }, 'Not now')));
  document.body.append(card);
}
