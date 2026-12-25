// The modulation course. It is written the same way as lessons.js, and uses the same synth.

import { cable, ENVELOPED, FILTERED, FULL, env } from './lessons.js';

// atv: the attenuverter that sits between the LFO and the oscillator
const SIMPLE = ['vco', 'vca', 'out', 'keys', 'wheels', 'lfo', 'env'];
const WITH_FILTER = ['vco', 'vcf', 'vca', 'out', 'keys', 'wheels', 'lfo', 'env'];
const ALL = ['vco', 'vcf', 'vca', 'out', 'keys', 'wheels', 'lfo', 'fenv', 'env'];

const TO_PITCH = [['lfo.out', 'atv.in1'], ['atv.out1', 'vco.fm']];
const TO_WIDTH = [['lfo.out', 'atv.in1'], ['atv.out1', 'vco.pwm']];
const patched = (s, cables) => cables.every((c) => s.has(...c));
const TO_FILTER = ['lfo.out', 'vcf.lfo'];
const TO_VOLUME = [['lfo.out', 'atv.in1'], ['atv.out1', 'vca2.cv']];
const SECOND_AMP = [['vca.out', 'vca2.in'], ['vca2.out', 'out.in']];

// Every lesson starts from here, so nothing is left over from the lesson before.
export const CLEAN = {
  'vco.wave': 'sawtooth', 'vco.tune': 130.813, 'vco.width': 0.5, 'atv.amt1': 0, 'atv.amt2': 0, 'atv.offset1': 0, 'atv.offset2': 0,
  'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 1200, 'vcf.res': 0.1, 'vcf.amt': 0, 'vcf.lfoamt': 0, 'vcf.track': 0,
  'vca.level': 0.8, 'vca2.level': 1,
  'lfo.shape': 'sine', 'lfo.rate': 5, 'lfo.width': 0.5, 'lfo.slew': 0, 'lfo.phase': 0, 'lfo.retrig': 'off', 'vco.restart': 'off',
  ...env('env', 'ADSR', 0.01, 0.3, 0.85, 0.25), ...env('fenv', 'ADSR', 0.004, 0.4, 0.3, 0.3),
};
const rack = (modules, cables, params = {}) => ({ modules, cables, params: { ...CLEAN, ...params } });

