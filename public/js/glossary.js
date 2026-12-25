// What the underlined words in a lesson mean. Bold words with an entry here get an underline and a tooltip.
// Bold words without one are only emphasis.

import { MODULES } from './modules.js';
import { h } from './ui.js';

// Several spellings may share one explanation. Lower case, without "the" or a final colon.
const TERMS = [
  // sound
  ['wave', 'A pattern that repeats. In sound, it is air pressure going up and down.'],
  ['sine wave|sine', 'The smoothest and simplest wave. It holds one frequency and no overtones.'],
  ['triangle', 'A wave with straight sides. Only odd harmonics, and they fade fast, so it sounds soft.'],
  ['square', 'A wave that is either high or low. Only odd harmonics, but strong ones, so it sounds hollow.'],
  ['sawtooth', 'A wave that climbs and drops at once. It has every harmonic, so it sounds bright and buzzy.'],
  ['frequency', 'How many times a wave repeats each second. Measured in hertz (Hz).'],
  ['pitch', 'How high or low a note sounds. It follows the frequency.'],
  ['amplitude', 'How tall a wave is. Taller sounds louder.'],
  ['loudness|volume', 'How strong a sound seems to your ear. It follows the amplitude.'],
  ['octave', 'The distance between a note and the next one with the same name. The frequency doubles.'],
  ['cents', 'A fine measure of pitch. 100 cents make a semitone, the step from one key to the next.'],
  ['timbre|tone|colour', 'The character of a sound: what tells a flute from a violin on the same note.'],
  ['fundamental', 'The lowest sine wave in a note, and the pitch you name. It is the 1st harmonic.'],
  ['overtones', 'The quieter sine waves above the fundamental. They give a sound its character.'],
  ['harmonic series', 'Frequencies at whole-number multiples of the fundamental: ×2, ×3, ×4 and so on.'],
  ['new harmonics', 'Overtones that were not in the original sound. Bending a wave creates them.'],
  // building a synth
  ['modular synth|modular', 'A synth made of separate boxes that you connect yourself with cables.'],
  ['semi-modular', 'A synth that is wired inside, with sockets that let you change the wiring.'],
  ['hardwired', 'Connected at the factory. The route cannot be changed.'],
  ['eurorack', 'The most common size and power standard for modules, so that different makers fit one case.'],
  ['oscillator', 'The module that repeats a wave shape and so makes the raw sound. Also called a VCO.'],
  ['output|outputs', 'A socket a signal comes out of. Here it sits on a light plate.'],
  ['input|inputs', 'A socket a signal goes into. Here it has light text on the dark panel.'],
  ['voltages|control voltage|cv', 'An electrical level that tells a module what to do, such as which note to play. CV for short.'],
  ['pitch cv|v/oct pitch', 'The voltage that says which key you pressed. One volt more is one octave higher.'],
  ['gate cv|gate', 'A voltage that is on while a key is held and off when it is let go. It says when.'],
  ['mod cv', 'The modulation wheel as a voltage: 0 at the bottom, 1 at the top.'],
  ['trigger', 'A very short pulse that says “now”. Unlike a gate, it does not say how long.'],
  ['v/oct|one volt per octave', 'The usual tuning standard: each extra volt raises the pitch by one octave.'],
  ['audio', 'A signal fast enough to hear: the sound itself.'],
  ['signal', 'A voltage that changes over time. It can be a sound or an instruction.'],
  ['amplifier|vca', 'Voltage-Controlled Amplifier: a volume knob that a voltage turns for you.'],
  ['second amplifier', 'Another volume control after the first. The sound passes through both, so their volumes multiply.'],
  ['envelope|envelopes|envelope generator', 'A shape that runs once per note. It usually rises and falls, to move the volume or the filter.'],
  ['amp envelope', 'The envelope patched to the amplifier. It shapes how loud the note is over time.'],
  ['filter envelope', 'The envelope patched to the filter. It shapes how bright the note is over time.'],
  // filter
  ['subtractive synthesis', 'Making sounds by starting with a rich wave and filtering parts of it away.'],
  ['filter', 'A module that removes part of a sound, chosen by frequency. Also called a VCF.'],
  ['cutoff', 'The frequency where the filter starts to remove things.'],
  ['low pass', 'Keeps what is below the cutoff. Darker and rounder.'],
  ['high pass', 'Keeps what is above the cutoff. Thinner and lighter.'],
  ['band pass', 'Keeps a slice around the cutoff and removes both sides.'],
  ['slope', 'How quickly sound fades beyond the cutoff, in decibels (dB) per octave.'],
  ['pole', 'One stage of a filter. Each adds 6 dB per octave to the slope.'],
  ['resonance', 'A boost right at the cutoff. A lot of it makes the filter whistle.'],
  ['env amt', 'How far the envelope pushes the cutoff, and in which direction.'],
  ['lfo amt', 'How far the LFO moves the cutoff.'],
  ['key tracking|key track', 'Moving the cutoff along with the note, so high and low keys sound equally bright.'],
  ['key tracker', 'A module that turns “which key?” into a voltage you can reshape and send anywhere.'],
  ['pivot', 'The key a key tracker measures from. Nothing changes there.'],
  ['pitch wheel', 'Bends the note up or down, and springs back to the middle.'],
  ['modulation wheel', 'Adds as much movement or brightness as you like. It stays where you leave it.'],
  // modulation
  ['modulation', 'Letting one signal move a setting of something else.'],
  ['lfo|lfos|low-frequency oscillator|square lfo', 'Low-Frequency Oscillator: a wave too slow to hear, used to move other settings.'],
  ['attenuator', 'Makes a signal smaller.'],
  ['inverter', 'Turns a signal upside down, so that up becomes down.'],
  ['attenuverter', 'Makes a signal smaller, turns it upside down, or both, with one knob.'],
  ['offset', 'A steady voltage added to a signal. It lifts or lowers the whole thing.'],
  ['vibrato', 'A quick, small wobble of the pitch.'],
  ['tremolo', 'A regular wobble of the volume.'],
  ['depth', 'How far a modulation moves its target.'],
  ['pulse width|duty cycle', 'The share of each cycle a pulse wave spends high. 50% is a square wave.'],
  ['pulse width modulation|pwm', 'Moving the pulse width while the note plays. It sounds like two oscillators drifting.'],
  ['frequency modulation|fm', 'One signal moving the frequency of another. Slow gives vibrato, fast gives new tones.'],
  ['retrigger', 'Restarting the LFO on every key press, so each note moves the same way.'],
  ['free running', 'An LFO that ignores the keys and keeps its own time.'],
  ['phase', 'Where in its cycle a wave is. Measured in degrees, 360 for a full cycle.'],
  ['sample and hold', 'Measures a changing value and keeps it until the next pulse. It gives random steps.'],
  ['slew limiter|slew', 'Limits how fast a voltage may change, so jumps become slides.'],
  ['glide|portamento', 'Sliding from one note to the next.'],
  ['quantized', 'Rounded to the nearest allowed value, such as the notes of a scale.'],
  // modular
  ['clock|clock signal', 'A steady stream of pulses that keeps modules in time, like a metronome.'],
  ['clock divider', 'Passes on only every second, third or fourth pulse, for slower rhythms.'],
  ['sequencer', 'Stores a row of voltages and steps through them, one for each clock pulse.'],
  ['multiple|mult', 'Copies one signal to several outputs.'],
  ['passive', 'Works without power. A passive multiple only joins its sockets together.'],
  ['buffered', 'Has its own small amplifier, so each copy keeps its exact voltage.'],
  ['mixer', 'Adds several signals into one.'],
  ['multiplier|four-quadrant', 'Multiplies two signals, moment by moment. It understands negative voltages too.'],
  ['ring modulation', 'Multiplying two sounds. You hear their sums and differences, often like a bell.'],
  ['sidebands|new frequencies', 'Extra frequencies that appear above and below the originals.'],
  ['audio rate', 'Fast enough to hear, above about 20 cycles per second.'],
  ['control rate', 'Too slow to hear as a tone, so you hear movement instead.'],
  // effects
  ['effect|fx', 'Something that changes a sound after it has been made.'],
  ['cancel', 'When one wave goes up exactly as another goes down, they add up to nothing.'],
  ['comb filter', 'What a sound plus a slightly late copy gives: a row of evenly spaced notches.'],
  ['delay', 'Plays a copy of the sound a little later.'],
  ['echo', 'A copy late enough to hear as a separate sound.'],
  ['feedback', 'Sending the output back to the input, so it goes round again.'],
  ['chorus', 'Slightly late, slowly drifting copies that make one sound seem like several.'],
  ['flanger', 'A very short, sweeping delay. It sounds like a jet passing.'],
  ['flange', 'The rim of a tape reel. Pressing on it slows the tape slightly.'],
  ['phaser', 'Moves a few notches through the sound by shifting its phase.'],
  ['all-pass filters', 'Filters that change timing, not loudness: every frequency gets through.'],
  ['tail', 'The smooth fade at the end of a reverb.'],
  ['spring', 'A coil that carries sound from one end to the other and back, for reverb.'],
  ['chirp', 'A tiny sweep in pitch. A spring makes one because high sounds travel along it more slowly.'],
  ['saturator', 'Rounds off the peaks gently, as tape does.'],
  ['tube', 'A valve amplifier. It bends one half of the wave more than the other.'],
  ['overdrive', 'Gentle clipping: clean when quiet, gritty when loud.'],
  ['distortion', 'Hard clipping. The peaks are cut flat.'],
  ['fuzz', 'Extreme clipping. Little is left except a rough square wave.'],
  ['wavefolder', 'Folds the peaks back down where other effects would cut them off.'],
  ['overload', 'Sending in more level than a circuit can handle.'],
  ['bitcrusher', 'Stores sound with too little detail on purpose.'],
  ['sample rate', 'How many times per second a sound is measured.'],
  ['bits', 'How finely each measurement is stored. One more bit doubles the number of steps.'],
  ['aliasing', 'False, lower tones that appear when a sound is measured too seldom.'],
  ['pan', 'Placing a sound between the left and right speakers.'],
  ['mono check', 'Adding left and right together, to hear what a single speaker would play.'],
  // MIDI
  ['midi|musical instrument digital interface', 'Musical Instrument Digital Interface: the shared language of electronic instruments.'],
  ['bytes', 'Numbers made of eight ones and zeros. Each can be 0 to 255.'],
  ['status byte', 'The first byte of a message. It says what kind it is and for which channel.'],
  ['data byte', 'A byte that carries a value from 0 to 127.'],
  ['7 bits', 'Seven ones and zeros, which make 128 values: 0 to 127.'],
  ['14-bit', 'Two 7-bit values joined together, for 16,384 steps.'],
  ['most significant byte', 'The coarse half of a large number. MSB for short.'],
  ['least significant byte', 'The fine half of a large number. LSB for short.'],
  ['note on', 'The message sent when a key goes down.'],
  ['note off', 'The message sent when a key comes up.'],
  ['velocity', 'How fast a key goes down, from 1 to 127. It usually sets the loudness.'],
  ['stuck note', 'A note that never ends because its Note Off got lost.'],
  ['channel', 'One of 16 lanes in a MIDI cable. A synth only listens to its own.'],
  ['port', 'A separate MIDI connection, with 16 channels of its own.'],
  ['control change|cc', 'A message that moves one numbered control to a value from 0 to 127.'],
  ['mapping', 'Choosing which controller number moves which setting.'],
  ['midi learn', 'Click a setting, move a knob, and the two are linked.'],
  ['zipper noise|staircase', 'The stepping you hear when a value jumps and does not glide.'],
  ['nrpn|non-registered parameter number', 'A way to reach thousands of extra settings, in fine steps, through ordinary Control Changes.'],
  ['rpns', 'Registered Parameter Numbers: settings that mean the same on every synth, such as bend range.'],
  ['program change', 'A message that picks a sound by number.'],
  ['channel pressure', 'One value for how hard you lean on the keys after pressing them. Also called aftertouch.'],
  ['poly pressure', 'Like Channel Pressure, but separate for each key.'],
  ['sysex|system exclusive', 'Messages of any length. Most of them are only understood by one maker’s gear.'],
  ['song position', 'Tells every machine where in the song to continue.'],
  ['real-time', 'Messages such as the clock, which may cut in between others so that they are never late.'],
  ['serial', 'One after the other, in single file.'],
  ['running status', 'Leaving out a status byte that is the same as the last one, to save time.'],
  ['usb midi interface', 'A small box that connects old five-pin MIDI gear to a USB port.'],
  ['midi controller', 'A keyboard, knobs or pads that send MIDI. Most make no sound of their own.'],
];
const terms = new Map(TERMS.flatMap(([names, text]) => names.split('|').map((n) => [n, text])));

