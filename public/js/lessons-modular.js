// The modular course: what the modules, jacks and signals are, and how to combine them.
// Written the same way as lessons.js, on the same synth with more modules.

import { cable, ENVELOPED, FILTERED, env } from './lessons.js';
import { CLEAN as PLAIN } from './lessons-lfo.js';

// Every lesson starts from here, so nothing is left over from the lesson before.
export const CLEAN = {
  ...PLAIN, 'vco2.wave': 'sine', 'vco2.tune': 220, 'clock.tempo': 120, 'vcf.cutoff': 1500,
  ...Object.fromEntries([0, 3, 7, 12, 10, 7, 3, 5].map((v, i) => [`seq.s${i + 1}`, v])),
};
const rack = (modules, cables, params = {}) => ({ modules, cables, params: { ...CLEAN, ...params } });

const SPEAK = [['vco.out', 'vca.in'], ['vca.out', 'out.in'], ['env.out', 'vca.cv']];
const SEQUENCED = [...SPEAK, ['seq.pitch', 'vco.voct'], ['seq.gate', 'env.gate']];
const bends = (s) => s.has('vco2.out', 'atv.in1') && s.has('atv.out1', 'vco.fm');
const SHORT = env('env', 'ADSR', 0.003, 0.15, 0.5, 0.08);

