// Real MIDI controllers, through the browser's Web MIDI.
//
// Browsers only offer it on https:// pages and on localhost, and only after asking the user.
// So nothing here asks until connect() is called from a button.

import { knobs, toast } from './ui.js';
import { view, saveView } from './view.js';

const MAP = 'first-patch-midi-map';
const [BEND_WHEEL, MOD_WHEEL, PEDAL] = ['bend', 1, 64];

export const WHY_NOT = {
  insecure: `Browsers only allow MIDI on secure pages. On the computer that runs this site, open http://localhost${location.port ? `:${location.port}` : ''}. On other devices it needs an https:// address.`,
  unsupported: 'This browser cannot use MIDI controllers. Chrome, Edge and Firefox can.',
  denied: 'The browser blocked MIDI. Allow it in the site settings, next to the address, then try again.',
};

class MidiIn extends EventTarget {
  state = !isSecureContext ? 'insecure' : !navigator.requestMIDIAccess ? 'unsupported' : 'off'; // or 'asking', 'denied', 'on'
  names = []; // the controllers that are plugged in
  learning = false;
  picked = null; // the knob on screen waiting for one on the controller
  #access = null;

  constructor() {
    super();
    try {
      this.map = new Map(JSON.parse(localStorage.getItem(MAP)) ?? []); // controller number -> knob
    } catch { this.map = new Map(); }
    const pick = (e) => {
      const knob = this.learning && e.target.closest?.('.knob');
      if (knob) this.#set({ picked: knob.dataset.key });
    };
    document.addEventListener('pointerdown', pick, true);
    document.addEventListener('focusin', pick);
  }

  get possible() { return !['insecure', 'unsupported'].includes(this.state); }
  #set(change) {
    Object.assign(this, change);
    this.dispatchEvent(new Event('change'));
  }

  async connect() {
    if (!this.possible || this.state === 'asking' || this.state === 'on') return;
    this.#set({ state: 'asking' });
    try {
      this.#access = await navigator.requestMIDIAccess();
    } catch {
      return this.#set({ state: 'denied' });
    }
    this.#access.onstatechange = () => this.#listen();
    view.midi = true;
    saveView();
    this.state = 'on';
    this.#listen();
  }
  disconnect() {
    if (this.#access) {
      this.#access.onstatechange = null;
      for (const input of this.#access.inputs.values()) input.onmidimessage = null;
    }
    view.midi = false;
    saveView();
    this.#set({ state: 'off', names: [], learning: false, picked: null });
    this.dispatchEvent(new Event('lost'));
  }
  // Once allowed, later visits connect by themselves, without a question.
  async resume() {
    if (!view.midi || this.state !== 'off') return;
    try {
      if ((await navigator.permissions.query({ name: 'midi' })).state === 'granted') await this.connect();
    } catch { /* this browser cannot say, so wait for the button */ }
  }
  #listen() {
    const inputs = [...this.#access.inputs.values()].filter((i) => i.state === 'connected');
    for (const input of inputs) input.onmidimessage = (e) => this.dispatchEvent(new CustomEvent('message', { detail: [...e.data] }));
    const fewer = inputs.length < this.names.length;
    this.#set({ names: inputs.map((i) => i.name ?? 'MIDI controller') });
    if (fewer) this.dispatchEvent(new Event('lost')); // unplugged: its Note Offs will never come
  }

  /* ---------- linking knobs ---------- */

  learn(on) { this.#set({ learning: on, picked: null }); }
  clearMap() {
    this.map.clear();
    this.#saveMap();
  }
  #saveMap() {
    try { localStorage.setItem(MAP, JSON.stringify([...this.map])); } catch { /* private browsing: not kept */ }
    this.#set({});
  }
  // A controller's knob moved. Returns whether it was used here.
  turned(number, value) {
    if (this.learning && this.picked) {
      const key = this.picked;
      for (const [n, k] of this.map) if (k === key) this.map.delete(n);
      this.map.set(number, key);
      this.picked = null;
      toast(`Controller ${number} now turns ${knobs.get(key).label}.`, 'good');
      this.#saveMap();
    }
    const knob = this.map.has(number) && knobs.get(this.map.get(number));
    knob?.turn?.(value / 127);
    return !!knob;
  }
}
export const midiIn = new MidiIn();

// What a page does with the messages. keys: { on(note, velocity), off(note), releaseAll(), wheel(id, value), direct(bytes) }
export function playFrom(keys) {
  const down = new Set();
  const kept = new Set(); // let go while the sustain pedal was down
  let pedal = false;
  const off = (note) => (pedal ? kept.add(note) : keys.off(note));
  const stop = () => {
    pedal = false;
    down.clear();
    kept.clear();
    keys.releaseAll();
  };
  midiIn.addEventListener('lost', stop);
  midiIn.addEventListener('message', ({ detail: bytes }) => {
    if (keys.direct(bytes)) return;
    const [status, a, b] = bytes;
    const kind = status >> 4;
    if (kind === 0x9 && b) {
      kept.delete(a);
      down.add(a);
      keys.on(a, b);
    } else if (kind === 0x8 || kind === 0x9) {
      if (down.delete(a)) off(a);
    } else if (kind === 0xe) keys.wheel(BEND_WHEEL, Math.max(-1, Math.min(1, (a + b * 128 - 8192) / 8191)));
    else if (kind === 0xb) {
      if (a === 120 || a === 123) return stop();
      if (midiIn.turned(a, b)) return;
      if (a === MOD_WHEEL) keys.wheel('mod', b / 127);
      if (a === PEDAL) {
        pedal = b >= 64;
        if (!pedal) for (const note of [...kept]) if (kept.delete(note) && !down.has(note)) keys.off(note);
      }
    }
  });
}
