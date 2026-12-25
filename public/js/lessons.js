// The course. Each lesson sets up a workspace and lists things to try.
//
// A task's `done(s)` is checked against live state `s` (see main.js and course.js):
//   s.has(from, to)  is this cable patched?      s.p(key)      a control's value
//   s.seen(tag)      did this happen in the lesson? s.count(prefix)  how many different ones?
// `cable` draws a ghost cable to copy; `at` points the hint at a control instead.
// `onNote: true` means the task is judged at the moment a key is pressed.

export const cable = (from, to, text, coach) => ({
  text, coach, cable: [from, to], at: from, done: (s) => s.has(from, to),
});

const DRONE = [['vco.out', 'out.in']];
const PITCHED = [...DRONE, ['keys.pitch', 'vco.voct']];
const GATED = [['vco.out', 'vca.in'], ['vca.out', 'out.in'], ['keys.pitch', 'vco.voct'], ['keys.gate', 'vca.cv']];
export const ENVELOPED = [...GATED.slice(0, 3), ['keys.gate', 'env.gate'], ['env.out', 'vca.cv']];
export const FILTERED = [['vco.out', 'vcf.in'], ['vcf.out', 'vca.in'], ...ENVELOPED.slice(1)];
export const FULL = [...FILTERED, ['keys.gate', 'fenv.gate'], ['fenv.out', 'vcf.env']];

const ALL = ['vco', 'vcf', 'vca', 'out', 'keys', 'fenv', 'env'];
const NO_FILTER = ['vco', 'vca', 'out', 'keys', 'env'];
const ONE_ENV = ['vco', 'vcf', 'vca', 'out', 'keys', 'env'];

