// What each module looks like: its controls, its jacks, and the tooltip for every part.
// The engine takes its default values from here and the rack draws itself from here.

import { noteName } from './dsp.js';
import { UNITS } from './fx-units.js';

const hz = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2)} kHz` : `${Math.round(v)} Hz`);
const secs = (v) => (v < 1 ? `${v < 0.01 ? (v * 1000).toFixed(1) : Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
const pct = (v) => `${Math.round(v * 100)}%`;
const signedPct = (v) => `${Math.round(v * 100) > 0 ? '+' : ''}${pct(v).replace('-', '−')}`;
const amount = (v) => (Math.abs(v) < 0.0995 && v ? `${v > 0 ? '+' : '−'}${(Math.abs(v) * 100).toFixed(1)}%` : signedPct(v));
const volts = (v) => `${v > 0.004 ? '+' : v < -0.004 ? '−' : ''}${Math.abs(v).toFixed(2)} V`;
const octs = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} oct`;

// stage: which part of an envelope a knob sets, so it can wear that part's colour.
const time = (stage, label, value, tip, max = 4) => ({ stage, label, min: 0.001, max, log: true, value, fmt: secs, tip });

// lamp: the output that lights the small lamp in a module's title bar.

// Which kinds of output can drive which kinds of input. An input that waits for a signal to go
// high (PULSE) also takes the LFO: see Engine.refusal.
const AUDIO = ['audio'];
const PULSE = ['gate', 'clock'];
const SLOW = ['pitch', 'gate', 'clock', 'cv'];
const ANY = [...SLOW, 'audio'];

// An output with `from` passes on what arrives at those inputs of its module. `scaled`: not an exact copy, so a
// gate or a pitch comes out as plain modulation.
// Parts marked `needs` only appear when one of these is on the bench, or in the lesson's module list.
// Listing 'everything' shows them all.
const MODULATOR = ['lfo', 'vco2', 'ring'];
const KEYTRACK = ['keytrack'];
const OFFSET = ['offset'];
const RESTART = ['restart'];
const LAB = ['everything'];
// `lab`: what is different about a part on the Lab page. See the end of this file.
// `scales` names the input a knob sets the strength of. While that input is empty the knob is dimmed.
// `instead` names an input that takes over from the knob. It is dimmed while that input is in use.
// `moves` names the knob that an input adds to. Every other knob gets an input of its own in the Lab: see SOCKETS.

const semis = (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`;
const ratio = (v) => (Math.round(v) >= 0 ? `×${Math.round(v) + 1}` : `÷${1 - Math.round(v)}`); // see clockRatio
const slowHz = (v) => (v < 100 ? `${v.toFixed(v < 10 ? 2 : 1)} Hz` : hz(v));

const restart = {
  label: 'Restart on key', value: 'off', needs: RESTART, toggle: true, options: [['off', 'Off'], ['on', 'On']],
  tip: 'On: every key you press sends the wave back to the start of its cycle, so each note begins in exactly the same way. Good for bass and drums. Off: the wave runs on, and each note catches it somewhere else.',
};

const envelope = (name, target, defaults) => ({
  name,
  tag: 'EG',
  kind: 'envelope',
  lamp: 'out',
  tip: `Each time a gate arrives, this draws a voltage that rises and falls over time. Patch it into ${target}.`,
  controls: {
    shape: {
      label: 'Shape', value: 'ADSR', icons: true, options: [
        ['AD', 'AD', 'Attack, Decay. One shot: it ignores how long you hold the key. Good for drums and plucks.'],
        ['AR', 'AR', 'Attack, Release. Rises, stays at full while you hold, then falls.'],
        ['ADSR', 'ADSR', 'Attack, Decay, Sustain, Release. The classic, found on nearly every synth.'],
        ['AHDSR', 'AHDSR', 'Adds Hold: the level stays at its peak for a set time before the decay begins.'],
        ['DAHDSR', 'DAHDSR', 'Adds Delay as well: the envelope waits before it starts.'],
      ],
    },
    delay: { ...time('delay', 'Delay', 0.15, 'How long to wait after the key press before anything happens.', 2), shapes: ['DAHDSR'] },
    a: { ...time('a', 'Attack', defaults.a, 'The time taken to rise from silence to full. Short is punchy, long fades in.'), shapes: null },
    h: { ...time('h', 'Hold', 0.15, 'How long to stay at full level before the decay begins.', 2), shapes: ['AHDSR', 'DAHDSR'] },
    d: { ...time('d', 'Decay', defaults.d, 'The time taken to fall from the peak to the sustain level.'), shapes: ['AD', 'ADSR', 'AHDSR', 'DAHDSR'] },
    s: {
      stage: 's', label: 'Sustain', min: 0, max: 1, value: defaults.s, fmt: pct, shapes: ['ADSR', 'AHDSR', 'DAHDSR'],
      tip: 'The level held for as long as the key is down. This one is a level. The others are times.',
    },
    r: { ...time('r', 'Release', defaults.r, 'The time taken to fade to nothing after you let go of the key.', 6), shapes: ['AR', 'ADSR', 'AHDSR', 'DAHDSR'] },
  },
  jacks: {
    gate: { label: 'Gate', dir: 'in', accepts: PULSE, tip: 'Gate on starts the envelope. Gate off starts the release.' },
    out: { label: 'Out', dir: 'out', signal: 'cv', tip: 'The envelope as a control voltage, from 0 (closed) to 1 (fully open).' },
  },
});