const { shape, ...stages } = MODULES.env.controls;
const byName = Object.fromEntries(Object.values(stages).map((s) => [s.label, s]));
const shapes = new Map(shape.options.map(([name, , tip]) => [name, tip]));
// Delay and Hold are ordinary words as well, so they only count where a lesson marks them.
const IN_TEXT = /\b(DAHDSR|AHDSR|ADSR|AD|AR|Attack|Decay|Sustain|Release)\b/;

function mark(el, title, tip, stage) {
  el.classList.add('term');
  Object.assign(el.dataset, { tipTitle: title, tip });
  if (stage) el.dataset.stage = stage;
  el.tabIndex = 0;
  return el;
}
const markStage = (el, { label, tip, stage }) => mark(el, label, tip, stage);

// envelopes: also find envelope stages and shapes in the running text. Elsewhere those words mean other things.
export function explain(root, envelopes) {
  for (const b of root.querySelectorAll('b')) {
    const text = b.textContent.trim();
    const stage = b.dataset.stage && Object.values(stages).find((s) => s.stage === b.dataset.stage);
    const tip = shapes.get(text) ?? terms.get(text.toLowerCase().replace(/[:.]$|’s$/, ''));
    if (stage) markStage(b, stage);
    else if (tip) mark(b, text[0].toUpperCase() + text.slice(1).replace(/:$/, ''), tip);
  }
  if (!envelopes) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found = [];
  while (walker.nextNode()) if (IN_TEXT.test(walker.currentNode.data) && !walker.currentNode.parentElement.closest('b, a, kbd')) found.push(walker.currentNode);
  for (const node of found)
    node.replaceWith(...node.data.split(IN_TEXT).map((word) => (byName[word] ? markStage(h('b', {}, word), byName[word])
      : shapes.has(word) ? mark(h('b', {}, word), word, shapes.get(word)) : word)));
}
