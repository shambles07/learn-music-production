// The modulation course. It is written the same way as lessons.js, and uses the same synth.

import { cable, ENVELOPED, FILTERED, FULL, env } from './lessons.js';

const SIMPLE = ['vco', 'vca', 'out', 'keys', 'wheels', 'lfo', 'env'];
const WITH_FILTER = ['vco', 'vcf', 'vca', 'out', 'keys', 'wheels', 'lfo', 'env'];
const ALL = ['vco', 'vcf', 'vca', 'out', 'keys', 'wheels', 'lfo', 'fenv', 'env'];

const TO_PITCH = ['lfo.out', 'vco.fm'];
const TO_WIDTH = ['lfo.out', 'vco.pwm'];
const TO_FILTER = ['lfo.out', 'vcf.lfo'];
const TO_VOLUME = ['lfo.out', 'vca.am'];

// Every lesson starts from here, so nothing is left over from the lesson before.
export const CLEAN = {
  'vco.wave': 'sawtooth', 'vco.tune': 130.813, 'vco.width': 0.5, 'vco.pwmamt': 0, 'vco.fmamt': 0, 'vco.range': 'fine',
  'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 1200, 'vcf.res': 0.1, 'vcf.amt': 0, 'vcf.lfoamt': 0,
  'vca.level': 0.8, 'vca.amamt': 0,
  'lfo.shape': 'sine', 'lfo.rate': 5, 'lfo.width': 0.5, 'lfo.slew': 0, 'lfo.phase': 0, 'lfo.retrig': 'off',
  ...env('env', 'ADSR', 0.01, 0.3, 0.85, 0.25), ...env('fenv', 'ADSR', 0.004, 0.4, 0.3, 0.3),
};
const rack = (modules, cables, params = {}) => ({ modules, cables, params: { ...CLEAN, ...params } });