const amplifier = (name, tip) => ({
  name,
  tag: 'VCA',
  kind: 'amplifier',
  tip,
  controls: {
    level: { label: 'Level', min: 0, max: 1, value: 0.8, fmt: pct, tip: 'How loud the sound gets when the control voltage is at its maximum.' },
  },
  jacks: {
    in: { label: 'In', dir: 'in', accepts: AUDIO, tip: 'The sound whose volume you want to control.' },
    cv: { label: 'CV', dir: 'in', accepts: ANY, tip: 'Control Voltage. 0 volts or less is silent, and 1 volt is full volume. With nothing plugged in, the amplifier stays shut.' },
    out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'The sound after its volume has been shaped.' },
  },
});

// The effects from the Effects course, as modules for the Lab.
const effect = (id) => ({
  name: UNITS[id].name, tag: 'FX', kind: 'effect', tip: UNITS[id].tip, controls: UNITS[id].controls,
  jacks: {
    in: { label: 'In', dir: 'in', accepts: AUDIO, tip: 'The sound to change.' },
    out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'The sound with the effect on it.' },
  },
});
export const EFFECTS = ['drive', 'crush', 'chorus', 'flanger', 'phaser', 'verb', 'stereo'];

export const MODULES = {
  vco: {
    name: 'Oscillator', tag: 'VCO', kind: 'oscillator',
    tip: 'Voltage-Controlled Oscillator. It repeats one wave shape over and over, and is the raw material for everything else.',
    controls: {
      wave: {
        label: 'Wave', value: 'sine', icons: true, options: [
          ['sine', 'Sine', 'Only the fundamental. No overtones at all.'],
          ['triangle', 'Tri', 'Odd harmonics only, and they fade very fast. Soft and flute-like.'],
          ['sawtooth', 'Saw', 'Every harmonic, odd and even. Bright and buzzy: the subtractive favourite.'],
          ['square', 'Square', 'Odd harmonics only, but strong ones. Hollow, like a clarinet.'],
        ],
      },
      tune: { label: 'Tune', min: 32.703, max: 1046.5, log: true, value: 130.813, fmt: hz, tip: 'The pitch when the V/Oct input is at 0 volts, or has nothing plugged in.' },
      width: { label: 'Width', min: 0.05, max: 0.95, value: 0.5, fmt: pct, needs: MODULATOR, tip: 'Pulse width: how much of each cycle a square wave spends high. 50% is a true square. Other waves ignore it.' },
      restart,
    },
    jacks: {
      voct: { label: 'V/Oct', dir: 'in', accepts: ANY, moves: 'tune', tip: 'One volt per octave. Each extra volt doubles the frequency, which raises the pitch by an octave.' },
      fm: { label: 'FM', dir: 'in', accepts: ANY, needs: MODULATOR, tip: 'Frequency Modulation. It is added to V/Oct and works the same way: one volt bends the pitch by a whole octave. For less, go through an attenuverter first.' },
      pwm: { label: 'PWM', dir: 'in', accepts: ANY, needs: MODULATOR, moves: 'width', tip: 'Pulse Width Modulation. It is added to Width: half a volt adds 50%. At 0% or 100% there is no pulse left, and no sound.' },
      out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'The raw wave. It never stops, whether or not anyone is playing.' },
    },
  },
  vco2: {
    name: 'Oscillator 2', inLab: 'Simple oscillator', tag: 'VCO', kind: 'oscillator',
    tip: 'A second, simpler oscillator. It runs from far too slow to hear all the way up to a whistle, so it can be a sound or a control signal.',
    controls: {
      wave: {
        label: 'Wave', value: 'sine', icons: true, options: [
          ['sine', 'Sine', 'One frequency and nothing else. The cleanest choice for multiplying.'],
          ['triangle', 'Tri', 'Odd harmonics that fade fast.'],
          ['sawtooth', 'Saw', 'Every harmonic.'],
          ['square', 'Square', 'Odd harmonics only.'],
        ],
      },
      tune: { label: 'Tune', min: 0.5, max: 2000, log: true, value: 220, fmt: slowHz, tip: 'Below about 20 Hz you hear movement. Above it, you hear a tone.' },
      restart,
    },
    jacks: {
      voct: { label: 'V/Oct', dir: 'in', accepts: ANY, moves: 'tune', tip: 'One volt per octave, exactly like the first oscillator.' },
      out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'The raw wave. Listen to it, or use it to move something else.' },
    },
  },
  ring: {
    name: 'Multiplier', tag: 'A×B', kind: 'utility',
    tip: 'Multiplies two signals, moment by moment. With two sounds it is called a ring modulator.',
    controls: {},
    jacks: {
      a: { label: 'A', dir: 'in', accepts: ANY, tip: 'The first signal.' },
      b: { label: 'B', dir: 'in', accepts: ANY, tip: 'The second signal. With nothing here, everything is multiplied by zero.' },
      out: { label: 'A × B', dir: 'out', from: ['a', 'b'], tip: 'The two multiplied together. If either is a sound, so is the result.' },
    },
  },
  vcf: {
    name: 'Filter', tag: 'VCF', kind: 'filter',
    tip: 'Voltage-Controlled Filter. It takes harmonics away. This is the "subtractive" in subtractive synthesis.',
    controls: {
      mode: {
        label: 'Mode', value: 'lowpass', icons: true, options: [
          ['lowpass', 'Low pass', 'Lets the lows through and removes what is above the cutoff.'],
          ['bandpass', 'Band pass', 'Keeps a band around the cutoff and removes both sides.'],
          ['highpass', 'High pass', 'Lets the highs through and removes what is below the cutoff.'],
        ],
      },
      slope: {
        label: 'Slope (dB/oct)', value: 24, options: [
          [6, '6', 'One pole. Very gentle, and it cannot resonate in low or high pass.'],
          [12, '12', 'Two poles. Open and buzzy, a classic Oberheim-style slope.'],
          [18, '18', 'Three poles. In between, and a little unusual.'],
          [24, '24', 'Four poles. Steep and smooth, the classic Moog-style slope.'],
        ],
      },
      cutoff: { label: 'Cutoff', min: 30, max: 18000, log: true, value: 18000, fmt: hz, tip: 'The frequency where the filter starts to bite.' },
      res: { label: 'Resonance', min: 0, max: 1, value: 0, fmt: pct, tip: 'Boosts the harmonics right at the cutoff. Turn it up, then sweep the cutoff.' },
      amt: { label: 'Env amt', scales: 'env', min: -6, max: 6, value: 0, fmt: octs, tip: 'How far, in octaves, the voltage at the Env input moves the cutoff. Negative values push it down.' },
      lfoamt: { label: 'LFO amt', scales: 'lfo', min: 0, max: 4, value: 0, fmt: octs, needs: MODULATOR, tip: 'How far, in octaves each way, the voltage at the LFO input moves the cutoff.' },
      track: { label: 'Key track', scales: 'key', min: -1, max: 1, value: 0, fmt: signedPct, needs: KEYTRACK, tip: 'How closely the cutoff follows the keyboard. +100% moves it exactly as far as the pitch. Below zero it moves the other way.' },
    },
    jacks: {
      in: { label: 'In', dir: 'in', accepts: AUDIO, tip: 'The sound to be filtered.' },
      env: { label: 'Env', dir: 'in', accepts: ANY, moves: 'cutoff', tip: 'A voltage here moves the cutoff. Env amt sets how far.' },
      lfo: { label: 'LFO', dir: 'in', accepts: ANY, needs: MODULATOR, tip: 'A second way to move the cutoff. LFO amt sets how far.' },
      key: { label: 'Key', dir: 'in', accepts: ANY, needs: KEYTRACK, tip: 'Patch Pitch CV in here and the cutoff can follow the keys. Key track sets how closely. At 0 volts, which is C3, the cutoff stays where the knob is.' },
      out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'What is left after the filter has done its work.' },
    },
  },
  vca: amplifier('Amplifier', 'Voltage-Controlled Amplifier. Think of a volume knob turned by a voltage instead of a hand.'),
  vca2: amplifier('Amplifier 2', 'A second amplifier, exactly like the first. Send a sound through both and it gets two separate volume controls.'),
  out: {
    name: 'Speaker', tag: 'OUT', kind: 'speaker',
    tip: 'Whatever reaches this module comes out of your speakers and appears on the three screens.',
    controls: {},
    jacks: { in: { label: 'In', dir: 'in', accepts: AUDIO, tip: 'Plug a sound in here to hear it.' } },
  },
  lfo: {
    name: 'LFO', tag: 'LFO', kind: 'lfo', lamp: 'out',
    tip: 'Low-Frequency Oscillator. The same idea as the main oscillator, but usually too slow to hear. You use it to move other things.',
    controls: {
      shape: {
        label: 'Shape', value: 'sine', icons: true, options: [
          ['sine', 'Sine', 'Smooth both ways. The natural choice for vibrato.'],
          ['triangle', 'Tri', 'Steady up, steady down, with a sharp turn at each end.'],
          ['sawup', 'Saw up', 'Climbs steadily, then drops at once. Also called a ramp.'],
          ['sawdown', 'Saw down', 'Jumps up, then falls steadily. A bit like a repeating pluck.'],
          ['square', 'Pulse', 'Only two values, high and low. For trills and on/off effects.'],
          ['random', 'Random', 'A new random value every cycle. Also called sample and hold.'],
        ],
      },
      rate: {
        label: 'Rate', min: 0.05, max: 40, log: true, value: 5, instead: 'clock', fmt: (v) => `${v < 10 ? v.toFixed(2) : v.toFixed(1)} Hz`,
        tip: 'How many cycles each second. Above about 20 Hz it starts to sound like a tone of its own.',
        lab: { max: 1100, tip: 'How many cycles each second. Above about 20 Hz it is a tone, and you can plug it in wherever a sound goes. While a clock is plugged in, the clock sets the speed.' },
      },
      ratio: { label: 'Clock ×', needs: LAB, scales: 'clock', min: -15, max: 15, whole: true, per: 'one step', value: 0, fmt: ratio, tip: 'How many cycles for each clock pulse. To the right, several. To the left, one cycle takes several pulses.' },
      width: { label: 'Width', min: 0.05, max: 0.95, value: 0.5, fmt: pct, shapes: ['square'], tip: 'How much of each cycle the pulse spends high.' },
      slew: {
        label: 'Slew', min: 0, max: 1, value: 0, fmt: (v) => `${Math.round(v * 1000)} ms`, shapes: ['random'],
        tip: 'A slew limiter caps how fast the value may change. This is the time it needs to cross the full range. 0 jumps, higher glides.',
        lab: { shapes: null, tip: 'Smooths the wave. This is how long it takes to follow a sudden jump, so a pulse becomes a soft swell. A wave much faster than this nearly disappears.' },
      },
      phase: {
        label: 'Phase', min: 0, max: 360, volt: 360, wraps: true, value: 0, fmt: (v) => `${Math.round(v)}°`, tip: 'Where in its cycle the LFO starts on each key press. It only matters while Retrigger is on.',
        lab: { tip: 'Slides the wave along its cycle, and sets where it begins after a reset. Two LFOs on one clock with different phases move one after the other.' },
      },
      retrig: {
        label: 'Retrigger', value: 'off', toggle: true, options: [['off', 'Off'], ['on', 'On']],
        tip: 'On: every key press restarts the LFO at the Phase setting, so every note moves the same way. Off: it runs freely and ignores the keys, so every note catches it somewhere different.',
      },
    },
    jacks: {
      clock: { label: 'Clock', dir: 'in', accepts: PULSE, clock: true, needs: LAB, tip: 'Keeps the LFO in time. It measures the pulses and makes one cycle for each, or as many as Clock × says.' },
      reset: { label: 'Reset', dir: 'in', accepts: PULSE, needs: LAB, tip: 'Each time this goes from low to high, the wave goes back to the start of its cycle.' },
      out: { label: 'Out', dir: 'out', signal: 'cv', tip: 'The LFO as a control voltage, swinging between −1 and +1 volt.', lab: { sound: true } },
    },
  },
  keys: {
    name: 'Keyboard', tag: 'CV', kind: 'keyboard', lamp: 'gate',
    tip: 'Turns your computer keys into voltages: one says which note, the other says when.',
    controls: {},
    jacks: {
      pitch: { label: 'Pitch CV', dir: 'out', signal: 'pitch', tip: 'Which key? A voltage that goes up by 1/12 volt for each semitone.' },
      gate: { label: 'Gate CV', dir: 'out', signal: 'gate', tip: 'Is a key down? 1 while you hold it, 0 when you let go.' },
      mod: { label: 'Mod CV', dir: 'out', signal: 'cv', needs: ['wheels'], tip: 'The modulation wheel: 0 at the bottom, 1 at the top. It does nothing until you patch it somewhere.' },
    },
  },
  clock: {
    name: 'Clock', tag: 'CLK', kind: 'timing', lamp: 'x1',
    tip: 'Sends a steady stream of pulses, like a metronome for machines. Anything that listens to it stays in time.',
    controls: {
      tempo: { label: 'Tempo', min: 40, max: 240, octaves: true, value: 120, fmt: (v) => `${Math.round(v)} BPM`, tip: 'Beats per minute.', lab: { min: 20, max: 300 } },
      ra: { label: 'A', needs: LAB, min: -15, max: 15, whole: true, per: 'one step', value: -3, fmt: ratio, tip: 'The speed of output A, compared to the beat. To the right, that many pulses in each beat. To the left, one pulse in that many beats.' },
      rb: { label: 'B', needs: LAB, min: -15, max: 15, whole: true, per: 'one step', value: 2, fmt: ratio, tip: 'The speed of output B, compared to the beat. ×3 gives triplets.' },
    },
    jacks: {
      x1: { label: '×1', dir: 'out', signal: 'clock', tip: 'One pulse on every beat (quarter notes).' },
      x2: { label: '×2', dir: 'out', signal: 'clock', tip: 'Two pulses per beat (eighth notes).' },
      x4: { label: '×4', dir: 'out', signal: 'clock', tip: 'Four pulses per beat (sixteenth notes).' },
      a: { label: 'A', dir: 'out', signal: 'clock', needs: LAB, tip: 'A clock at the speed that knob A sets, always in step with the beat.' },
      b: { label: 'B', dir: 'out', signal: 'clock', needs: LAB, tip: 'A clock at the speed that knob B sets, always in step with the beat.' },
    },
  },
  seq: {
    name: 'Sequencer', tag: 'SEQ', kind: 'timing', lamp: 'gate',
    tip: 'Eight stored voltages. Each clock pulse moves it to the next one, and after the eighth it starts again.',
    controls: Object.fromEntries([0, 3, 7, 12, 10, 7, 3, 5].map((value, i) => [`s${i + 1}`, {
      label: `${i + 1}`, min: 0, max: 24, volt: 12, whole: true, per: '12 semitones', value, fmt: semis, tip: `Step ${i + 1}: how many semitones above the oscillator’s own note.`,
      lab: { min: -24, tip: `Step ${i + 1}: how many semitones above or below the oscillator’s own note.` },
    }])),
    jacks: {
      clock: { label: 'Clock', dir: 'in', accepts: PULSE, clock: true, tip: 'Each time this goes from low to high, the sequencer moves on one step.' },
      pitch: { label: 'Pitch', dir: 'out', signal: 'pitch', tip: 'The voltage stored in the current step, at one volt per octave.' },
      gate: { label: 'Gate', dir: 'out', signal: 'gate', tip: 'High for as long as the clock pulse is high, so wider pulses make longer notes.' },
    },
  },
  mult: {
    name: 'Multiple', tag: 'MULT', kind: 'utility',
    tip: 'Copies one signal to several places. Nothing is changed and nothing is added.',
    controls: {},
    jacks: {
      in: { label: 'In', dir: 'in', accepts: ANY, tip: 'The signal to copy.' },
      ...Object.fromEntries(['a', 'b', 'c'].map((n) => [n, { label: n.toUpperCase(), dir: 'out', from: ['in'], tip: 'An exact copy of whatever is plugged into In.' }])),
    },
  },
  atv: {
    name: 'Attenuverter', tag: 'ATV', kind: 'utility',
    tip: 'Makes a signal smaller, turns it upside down, or both. This one is a pair: 1 and 2 work separately.',
    lab: { tip: 'Multiplies a signal by anything from −200% to 200%, then adds a steady voltage. This one is a pair: 1 and 2 work separately.' },
    controls: Object.fromEntries([...[1, 2].map((n) => [`amt${n}`, {
      label: `Amount ${n}`, scales: `in${n}`, min: -1, max: 1, fine: true, value: 0, fmt: amount,
      tip: `How much of In ${n} reaches Out ${n}. In the middle, nothing. To the right, more of it. To the left, more of it upside down.`,
      lab: { min: -2, max: 2, tip: `Out ${n} is In ${n} multiplied by this. 100% leaves it as it is and 200% doubles it. To the left, it comes out upside down.` },
    }]), ...[1, 2].map((n) => [`offset${n}`, {
      label: `Offset ${n}`, min: -1, max: 1, value: 0, fmt: volts, needs: OFFSET,
      tip: `A steady voltage added to Out ${n}, after Amount ${n}. It moves the whole signal up or down.`,
      lab: { min: -10, max: 10, fine: true },
    }])]),
    jacks: Object.fromEntries([1, 2].flatMap((n) => [
      [`in${n}`, { label: `In ${n}`, dir: 'in', accepts: ANY, tip: 'The signal to make smaller or turn over.' }],
      [`out${n}`, { label: `Out ${n}`, dir: 'out', from: [`in${n}`], with: [`amt${n}`, `offset${n}`], scaled: true, tip: `In ${n}, multiplied by Amount ${n}, plus any offset.` }],
    ])),
  },
  track: {
    name: 'Key tracker', tag: 'KEY', kind: 'utility',
    tip: 'Turns “which key?” into a control voltage you can bend to your needs, then send anywhere.',
    controls: {
      shape: {
        label: 'Response', value: 'line', icons: true, options: [
          ['line', 'Line', 'The further a key is from the pivot, the further the voltage moves. Up on one side, down on the other.'],
          ['split', 'Split', 'Only two values: one for keys below the pivot, another from the pivot up.'],
          ['vee', 'V', 'Distance only. Keys far from the pivot count the same whether they are above or below it.'],
        ],
      },
      amount: { label: 'Amount', scales: 'in', min: -1, max: 1, value: 0, fmt: signedPct, tip: 'How strongly the keys count. +100% gives one volt per octave, the same as the keyboard. Below zero the response is upside down.' },
      pivot: { label: 'Pivot', scales: 'in', min: 36, max: 72, volt: 12, whole: true, per: '12 semitones', value: 48, fmt: (v) => noteName(Math.round(v)), tip: 'The key that everything is measured from.' },
    },
    jacks: {
      in: { label: 'Pitch', dir: 'in', accepts: ANY, tip: 'The voltage to follow, usually Pitch CV from the keyboard.' },
      out: { label: 'Out', dir: 'out', signal: 'cv', tip: 'The reshaped voltage. Send it to anything that should depend on which key you play.' },
    },
  },
  echo: {
    name: 'Delay', tag: 'DLY', kind: 'timing',
    tip: 'Repeats what it hears, a little later and a little quieter each time.',
    controls: {
      time: { label: 'Time', min: 0.05, max: 1, log: true, value: 0.3, fmt: secs, tip: 'The time between repeats while the Time input is at 0 volts.' },
      fb: { label: 'Feedback', min: 0, max: 0.9, value: 0.55, fmt: pct, tip: 'How much of each repeat goes round again. More feedback, more repeats.' },
      mix: { label: 'Mix', min: 0, max: 1, value: 0.6, fmt: pct, tip: 'How loud the repeats are.' },
    },
    jacks: {
      in: { label: 'In', dir: 'in', accepts: AUDIO, tip: 'The sound to repeat.' },
      cv: { label: 'Time', dir: 'in', accepts: ANY, moves: 'time', tip: 'A voltage here changes the time between repeats. Each volt up doubles it, and each volt down halves it.' },
      out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'The original sound with its repeats.' },
    },
  },
  sum: {
    name: 'Mixer', tag: 'MIX', kind: 'utility',
    tip: 'Adds up to three sounds together, each at its own level.',
    controls: Object.fromEntries([1, 2, 3].map((n) => [`level${n}`, { label: `Level ${n}`, scales: `in${n}`, min: 0, max: 1, value: 0.6, fmt: pct, tip: `How loud the sound at In ${n} is in the mix.` }])),
    jacks: {
      ...Object.fromEntries([1, 2, 3].map((n) => [`in${n}`, { label: `In ${n}`, dir: 'in', accepts: AUDIO, tip: 'One of the sounds to mix.' }])),
      out: { label: 'Out', dir: 'out', signal: 'audio', tip: 'All three added together.' },
    },
  },
  ...Object.fromEntries(EFFECTS.map((id) => [id, effect(id)])),
  fenv: envelope('Filter envelope', "the filter's Env input", { a: 0.004, d: 0.4, s: 0.3, r: 0.3 }),
  env: envelope('Amp envelope', "the amplifier's CV input", { a: 0.01, d: 0.3, s: 0.6, r: 0.25 }),

  // No sound and no jacks: something to write on. text: what the empty paper says.
  label: { name: 'Label', tag: 'TXT', kind: 'note', tip: 'A heading for part of your patch. Click it and type.', controls: {}, jacks: {}, text: 'Write a label' },
  note: { name: 'Note', tag: 'TXT', kind: 'note', tip: 'A sheet of paper. Write down how the patch works, or what to try next. It is saved with the patch.', controls: {}, jacks: {}, text: 'Write anything here' },
};