export const LESSONS = [
  {
    id: 'sine', part: 'Sound', title: 'The sine wave',
    lab: { drag: true },
    body: `
      <p>Sound is air pushing on your eardrum, over and over. Draw that push against time and you get a <b>wave</b>.</p>
      <p>The simplest wave is the <b>sine wave</b>. Only two things about it matter here:</p>
      <ul>
        <li><b>Frequency</b> is how many times it repeats each second, measured in hertz (Hz). You hear it as <b>pitch</b>.</li>
        <li><b>Amplitude</b> is how tall it is. You hear it as <b>loudness</b>.</li>
      </ul>
      <p>Double the frequency and the note goes up by exactly one <b>octave</b>.</p>`,
    tasks: [
      { text: 'Play the sound', at: 'lab.play', coach: 'Press this to hear a sine wave', done: (s) => s.lab.playing },
      { text: 'Drag the big wave right until it reaches 220 Hz, one octave up', at: 'lab.wave', coach: 'Drag sideways for pitch, up and down for loudness', done: (s) => s.lab.playing && s.lab.f0 >= 219.5 },
      { text: 'Drag down to make it quiet (below 20%)', at: 'lab.wave', coach: 'Now drag down', done: (s) => s.lab.level < 0.2 },
    ],
  },
  {
    id: 'overtones', part: 'Sound', title: 'Overtones',
    lab: { bars: 4 },
    body: `
      <p>A flute and a violin can play the same note at the same loudness, and you still know which is which. That difference is called <b>timbre</b> (say "TAM-ber").</p>
      <p>Real instruments make many sine waves at once. The lowest is the <b>fundamental</b>, and it is the pitch you name. The quieter ones above it are <b>overtones</b>.</p>
      <p>Your ear does not hear them as separate notes. It blends them into one note with a <b>colour</b>.</p>
      <p class="fact">Listen for this: when you add overtones the pitch stays put, and only the character changes.</p>`,
    tasks: [
      { text: 'Play the fundamental by itself', at: 'lab.play', coach: 'Start with one sine wave', done: (s) => s.lab.playing },
      { text: 'Raise bar 2, an overtone at twice the frequency', at: 'lab.h2', coach: 'Drag up inside this bar', done: (s) => s.lab.playing && Math.abs(s.lab.amps[1]) > 0.25 },
      { text: 'Raise bar 3 as well, and watch the wave change shape', at: 'lab.h3', coach: 'Now this one', done: (s) => s.lab.playing && Math.abs(s.lab.amps[2]) > 0.2 },
    ],
  },
  {
    id: 'harmonics', part: 'Sound', title: 'The harmonic series',
    lab: { bars: 16, solo: true },
    body: `
      <p>On a string or in a pipe, overtones are not random. They land on whole-number multiples of the fundamental: ×2, ×3, ×4 and so on. That ladder is the <b>harmonic series</b>.</p>
      <p>With a fundamental of 110 Hz, the harmonics are 220, 330, 440, 550 Hz…</p>
      <p>The rungs are musical. The 2nd harmonic is an octave up, the 3rd adds a fifth, and the 5th adds a major third.</p>
      <p class="fact"><b>A naming trap:</b> the fundamental is the 1st <i>harmonic</i>, so the 2nd harmonic is the 1st <i>overtone</i>.</p>
      <p>Bells and drums break the rule. Their overtones fall between the rungs, and that is why their pitch is harder to name.</p>`,
    tasks: [
      { text: 'Click the numbers to hear 4 different harmonics alone', at: 'lab.solo2', coach: 'Click a number to hear just that harmonic', done: (s) => s.count('solo:') >= 4 },
      { text: 'Click the lit number again, then paint your own mix of 5 or more bars', at: 'lab.h5', coach: 'Click and sweep across the bars', done: (s) => s.lab.playing && !s.lab.solo && s.lab.amps.filter((a) => Math.abs(a) > 0.05).length >= 5 },
    ],
  },
  {
    id: 'shapes', part: 'Sound', title: 'Wave shapes',
    lab: { bars: 32, waves: true, count: true, quiz: true },
    body: `
      <p>Shape and harmonics are two views of the same thing. Change one and you change the other. Synthesizers give you a few classic shapes, each with its own recipe:</p>
      <ul class="recipes">
        <li><b data-wave="sine">Sine</b>: the fundamental only. Pure.</li>
        <li><b data-wave="triangle">Triangle</b>: <span class="odd">odd</span> harmonics that fade very fast (1/9, 1/25…). Mellow.</li>
        <li><b data-wave="square">Square</b>: <span class="odd">odd</span> harmonics that fade slowly (1/3, 1/5…). Hollow.</li>
        <li><b data-wave="sawtooth">Sawtooth</b>: <span class="odd">odd</span> and <span class="even">even</span>, every one of them (1/2, 1/3…). Bright.</li>
      </ul>
      <p>Sharp corners need lots of high harmonics. Smooth curves need few.</p>
      <p class="fact">Look at the Harmonics screen: <span class="odd">odd harmonics</span> are amber and <span class="even">even ones</span> are blue. A square wave has no blue at all.</p>`,
    tasks: [
      { text: 'Play, pick Square, then add harmonics until you pass 15', at: 'lab.count', coach: 'Slide right and watch the corners sharpen', done: (s) => s.lab.playing && s.lab.wave === 'square' && s.lab.used > 15 },
      { text: 'Listen to all four shapes', at: 'lab.waves', coach: 'Try each shape', done: (s) => s.count('wave:') >= 4 },
      { text: 'Name three mystery waves by ear', at: 'lab.quiz', coach: 'Test your ears', done: (s) => s.seen('quiz:3') },
    ],
  },
  {
    id: 'oscillator', part: 'Build', title: 'Your first cable',
    rack: { modules: ['vco', 'out'], cables: [], params: { 'vco.wave': 'sine', 'vco.tune': 130.813 } },
    body: `
      <p>Time to build. A <b>modular synth</b> is a set of boxes that each do one job, joined by cables that you plug in yourself.</p>
      <p>The first box is the <b>oscillator</b>. It repeats a wave shape forever and is the source of all your sound.</p>
      <p>To connect two boxes, drag from an <b>output</b> to an <b>input</b>. Outputs sit on a <span class="out-label">light plate</span> with dark text. Inputs have light text straight on the dark panel. To remove a cable, pull its plug out of the input and let go.</p>
      <p class="fact">Hover over any knob, jack or title to find out what it does. You can also drag a module by its title bar, turn it with ↻, or press <b>Minimize</b> to see only the wiring.</p>`,
    tasks: [
      cable('vco.out', 'out.in', 'Drag a cable from the oscillator’s Out to the speaker’s In', 'Drag from here to the speaker'),
      { text: 'Try all four wave shapes and compare their harmonics', at: 'vco.wave', coach: 'Click each shape', done: (s) => s.has('vco.out', 'out.in') && s.count('vco.wave:') >= 4 },
      { text: 'Turn the Tune knob', at: 'vco.tune', coach: 'Drag up or down', done: (s) => s.seen('vco.tune') },
    ],
  },
  {
    id: 'pitch', part: 'Build', title: 'Playing notes',
    rack: { modules: ['vco', 'out', 'keys'], cables: DRONE, params: { 'vco.tune': 130.813, 'vco.wave': 'sawtooth' } },
    body: `
      <p>Modules talk to each other in <b>voltages</b>. A voltage that controls something is called a <b>control voltage</b>, or <b>CV</b>.</p>
      <p>The Keyboard module turns your computer keys into two of them. The first is <b>Pitch CV</b>, which says <i>which</i> key you pressed.</p>
      <p>The oscillator listens on its <b>V/Oct</b> input, short for "one volt per octave". Add one volt and the frequency doubles.</p>
      <p>So C at 0 V gives 131 Hz, the C above it at 1 V gives 262 Hz, and the next at 2 V gives 523 Hz.</p>
      <p class="fact">Keys <kbd>A</kbd> to <kbd>;</kbd> are the white notes and the row above has the black ones. <kbd>Z</kbd> and <kbd>X</kbd> shift the octave.</p>`,
    tasks: [
      cable('keys.pitch', 'vco.voct', 'Patch Pitch CV into V/Oct', 'Drag this to V/Oct'),
      { text: 'Play 4 different notes', at: 'kbd', coach: 'Type on your keyboard, or click these keys', done: (s) => s.has('keys.pitch', 'vco.voct') && s.count('pitched:') >= 4 },
      { text: 'Play a C, then the C one octave up. Watch the volts and the hertz', at: 'kbd', coach: 'Try A and then K', done: (s) => s.has('keys.pitch', 'vco.voct') && s.octave() },
    ],
  },
  {
    id: 'amplifier', part: 'Build', title: 'Making it stop',
    rack: { modules: ['vco', 'vca', 'out', 'keys'], cables: PITCHED, params: { 'vca.level': 0.8 } },
    body: `
      <p>There is a problem: it never shuts up. An oscillator does not know whether you are playing.</p>
      <p>We need a volume knob that something else can turn. That is an <b>amplifier</b>, or <b>VCA</b>. When its CV input gets 0 it is silent, and when it gets 1 it is wide open.</p>
      <p>The keyboard’s second voltage fits perfectly. <b>Gate CV</b> says <i>whether</i> a key is down: 1 while you hold it, 0 when you let go.</p>
      <p>Pitch says <b>which</b>. Gate says <b>when</b>.</p>
      <p class="fact">The cable colours tell you what kind of signal is inside: <b class="sig audio">audio</b>, <b class="sig pitch">V/Oct pitch</b> or <b class="sig gate">gate</b>. The next lesson adds <b class="sig cv">modulation</b>.</p>`,
    tasks: [
      cable('vco.out', 'vca.in', 'Send the oscillator into the amplifier', 'Drag to the amplifier’s In'),
      cable('vca.out', 'out.in', 'Send the amplifier to the speaker. This replaces the old cable, and you get silence', 'Drag to the speaker'),
      cable('keys.gate', 'vca.cv', 'Patch Gate CV into the amplifier’s CV', 'Drag to CV'),
      { text: 'Play 3 notes. They start and stop with your fingers', at: 'kbd', coach: 'Play!', done: (s) => s.has('keys.gate', 'vca.cv') && s.has('vca.out', 'out.in') && s.count('gated:') >= 3 },
    ],
  },
  {
    id: 'adsr', part: 'Shape', title: 'Envelopes and ADSR',
    rack: { modules: NO_FILTER, hide: ['env.shape'], cables: GATED, params: { 'env.shape': 'ADSR', 'env.a': 0.01, 'env.d': 0.3, 'env.s': 0.6, 'env.r': 0.25 } },
    body: `
      <p>A gate snaps between on and off, so every note is a plain block of sound. Real notes have a <b>shape</b>: a piano strikes and fades, a violin swells.</p>
      <p>An <b>envelope generator</b> draws that shape. The gate tells it when to start and when to finish. The classic four stages are Attack, Decay, Sustain and Release, or <b>ADSR</b> for short:</p>
      <ul>
        <li><b data-stage="a">Attack</b>: time to rise to full</li>
        <li><b data-stage="d">Decay</b>: time to fall to the sustain level</li>
        <li><b data-stage="s">Sustain</b>: the <i>level</i> held while the key stays down</li>
        <li><b data-stage="r">Release</b>: time to fade after you let go</li>
      </ul>
      <p class="fact">Three of them are times. Sustain is a level. Watch the white dot travel along the curve as you play.</p>`,
    tasks: [
      cable('keys.gate', 'env.gate', 'Patch Gate CV into the envelope’s Gate', 'One output can feed several cables'),
      cable('env.out', 'vca.cv', 'Patch the envelope into the amplifier’s CV', 'This replaces the plain gate'),
      { text: 'Make a pluck: Sustain under 5%, short Attack, then play a note', at: 'env.s', coach: 'Turn Sustain all the way down, then play', onNote: true, done: (s) => s.has('env.out', 'vca.cv') && s.has('keys.gate', 'env.gate') && s.p('env.s') < 0.05 && s.p('env.a') < 0.03 },
      { text: 'Make a pad: Attack and Release over 500 ms, Sustain over 50%, then play', at: 'env.a', coach: 'Slow Attack, slow Release, high Sustain', onNote: true, done: (s) => s.has('env.out', 'vca.cv') && s.p('env.a') > 0.5 && s.p('env.r') > 0.5 && s.p('env.s') > 0.5 },
    ],
  },
  {
    id: 'shapes2', part: 'Shape', title: 'More envelope shapes',
    rack: { modules: NO_FILTER, cables: ENVELOPED, params: { 'env.shape': 'ADSR', 'env.a': 0.02, 'env.d': 0.25, 'env.s': 0.3, 'env.r': 0.3 } },
    body: `
      <p>Your envelope has grown a row of buttons. They choose its <b>shape</b>. The letters are the first letters of the stages, in the order they happen. Yours was <b>ADSR</b>: Attack, Decay, Sustain, Release. Others add or drop stages:</p>
      <ul class="shapes">
        <li><b>AD</b> <span><b data-stage="a">Attack</b> <b data-stage="d">Decay</b></span> Rises and falls once, however long you hold. For drums and plucks.</li>
        <li><b>AR</b> <span><b data-stage="a">Attack</b> <b data-stage="r">Release</b></span> Rises, stays at full, then falls. For organs and simple pads.</li>
        <li><b>AHDSR</b> <span><b data-stage="a">Attack</b> <b data-stage="h">Hold</b> <b data-stage="d">Decay</b> <b data-stage="s">Sustain</b> <b data-stage="r">Release</b></span> Adds Hold, a pause at the peak before the decay. It gives a note extra punch.</li>
        <li><b>DAHDSR</b> <span><b data-stage="delay">Delay</b> <b data-stage="a">Attack</b> <b data-stage="h">Hold</b> <b data-stage="d">Decay</b> <b data-stage="s">Sustain</b> <b data-stage="r">Release</b></span> Adds Delay too, a wait before anything starts. Useful when a second envelope should arrive late.</li>
      </ul>
      <p>Some synths go further, with as many stages as you like. They are all the same idea: a list of levels, and the time taken to travel between them.</p>`,
    tasks: [
      { text: 'Choose AHDSR, set Hold above 200 ms, and hold a key', at: 'env.shape', coach: 'Pick AHDSR. A Hold knob appears', onNote: true, done: (s) => s.p('env.shape') === 'AHDSR' && s.p('env.h') > 0.2 },
      { text: 'Choose AD, then hold a key down. The note ends without you', at: 'env.shape', coach: 'Now pick AD', onNote: true, done: (s) => s.p('env.shape') === 'AD' },
      { text: 'Play a note with DAHDSR and wait for it', at: 'env.shape', coach: 'And DAHDSR', onNote: true, done: (s) => s.p('env.shape') === 'DAHDSR' },
    ],
  },
  {
    id: 'filter', part: 'Subtract', title: 'The filter',
    rack: { modules: ONE_ENV, cables: ENVELOPED, params: { 'vco.wave': 'sawtooth', 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 18000, 'vcf.res': 0, 'vcf.amt': 0, 'env.shape': 'ADSR', 'env.a': 0.01, 'env.d': 0.3, 'env.s': 0.8, 'env.r': 0.25 } },
    body: `
      <p>Here is the idea behind <b>subtractive synthesis</b>: start with a wave that has plenty of harmonics, then take away the ones you do not want. It is closer to carving than painting.</p>
      <p>The chisel is a <b>filter</b>. Its <b>cutoff</b> is the frequency where it starts removing things.</p>
      <ul>
        <li><b>Low pass</b> keeps what is below the cutoff. Darker, rounder.</li>
        <li><b>High pass</b> keeps what is above. Thinner, lighter.</li>
        <li><b>Band pass</b> keeps a slice in the middle. Like a telephone.</li>
      </ul>
      <p>The filter’s own screen shows it at work. <b>Dim bars</b> are the harmonics the oscillator sends in. <b>Bright bars</b> are what gets through.</p>
      <p>You can also have the Cutoff knob turned for you. Send an envelope into <b>Env</b>, and <b>Env amt</b> decides how many octaves it pushes the cutoff, and which way:</p>
      <ul>
        <li><b>Above zero</b> pushes the cutoff up. More of the original sound gets out, then the filter closes again.</li>
        <li><b>Below zero</b> pushes it down, so each note loses its top instead.</li>
      </ul>
      <p>The arrow on the screen and the green ring around Cutoff show how far it can go. The white dot is where the cutoff is right now.</p>
      <p class="fact">The dashed line on the Harmonics screen is the filter too. Bars under the falling part of the line get shorter. Use the <b>Hold</b> button by the keys to keep a note going while you turn knobs.</p>`,
    tasks: [
      cable('vco.out', 'vcf.in', 'Send the oscillator into the filter', 'Drag to the filter’s In'),
      cable('vcf.out', 'vca.in', 'Send the filter into the amplifier', 'And on to the amplifier'),
      { text: 'Hold a note and turn Cutoff below 400 Hz', at: 'vcf.cutoff', coach: 'Hold a key and drag this down', done: (s) => s.has('vcf.out', 'vca.in') && s.has('vco.out', 'vcf.in') && s.playing && s.p('vcf.cutoff') < 400 },
      { text: 'Play through High pass and Band pass', at: 'vcf.mode', coach: 'Switch the mode, then sweep the cutoff again', done: (s) => s.seen('mode:highpass') && s.seen('mode:bandpass') },
      cable('env.out', 'vcf.env', 'Patch the envelope into the filter’s Env as well', 'One output can feed two inputs'),
      { text: 'Back on Low pass with Cutoff under 400 Hz, turn Env amt above +3 octaves and play', at: 'vcf.amt', coach: 'Watch the arrow grow, then play', onNote: true, done: (s) => s.has('env.out', 'vcf.env') && s.p('vcf.mode') === 'lowpass' && s.p('vcf.cutoff') < 400 && s.p('vcf.amt') > 3 },
      { text: 'Now push the other way: Cutoff above 2 kHz, Env amt below −2 octaves', at: 'vcf.amt', coach: 'Turn it below zero. The arrow turns round', onNote: true, done: (s) => s.has('env.out', 'vcf.env') && s.p('vcf.cutoff') > 2000 && s.p('vcf.amt') < -2 },
    ],
  },
  {
    id: 'resonance', part: 'Subtract', title: 'Slope and resonance',
    rack: { modules: ONE_ENV, cables: [...FILTERED, ['env.out', 'vcf.env']], params: { 'vco.wave': 'sawtooth', 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 800, 'vcf.res': 0, 'vcf.amt': 0, 'env.shape': 'ADSR', 'env.a': 0.01, 'env.s': 0.8 } },
    body: `
      <p>A filter is a slope, not a wall. The <b>slope</b> says how steeply sound falls away past the cutoff, in decibels per octave.</p>
      <p>At <b>6 dB</b> per octave the change is gentle. At <b>24 dB</b> it is steep, and high harmonics vanish quickly. Every 6 dB takes one more filter stage, called a <b>pole</b>.</p>
      <p><b>Resonance</b> boosts the harmonics right at the cutoff. Sweep a resonant filter and you hear it pick out harmonics one after another, climbing the harmonic series you met earlier.</p>
      <p class="fact">In low and high pass, a 6 dB filter ignores Resonance. One pole is not enough to ring.</p>`,
    tasks: [
      { text: 'Hold a note and compare all four slopes', at: 'vcf.slope', coach: 'Watch the filter’s screen tilt', done: (s) => s.count('slope:') >= 4 },
      { text: 'Go back to 24 and turn Resonance above 60%', at: 'vcf.res', coach: 'Turn this up', done: (s) => s.playing && s.p('vcf.slope') === 24 && s.p('vcf.res') > 0.6 },
      { text: 'Hold a note and sweep Cutoff slowly from under 300 Hz to over 3 kHz', at: 'vcf.cutoff', coach: 'All the way down, then slowly up', done: (s) => s.seen('swept') },
    ],
  },
  {
    id: 'filterenv', part: 'Subtract', title: 'A filter that moves',
    rack: { modules: ALL, cables: FILTERED, params: { 'vco.wave': 'sawtooth', 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 200, 'vcf.res': 0.35, 'vcf.amt': 0, 'env.shape': 'ADSR', 'env.a': 0.005, 'env.d': 0.3, 'env.s': 0.8, 'env.r': 0.25, 'fenv.shape': 'ADSR', 'fenv.a': 0.004, 'fenv.d': 0.4, 'fenv.s': 0.3, 'fenv.r': 0.3 } },
    body: `
      <p>Sweeping the cutoff by hand sounds great. Now let an envelope do it, on every note.</p>
      <p>Struck and plucked sounds start bright and grow darker as the high harmonics die first. A second envelope on the cutoff copies that.</p>
      <p>One key press now sets everything in motion:</p>
      <ol>
        <li><b>Pitch CV</b> sets the oscillator’s note.</li>
        <li><b>Gate CV</b> starts both envelopes together.</li>
        <li>The <b>amp envelope</b> shapes the loudness.</li>
        <li>The <b>filter envelope</b> shapes the brightness.</li>
      </ol>
      <p><b>Env amt</b> sets how many octaves the envelope pushes the cutoff. On the filter’s screen, the dashed line is where the push ends. Watch the solid line jump towards it and fall back, letting harmonics out and taking them away again.</p>`,
    tasks: [
      cable('keys.gate', 'fenv.gate', 'Patch Gate CV into the filter envelope', 'The same gate, a second envelope'),
      cable('fenv.out', 'vcf.env', 'Patch the filter envelope into the filter’s Env', 'Drag to Env'),
      { text: 'Turn Env amt above +3 octaves and play', at: 'vcf.amt', coach: 'Turn this up, then play', onNote: true, done: (s) => s.has('fenv.out', 'vcf.env') && s.has('keys.gate', 'fenv.gate') && s.p('vcf.amt') > 3 },
      { text: 'Carve a "pew": filter Decay under 200 ms and Sustain under 5%', at: 'fenv.d', coach: 'Shorter Decay, no Sustain, then play', onNote: true, done: (s) => s.p('vcf.amt') > 3 && s.p('fenv.d') < 0.2 && s.p('fenv.s') < 0.05 },
      { text: 'Make it bloom: filter Attack over 400 ms, then hold a note', at: 'fenv.a', coach: 'A slow Attack opens the filter gradually', onNote: true, done: (s) => s.p('vcf.amt') > 1 && s.p('fenv.a') > 0.4 },
    ],
  },
  {
    id: 'keytrack', part: 'Subtract', title: 'Key tracking',
    rack: { modules: [...ONE_ENV, 'keytrack'], cables: FILTERED, params: { 'vco.wave': 'sawtooth', 'vco.tune': 130.813, 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 400, 'vcf.res': 0.2, 'vcf.amt': 0, 'vcf.track': 0, 'env.shape': 'ADSR', 'env.a': 0.01, 'env.d': 0.3, 'env.s': 0.85, 'env.r': 0.25 } },
    body: `
      <p>Play a low note, then a high one. The high one sounds duller, and quieter too. The cutoff stayed where it was while the note climbed towards it, so fewer harmonics fit underneath.</p>
      <p><b>Key tracking</b> fixes that by moving the cutoff with the keys. The keyboard already sends the voltage we need: <b>Pitch CV</b>. Patch it into the filter’s <b>Key</b> input, and <b>Key track</b> sets how closely the cutoff follows.</p>
      <ul>
        <li><b>+100%</b>: exactly as far as the pitch. Go up an octave and the cutoff doubles too, so every note keeps the same harmonics.</li>
        <li><b>0%</b>: the keys are ignored.</li>
        <li><b>−100%</b>: exactly backwards. High notes lower the cutoff and low notes raise it.</li>
      </ul>
      <p>Watch the filter’s screen. At +100% the bars and the curve slide along together.</p>
      <p class="fact">Pitch CV is 0 volts at C3, so C3 leaves the cutoff right where the knob is. Many real instruments sit somewhere between 0% and 100%.</p>`,
    tasks: [
      { text: 'Play two keys an octave apart and compare how bright they are', at: 'kbd', coach: 'Try A, then K', done: (s) => s.octave() },
      cable('keys.pitch', 'vcf.key', 'Patch Pitch CV into the filter’s Key input as well', 'The same voltage, a second job'),
      { text: 'Turn Key track all the way up to +100% and play low and high', at: 'vcf.track', coach: 'Now every note is equally bright', onNote: true, done: (s) => s.has('keys.pitch', 'vcf.key') && s.p('vcf.track') > 0.97 },
      { text: 'Turn Key track below −50% and play low and high again', at: 'vcf.track', coach: 'Now the low notes are the bright ones', onNote: true, done: (s) => s.has('keys.pitch', 'vcf.key') && s.p('vcf.track') < -0.5 },
    ],
  },
  {
    id: 'wheels', part: 'Play', title: 'The two wheels',
    rack: { modules: [...ONE_ENV, 'wheels'], cables: FILTERED, params: { 'vco.wave': 'sawtooth', 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 350, 'vcf.res': 0.3, 'vcf.amt': 3.5, 'env.shape': 'ADSR', 'env.a': 0.01, 'env.d': 0.3, 'env.s': 0.85, 'env.r': 0.3 } },
    body: `
      <p>Look to the left of the keys. Most synths have these two wheels there, and they feel different on purpose.</p>
      <p>The <b>pitch wheel</b> slides the note up or down, here by up to 2 semitones. It has a <b>spring</b> inside. Let go and it snaps back to its <b>zero point</b> in the middle, so you are always back in tune for the next note. Without the spring, you would have to find the exact centre by hand every time.</p>
      <p>The <b>modulation wheel</b> has no spring. It stays where you leave it, because it sets <i>how much</i> of something you want: brightness, vibrato, growl.</p>
      <p>It is only a voltage from 0 to 1. The new <b>Mod CV</b> jack lets you decide what it does.</p>
      <p class="fact">On a computer or a digital synth, a pitch wheel needs very fine steps to sound smooth. The <a href="midi.html">MIDI course</a> explains why, and lets you hear it go wrong.</p>`,
    tasks: [
      { text: 'Hold a note, push the pitch wheel all the way up, then let go', at: 'wheel.bend', coach: 'Drag up, then release', done: (s) => s.seen('bent') && s.seen('sprung') },
      cable('keys.mod', 'vcf.env', 'Patch Mod CV into the filter’s Env input', 'The wheel becomes a voltage'),
      { text: 'Hold a note and raise the modulation wheel. It stays where you leave it', at: 'wheel.mod', coach: 'Drag this up', done: (s) => s.playing && s.has('keys.mod', 'vcf.env') && s.mod() > 0.7 },
    ],
  },
  {
    id: 'play', part: 'Play', title: 'Your synth',
    rack: { modules: [...ALL, 'wheels', 'keytrack', 'restart'], cables: FULL, params: { 'vcf.cutoff': 400, 'vcf.res': 0.25, 'vcf.amt': 3 } },
    recipes: true,
    body: `
      <p>You built a complete subtractive synthesizer. Nearly every analog synth follows this path:</p>
      <p class="path">Oscillator → Filter → Amplifier</p>
      <p>with a keyboard and two envelopes telling it what to do.</p>
      <p>Load a recipe, play it, then look at the knobs and work out <i>why</i> it sounds that way. Change one thing at a time.</p>
      <p>One new switch: <b>Restart on key</b>, on the oscillator. With it on, every note starts at the same point of the wave, so repeated notes sound exactly alike.</p>`,
    tasks: [
      { text: 'Play notes with 3 different recipes', at: 'recipes', coach: 'Pick one and play', done: (s) => s.count('played:') >= 3 },
      { text: 'Break something: pull out a cable and patch it somewhere new', at: 'fenv.out', coach: 'Try this into V/Oct', done: (s) => s.seen('repatched') },
    ],
  },
];

