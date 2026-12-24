// The frame every page shares: header, lesson panel, screens, keyboard and welcome dialog.

import { h } from './ui.js';
import { initView } from './view.js';
import { initShortcuts } from './shortcuts.js';

export const PAGES = [
  { id: 'synth', href: './', name: 'Synthesis' },
  { id: 'lfo', href: 'modulation.html', name: 'Modulation' },
  { id: 'modular', href: 'modular.html', name: 'Modular' },
  { id: 'fx', href: 'effects.html', name: 'Effects' },
  { id: 'midi', href: 'midi.html', name: 'MIDI' },
];

const screen = (id, name, note, tip, label) => `
  <figure>
    <figcaption tabindex="0" data-tip-title="${name}" data-tip="${tip}"><b>${name}</b> <span>${note}</span></figcaption>
    <div class="glass"><canvas id="${id}" class="screen" role="img" aria-label="${label}"></canvas>
    ${id === 'spectrogram' ? '<span class="tick" style="--at: 0.559">1k</span><span class="tick" style="--at: 0.192">100</span><span class="tick" style="--at: 0.925">10k</span>' : ''}</div>
  </figure>`;

const SCREENS = [
  screen('wave', 'Waveform', 'the shape', 'Air pressure over time, zoomed in to about three cycles. The shape of one cycle sets the timbre.', 'Live waveform'),
  screen('spectrum', 'Harmonics', 'the ingredients', 'The same sound split into sine waves, low to high. For a single note, each bar is one harmonic: amber for odd, blue for even. Taller is louder.', 'Live spectrum'),
  screen('spectrogram', 'Spectrogram', 'the history', 'The harmonics over time. Now is on the right edge, low notes are at the bottom, and brighter means louder. Each stripe is one harmonic.', 'Live spectrogram'),
];

const icon = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
const screenButton = (id, name) =>
  `<button type="button" data-screen="${id}" aria-label="${name} screen" data-tip-title="${name}" data-tip="Show or hide this screen. Shortcut: Shift+${name[0]}.">${name[0]}</button>`;

// welcome: { title, text, small }   workspaces: the page's own sections, placed above the screens
export function buildShell({ page, welcome, workspaces }) {
  document.body.innerHTML = `
    <header id="top">
      <h1>First Patch</h1>
      <nav id="pages" aria-label="Courses">${PAGES.map((p) =>
        `<a href="${p.href}"${p.id === page ? ' aria-current="page"' : ''}>${p.name}</a>`).join('')}</nav>
      <nav id="steps" aria-label="Lessons"></nav>
      <div id="tools">
        <div id="screens" role="group" aria-label="Screens">
          ${screenButton('wave', 'Waveform')}${screenButton('spectrum', 'Harmonics')}${screenButton('spectrogram', 'Spectrogram')}
          <button type="button" id="layout" aria-label="One screen on top" data-tip-title="Layout" data-tip="Switch between side by side and one screen on top. You can also drag the screens themselves. Shortcut: Shift+L.">${icon('M3 3H17V9H3ZM3 11.5H9V17H3ZM11.5 11.5H17V17H11.5Z')}</button>
        </div>
        <button type="button" id="theme" aria-label="Dark mode" data-tip-title="Dark mode" data-tip="Switch between light and dark. Shortcut: Shift+D.">${icon('M16 12.5A7 7 0 0 1 7.5 4A7 7 0 1 0 16 12.5Z')}</button>
        <button type="button" id="shortcuts-button" aria-label="Keyboard shortcuts" aria-controls="shortcuts">${icon('M2 5H18V15H2ZM5 8H6M8 8H9M11 8H12M14 8H15M5 10.2H6M8 10.2H9M11 10.2H12M14 10.2H15M6.5 12.6H13.5')}</button>
      </div>
      <div class="volume">
        <button type="button" id="transport" data-tip-title="Play or stop" data-tip="Starts or stops the sound on every page. Shortcut: Space."></button>
        <button type="button" id="mute" aria-pressed="false">Mute</button>
        <label><span class="label">Volume</span><input type="range" id="volume" min="0" max="100" value="65"></label>
      </div>
    </header>
    <main>
      <article id="lesson">
        <p id="part"></p>
        <h2 id="title"></h2>
        <div id="text"></div>
        <div id="recipes" data-key="recipes" hidden>
          <h3>Recipes</h3>
          <div class="options wide"></div>
          <p id="why" aria-live="polite"></p>
        </div>
        <h3>Try it</h3>
        <ol id="tasks"></ol>
        <div class="pager"><button type="button" id="prev">Back</button><button type="button" id="next"></button></div>
      </article>
      <div id="stage">
        <section id="scopes" aria-label="What the sound looks like">${SCREENS.join('')}</section>
        <section id="keyboard" data-key="kbd" aria-label="Playable keyboard" hidden>
          <div class="key-tools">
            <button type="button" id="hold" aria-pressed="false" data-tip-title="Hold" data-tip="Keeps the last note sounding so both your hands are free for the knobs.">Hold</button>
            <div class="octave"><button type="button" id="down" aria-label="Octave down">−</button><span>Oct <b id="octave">0</b></span><button type="button" id="up" aria-label="Octave up">+</button></div>
            <div class="octave" data-tip-title="Size" data-tip="How many keys to show. Drag the bar above the keyboard to make the keys taller."><button type="button" id="fewer" aria-label="Fewer keys">−</button><span><b id="key-count">17</b> keys</span><button type="button" id="more" aria-label="More keys">+</button></div>
          </div>
          <div class="playing"><div id="wheels" hidden></div><div id="keys"></div></div>
        </section>
      </div>
      <aside id="shortcuts" aria-label="Keyboard shortcuts"><h2>Keyboard shortcuts</h2><p id="shortcuts-note"></p></aside>
    </main>
    <div id="coach" aria-hidden="true"></div>
    <dialog id="welcome" aria-labelledby="hello">
      <svg viewBox="0 0 400 90" aria-hidden="true"><path class="w1" d="M10 45C35 -10 60 -10 85 45S135 100 160 45"/><path class="w2" d="M160 45C205 105 240 105 285 45"/><path class="w3" d="M285 45L330 12V78L375 12V45"/></svg>
      <h2 id="hello">${welcome.title}</h2>
      <p>${welcome.text}</p>
      <p class="small">${welcome.small}</p>
      <div class="actions"><button type="button" id="start" autofocus></button><button type="button" id="restart" hidden>Start over</button></div>
    </dialog>`;
  document.querySelector('#stage').prepend(...workspaces.map(({ id, label }) => h('section', { id, class: 'workspace', 'aria-label': label, hidden: true })));
  initView();
  initShortcuts();
}