export const MODULAR_LESSONS = [
  {
    id: 'what', part: 'The system', title: 'A synth in pieces',
    rack: rack(['vco', 'vcf', 'vca', 'out', 'keys', 'env'], FILTERED, { 'vcf.cutoff': 900 }),
    body: `
      <p>Every synth contains the blocks you have met: oscillator, filter, amplifier, envelope. They differ in who decides how the blocks are connected.</p>
      <ul>
        <li><b>Hardwired</b>: the factory chose the connections. Quick and dependable.</li>
        <li><b>Semi-modular</b>: the factory chose, but patch points let you overrule it. The Moog Matriarch works this way.</li>
        <li><b>Modular</b>: nothing is connected until you connect it. You also choose which modules to buy, and from whom.</li>
      </ul>
      <p>The most common modular format today is <b>Eurorack</b>: small modules that share a case and a power supply, joined by 3.5 mm cables.</p>
      <p>The coloured line along the top tells you what <b>type</b> of module it is. The colour of a cable tells you something else: what kind of <b>signal</b> is inside.</p>
      <p class="fact">This bench is yours to arrange. Your layout is remembered, and <b>Tidy up</b> undoes it.</p>`,
    tasks: [
      { text: 'Drag a module by its title bar to a new place', at: 'vcf.title', coach: 'Drag this bar', done: (s) => s.seen('moved') },
      { text: 'Turn a module with the ↻ button in its title bar, so its jacks move to another edge', at: 'env.title', coach: 'Point here, then press ↻', done: (s) => s.seen('turned') },
      { text: 'Press Minimize to see only names, jacks and cables', at: 'rack.mini', coach: 'Shrink everything', done: (s) => s.seen('shrunk') },
      { text: 'Bring the knobs back, then play a note', at: 'rack.mini', coach: 'Press it again, then play', onNote: true, done: (s) => s.seen('grown') },
    ],
  },
  {
    id: 'io', part: 'The system', title: 'Inputs and outputs',
    rack: rack(['vco', 'vca', 'out', 'keys', 'env'], []),
    body: `
      <p>Every jack is one of two things, and mixing them up is the most common reason a patch stays silent.</p>
      <ul>
        <li>An <b>output</b> sends a signal out. It is always sending, even with nothing plugged in.</li>
        <li>An <b>input</b> listens. It does something with whatever arrives.</li>
      </ul>
      <p>On a real panel both are the same round hole, so makers mark them. Moog prints <b>inputs</b> in white on the black panel and <b>outputs</b> <span class="out-label">the other way round</span>, black on white. This bench does the same.</p>
      <p>Three rules cover almost everything:</p>
      <ol>
        <li>A cable runs from an output to an input.</li>
        <li>One output may feed many inputs.</li>
        <li>One input takes one cable. To combine signals you need a <b>mixer</b>.</li>
      </ol>
      <p class="fact">When a patch is silent, start at the speaker and walk backwards. What feeds this input? What feeds <i>that</i> module?</p>`,
    tasks: [
      { text: 'Try to join two outputs, and read what happens', at: 'vco.out', coach: 'Drag this to the amplifier’s Out', done: (s) => s.seen('refused:out') },
      { text: 'Patch the sound: Oscillator → Amplifier → Speaker', at: 'vco.out', coach: 'Output to input, twice', done: (s) => s.has('vco.out', 'vca.in') && s.has('vca.out', 'out.in') },
      { text: 'Patch the control: Gate CV → Amp envelope → Amplifier’s CV', at: 'keys.gate', coach: 'Again, output to input', done: (s) => s.has('keys.gate', 'env.gate') && s.has('env.out', 'vca.cv') },
      { text: 'Add Pitch CV into V/Oct, then play a tune', at: 'keys.pitch', coach: 'One more cable, then play', onNote: true, done: (s) => s.has('keys.pitch', 'vco.voct') && s.has('vca.out', 'out.in') && s.has('env.out', 'vca.cv') },
    ],
  },
  {
    id: 'signals', part: 'Signals', title: 'Five kinds of signal',
    rack: rack(['vco', 'vca', 'out', 'lfo', 'keys', 'clock', 'env'], []),
    body: `
      <p>Inside every cable is the same thing: a voltage that changes over time. What we name it depends on the job it does.</p>
      <ul>
        <li><b class="sig audio">Audio</b>: fast enough to hear. The sound itself.</li>
        <li><b class="sig pitch">V/Oct</b>: how high? One volt per octave, so it has to be accurate. An error of 1/12 volt is a whole semitone.</li>
        <li><b class="sig gate">Gate</b>: on or off? High while a note is held. A very short gate is called a <b>trigger</b>.</li>
        <li><b class="sig cv">Modulation</b>: how much? A shape that moves a knob for you, from an envelope, LFO or wheel.</li>
        <li><b class="sig clock">Clock</b>: when? A steady row of pulses that keeps machines in time.</li>
      </ul>
      <p>In Eurorack, audio usually swings about 5 volts either side of zero, and a gate rises from 0 to 5 volts or more.</p>
      <p class="fact">On real gear a cable’s colour means nothing, because any cable can carry any signal. Many players still pick colours by job, for the same reason we do: you can read the patch at a glance.</p>`,
    tasks: [
      { text: 'Make a patch with three colours in it: audio, gate and V/Oct', at: 'keys.gate', coach: 'Build the patch from the last lesson', done: (s) => ['audio', 'gate', 'pitch'].every((k) => s.kinds().includes(k)) },
      { text: 'Add a green modulation cable from the LFO', at: 'lfo.out', coach: 'Try FM or PWM', done: (s) => s.kinds().includes('cv') && s.fromHas('lfo.out') },
      { text: 'Get all five colours on the bench at once', at: 'clock.x2', coach: 'A clock can open an envelope too. Try its Gate', done: (s) => s.kinds().length >= 5 || (s.kinds().includes('clock') && s.kinds().length >= 4) },
    ],
  },
  {
    id: 'rates', part: 'Signals', title: 'Audio rate and control rate',
    rack: rack(['vco', 'vco2', 'atv', 'vca', 'out', 'keys', 'env'], ENVELOPED, { 'vco.wave': 'sine', 'vco.tune': 261.626, 'vco2.tune': 5, 'atv.amt1': 0.2 }),
    body: `
      <p>We talk about “sound” and “control” signals as if they were different things. The only real difference is <b>speed</b>.</p>
      <ul>
        <li>Below about 20 cycles a second you hear a <b>movement</b>. That is <b>control rate</b>.</li>
        <li>Above it, your ear joins the cycles into a <b>tone</b>. That is <b>audio rate</b>.</li>
      </ul>
      <p>An LFO is an oscillator running slowly. An oscillator is an LFO running fast. On a modular synth you may use either one as the other.</p>
      <p>Something surprising happens when one oscillator bends another at audio rate. You no longer hear the bending. You hear <b>new frequencies</b>, called <b>sidebands</b>, that were in neither wave. This is <b>frequency modulation</b>, or <b>FM</b>.</p>
      <p class="fact">Real inputs are not all quick enough for this. Many modules mark the ones that are, and some digital modules read slow CV only about a thousand times a second.</p>`,
    tasks: [
      cable('vco2.out', 'atv.in1', 'Patch Oscillator 2 into the attenuverter, which is set to 20%', 'An audio output, used as control'),
      cable('atv.out1', 'vco.fm', 'Patch Out 1 into the first oscillator’s FM input', 'One oscillator moves the other'),
      { text: 'Hold a note. At 5 Hz you hear vibrato', at: 'kbd', coach: 'Hold a key, or press Hold', onNote: true, done: (s) => bends(s) && s.p('vco2.tune') < 15 },
      { text: 'Raise Oscillator 2’s Tune slowly past 100 Hz. The wobble turns into a new sound', at: 'vco2.tune', coach: 'Up slowly. Listen near 20 Hz', done: (s) => s.playing && bends(s) && s.p('vco2.tune') > 100 },
      { text: 'Turn Amount 1 past 70% and watch sidebands fill the Harmonics screen', at: 'atv.amt1', coach: 'More volts, more sidebands', done: (s) => s.playing && bends(s) && s.p('vco2.tune') > 100 && s.p('atv.amt1') > 0.7 },
    ],
  },
  {
    id: 'clock', part: 'Time', title: 'The clock',
    rack: rack(['vco', 'vca', 'out', 'clock', 'seq', 'env'], SPEAK, { ...SHORT, 'vco.tune': 130.813 }),
    body: `
      <p>A <b>clock signal</b> is a steady stream of pulses: on, off, on, off. It carries no notes and no loudness. It only says <b>now… now… now</b>.</p>
      <p>Modules use it to do something at the right moment, usually when the pulse <b>rises</b>:</p>
      <ul>
        <li>a <b>sequencer</b> steps to its next note</li>
        <li>an envelope starts again</li>
        <li>a sample and hold picks a new value</li>
        <li>an LFO or a delay locks to the beat</li>
      </ul>
      <p>Send <i>one</i> clock to all of them and the whole system plays together. Change its tempo and everything follows.</p>
      <p>Clocks run at several pulses per beat. This one offers ×1, ×2 and ×4. A module that turns one speed into slower ones is a <b>clock divider</b>.</p>
      <p class="fact">Machines have to agree on the number of pulses. Sixteenth-note steps need 4 per beat. MIDI and Roland’s DIN sync use 24, and older Korg machines use 48. If one machine runs at double speed, this is usually why.</p>`,
    tasks: [
      cable('clock.x2', 'seq.clock', 'Patch the clock’s ×2 into the sequencer’s Clock', 'Two steps per beat'),
      cable('seq.gate', 'env.gate', 'Patch the sequencer’s Gate into the envelope', 'When to play'),
      cable('seq.pitch', 'vco.voct', 'Patch the sequencer’s Pitch into V/Oct', 'What to play'),
      { text: 'Change the melody: turn any two step knobs', at: 'seq.s1', coach: 'Each knob is one note', done: (s) => s.count('seq.s') >= 2 },
      { text: 'Move the clock cable to ×4, then take Tempo below 90', at: 'clock.x4', coach: 'Twice as many pulses per beat', done: (s) => s.has('clock.x4', 'seq.clock') && s.p('clock.tempo') < 90 },
    ],
  },
  {
    id: 'lfoclock', part: 'Time', title: 'An LFO as a clock',
    rack: rack(['vco', 'vca', 'out', 'lfo', 'seq', 'env'], SEQUENCED, { ...env('env', 'ADSR', 0.003, 0.1, 0.9, 0.03), 'lfo.shape': 'sine', 'lfo.rate': 1 }),
    body: `
      <p>No clock module? Look at what a clock is: a signal that is high, then low, over and over. You already own one of those. It is a <b>square LFO</b>.</p>
      <p>Set the LFO to <b>Pulse</b> and leave its Width at <b>50%</b>. This share of the cycle spent high is called the <b>duty cycle</b>. At 50% the pulse is on and off for equal times, which makes a clean, dependable clock.</p>
      <p>To match a tempo, turn beats into hertz:</p>
      <p class="path">Hz = BPM ÷ 60 × steps per beat</p>
      <p>At 120 BPM, with 4 steps per beat, that is 120 ÷ 60 × 4 = <b>8 Hz</b>.</p>
      <p>The sequencer steps when the pulse <i>rises</i>, so Width does not change the timing. It changes how long the gate stays up, and with it the length of each note.</p>
      <p class="fact">The cable turns <b class="sig clock">purple</b> here although it comes from an LFO. The signal did not change. Its job did.</p>`,
    tasks: [
      { text: 'Set the LFO’s shape to Pulse', at: 'lfo.shape', coach: 'Clean edges, on and off', done: (s) => s.p('lfo.shape') === 'square' },
      cable('lfo.out', 'seq.clock', 'Patch the LFO into the sequencer’s Clock', 'The LFO is the clock now'),
      { text: 'With Width at 50%, set Rate to about 8 Hz: sixteenth notes at 120 BPM', at: 'lfo.rate', coach: 'Aim for 8 Hz', done: (s) => s.playing && s.has('lfo.out', 'seq.clock') && s.p('lfo.shape') === 'square' && Math.abs(s.p('lfo.width') - 0.5) < 0.04 && Math.abs(s.p('lfo.rate') - 8) < 0.6 },
      { text: 'Now turn Width under 20%. Same tempo, shorter notes', at: 'lfo.width', coach: 'The notes get clipped short', done: (s) => s.playing && s.has('lfo.out', 'seq.clock') && s.p('lfo.width') < 0.2 },
    ],
  },
  {
    id: 'multiple', part: 'Combining signals', title: 'Copies: the multiple',
    rack: rack(['vco', 'vcf', 'vca', 'out', 'clock', 'seq', 'mult', 'env', 'fenv'],
      [['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ...SPEAK.slice(1), ['clock.x2', 'seq.clock'], ['seq.pitch', 'vco.voct']],
      { ...SHORT, 'vcf.cutoff': 250, 'vcf.res': 0.4, 'vcf.amt': 3.5, ...env('fenv', 'ADSR', 0.002, 0.18, 0.1, 0.1) }),
    body: `
      <p>One gate often has several jobs. Here it should start the amp envelope <i>and</i> the filter envelope.</p>
      <p>On a real module, an output is one hole and takes one plug. A <b>multiple</b>, or <b>mult</b>, solves that: one signal goes in, and the same signal comes out of several jacks. Stackable cables do the same job.</p>
      <ul>
        <li>A <b>passive</b> mult is only wires. It is fine for gates, clocks and most modulation.</li>
        <li>A <b>buffered</b> mult has electronics that keep each copy at full strength. Use one for <b class="sig pitch">V/Oct</b>, where a tiny voltage drop puts an oscillator out of tune.</li>
      </ul>
      <p>The copies take the colour of whatever you plug in.</p>
      <p class="fact"><b>Easily mixed up:</b> a <b>multiple</b> <i>copies</i> one signal. A <b>multiplier</b> <i>multiplies</i> two. That one is next. (On this bench an output can feed several cables without a mult. Hardware is less generous.)</p>`,
    tasks: [
      cable('seq.gate', 'mult.in', 'Patch the sequencer’s Gate into the multiple', 'One signal in'),
      cable('mult.a', 'env.gate', 'Send copy A to the amp envelope', 'The first copy'),
      cable('mult.b', 'fenv.gate', 'Send copy B to the filter envelope', 'The second copy'),
      cable('fenv.out', 'vcf.env', 'Patch the filter envelope into the filter. Two envelopes, one gate', 'Now each note opens the filter'),
    ],
  },
  {
    id: 'multiply', part: 'Combining signals', title: 'Multiplying signals',
    rack: rack(['vco', 'ring', 'atv', 'vca', 'out', 'lfo', 'keys', 'wheels', 'env'], [...ENVELOPED, ['atv.out1', 'vco.fm']], { 'atv.amt1': 0.05, 'lfo.rate': 5.5 }),
    body: `
      <p>A <b>multiplier</b> takes two signals and, at every moment, multiplies one by the other. Think about what a number does to a signal:</p>
      <ul>
        <li><b>× 0</b>: silence. Nothing gets through.</li>
        <li><b>× 0.5</b>: the same shape, half as tall.</li>
        <li><b>× 1</b>: unchanged.</li>
        <li><b>× −1</b>: unchanged, but upside down.</li>
      </ul>
      <p>So one signal acts as a <b>volume knob</b> for the other. You have used this all along: an <b>amplifier</b> is a multiplier. Sound × envelope = a shaped note.</p>
      <p>It works on control signals too. An LFO is always moving, and a wheel says how much. <b>LFO × wheel</b> gives vibrato that you fade in by hand, which is how the modulation wheel works on many keyboards.</p>
      <p>An <b>attenuverter</b> multiplies too, by the number on its knob. Here it turns the full-size result down to 5%, so the wheel fades in a vibrato and not a siren.</p>
      <p class="fact">A normal amplifier ignores negative control voltages. A true multiplier accepts negatives on both sides, so engineers call it <b>four-quadrant</b>.</p>`,
    tasks: [
      cable('lfo.out', 'ring.a', 'Patch the LFO into A', 'The movement'),
      cable('keys.mod', 'ring.b', 'Patch Mod CV into B', 'The amount'),
      cable('ring.out', 'atv.in1', 'Patch A × B into the attenuverter, which already goes to FM', 'Movement × amount'),
      { text: 'Hold a note and slowly raise the modulation wheel', at: 'wheel.mod', coach: 'From × 0 up to × 1', done: (s) => s.playing && s.has('ring.out', 'atv.in1') && s.has('atv.out1', 'vco.fm') && s.has('keys.mod', 'ring.b') && s.has('lfo.out', 'ring.a') && s.mod() > 0.6 },
    ],
  },
  {
    id: 'ring', part: 'Combining signals', title: 'Sound times sound',
    rack: rack(['vco', 'vco2', 'ring', 'vca', 'out', 'keys', 'env'], [['vca.out', 'out.in'], ['keys.gate', 'env.gate'], ['env.out', 'vca.cv']],
      { 'vco.wave': 'sine', 'vco.tune': 300, 'vco2.tune': 200, ...env('env', 'ADSR', 0.003, 0.8, 0.5, 0.8) }),
    body: `
      <p>Now multiply two <b class="sig audio">audio</b> signals. This is <b>ring modulation</b>, the sound of bells, robots and 1960s science fiction.</p>
      <p>Multiply two sine waves and <i>neither</i> of them comes out. You get two others:</p>
      <p class="path">sum: 300 + 200 = 500 Hz<br>difference: 300 − 200 = 100 Hz</p>
      <p>Waves with more harmonics give a sum and a difference for <i>every pair</i>. Most of them miss the harmonic series, which is why the result sounds like metal.</p>
      <p>Three patches, one module:</p>
      <ul>
        <li><b>CV × CV</b>: control over control</li>
        <li><b>Audio × CV</b>: volume, so an amplifier or tremolo</li>
        <li><b>Audio × audio</b>: new frequencies</li>
      </ul>
      <p class="fact">Mixing is <i>adding</i>, and adds no new frequencies. Multiplying does. That is the whole difference between a mixer and a ring modulator.</p>`,
    tasks: [
      { text: 'Patch both oscillators into the multiplier, one into A and one into B', at: 'vco.out', coach: 'One to A, the other to B', done: (s) => (s.has('vco.out', 'ring.a') && s.has('vco2.out', 'ring.b')) || (s.has('vco.out', 'ring.b') && s.has('vco2.out', 'ring.a')) },
      cable('ring.out', 'vca.in', 'Patch A × B into the amplifier', 'And on to the speaker'),
      { text: 'Hold a note and find the two peaks, near 100 and 500 Hz', at: 'kbd', coach: 'Look at the Harmonics screen', onNote: true, done: (s) => s.has('ring.out', 'vca.in') },
      { text: 'Sweep Oscillator 2’s Tune. One peak rises while the other falls', at: 'vco2.tune', coach: 'Turn this while a note plays', done: (s) => s.playing && s.seen('vco2.tune') && s.has('ring.out', 'vca.in') },
      { text: 'Slow it to under 10 Hz. The same patch becomes tremolo', at: 'vco2.tune', coach: 'All the way down', done: (s) => s.playing && s.has('ring.out', 'vca.in') && s.p('vco2.tune') < 10 },
    ],
  },
  {
    id: 'play-modular', part: 'Play', title: 'Patch without a map',
    rack: rack(['vco', 'vco2', 'ring', 'vcf', 'vca', 'out', 'clock', 'seq', 'lfo', 'atv', 'offset', 'keys', 'wheels', 'env'], [...FILTERED]),
    recipes: true,
    body: `
      <p>There is no correct patch. Any output may go to any input that accepts it, and the most interesting sounds often come from a connection nobody planned.</p>
      <p>Some questions to patch with:</p>
      <ul>
        <li>What if the <b>envelope</b> moves the pitch?</li>
        <li>What if the <b>clock</b> multiplies the sound?</li>
        <li>What if the <b>sequencer’s pitch</b> also opens the filter?</li>
        <li>What if the keyboard’s <b>gate</b> steps the sequencer?</li>
        <li>What if the wheel controls the <i>depth</i> of something, not the thing itself?</li>
      </ul>
      <p>Load a recipe, follow the colours, then move one cable at a time.</p>
      <p class="fact">Press <b>Minimize</b> when the bench gets crowded. Next come <b>Effects</b>, where a patch leaves the synth, and then <b>MIDI</b>, where pitch, gate and clock turn into numbers.</p>`,
    tasks: [
      { text: 'Load 3 different recipes and trace the cables', at: 'recipes', coach: 'Pick one. Some play themselves', done: (s) => s.count('recipe:') >= 3 },
      { text: 'Use the multiplier in a patch of your own', at: 'ring.out', coach: 'What could you multiply?', done: (s) => s.seen('patched:ring.out') },
      { text: 'Step the sequencer with something other than the clock', at: 'seq.clock', coach: 'Try Gate CV, or a Pulse LFO', done: (s) => s.seen('stepped:other') },
    ],
  },
];

const recipe = (name, why, cables, params) => ({ name, why, cables, params: { ...CLEAN, ...params } });
const VOICE = [['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ...SPEAK.slice(1)];
const STEPS = [['seq.pitch', 'vco.voct'], ['seq.gate', 'env.gate']];

export const MODULAR_RECIPES = [
  recipe('Bassline', 'The clock steps the sequencer. One envelope opens both the amplifier and the filter.',
    [...VOICE, ...STEPS, ['clock.x4', 'seq.clock'], ['env.out', 'vcf.env']],
    { 'vco.tune': 65.406, 'vcf.cutoff': 180, 'vcf.res': 0.55, 'vcf.amt': 3.4, ...env('env', 'ADSR', 0.002, 0.14, 0.15, 0.06) }),
  recipe('Clockwork bells', 'Sound × sound. The sequencer moves only one oscillator, so the ratio changes and every step is a different bell.',
    [['vco.out', 'ring.a'], ['vco2.out', 'ring.b'], ['ring.out', 'vca.in'], ...SPEAK.slice(1), ...STEPS, ['clock.x2', 'seq.clock']],
    { 'vco.wave': 'sine', 'vco.tune': 523.25, 'vco2.tune': 733, 'clock.tempo': 100, ...env('env', 'AD', 0.002, 1.1, 0, 0.5) }),
  recipe('Chopper', 'Sound × clock. Hold a note: the clock multiplies it by 1, then by 0, four times per beat.',
    [['vco.out', 'vcf.in'], ['vcf.out', 'ring.a'], ['clock.x4', 'ring.b'], ['ring.out', 'vca.in'], ...SPEAK.slice(1), ['keys.pitch', 'vco.voct'], ['keys.gate', 'env.gate'], ['lfo.out', 'vcf.lfo']],
    { 'vcf.cutoff': 900, 'vcf.res': 0.3, 'vcf.lfoamt': 1.8, 'lfo.rate': 0.25, ...env('env', 'ADSR', 0.02, 0.3, 0.9, 0.4) }),
  recipe('One LFO, two jobs', 'The pulse LFO is the clock and also moves the filter, so the brightness is always in step.',
    [...VOICE, ...STEPS, ['lfo.out', 'seq.clock'], ['lfo.out', 'vcf.lfo']],
    { 'lfo.shape': 'square', 'lfo.rate': 5, 'lfo.width': 0.35, 'vcf.cutoff': 600, 'vcf.res': 0.45, 'vcf.lfoamt': 1.6, 'vco.wave': 'square', ...env('env', 'ADSR', 0.003, 0.2, 0.6, 0.2) }),
  recipe('Wheel vibrato', 'LFO × wheel, then an attenuverter to keep it small. Play a note and raise the modulation wheel to fade the vibrato in.',
    [...FILTERED, ['lfo.out', 'ring.a'], ['keys.mod', 'ring.b'], ['ring.out', 'atv.in1'], ['atv.out1', 'vco.fm']],
    { 'atv.amt1': 0.04, 'lfo.rate': 5.6, 'vcf.cutoff': 2200, ...env('env', 'ADSR', 0.04, 0.3, 0.9, 0.35) }),
  recipe('Growl', 'Audio-rate modulation. Oscillator 2 bends the first one 73 times a second, and new frequencies appear.',
    [...FILTERED, ['vco2.out', 'vco.fm']],
    { 'vco.wave': 'triangle', 'vco.tune': 65.406, 'vco2.tune': 73, 'vcf.cutoff': 1400, 'vcf.res': 0.3 }),
];