export const LFO_LESSONS = [
  {
    id: 'meet', part: 'The slow wave', title: 'Meet the LFO',
    rack: rack(SIMPLE, ENVELOPED, { 'lfo.rate': 0.5, 'vco.fmamt': 0.5 }),
    body: `
      <p>Until now, a knob only moved when you turned it or when an envelope pushed it. Letting one signal move another part of the synth is called <b>modulation</b>.</p>
      <p>An envelope runs once per note. An <b>LFO</b>, or <b>Low-Frequency Oscillator</b>, repeats for as long as you like. It is the same kind of wave as your main oscillator, only slowed down to a few cycles per second.</p>
      <p>You do not listen to an LFO. You patch it into something and hear <i>that</i> move.</p>
      <p class="fact">Three questions describe any modulation: <b>what</b> is moving, <b>how fast</b> (Rate) and <b>how far</b> (the amount knob at the destination).</p>`,
    tasks: [
      cable(...TO_PITCH, 'Patch the LFO into the oscillator’s Pitch input', 'Drag this to Pitch'),
      { text: 'Hold a note and follow the dot on the LFO screen with your ear', at: 'kbd', coach: 'Hold any key. The Hold button keeps it going', onNote: true, done: (s) => s.has(...TO_PITCH) },
      { text: 'Raise Rate to between 5 and 7 Hz. That is a singer’s vibrato', at: 'lfo.rate', coach: 'Turn this up while a note plays', done: (s) => s.playing && s.p('lfo.rate') >= 5 && s.p('lfo.rate') <= 7 },
      { text: 'Now push Rate past 25 Hz, until the wobble turns into a rough tone', at: 'lfo.rate', coach: 'All the way up', done: (s) => s.playing && s.p('lfo.rate') > 25 },
    ],
  },
  {
    id: 'pitch', part: 'Destinations', title: 'Pitch: fine and coarse',
    rack: rack(SIMPLE, [...ENVELOPED, TO_PITCH], { 'vco.fmamt': 0.25, 'lfo.rate': 5.5 }),
    body: `
      <p>How far you bend the pitch changes what people hear.</p>
      <ul>
        <li><b>Fine</b>, a small part of a semitone, sounds like <b>vibrato</b>: one note, played with feeling. It is measured in <b>cents</b>, 100 to a semitone.</li>
        <li><b>Coarse</b>, several semitones, stops sounding like one note. It becomes a trill, a siren or an arcade machine.</li>
      </ul>
      <p>A pulse-shaped LFO has only two values, so on Coarse it flips between two notes.</p>
      <p class="fact">Watch the stripes on the Spectrogram. They ripple with vibrato, and the higher ones ripple more: every harmonic moves by the same <i>ratio</i>, so the high ones travel further in hertz.</p>`,
    tasks: [
      { text: 'Hold a note and set Bend to a gentle vibrato, 10 to 40 cents', at: 'vco.fmamt', coach: 'A little goes a long way', done: (s) => s.playing && s.p('vco.range') === 'fine' && s.p('vco.fmamt') >= 0.1 && s.p('vco.fmamt') <= 0.4 },
      { text: 'Switch Bend range to Coarse and set Bend to 12 semitones or more', at: 'vco.range', coach: 'Now it swings by whole semitones', done: (s) => s.playing && s.p('vco.range') === 'coarse' && s.p('vco.fmamt') >= 0.5 },
      { text: 'Slow Rate below 0.5 Hz for an air-raid siren', at: 'lfo.rate', coach: 'Slow it right down', done: (s) => s.playing && s.p('vco.range') === 'coarse' && s.p('lfo.rate') < 0.5 },
    ],
  },
  {
    id: 'shapes', part: 'The slow wave', title: 'Every shape is a gesture',
    rack: rack(SIMPLE, [...ENVELOPED, TO_PITCH], { 'vco.range': 'coarse', 'vco.fmamt': 0.3, 'lfo.rate': 2, 'vco.wave': 'square' }),
    body: `
      <p>On an audio oscillator the wave shape sets the timbre. On an LFO it is slow enough to hear as <b>movement</b>.</p>
      <ul>
        <li><b data-wave="sine">Sine</b>: eases in and out at each end.</li>
        <li><b data-wave="triangle">Triangle</b>: the same trip at a constant speed.</li>
        <li><b data-wave="sawup">Saw up</b>: climbs, then snaps back. Tension, again and again.</li>
        <li><b data-wave="sawdown">Saw down</b>: snaps up, then falls away. Like something being struck.</li>
        <li><b data-wave="square">Pulse</b>: here, there, here, there. Its Width sets how long it stays at each.</li>
        <li><b data-wave="random">Random</b>: a surprise every time. It gets its own lesson soon.</li>
      </ul>
      <p>Pitch makes the shapes easy to hear, so this lesson uses a wide pitch bend.</p>`,
    tasks: [
      { text: 'Hold a note and listen to all six shapes', at: 'lfo.shape', coach: 'Try each one while a note plays', done: (s) => s.count('heard:') >= 6 },
      { text: 'Choose Pulse and turn its Width below 25%', at: 'lfo.width', coach: 'Pick Pulse first. Width then appears here', done: (s) => s.playing && s.p('lfo.shape') === 'square' && s.p('lfo.width') < 0.25 },
    ],
  },
  {
    id: 'pwm', part: 'Destinations', title: 'Pulse width',
    rack: rack(SIMPLE, ENVELOPED, { 'vco.wave': 'square', 'vco.tune': 65.406, 'vco.pwmamt': 0, 'lfo.rate': 0.6, 'lfo.shape': 'triangle' }),
    body: `
      <p>A square wave is high for exactly half of each cycle. That 50% is its <b>pulse width</b>, and you can change it.</p>
      <p>Narrow the pulse and the sound turns thin and nasal, because the recipe of harmonics changes. At 50% every even harmonic is missing. Move away from 50% and they appear. Watch the blue bars.</p>
      <p>Let an LFO do the moving and you have <b>pulse width modulation</b>, or <b>PWM</b>. One oscillator starts to shimmer as if two or three were playing slightly out of tune. It is the sound of countless 1980s string pads.</p>
      <p class="fact">Where to cancel: at a width of 1/3 every 3rd harmonic disappears, at 1/4 every 4th, and so on.</p>`,
    tasks: [
      { text: 'Hold a note and turn Width below 15%. Hear it get thin', at: 'vco.width', coach: 'Turn down slowly, and watch the blue bars grow', done: (s) => s.playing && s.p('vco.width') < 0.15 },
      { text: 'Set Width back to around 50%', at: 'vco.width', coach: 'Double-click a knob to reset it', done: (s) => s.playing && Math.abs(s.p('vco.width') - 0.5) < 0.04 },
      cable(...TO_WIDTH, 'Patch the LFO into PWM', 'Drag to PWM'),
      { text: 'Turn the PWM knob above 60% and hold a low note', at: 'vco.pwmamt', coach: 'More depth, more shimmer', done: (s) => s.playing && s.has(...TO_WIDTH) && s.p('vco.pwmamt') > 0.6 },
    ],
  },
  {
    id: 'cutoff', part: 'Destinations', title: 'Filter: wah and wobble',
    rack: rack(WITH_FILTER, FILTERED, { 'vco.tune': 65.406, 'vcf.cutoff': 450, 'vcf.res': 0.45, 'lfo.rate': 0.4 }),
    body: `
      <p>Point the LFO at the filter’s <b>cutoff</b> and the brightness starts to breathe.</p>
      <p>Slowly, it is a pad that drifts between dark and bright. At a few cycles per second it goes “wah-wah”. With plenty of resonance and a low note, it is the wobble bass that dubstep is built on.</p>
      <p>The dashed line on the Harmonics screen is the filter. Watch it slide.</p>
      <p class="fact">Producers often set the rate to match the song. At 120 beats per minute there are 2 beats per second, so 2 Hz gives one wobble per beat and 4 Hz gives two.</p>`,
    tasks: [
      cable(...TO_FILTER, 'Patch the LFO into the filter’s LFO input', 'Drag to the filter'),
      { text: 'Hold a note and raise LFO amt above 1.5 octaves', at: 'vcf.lfoamt', coach: 'How far should the cutoff swing?', done: (s) => s.playing && s.has(...TO_FILTER) && s.p('vcf.lfoamt') > 1.5 },
      { text: 'Make it wobble: Rate above 3 Hz', at: 'lfo.rate', coach: 'Speed it up', done: (s) => s.playing && s.p('vcf.lfoamt') > 1.5 && s.p('lfo.rate') > 3 },
      { text: 'Try the wobble with a Saw down shape', at: 'lfo.shape', coach: 'Now each wobble has a hard front edge', done: (s) => s.playing && s.p('vcf.lfoamt') > 1 && s.p('lfo.shape') === 'sawdown' },
    ],
  },
  {
    id: 'tremolo', part: 'Destinations', title: 'Volume: tremolo',
    rack: rack(SIMPLE, ENVELOPED, { 'lfo.rate': 5, 'vco.wave': 'triangle' }),
    body: `
      <p>Point the LFO at the <b>volume</b> and you get <b>tremolo</b>: the throb of a vintage guitar amp or an electric piano.</p>
      <p>The envelope still shapes the note as a whole. The tremolo rides on top of it, dipping the level and letting it back up.</p>
      <p>With a pulse shape the sound switches fully on and off. That choppy version is often called a <b>gate</b> effect in dance music.</p>
      <p class="fact"><b>Easily mixed up:</b> vibrato moves the <i>pitch</i> and tremolo moves the <i>volume</i>. The “tremolo arm” on an electric guitar bends the pitch, so it is really a vibrato arm. The name stuck anyway.</p>`,
    tasks: [
      cable(...TO_VOLUME, 'Patch the LFO into the amplifier’s LFO input', 'Drag to the amplifier'),
      { text: 'Hold a note and turn Tremolo above 50%', at: 'vca.amamt', coach: 'How deep should the dips be?', done: (s) => s.playing && s.has(...TO_VOLUME) && s.p('vca.amamt') > 0.5 },
      { text: 'Chop it up: Pulse shape, Tremolo at 90% or more', at: 'lfo.shape', coach: 'Choose Pulse, then turn Tremolo right up', done: (s) => s.playing && s.has(...TO_VOLUME) && s.p('lfo.shape') === 'square' && s.p('vca.amamt') >= 0.9 },
    ],
  },
  {
    id: 'retrigger', part: 'Control', title: 'Retrigger and phase',
    rack: rack(WITH_FILTER, [...FILTERED, TO_FILTER], { 'vco.tune': 65.406, 'vcf.cutoff': 500, 'vcf.res': 0.4, 'vcf.lfoamt': 2.2, 'lfo.shape': 'sawdown', 'lfo.rate': 1.5 }),
    body: `
      <p>Play the same key several times. Each note starts differently: some bright, some dark. The LFO is <b>free running</b>. It ignores your keys, so each note joins it wherever it happens to be.</p>
      <p>Sometimes that is lovely, because no two notes are alike. Sometimes you need every note to hit the same way. Switch <b>Retrigger</b> on and each key press sends the LFO back to its start.</p>
      <p>Where is the start? You choose, with <b>Phase</b>. It is an angle around the cycle: 0° is the beginning, 180° is halfway, and 360° is the beginning again.</p>
      <p class="fact">With Saw down, 0° starts every note bright. 180° starts it half way down. The LFO screen redraws to begin where your notes will.</p>`,
    tasks: [
      { text: 'Tap one key 4 times and compare how each note begins', at: 'kbd', coach: 'Same key, different start each time', onNote: true, done: (s) => s.notes >= 4 },
      { text: 'Switch Retrigger on and tap again', at: 'lfo.retrig', coach: 'Now they should all match', onNote: true, done: (s) => s.p('lfo.retrig') === 'on' },
      { text: 'Set Phase near 180° and play. The note now starts darker', at: 'lfo.phase', coach: 'Watch the LFO screen shift as you turn', onNote: true, done: (s) => s.p('lfo.retrig') === 'on' && Math.abs(s.p('lfo.phase') - 180) < 25 },
      { text: 'Turn Rate below 0.4 Hz and hold a note', at: 'lfo.rate', coach: 'A retriggered slow LFO acts like an extra envelope', onNote: true, done: (s) => s.p('lfo.retrig') === 'on' && s.p('lfo.rate') < 0.4 },
    ],
  },
  {
    id: 'random', part: 'Control', title: 'Random, and smoothing it',
    rack: rack(WITH_FILTER, [...FILTERED, TO_FILTER], { 'vcf.cutoff': 700, 'vcf.res': 0.6, 'vcf.lfoamt': 2.5, 'lfo.shape': 'random', 'lfo.rate': 7 }),
    body: `
      <p>The <b>random</b> shape picks a new value every cycle and holds it until the next. On hardware this is called <b>sample and hold</b>: measure a noisy signal, keep that reading, repeat.</p>
      <p>Send it to a resonant filter and you have the sound of every thinking computer in 1970s science fiction.</p>
      <p>Those jumps can be too abrupt. A <b>slew limiter</b> sets a top speed for how fast a signal may change, so jumps turn into slides. <b>Slew</b> is the time needed to cross the full range.</p>
      <p>Turn it far enough and the LFO never quite reaches a value before the next one is chosen. What is left is a slow, natural drift. A little of that on pitch makes a perfect digital oscillator feel like an old analog one.</p>
      <p class="fact">You may know slew by another name. Applied to the keyboard’s pitch, it is called <b>glide</b> or <b>portamento</b>.</p>`,
    tasks: [
      { text: 'Hold a note and listen to the computer think', at: 'kbd', coach: 'Hold a key, or use the Hold button', onNote: true, done: (s) => s.p('lfo.shape') === 'random' },
      { text: 'Raise Slew above 200 ms and watch the steps become slopes', at: 'lfo.slew', coach: 'Turn up slowly and watch the screen', done: (s) => s.playing && s.p('lfo.slew') > 0.2 },
      { text: 'Make analog drift: patch the LFO into Pitch, Rate under 2 Hz, Slew over 400 ms, Bend under 20 cents', at: 'lfo.out', coach: 'One output can feed several inputs. Try Pitch as well', done: (s) => s.playing && s.has(...TO_PITCH) && s.p('lfo.rate') < 2 && s.p('lfo.slew') > 0.4 && s.p('vco.range') === 'fine' && s.p('vco.fmamt') > 0 && s.p('vco.fmamt') < 0.2 },
    ],
  },
  {
    id: 'play-lfo', part: 'Play', title: 'Everything moves',
    rack: rack(ALL, FULL),
    recipes: true,
    body: `
      <p>You now have two ways to bring a patch to life:</p>
      <ul>
        <li><b>Envelopes</b> happen once per note.</li>
        <li><b>LFOs</b> keep going round.</li>
      </ul>
      <p>One LFO output can feed several inputs at once, and each destination has its own amount.</p>
      <p>Load a recipe, play it, and work out which cable is responsible for what you hear. Pulling a cable out is a good way to find out.</p>
      <p class="fact">Next comes <b>Modular</b>, where an LFO can also keep time. Later, in <b>Effects</b>, you will find that chorus, flanger and phaser are this same idea: an LFO, pointed at a copy of the sound.</p>`,
    tasks: [
      { text: 'Play notes with 3 different recipes', at: 'recipes', coach: 'Pick one and play', done: (s) => s.count('played:') >= 3 },
      { text: 'Plug the LFO in somewhere new', at: 'lfo.out', coach: 'What else could this move?', done: (s) => s.seen('repatched') },
    ],
  },
];

