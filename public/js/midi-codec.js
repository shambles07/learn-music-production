// MIDI messages as bytes: writing them, reading them, and how long they take. No audio, no DOM.
// Channels are 1 to 16 here, as people count them. On the wire they are 0 to 15.

const status = (kind, channel) => (kind << 4) | (channel - 1);
export const noteOn = (ch, note, velocity) => [status(0x9, ch), note, velocity];
export const noteOff = (ch, note) => [status(0x8, ch), note, 64];
export const polyPressure = (ch, note, v) => [status(0xa, ch), note, v];
export const cc = (ch, number, value) => [status(0xb, ch), number, value];
export const program = (ch, number) => [status(0xc, ch), number];
export const pressure = (ch, v) => [status(0xd, ch), v];
export const pitchBend = (ch, v14) => [status(0xe, ch), v14 & 127, v14 >> 7]; // the fine byte goes first
export const songPosition = (sixteenths) => [0xf2, sixteenths & 127, sixteenths >> 7];
export const CLOCK = [0xf8];
export const START = [0xfa];
export const CONTINUE = [0xfb];
export const STOP = [0xfc];
export const IDENTITY = [0xf0, 0x7e, 0x7f, 0x06, 0x01, 0xf7]; // "whoever you are, tell me"

// A 14-bit number sent through ordinary 7-bit control changes, in two halves.
const wide = (ch, [msb, lsb], number, value) => [
  cc(ch, msb, number >> 7), cc(ch, lsb, number & 127), cc(ch, 6, value >> 7), cc(ch, 38, value & 127),
];
export const nrpn = (ch, number, value) => wide(ch, [99, 98], number, value);
export const rpn = (ch, number, value) => wide(ch, [101, 100], number, value);

/* ---------- pitch bend ---------- */

export const BEND_CENTRE = 8192;
// Wheel position -1..1 to a bend value. With 7 bits only the coarse byte moves.
export function bendValue(v, bits = 14) {
  const half = 2 ** (bits - 1);
  const n = Math.round(half + v * (v < 0 ? half : half - 1));
  return n << (14 - bits);
}
export const bendCents = (value, semitones) => ((value - BEND_CENTRE) / BEND_CENTRE) * semitones * 100;
export const bendStep = (bits, semitones) => (semitones * 100) / 2 ** (bits - 1); // cents between neighbours

/* ---------- time on the wire ---------- */

// 31,250 bits per second, and every byte travels with a start bit and a stop bit.
export const BYTE_MS = (10 / 31250) * 1000;

// Messages queue for the cable one behind the other. runningStatus: skip a status byte that repeats the last.
export function onWire(messages, { runningStatus = false, byteMs = BYTE_MS } = {}) {
  let last = null;
  let at = 0;
  return messages.map((bytes) => {
    const size = bytes.length - (runningStatus && bytes[0] === last && bytes[0] < 0xf0 ? 1 : 0);
    if (bytes[0] < 0xf8) last = bytes[0] < 0xf0 ? bytes[0] : null; // realtime messages do not disturb it
    const start = at;
    at += size * byteMs;
    return { start, end: at, size };
  });
}

/* ---------- reading ---------- */

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (n) => `${NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
export const CC_NAMES = {
  1: 'Modulation wheel', 6: 'Data entry (coarse)', 7: 'Volume', 10: 'Pan', 11: 'Expression', 33: 'Modulation wheel (fine)', 38: 'Data entry (fine)', 64: 'Sustain pedal',
  71: 'Resonance', 72: 'Release time', 73: 'Attack time', 74: 'Brightness (cutoff)', 98: 'NRPN number (fine)', 99: 'NRPN number (coarse)',
  100: 'RPN number (fine)', 101: 'RPN number (coarse)', 120: 'All Sound Off', 123: 'All Notes Off',
};
const REALTIME = { 0xf8: ['clock', 'Clock'], 0xfa: ['start', 'Start'], 0xfb: ['continue', 'Continue'], 0xfc: ['stop', 'Stop'], 0xfe: ['sensing', 'Active Sensing'], 0xff: ['reset', 'System Reset'] };

// { type, name, text, channel, bytes: [what each byte says] }
export function describe([first, a, b, ...rest]) {
  if (REALTIME[first]) {
    const [type, name] = REALTIME[first];
    return { type, name, text: 'for everyone, no channel', bytes: [name] };
  }
  if (first === 0xf2) return { type: 'position', name: 'Song Position', text: `sixteenth note ${a + b * 128}`, bytes: ['Song Position', 'position, fine', 'position, coarse'] };
  if (first === 0xf0) return { type: 'sysex', name: 'System Exclusive', text: 'identity request', bytes: ['SysEx begins', 'not real time', 'any device', 'general information', 'identity request', 'SysEx ends'].slice(0, 3 + rest.length) };
  if (first >= 0xf0) return { type: 'system', name: 'System message', text: 'for everyone, no channel', bytes: ['System message', 'data', 'data'] };
  const channel = (first & 15) + 1;
  const read = {
    0x8: () => ['noteoff', 'Note Off', noteName(a), [`note ${a} = ${noteName(a)}`, `release speed ${b}`]],
    0x9: () => (b ? ['noteon', 'Note On', `${noteName(a)}, velocity ${b}`, [`note ${a} = ${noteName(a)}`, `velocity ${b}`]] : ['noteoff', 'Note On, velocity 0', `${noteName(a)}, means Note Off`, [`note ${a} = ${noteName(a)}`, 'velocity 0 = off']]),
    0xa: () => ['polypressure', 'Poly Pressure', `${noteName(a)}, ${b}`, [`note ${a} = ${noteName(a)}`, `pressure ${b}`]],
    0xb: () => ['cc', 'Control Change', `${a}${CC_NAMES[a] ? ` ${CC_NAMES[a]}` : ''} = ${b}`, [`controller ${a}`, `value ${b}`]],
    0xc: () => ['program', 'Program Change', `sound ${a + 1}`, [`program ${a}`]],
    0xd: () => ['pressure', 'Channel Pressure', `${a}`, [`pressure ${a}`]],
    0xe: () => ['bend', 'Pitch Bend', `${a + b * 128 - BEND_CENTRE > 0 ? '+' : ''}${a + b * 128 - BEND_CENTRE}`, [`fine ${a}`, `coarse ${b}`]],
  }[first >> 4]();
  const [type, name, text, data] = read;
  return { type, name, text, channel, bytes: [`${name}, channel ${channel}`, ...data] };
}
export const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');
export const binary = (n) => n.toString(2).padStart(8, '0');
