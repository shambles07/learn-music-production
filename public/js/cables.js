// How patch cables hang and look. The choices are in Settings, and count on every page with a rack.

import { h } from './ui.js';
import { view, saveView } from './view.js';

export const MOVES = [
  ['dots', 'Dots', 'Small dots run along the cable, from the output to the input.'],
  ['dashes', 'Dashes', 'Longer dashes run along the cable.'],
  ['pulses', 'Pulses', 'One bright pulse at a time, with room between them.'],
  ['glow', 'Glow', 'Nothing moves. The cable lights up as the signal gets stronger.'],
  ['off', 'Off', 'Plain cables.'],
];
export const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']];

// How far a cable droops between two points, and its path. stretch: 1 at rest, other values while it swings.
const droop = (a, b) => Math.min(46, 16 + Math.abs(b.x - a.x) * 0.12) * view.cables.slack;
export function cablePath(a, b, stretch = 1) {
  const sag = droop(a, b) * stretch;
  return `M${a.x} ${a.y}C${a.x + (b.x - a.x) * 0.15} ${a.y + sag} ${b.x - (b.x - a.x) * 0.15} ${b.y + sag} ${b.x} ${b.y}`;
}
// The room below the jacks that loose cables need, beyond what the modules leave anyway.
export const extraDrop = () => Math.max(0, view.cables.slack - 1) * 46 * 0.75;

export function showCables() {
  const { width, solid, move, speed } = view.cables;
  const { style, dataset } = document.documentElement;
  style.setProperty('--cable-width', width);
  style.setProperty('--cable-solid', solid);
  dataset.cables = move;
  dataset.cableSpeed = speed;
}
export function setCables(change) {
  Object.assign(view.cables, change);
  saveView();
  showCables();
  dispatchEvent(new Event('cables')); // the bench may need more room below
}

// Two cables to show the effect of the settings, also on pages that have none.
export function cableSample() {
  const el = h('div', { class: 'cable-sample', 'aria-hidden': 'true' });
  const show = () => {
    const cable = (kind, a, b) => `<g style="--c: var(--${kind})">${['shade', 'wire', 'flow'].map((c) => `<path class="${c}" d="${cablePath(a, b)}"/>`).join('')}</g>`;
    const [a, b, c, d] = [[22, 16], [186, 16], [104, 16], [268, 16]].map(([x, y]) => ({ x, y }));
    el.innerHTML = `<svg viewBox="0 0 290 ${Math.round(34 + droop(a, b) * 0.75)}">${[a, b, c, d].map((p) => `<circle cx="${p.x}" cy="${p.y}" r="9"/>`).join('')}${cable('audio', a, b)}${cable('cv', c, d)}</svg>`;
  };
  show();
  addEventListener('cables', show);
  return el;
}
