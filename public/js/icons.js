// Every small drawing. Lines only, so they take the colour of the text around them.

// On buttons and title bars, in a 20 by 20 square.
export const icon = (d) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
export const CLOSE = 'M5.5 5.5L14.5 14.5M14.5 5.5L5.5 14.5';
export const PENCIL = 'M4 16L4.8 12.6L13.4 4L16 6.6L7.4 15.2Z';
export const TURN = 'M16 10.5A6 6 0 1 1 14 5.6M14.6 2.4V6.2H10.8';
export const LESS = 'M5 10H15';
export const MORE = 'M5 10H15M10 5V15';
export const UNDO = 'M7.5 4L3.5 8L7.5 12M4 8H12A4.2 4.2 0 0 1 12 16.4H8';
export const REDO = 'M12.5 4L16.5 8L12.5 12M16 8H8A4.2 4.2 0 0 0 8 16.4H12';
export const UNPLUG = 'M7 3V7M13 3V7M5 7H15V9.5A5 5 0 0 1 5 9.5ZM10 14.5V18';
export const BIN = 'M3.5 5.5H16.5M8 5.5V3.5H12V5.5M5.2 5.5L6 17H14L14.8 5.5M8.4 8.5V14M11.6 8.5V14';
export const DISK = 'M3.5 3.5H13.5L16.5 6.5V16.5H3.5ZM6.5 3.5V7.5H12V3.5M6 16.5V11H14V16.5';
export const COPY = 'M7 7H17V17H7ZM13 7V3H3V13H7';
export const GRID = 'M3 3H8.5V8.5H3ZM11.5 3H17V8.5H11.5ZM3 11.5H8.5V17H3ZM11.5 11.5H17V17H11.5Z';
export const SHRINK = 'M8.5 3V8.5H3M11.5 3V8.5H17M8.5 17V11.5H3M11.5 17V11.5H17';

// One for each kind of module: what it is, or what it does to a signal.
export const MODULE_ICONS = {
  keys: 'M2.5 4H17.5V16H2.5ZM7.5 11V16M12.5 11V16M6 4V11H9V4M11 4V11H14V4',
  clock: 'M7.3 3H12.7L16 17H4ZM4.8 13.4H15.2M10 13.4L14.8 4.8', // a metronome
  seq: 'M3 17V12M6.5 17V8M10 17V14M13.5 17V4M17 17V10',
  vco: 'M2 10C4 1.5 8 1.5 10 10S16 18.5 18 10',
  vco2: 'M2 15L9 5V15L16 5V15H18',
  ring: 'M10 3A7 7 0 1 1 10 17A7 7 0 1 1 10 3M7.3 7.3L12.7 12.7M12.7 7.3L7.3 12.7',
  vcf: 'M2 7H8.5C11 7 11 4 12.5 4S14.5 9 17 17',
  vca: 'M5.5 4L16 10L5.5 16ZM2 10H5.5M16 10H18.5',
  vca2: 'M5.5 4L16 10L5.5 16ZM2 10H5.5M16 10H18.5',
  out: 'M3 7.5H6L10 4V16L6 12.5H3ZM12.8 7.3A4 4 0 0 1 12.8 12.7M15 4.8A7.5 7.5 0 0 1 15 15.2',
  lfo: 'M2 13L6.5 5L13.5 15L18 7',
  env: 'M2 16.5L5.5 4L9 10H13.5L18 16.5',
  fenv: 'M2 16.5L5.5 4L9 10H13.5L18 16.5',
  mult: 'M2 10H7M7 10L17 3.5M7 10H17M7 10L17 16.5',
  atv: 'M10 3V9.5M6.7 6.2H13.3M6.7 14.5H13.3',
  track: 'M3 3V17H17M3 14L16 4',
  echo: 'M3 16.5V3.5M7.5 16.5V8M12 16.5V11M16.5 16.5V13.5',
  sum: 'M5 3V17M10 3V17M15 3V17M3 7H7M8 12.5H12M13 6H17',
  drive: 'M2 10L4.5 5H8.5L11.5 15H15.5L18 10',
  crush: 'M2 16V12.5H6V9H10V5.5H14V9H18V12.5',
  chorus: 'M2 7.5C5 2.5 7 2.5 10 7.5S15 12.5 18 7.5M2 12.5C5 7.5 7 7.5 10 12.5S15 17.5 18 12.5',
  flanger: 'M2 5C4 5 3.5 15 5 15S6.5 5 8 5S9.5 15 11 15S12.5 5 14 5S15.5 15 17.5 15',
  phaser: 'M2 5.5H4C6 5.5 6 15 7.5 15S9 5.5 10.5 5.5S12 15 13.5 15S15 5.5 18 5.5',
  verb: 'M4 10H4.2M7 6.8A4.6 4.6 0 0 1 7 13.2M10.2 4.4A8 8 0 0 1 10.2 15.6M13.4 2.4A11.5 11.5 0 0 1 13.4 17.6',
  stereo: 'M7 5A5 5 0 1 0 7 15A5 5 0 1 0 7 5M13 5A5 5 0 1 0 13 15A5 5 0 1 0 13 5',
  label: 'M4 7V4H16V7M10 4V16.5M7.5 16.5H12.5',
  note: 'M3.5 3H16.5V12L12 17H3.5ZM12 17V12H16.5M6.8 7H13.2M6.8 10.2H10',
};