// The lessons keep to the ranges and words they teach. The Lab has room for more.
if (globalThis.document?.body.dataset.page === 'lab')
  for (const m of Object.values(MODULES)) for (const p of [m, ...Object.values(m.controls), ...Object.values(m.jacks)]) Object.assign(p, p.lab);

// In the Lab every knob has a small input beside it, and the voltage there turns the knob. It is named after the knob:
// 'lfo.rate'. Left out are knobs that already have a jack for it, and those that are too slow to work out (`still`).
// The engine turns them some 50 times a second, so they are for slow signals. See Engine.value.
const socket = ({ label, fmt, log, octaves, volt = 1, per }) => ({
  label: `${label} CV`, dir: 'in', accepts: SLOW, knob: true,
  tip: `A voltage here turns ${label}. ${log || octaves ? 'Each volt up doubles it, and each volt down halves it.' : `One volt moves it by ${per ?? fmt(volt).replace('+', '')}.`}`,
});
const SOCKETS = Object.fromEntries(Object.entries(MODULES).map(([type, { controls, jacks }]) => {
  const taken = Object.values(jacks).map((j) => j.moves);
  const own = Object.entries(controls).filter(([name, c]) => !c.options && !c.still && !taken.includes(name));
  return [type, { sockets: Object.fromEntries(own.map(([name, c]) => [name, socket(c)])) }];
}));