export const LFO_LESSONS = [
  {
    id: 'meet', part: 'The slow wave', title: 'Meet the LFO',
    rack: rack(SIMPLE, ENVELOPED, { 'lfo.rate': 0.5 }),
    body: `
      <p>Until now, a knob only moved when you turned it or when an envelope pushed it. Letting one signal move another part of the synth is called <b>modulation</b>.</p>
      <p>An envelope runs once per note. An <b>LFO</b>, or <b>Low-Frequency Oscillator</b>, repeats for as long as you like. It is the same kind of wave as your main oscillator, only slowed down to a few cycles per second.</p>
      <p>You do not listen to an LFO. You patch it into something and hear <i>that</i> move.</p>
      <p class="fact">Three questions describe any modulation: <b>what</b> is moving, <b>how fast</b> (Rate) and <b>how far</b> (how many volts arrive). This lesson plays with the first two. The next one is about the third.</p>`,
    tasks: [
      cable('lfo.out', 'vco.fm', 'Patch the LFO into the oscillator’s FM input', 'Drag this to FM'),
      { text: 'Hold a note and follow the dot on the LFO screen with your ear', at: 'kbd', coach: 'Hold any key. The Hold button keeps it going', onNote: true, done: (s) => s.has('lfo.out', 'vco.fm') },
      { text: 'Raise Rate to between 5 and 7 Hz. A singer’s vibrato is this fast, but nowhere near this wide', at: 'lfo.rate', coach: 'Turn this up while a note plays', done: (s) => s.playing && s.p('lfo.rate') >= 5 && s.p('lfo.rate') <= 7 },
      { text: 'Now push Rate past 25 Hz, until the wobble turns into a rough tone', at: 'lfo.rate', coach: 'All the way up', done: (s) => s.playing && s.p('lfo.rate') > 25 },
    ],
  },
  {
    id: 'pitch', part: 'The slow wave', title: 'How far? The attenuverter',
    rack: rack([...SIMPLE, 'atv'], [...ENVELOPED, ['lfo.out', 'vco.fm']], { 'lfo.rate': 5.5 }),
    body: `
      <p>Hold a note. The pitch swings a whole octave up and a whole octave down, because the LFO sends −1 to +1 volt and the oscillator follows <b>one volt per octave</b>. An oscillator does what the voltage says. To bend it less, send it <i>less voltage</i>.</p>
      <p>That is the job of an <b>attenuverter</b>. The name joins two others:</p>
      <ul>
        <li>an <b>attenuator</b> makes a signal smaller</li>
        <li>an <b>inverter</b> turns it upside down</li>
      </ul>
      <p>The knob multiplies. All the way right is × 1, the middle is × 0, and all the way left is × −1. A semitone is 1/12 volt, so here about 8% bends one semitone each way.</p>
      <ul>
        <li><b>A few percent</b> is <b>vibrato</b>: one note, played with feeling. Players measure it in <b>cents</b>, 100 to a semitone. 1% is 12 cents.</li>
        <li><b>Half or more</b> stops sounding like one note. It becomes a siren or an arcade machine.</li>
      </ul>
      <p>On its screen, the dim line is what goes in and the bright line is what comes out.</p>
      <p class="fact">On real gear you need this even more, since many LFOs swing 5 volts each way: ten octaves in all. Some oscillators have a small attenuator beside their FM input, and the filter’s <b>Env amt</b> is a built-in attenuverter. When a module has none, you patch one in. <b>Tip:</b> if tiny amounts are fiddly, go through both halves. 20% of 20% is 4%.</p>`,
    tasks: [
      cable('lfo.out', 'atv.in1', 'Patch the LFO into the attenuverter’s In 1', 'First stop'),
      cable('atv.out1', 'vco.fm', 'Patch Out 1 into FM. It replaces the direct cable', 'And on to the oscillator'),
      { text: 'Hold a note and turn Amount 1 to between +1% and +4% for a gentle vibrato', at: 'atv.amt1', coach: 'A little goes a long way', done: (s) => s.playing && patched(s, TO_PITCH) && s.p('atv.amt1') >= 0.01 && s.p('atv.amt1') <= 0.04 },
      { text: 'Turn it past +50% and slow Rate below 0.5 Hz for an air-raid siren', at: 'atv.amt1', coach: 'More volts, further to swing', done: (s) => s.playing && patched(s, TO_PITCH) && s.p('atv.amt1') > 0.5 && s.p('lfo.rate') < 0.5 },
      { text: 'Choose the Saw up shape, then turn Amount 1 below −50%. The climb becomes a fall', at: 'atv.amt1', coach: 'Past the middle, the signal turns over', done: (s) => s.playing && patched(s, TO_PITCH) && s.p('lfo.shape') === 'sawup' && s.p('atv.amt1') < -0.5 },
    ],
  },
  {
    id: 'shapes', part: 'The slow wave', title: 'Every shape is a gesture',
    rack: rack([...SIMPLE, 'atv'], [...ENVELOPED, ...TO_PITCH], { 'atv.amt1': 0.58, 'lfo.rate': 2, 'vco.wave': 'square' }),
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
      <p>Pitch makes the shapes easy to hear, so the attenuverter is already patched and turned up to about 7 semitones.</p>`,
    tasks: [
      { text: 'Hold a note and listen to all six shapes', at: 'lfo.shape', coach: 'Try each one while a note plays', done: (s) => s.count('heard:') >= 6 },
      { text: 'Choose Pulse and turn its Width below 25%', at: ['lfo.width', 'lfo.shape'], coach: 'Pick Pulse, then turn its Width down', done: (s) => s.playing && s.p('lfo.shape') === 'square' && s.p('lfo.width') < 0.25 },
    ],
  },
  {
    id: 'pwm', part: 'Destinations', title: 'Pulse width',
    rack: rack([...SIMPLE, 'atv'], ENVELOPED, { 'vco.wave': 'square', 'vco.tune': 65.406, 'lfo.rate': 0.6, 'lfo.shape': 'triangle' }),
    body: `
      <p>A square wave is high for exactly half of each cycle. That 50% is its <b>pulse width</b>, and you can change it.</p>
      <p>Narrow the pulse and the sound turns thin and nasal, because the recipe of harmonics changes. At 50% every even harmonic is missing. Move away from 50% and they appear. Watch the blue bars.</p>
      <p>Let an LFO do the moving and you have <b>pulse width modulation</b>, or <b>PWM</b>. One oscillator starts to shimmer as if two or three were playing slightly out of tune. It is the sound of countless 1980s string pads.</p>
      <p>The voltage at <b>PWM</b> is added to the Width knob: half a volt adds 50%. A full-size LFO goes far beyond that. At 0% or 100% there is no pulse left, so the sound drops out. An attenuverter keeps the swing inside the limits. Starting from 50%, about 40% is a wide sweep that never cuts out.</p>
      <p class="fact">Where to cancel: at a width of 1/3 every 3rd harmonic disappears, at 1/4 every 4th, and so on.</p>`,
    tasks: [
      { text: 'Hold a note and turn Width below 15%. Hear it get thin', at: 'vco.width', coach: 'Turn down slowly, and watch the blue bars grow', done: (s) => s.playing && s.p('vco.width') < 0.15 },
      { text: 'Set Width back to around 50%', at: 'vco.width', coach: 'Double-click a knob to reset it', done: (s) => s.playing && s.seen('thin') && Math.abs(s.p('vco.width') - 0.5) < 0.04 },
      { ...cable('lfo.out', 'vco.pwm', 'Patch the LFO straight into PWM and hold a note. The sound keeps dropping out', 'Drag to PWM, then hold a note'), done: (s) => s.playing && s.has('lfo.out', 'vco.pwm') },
      cable('lfo.out', 'atv.in1', 'Tame it: patch the LFO into the attenuverter’s In 1', 'Make the voltage smaller first'),
      cable('atv.out1', 'vco.pwm', 'Patch Out 1 into PWM', 'It replaces the direct cable'),
      { text: 'Hold a low note and turn Amount 1 to between 25% and 45%', at: 'atv.amt1', coach: 'More depth, more shimmer', done: (s) => s.playing && patched(s, TO_WIDTH) && Math.abs(s.p('atv.amt1')) >= 0.25 && Math.abs(s.p('atv.amt1')) <= 0.45 },
    ],
  },
  {
    id: 'cutoff', part: 'Destinations', title: 'Filter: wah and wobble',
    rack: rack(WITH_FILTER, FILTERED, { 'vco.tune': 65.406, 'vcf.cutoff': 450, 'vcf.res': 0.45, 'lfo.rate': 0.4 }),
    body: `
      <p>Point the LFO at the filter’s <b>cutoff</b> and the brightness starts to breathe.</p>
      <p>Slowly, it is a pad that drifts between dark and bright. At a few cycles per second it goes “wah-wah”. With plenty of resonance and a low note, it is the wobble bass that dubstep is built on.</p>
      <p>The dashed line on the Harmonics screen is the filter. Watch it slide.</p>
      <p>There is no attenuverter on the bench this time. Like many real filters, this one has an attenuator built in next to its input: <b>LFO amt</b>.</p>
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
    rack: rack(['vco', 'vca', 'vca2', 'out', 'keys', 'lfo', 'atv', 'offset', 'env'],
      [...ENVELOPED.filter(([, to]) => to !== 'out.in'), ...SECOND_AMP], { 'lfo.rate': 5, 'vco.wave': 'triangle', 'vca2.level': 1 }),
    body: `
      <p>Point the LFO at the <b>volume</b> and you get <b>tremolo</b>: the throb of a vintage guitar amp or an electric piano.</p>
      <p>The amplifier’s CV input already has a cable in it, from the envelope. So send the sound through a <b>second amplifier</b>. The first shapes the note as a whole, and the second lets the LFO dip it. It stays shut, and silent, until a voltage arrives at its CV.</p>
      <p>An amplifier only understands 0 volts (silent) up to 1 volt (full). The LFO spends half its time <i>below</i> zero, so on its own it cuts every other half-cycle to silence. Two knobs on the attenuverter fix that:</p>
      <ul>
        <li><b>Amount</b> makes the swing smaller. That is the <b>depth</b> of the tremolo.</li>
        <li><b>Offset</b> adds a steady voltage, which lifts the whole swing above zero. That is the <b>average volume</b>.</li>
      </ul>
      <p>With an Offset of 0.7 V and 25%, the volume moves between 0.45 and 0.95. Watch the bright line rise on the attenuverter’s screen.</p>
      <p class="fact"><b>Easily mixed up:</b> vibrato moves the <i>pitch</i> and tremolo moves the <i>volume</i>. The “tremolo arm” on an electric guitar bends the pitch, so it is really a vibrato arm. The name stuck anyway.</p>`,
    tasks: [
      { ...cable('lfo.out', 'vca2.cv', 'Patch the LFO straight into Amplifier 2’s CV and hold a note. Half of every cycle is missing', 'Drag to CV, then hold a note'), done: (s) => s.playing && s.has('lfo.out', 'vca2.cv') },
      cable('lfo.out', 'atv.in1', 'Now go through the attenuverter: LFO into In 1', 'Make it smaller first'),
      cable('atv.out1', 'vca2.cv', 'Patch Out 1 into Amplifier 2’s CV. Silence, because both knobs are at zero', 'It replaces the direct cable'),
      { text: 'Hold a note and raise Offset 1 to between 0.6 and 0.8 V. The note comes back, steady', at: 'atv.offset1', coach: 'This opens the amplifier', done: (s) => s.playing && patched(s, TO_VOLUME) && s.p('atv.offset1') >= 0.6 && s.p('atv.offset1') <= 0.8 },
      { text: 'Turn Amount 1 to between 15% and 35% for a gentle throb', at: 'atv.amt1', coach: 'How deep should the dips be?', done: (s) => s.playing && patched(s, TO_VOLUME) && Math.abs(s.p('atv.amt1')) >= 0.15 && Math.abs(s.p('atv.amt1')) <= 0.35 && s.p('atv.offset1') >= 0.5 },
      { text: 'Chop it up: Pulse shape, with Amount 1 near 50% and Offset 1 near 0.5 V. That is the “gate” effect of dance music', at: 'lfo.shape', coach: 'Pulse swings from 0 to 1 now: off, on, off, on', done: (s) => s.playing && patched(s, TO_VOLUME) && s.p('lfo.shape') === 'square' && Math.abs(Math.abs(s.p('atv.amt1')) - 0.5) < 0.08 && Math.abs(s.p('atv.offset1') - 0.5) < 0.08 },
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
    rack: rack([...WITH_FILTER, 'atv'], [...FILTERED, TO_FILTER, ['atv.out1', 'vco.fm']], { 'atv.amt1': 0.01, 'vcf.cutoff': 700, 'vcf.res': 0.6, 'vcf.lfoamt': 2.5, 'lfo.shape': 'random', 'lfo.rate': 7 }),
    body: `
      <p>The <b>random</b> shape picks a new value every cycle and holds it until the next. On hardware this is called <b>sample and hold</b>: measure a noisy signal, keep that reading, repeat.</p>
      <p>Send it to a resonant filter and you have the sound of every thinking computer in 1970s science fiction.</p>
      <p>Those jumps can be too abrupt. A <b>slew limiter</b> sets a top speed for how fast a signal may change, so jumps turn into slides. <b>Slew</b> is the time needed to cross the full range.</p>
      <p>Turn it far enough and the LFO never quite reaches a value before the next one is chosen. What is left is a slow, natural drift. A little of that on pitch makes a perfect digital oscillator feel like an old analog one.</p>
      <p class="fact">You may know slew by another name. Applied to the keyboard’s pitch, it is called <b>glide</b> or <b>portamento</b>.</p>`,
    tasks: [
      { text: 'Hold a note and listen to the computer think', at: 'kbd', coach: 'Hold a key, or use the Hold button', onNote: true, done: (s) => s.p('lfo.shape') === 'random' },
      { text: 'Raise Slew above 200 ms and watch the steps become slopes', at: 'lfo.slew', coach: 'Turn up slowly and watch the screen', done: (s) => s.playing && s.p('lfo.slew') > 0.2 },
      cable('lfo.out', 'atv.in1', 'Patch the LFO into the attenuverter as well. It is set to 1% and already goes to FM', 'One output can feed several inputs'),
      { text: 'Make analog drift: Rate under 2 Hz, Slew over 400 ms, Amount 1 under 2%', at: 'lfo.slew', coach: 'Slow and smooth', done: (s) => s.playing && patched(s, TO_PITCH) && s.p('lfo.rate') < 2 && s.p('lfo.slew') > 0.4 && s.p('atv.amt1') !== 0 && Math.abs(s.p('atv.amt1')) < 0.02 },
    ],
  },
  {
    id: 'keytracker', part: 'Control', title: 'Let the keys do the turning',
    rack: rack(['keys', 'track', 'vco', 'vca', 'env', 'echo', 'out'],
      [['vco.out', 'vca.in'], ['vca.out', 'echo.in'], ['echo.out', 'out.in'], ['keys.pitch', 'vco.voct'], ['keys.gate', 'env.gate'], ['env.out', 'vca.cv']],
      { 'track.shape': 'line', 'track.amount': 0, 'track.pivot': 48, 'echo.time': 0.3, 'echo.fb': 0.6, 'echo.mix': 0.7, 'vca.level': 0.65, ...env('env', 'ADSR', 0.002, 0.12, 0, 0.08) }),
    body: `
      <p>In <a href="./">Synthesis</a>, key tracking moved the filter’s cutoff. Nothing says it has to stop there. “Which key?” is a voltage like any other, so it can control anything with an input.</p>
      <p>Here it controls a <b>delay</b>, which repeats each note. Its <b>Time</b> input sets the gap between repeats: each volt up doubles the gap, each volt down halves it.</p>
      <p>The <b>Key tracker</b> sits in between and decides <i>how</i> the keys count:</p>
      <ul>
        <li><b>Amount</b>: how strongly, and in which direction.</li>
        <li><b>Pivot</b>: the key that changes nothing. Everything is measured from there.</li>
        <li><b>Response</b>: <b>Line</b> follows the keys evenly. <b>Split</b> gives the two halves of the keyboard one setting each. <b>V</b> counts only the distance from the pivot.</li>
      </ul>
      <p>Its screen is a map of the keyboard: low keys on the left, the voltage they send going up. The dot is the key you played.</p>
      <p class="fact">Good places to send it on other synths: envelope Decay, so high notes ring for less time, as piano strings do. Or vibrato depth, or the position of a note between left and right.</p>`,
    tasks: [
      cable('keys.pitch', 'track.in', 'Patch Pitch CV into the Key tracker', 'It can feed the oscillator and this too'),
      cable('track.out', 'echo.cv', 'Patch the Key tracker into the delay’s Time', 'Keys now set the gap between repeats'),
      { text: 'Turn Amount to −50% or lower and tap keys an octave apart. High notes repeat faster', at: 'track.amount', coach: 'Turn it below zero, then tap low and high', onNote: true, done: (s) => s.has('keys.pitch', 'track.in') && s.has('track.out', 'echo.cv') && s.p('track.amount') <= -0.5 && s.octave() },
      { text: 'Turn Amount above +50% and tap again. Now it is the low notes', at: 'track.amount', coach: 'The line on its screen flips over', onNote: true, done: (s) => s.has('track.out', 'echo.cv') && s.p('track.amount') > 0.5 },
      { text: 'Choose Split and tap keys on both sides of the pivot', at: 'track.shape', coach: 'Two halves, two speeds', onNote: true, done: (s) => s.has('track.out', 'echo.cv') && s.p('track.shape') === 'split' && Math.abs(s.p('track.amount')) > 0.3 },
    ],
  },
  {
    id: 'play-lfo', part: 'Play', title: 'Everything moves',
    rack: rack([...ALL, 'atv', 'offset', 'vca2', 'restart'], FULL),
    recipes: true,
    body: `
      <p>You now have two ways to bring a patch to life:</p>
      <ul>
        <li><b>Envelopes</b> happen once per note.</li>
        <li><b>LFOs</b> keep going round.</li>
      </ul>
      <p>One LFO output can feed several inputs at once, and each can get its own amount. The filter has a knob for that. For anything else, use the attenuverter: with two halves you can send the same LFO to FM and PWM, one gently and one upside down.</p>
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
  recipe('80s strings', 'PWM does the work: a slow triangle moves the pulse width, and one oscillator sounds like an ensemble.', TO_WIDTH,
    { 'vco.wave': 'square', 'atv.amt1': 0.38, 'lfo.shape': 'triangle', 'lfo.rate': 0.7, 'vcf.cutoff': 2200, 'vcf.slope': 12, ...env('env', 'ADSR', 0.5, 0.5, 0.9, 1.4) }),
  recipe('Wobble bass', 'A sine on the cutoff, with resonance and a low note. Retrigger keeps the wobble in step with your playing.', [TO_FILTER],
    { 'vco.tune': 65.406, 'vcf.cutoff': 420, 'vcf.res': 0.5, 'vcf.lfoamt': 2.4, 'lfo.rate': 4, 'lfo.retrig': 'on', 'lfo.phase': 270 }),
  recipe('Lead with vibrato', 'A gentle sine on pitch, cut down to 2% by the attenuverter. Turn Amount 1 to zero and notice how stiff the note becomes.', TO_PITCH,
    { 'atv.amt1': 0.02, 'lfo.rate': 5.6, 'vcf.cutoff': 1600, 'vcf.amt': 1.5, ...env('env', 'ADSR', 0.04, 0.3, 0.9, 0.3) }),
  recipe('Tremolo piano', 'The envelope fades like a struck string while the LFO throbs underneath it. That takes a second amplifier, held open by the attenuverter’s Offset.', [...SECOND_AMP, ...TO_VOLUME],
    { 'vco.wave': 'triangle', 'atv.amt1': 0.3, 'atv.offset1': 0.7, 'lfo.rate': 5.2, 'vcf.cutoff': 3000, ...env('env', 'ADSR', 0.003, 2.6, 0, 0.6) }),
  recipe('Thinking computer', 'Random steps on a resonant filter. Add some Slew and it calms down.', [TO_FILTER],
    { 'vco.wave': 'square', 'vcf.cutoff': 800, 'vcf.res': 0.7, 'vcf.lfoamt': 2.6, 'lfo.shape': 'random', 'lfo.rate': 9 }),
  recipe('Power-up', 'Saw up straight into FM, with no attenuverter: the full octave each way. Retriggered, so every key press starts at the bottom.', [['lfo.out', 'vco.fm']],
    { 'vco.wave': 'square', 'vco.width': 0.25, 'lfo.shape': 'sawup', 'lfo.rate': 5, 'lfo.retrig': 'on', 'vcf.cutoff': 9000 }),
];