// The choices on a module, 28 by 18: a wave, how a filter cuts, the outline of an envelope.
const shapes = {
  sine: 'M2 9C6 -1 10 -1 14 9S22 19 26 9',
  triangle: 'M2 9L8 2L20 16L26 9',
  sawtooth: 'M2 16L14 2V16L26 2V16',
  square: 'M2 16V2H14V16H26V2',
  sawup: 'M2 16L14 2V16L26 2V16',
  sawdown: 'M2 16V2L14 16V2L26 16',
  random: 'M2 11H7V4H12V14H17V7H22V2H26',
  lowpass: 'M2 5H13C18 5 19 9 21 17',
  bandpass: 'M3 17C9 16 10.5 3 14 3S19 16 25 17',
  highpass: 'M26 5H15C10 5 9 9 7 17',
  AD: 'M4 16L10 3L24 16',
  AR: 'M4 16L9 3H18L24 16',
  ADSR: 'M3 16L7 3L12 9H19L25 16',
  AHDSR: 'M2 16L6 3H10L14 9H20L26 16',
  DAHDSR: 'M1 16H6L9 3H13L16 9H21L27 16',
  threefold: 'M1 9H9M9 9L18 3H27M9 9H27M9 9L18 15H27',
  line: 'M3 16L25 2',
  split: 'M3 14H14V4H25',
  vee: 'M3 3L14 15L25 3',
  // the curve that a drive bends the wave with
  saturator: 'M3 15.5C13 15.5 12 2.5 25 2.5',
  tube: 'M3 12.5C9 12.5 11 2.5 25 2.5',
  overdrive: 'M3 16C9 16 11.5 13 14 9S19 2 25 2',
  distortion: 'M3 15.5H9L19 2.5H25',
  fuzz: 'M3 15.5H13L15 2.5H25',
  fold: 'M3 6L8 15L14 3L20 15L25 6',
  hall: 'M4 16V8L14 2L24 8V16Z',
  plate: 'M5 3H23V15H5ZM9 6L13 12M15 6L19 12',
  spring: 'M1 9H4C4 2 9 2 9 9S5.5 16 5.5 9M9 9C9 2 14 2 14 9S10.5 16 10.5 9M14 9C14 2 19 2 19 9S15.5 16 15.5 9M19 9C19 2 24 2 24 9H27',
};
export const waveIcon = (name) => `<svg viewBox="0 0 28 18" aria-hidden="true"><path d="${shapes[name]}"/></svg>`;

// A push-pin seen from the side, with a line through it while it is not in use. The stylesheet moves both.
export const PIN = `<svg viewBox="0 0 24 24" aria-hidden="true"><g class="pin"><path d="M8 3H16M9.5 3.2L9 10.5C6.8 11.4 5.8 13 5.6 15H18.4C18.2 13 17.2 11.4 15 10.5L14.5 3.2ZM12 15V21.5"/></g><path class="gap" pathLength="1" d="M3.5 3.5L20.5 20.5"/><path class="cross" pathLength="1" d="M3.5 3.5L20.5 20.5"/></svg>`;