export const env = (id, shape, a, d, s, r) => ({ [`${id}.shape`]: shape, [`${id}.a`]: a, [`${id}.d`]: d, [`${id}.s`]: s, [`${id}.r`]: r });

export const RECIPES = [
  {
    name: 'Round bass', why: 'A saw through a steep low pass. A quick filter envelope gives each note a bite at the start. Play it low.',
    params: { 'vco.wave': 'sawtooth', 'vco.tune': 65.406, 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 160, 'vcf.res': 0.25, 'vcf.amt': 2.6, ...env('fenv', 'ADSR', 0.002, 0.28, 0.15, 0.15), ...env('env', 'ADSR', 0.003, 0.4, 0.8, 0.12) },
  },
  {
    name: 'Pluck', why: 'Neither envelope has any sustain, so the note dies away by itself and gets darker as it goes.',
    params: { 'vco.wave': 'square', 'vco.tune': 130.813, 'vcf.mode': 'lowpass', 'vcf.slope': 12, 'vcf.cutoff': 250, 'vcf.res': 0.3, 'vcf.amt': 4, ...env('fenv', 'AD', 0.001, 0.35, 0, 0.2), ...env('env', 'ADSR', 0.002, 0.9, 0, 0.5) },
  },
  {
    name: 'Brass', why: 'Brass gets brighter as it gets louder. Here the filter opens a moment after the note starts.',
    params: { 'vco.wave': 'sawtooth', 'vco.tune': 130.813, 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 300, 'vcf.res': 0.08, 'vcf.amt': 3.2, ...env('fenv', 'ADSR', 0.09, 0.5, 0.6, 0.2), ...env('env', 'ADSR', 0.04, 0.3, 0.85, 0.15) },
  },
  {
    name: 'Slow pad', why: 'Long attacks and releases on both envelopes. Nothing happens suddenly.',
    params: { 'vco.wave': 'sawtooth', 'vco.tune': 130.813, 'vcf.mode': 'lowpass', 'vcf.slope': 12, 'vcf.cutoff': 300, 'vcf.res': 0.2, 'vcf.amt': 2.5, ...env('fenv', 'ADSR', 1.4, 1.5, 0.6, 2), ...env('env', 'ADSR', 0.8, 0.5, 0.9, 2.2) },
  },
  {
    name: 'Clarinet-ish', why: 'A square wave has only odd harmonics, and so, mostly, does the low range of a clarinet.',
    params: { 'vco.wave': 'square', 'vco.tune': 130.813, 'vcf.mode': 'lowpass', 'vcf.slope': 12, 'vcf.cutoff': 1100, 'vcf.res': 0.05, 'vcf.amt': 0.6, ...env('fenv', 'ADSR', 0.08, 0.3, 0.8, 0.1), ...env('env', 'ADSR', 0.05, 0.1, 0.9, 0.09) },
  },
  {
    name: 'Laser', why: 'High resonance, a big envelope amount, and a fast decay. The filter whistles its way down.',
    params: { 'vco.wave': 'sawtooth', 'vco.tune': 65.406, 'vcf.mode': 'lowpass', 'vcf.slope': 24, 'vcf.cutoff': 90, 'vcf.res': 0.85, 'vcf.amt': 6, ...env('fenv', 'AD', 0.001, 0.5, 0, 0.2), ...env('env', 'ADSR', 0.001, 0.6, 0, 0.3) },
  },
];
