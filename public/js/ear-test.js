// "Name that wave": five mystery waves, told apart by ear alone.
//
// Pitch changes from question to question and average level is matched, so tone is the only clue.
// After each answer the wave is uncovered and can be compared with the one that was picked.

import { waveRms } from './dsp.js';
import { h } from './ui.js';
import { waveIcon } from './icons.js';
import { addShortcut } from './shortcuts.js';

const WAVES = {
  sine: { name: 'Sine', clue: 'It is as smooth and plain as a sound can be, like a soft whistle.', why: 'only the fundamental, with no overtones at all' },
  triangle: { name: 'Triangle', clue: 'It is soft, but not completely plain. There is a faint edge to it.', why: 'odd harmonics only, and they fade so fast that it is nearly a sine' },
  sawtooth: { name: 'Sawtooth', clue: 'It is bright and buzzy, and it sounds full.', why: 'every harmonic, odd and even, so it is the fullest and the brightest' },
  square: { name: 'Square', clue: 'It is strong and buzzy, but hollow in the middle, a bit like a clarinet.', why: 'strong odd harmonics and no even ones, and that gap is what sounds hollow' },
};
const IDS = Object.keys(WAVES);
const ROUNDS = 5;
const PITCHES = [98, 110, 130.81, 146.83, 164.81];
const cover = (on) => document.body.classList.toggle('mystery', on);

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class EarTest {
  // lab: makes and draws the sound. onCorrect(total): called after every right answer.
  constructor(lab, onCorrect) {
    this.lab = lab;
    this.onCorrect = onCorrect;
    this.el = h('section', { class: 'quiz', 'data-key': 'lab.quiz', 'aria-label': 'Ear test' });
    this.total = 0;
    this.active = false;
    this.cards = [];
  }

  addShortcuts() {
    const when = () => !!this.el.offsetWidth;
    addShortcut({ group: 'Quiz', label: 'Start, or next wave', combo: 'Q', run: () => this.advance?.(), when: () => when() && !!this.advance, listed: when });
    addShortcut({ group: 'Quiz', label: 'Hint', combo: 'I', run: () => this.hint.click(), when: () => when() && !!this.hint, listed: when });
    const flash = addShortcut({ group: 'Quiz', label: 'Pick a wave', keys: ['1', '…', '4'], listed: when });
    IDS.forEach((_, i) => addShortcut({ combo: `${i + 1}`, run: () => { this.cards[i].click(); flash(); }, when: () => when() && !!this.cards.length }));
  }

  reset() {
    this.total = 0;
    this.leave();
  }

  // The invitation, shown under the lab.
  leave() {
    const was = this.active;
    this.active = false;
    cover(false);
    this.lab.board.classList.remove('testing', 'revealed');
    if (was) this.lab.reset();
    this.#stage(() => this.start());
    this.el.replaceChildren(
      h('div', { class: 'invite' },
        h('div', {}, h('h3', {}, 'Ear test: name that wave'), h('p', {}, 'Five mystery waves, with the screens covered. Can you tell them apart by sound alone?')),
        h('button', { type: 'button', class: 'play', onclick: () => this.start() }, 'Start the ear test')));
  }

  start() {
    // Every shape turns up once, plus one repeat, and never the same shape twice running.
    do this.deck = shuffle([...IDS, IDS[Math.floor(Math.random() * IDS.length)]]);
    while (this.deck.some((w, i) => w === this.deck[i - 1]));
    this.results = [];
    this.active = true;
    this.lab.board.classList.add('testing');
    this.#ask();
  }

  // What the shortcuts can do on the screen being shown.
  #stage(advance = null) {
    this.advance = advance;
    this.hint = null;
    this.cards = [];
  }

  #play(wave) {
    this.lab.preview(wave, this.hz, 0.42 / waveRms(wave));
    this.playing = wave;
  }

  #ask() {
    this.picked = null;
    this.answer = this.deck[this.results.length];
    let hz;
    do hz = PITCHES[Math.floor(Math.random() * PITCHES.length)]; while (hz === this.hz);
    this.hz = hz;
    cover(true);
    this.lab.board.classList.remove('revealed');
    this.#play(this.answer);
    this.#stage();
    const clue = h('p', { class: 'clue', 'aria-live': 'polite' });
    this.hint = h('button', { type: 'button', onclick: () => { clue.textContent = WAVES[this.answer].clue; this.hint.disabled = true; } }, 'Give me a hint');
    this.el.replaceChildren(
      this.#progress(),
      h('h3', { tabindex: -1 }, 'Which wave is this?'),
      this.#cards(),
      h('div', { class: 'quiz-foot' },
        this.hint, clue, this.#exit()));
    this.el.querySelector('h3').focus({ preventScroll: true });
  }

  #answer(wave) {
    this.picked = wave;
    const right = wave === this.answer;
    this.results.push(right);
    if (right) this.onCorrect(++this.total);
    cover(false);
    this.lab.board.classList.add('revealed');
    this.#play(this.answer);
    const last = this.results.length === ROUNDS;
    this.#stage(() => (last ? this.#finish() : this.#ask()));
    const truth = WAVES[this.answer], guess = WAVES[wave];
    this.el.replaceChildren(
      this.#progress(),
      h('h3', { tabindex: -1, 'aria-live': 'polite' }, right ? `Yes, a ${truth.name.toLowerCase()}!` : `It was a ${truth.name.toLowerCase()}, not a ${guess.name.toLowerCase()}`),
      h('p', { class: 'why' }, h('b', {}, `${truth.name}: `), `${truth.why}.`,
        right ? '' : [h('br'), h('b', {}, `${guess.name}: `), `${guess.why}.`]),
      this.#cards(),
      h('div', { class: 'quiz-foot' },
        h('p', { class: 'clue' }, 'Click any shape to compare how it sounds and looks.'),
        this.#exit(),
        h('button', { type: 'button', class: 'play', onclick: () => this.advance() }, last ? 'See my score' : 'Next wave')));
    this.el.querySelector('h3').focus({ preventScroll: true });
  }

  #finish() {
    const score = this.results.filter(Boolean).length;
    const missed = [...new Set(this.deck.filter((_, i) => !this.results[i]))].map((w) => WAVES[w].name.toLowerCase());
    this.lab.play(false);
    this.#stage(() => this.start());
    this.el.replaceChildren(
      this.#progress(),
      h('h3', { tabindex: -1 }, `${score} out of ${ROUNDS}. ${score === ROUNDS ? 'Golden ears!' : score >= 3 ? 'Good listening.' : 'It takes practice, and it does come.'}`),
      h('p', {}, missed.length ? `Worth another listen: ${missed.join(' and ')}. Ears learn quickly when they get to compare.` : 'You can hear a recipe of harmonics now. Most people never notice they are there.'),
      h('div', { class: 'quiz-foot' }, h('span', { class: 'clue' }), this.#exit('Back to the lab'),
        h('button', { type: 'button', class: 'play', onclick: () => this.start() }, 'Go again')));
    this.el.querySelector('h3').focus({ preventScroll: true });
  }

  #progress() {
    return h('ol', { class: 'rounds', 'aria-label': `Question ${Math.min(ROUNDS, this.results.length + (this.picked ? 0 : 1))} of ${ROUNDS}` },
      Array.from({ length: ROUNDS }, (_, i) => {
        const r = this.results[i];
        const now = i === this.results.length - (this.picked ? 1 : 0);
        return h('li', { class: `${r === undefined ? '' : r ? 'right' : 'wrong'} ${now ? 'now' : ''}` }, r === undefined ? i + 1 : r ? '✓' : '✗');
      }));
  }

  // Before answering, a card is a guess. Afterwards it plays and shows that shape.
  #cards() {
    const cards = (this.cards = IDS.map((w, i) => {
      const mark = !this.picked ? '' : w === this.answer ? 'right' : w === this.picked ? 'wrong' : '';
      return h('button', {
        type: 'button', class: `card ${mark}`, 'data-wave': w, 'aria-pressed': this.picked ? w === this.playing : null,
        onclick: () => {
          if (!this.picked) return this.#answer(w);
          this.#play(w);
          for (const c of cards) c.setAttribute('aria-pressed', c.dataset.wave === w);
        },
      }, h('span', { class: 'wave', html: waveIcon(w) }), h('b', {}, WAVES[w].name),
      h('small', {}, !this.picked ? h('kbd', {}, i + 1) : { right: 'The answer', wrong: 'Your pick' }[mark] ?? 'Compare'));
    }));
    return h('div', { class: 'cards' }, cards);
  }
  #exit(label = 'Leave') { return h('button', { type: 'button', onclick: () => this.leave() }, label); }
}