const recipe = (name, why, extra, params) => ({ name, why, cables: [...FULL, ...extra], params: { ...CLEAN, ...params } });

export const LFO_RECIPES = [
  recipe('80s strings', 'PWM does the work: a slow triangle moves the pulse width, and one oscillator sounds like an ensemble.', [TO_WIDTH],
    { 'vco.wave': 'square', 'vco.pwmamt': 0.8, 'lfo.shape': 'triangle', 'lfo.rate': 0.7, 'vcf.cutoff': 2200, 'vcf.slope': 12, ...env('env', 'ADSR', 0.5, 0.5, 0.9, 1.4) }),
  recipe('Wobble bass', 'A sine on the cutoff, with resonance and a low note. Retrigger keeps the wobble in step with your playing.', [TO_FILTER],
    { 'vco.tune': 65.406, 'vcf.cutoff': 420, 'vcf.res': 0.5, 'vcf.lfoamt': 2.4, 'lfo.rate': 4, 'lfo.retrig': 'on', 'lfo.phase': 270 }),
  recipe('Lead with vibrato', 'A gentle sine on pitch, a few cents wide. Turn Bend to zero and notice how stiff the note becomes.', [TO_PITCH],
    { 'vco.fmamt': 0.22, 'lfo.rate': 5.6, 'vcf.cutoff': 1600, 'vcf.amt': 1.5, ...env('env', 'ADSR', 0.04, 0.3, 0.9, 0.3) }),
  recipe('Tremolo piano', 'The envelope fades like a struck string while the LFO throbs underneath it.', [TO_VOLUME],
    { 'vco.wave': 'triangle', 'vca.amamt': 0.6, 'lfo.rate': 5.2, 'vcf.cutoff': 3000, ...env('env', 'ADSR', 0.003, 2.6, 0, 0.6) }),
  recipe('Thinking computer', 'Random steps on a resonant filter. Add some Slew and it calms down.', [TO_FILTER],
    { 'vco.wave': 'square', 'vcf.cutoff': 800, 'vcf.res': 0.7, 'vcf.lfoamt': 2.6, 'lfo.shape': 'random', 'lfo.rate': 9 }),
  recipe('Power-up', 'Saw up on a coarse pitch bend, retriggered so that every key press starts at the bottom.', [TO_PITCH],
    { 'vco.wave': 'square', 'vco.width': 0.25, 'vco.range': 'coarse', 'vco.fmamt': 0.5, 'lfo.shape': 'sawup', 'lfo.rate': 5, 'lfo.retrig': 'on', 'vcf.cutoff': 9000 }),
];