// The five kinds of signal. Each has a cable colour of the same name in the stylesheet.
export const SIGNALS = {
  audio: 'Audio',
  pitch: 'V/Oct pitch',
  gate: 'Gate',
  cv: 'Modulation',
  clock: 'Clock',
};

// Names. A key is 'module.part': 'vco.tune'. The second oscillator on the bench is 'vco:2', and its knob 'vco:2.tune'.
export const idOf = (key) => key.split('.')[0];
export const plain = (key) => key.replace(/:\d+/, ''); // the same, for the first of its kind
export const typeOf = (key) => plain(idOf(key));
export const MOST = 9; // of one kind
export const isId = (id) => typeof id === 'string' && Object.hasOwn(MODULES, typeOf(id)) && (id === typeOf(id) || /^\w+:[2-9]$/.test(id));

const part = (key, parts, from = MODULES) => {
  const [id, name] = key.split('.');
  const all = isId(id) ? from[typeOf(id)][parts] : {};
  return Object.hasOwn(all, name) ? all[name] : undefined; // saved data may name anything, also 'constructor'
};
export const controlSpec = (key) => part(key, 'controls');
export const jackSpec = (key) => part(key, 'jacks') ?? part(key, 'sockets', SOCKETS);
// The inputs whose signal comes out of this output again, if it is one that only passes things on.
export const feeds = (out) => jackSpec(out).from?.map((name) => `${idOf(out)}.${name}`);
// The saved cables that still fit these modules.
export const knownCables = (cables, modules) => {
  const fits = (key, dir) => typeof key === 'string' && modules.includes(idOf(key)) && jackSpec(key)?.dir === dir;
  return Array.isArray(cables) ? cables.filter((c) => Array.isArray(c) && fits(c[0], 'out') && fits(c[1], 'in')) : [];
};
