// The frame every page shares: header, lesson panel, screens, keyboard, settings and opening screen.

import { h } from './ui.js';
import { icon, PIN } from './icons.js';
import { initView } from './view.js';
import { showCables } from './cables.js';
import { initShortcuts } from './shortcuts.js';

export const PAGES = [
  { id: 'synth', href: './', name: 'Synthesis' },
  { id: 'lfo', href: 'modulation.html', name: 'Modulation' },
  { id: 'modular', href: 'modular.html', name: 'Modular' },
  { id: 'fx', href: 'effects.html', name: 'Effects' },
  { id: 'midi', href: 'midi.html', name: 'MIDI' },
  { id: 'lab', href: 'lab.html', name: 'Lab' },
];

const screen = (id, name, note, tip, label) => `
  <figure>
    <figcaption tabindex="0" data-tip-title="${name}" data-tip="${tip}"><b>${name}</b> <span>${note}</span></figcaption>
    <button type="button" class="grow">${icon('')}</button>
    <div class="glass"><canvas id="${id}" class="screen" role="img" aria-label="${label}"></canvas>
    ${id === 'spectrogram' ? '<span class="tick" style="--at: 0.559">1k</span><span class="tick" style="--at: 0.192">100</span><span class="tick" style="--at: 0.925">10k</span>' : ''}</div>
  </figure>`;

const SCREENS = [
  screen('wave', 'Waveform', 'the shape', 'Air pressure over time, zoomed in to about three cycles. The shape of one cycle sets the timbre.', 'Live waveform'),
  screen('spectrum', 'Harmonics', 'the ingredients', 'The same sound split into sine waves, low to high. For a single note, each bar is one harmonic: amber for odd, blue for even. Taller is louder.', 'Live spectrum'),
  screen('spectrogram', 'Spectrogram', 'the history', 'The harmonics over time. Now is on the right edge, low notes are at the bottom, and brighter means louder. Each stripe is one harmonic.', 'Live spectrogram'),
];

const screenButton = (id, name) =>
  `<button type="button" data-screen="${id}" aria-label="${name} screen" data-tip-title="${name}" data-tip="Show or hide this screen.">${name[0]}</button>`;

// workspaces: the page's own sections, placed above the screens
export function buildShell({ page, workspaces }) {
  document.body.innerHTML = `
    <a id="skip" href="#stage">Skip to the workspace</a>
    <header id="top">
      <h1><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 21L15 9V21L27 9V21"/></svg>Learn Synth Lab</h1>
      <nav id="pages" aria-label="Courses">${PAGES.map((p) =>
        `<a href="${p.href}" data-page="${p.id}"${p.id === page ? ' aria-current="page"' : ''}>${p.name}</a>`).join('')}</nav>
      <nav id="steps" aria-label="Lessons"></nav>
      <div id="tools">
        <div id="screens" role="group" aria-label="Screens">
          <button type="button" id="all-screens" aria-label="All screens" data-tip-title="Screens" data-tip="Show or hide all the screens at once. The letters next to this switch them one by one.">${icon('M2 4.5H18V14.5H2ZM5 11L7.5 7.5L10 11.5L12.5 8L15 11M7 17H13')}<span>Screens</span></button>
          <div class="each">${screenButton('wave', 'Waveform')}${screenButton('spectrum', 'Harmonics')}${screenButton('spectrogram', 'Spectrogram')}</div>
          <button type="button" id="layout" aria-label="One screen on top" data-tip-title="Layout" data-tip="Switch between side by side and one screen on top. You can also drag the screens themselves.">${icon('M3 3H17V9H3ZM3 11.5H9V17H3ZM11.5 11.5H17V17H11.5Z')}</button>
        </div>
        <button type="button" id="piano" aria-label="Piano keyboard" data-tip-title="Keyboard" data-tip="Show or hide the piano at the bottom. The computer keys play either way.">${icon('M2.5 4H17.5V16H2.5ZM7.5 11V16M12.5 11V16M6 4V11H9V4M11 4V11H14V4')}</button>
        <button type="button" id="theme" aria-label="Dark mode" data-tip-title="Dark mode" data-tip="Switch between light and dark.">${icon('M16 12.5A7 7 0 0 1 7.5 4A7 7 0 1 0 16 12.5Z')}</button>
        <button type="button" id="settings-button" aria-label="Settings" popovertarget="settings" data-tip-title="Settings" data-tip="Size of the interface, cables, MIDI controller, opening screen, keyboard shortcuts, and starting a course over.">${icon('M3 5.5H9M13 5.5H17M3 10H5M9 10H17M3 14.5H11M15 14.5H17M9 5.5A2 2 0 1 0 13 5.5A2 2 0 1 0 9 5.5M5 10A2 2 0 1 0 9 10A2 2 0 1 0 5 10M11 14.5A2 2 0 1 0 15 14.5A2 2 0 1 0 11 14.5')}</button>
        <button type="button" id="shortcuts-button" aria-label="Keyboard shortcuts" aria-controls="shortcuts">${icon('M2 5H18V15H2ZM5 8H6M8 8H9M11 8H12M14 8H15M5 10.2H6M8 10.2H9M11 10.2H12M14 10.2H15M6.5 12.6H13.5')}</button>
      </div>
      <div class="volume">
        <button type="button" id="transport" data-tip-title="Play or stop" data-tip="Starts or stops the sound on every page."></button>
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
        <section id="try"><h3>Try it <span id="tally"></span></h3>
        <ol id="tasks"></ol></section>
        <div class="pager"><button type="button" id="prev">Back</button><button type="button" id="next"></button></div>
      </article>
      <div id="stage" tabindex="-1">
        <section id="scopes" aria-label="What the sound looks like">${SCREENS.join('')}</section>
        <section id="keyboard" data-key="kbd" aria-label="Playable keyboard" hidden>
          <div class="key-tools">
            <button type="button" id="hold" aria-pressed="false" data-tip-title="Hold" data-tip="Keeps the last note sounding so both your hands are free for the knobs.">Hold</button>
            <div class="octave"><button type="button" id="down" aria-label="Octave down">−</button><span>Oct <b id="octave">0</b></span><button type="button" id="up" aria-label="Octave up">+</button></div>
            <div class="octave" data-tip-title="Size" data-tip="How many keys to show. Drag the bar above the keyboard to make the keys taller."><button type="button" id="fewer" aria-label="Fewer keys">−</button><span><b id="key-count">17</b> keys</span><button type="button" id="more" aria-label="More keys">+</button></div>
          </div>
          <div class="playing"><div id="wheels" hidden></div><div id="keys" role="group" aria-label="Piano. Play it with the letters A to L and W to P"></div></div>
        </section>
      </div>
      <aside id="shortcuts" aria-label="Keyboard shortcuts"><h2>Keyboard shortcuts</h2><button type="button" id="pin" aria-label="Keep this list open">${PIN}</button><p id="shortcuts-note">Shortcuts are switched off in Settings.</p></aside>
    </main>
    <div id="coach" aria-hidden="true"></div>
    <div id="settings" popover aria-label="Settings"></div>
    <dialog id="welcome" aria-labelledby="hello">
      <canvas aria-hidden="true"></canvas>
      <h2 id="hello">Learn Synth Lab</h2>
      <p>Drag or swipe to blow it away</p>
      <button type="button" id="start" autofocus>Start</button>
    </dialog>`;
  document.querySelector('#stage').prepend(...workspaces.map(({ id, label }) => h('section', { id, class: 'workspace', 'aria-label': label, hidden: true })));
  initView();
  showCables();
  initShortcuts();
}
