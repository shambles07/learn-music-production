// The patches someone has saved in the Lab, each with a name and a description, and the parts of the page to
// save, open and delete them. They are kept in this browser.

import { h, toast } from './ui.js';
import { icon, CLOSE, COPY, DISK, PENCIL } from './icons.js';

const STORE = 'first-patch-patches';
const $ = (sel) => document.querySelector(sel);

// The same bench gives the same text, whatever order it was put together in.
const flat = (bench) => JSON.stringify(bench, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

// Always read again before changing anything: another tab may have saved a patch in the meantime.
function read() {
  try {
    const list = JSON.parse(localStorage.getItem(STORE));
    return Array.isArray(list) ? list.filter((p) => p?.id && typeof p.name === 'string' && p.bench) : [];
  } catch {
    return [];
  }
}
function write(list) {
  try {
    localStorage.setItem(STORE, JSON.stringify(list));
    return true;
  } catch {
    toast('This browser did not have room to save that, or does not allow it.', 'warn');
    return false;
  }
}

// bench(): the bench as it is now. open(patch): put a saved one on the bench. onSaved(id): the bench is now that patch
export function createPatches({ bench, open, onSaved }) {
  let list = read();
  let current = null; // the saved patch the bench began as, if any
  const find = (id) => list.find((p) => p.id === id) ?? null;

  /* ---------- the dialog ---------- */

  const name = h('input', { type: 'text', id: 'patch-name', required: true, maxlength: 60, autocomplete: 'off', placeholder: 'For example: Rubber bass' });
  const about = h('textarea', { id: 'patch-about', rows: 5, maxlength: 2000, placeholder: 'What does it sound like? Which knobs are worth turning?' });
  const heading = h('h2', { id: 'patch-editor-title' });
  const editor = h('dialog', { id: 'patch-editor', 'aria-labelledby': 'patch-editor-title' },
    h('form', { method: 'dialog' }, heading,
      h('label', { for: 'patch-name' }, 'Name'), name,
      h('label', { for: 'patch-about' }, 'Description'), about,
      h('div', { class: 'row-buttons' }, h('button', { class: 'main' }, 'Save'), h('button', { type: 'button', onclick: () => editor.close() }, 'Cancel'))));
  document.body.append(editor);
  let done = () => {};
  editor.querySelector('form').addEventListener('submit', (e) => {
    if (!name.value.trim()) { // only spaces
      e.preventDefault();
      name.value = '';
      name.reportValidity();
    } else done({ name: name.value.trim(), about: about.value.trim() });
  });
  about.addEventListener('keydown', (e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && editor.querySelector('.main').click());
  function edit(title, start, then) {
    heading.textContent = title;
    name.value = start?.name ?? '';
    about.value = start?.about ?? '';
    done = then;
    editor.showModal();
    name.select();
  }

  /* ---------- saving ---------- */

  function put(patch, message) {
    const next = read().filter((p) => p.id !== patch.id);
    if (!write([patch, ...next])) return;
    list = read();
    onSaved(patch.id);
    toast(message, 'good');
  }
  const create = (details) => put({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...details, at: Date.now(), bench: bench() }, `Saved “${details.name}”.`);
  const saveNew = () => edit('Save this patch', null, create);
  const saveCopy = () => edit('Save a copy', { name: `${current.name} 2`.slice(0, 60), about: current.about }, create);
  const save = () => (current ? put({ ...current, at: Date.now(), bench: bench() }, `Saved “${current.name}”.`) : saveNew());
  // Only the words. The patch itself stays as it was saved.
  const editDetails = () => edit('Name and description', current, (details) => put({ ...current, ...details }, `Saved “${details.name}”.`));
  function remove(id) {
    if (!write(read().filter((p) => p.id !== id))) return;
    list = read();
    onSaved(current?.id === id ? null : current?.id);
  }

  /* ---------- the panel ---------- */

  const title = h('b');
  const note = h('span', { class: 'saved' });
  const text = h('p', { class: 'about' });
  const button = (label, d, tip, onclick) => h('button', { type: 'button', 'data-tip-title': label, 'data-tip': tip, html: icon(d), onclick }, label);
  const saveButton = button('Save', DISK, 'Keeps this bench under a name, with a description.', save);
  const details = button('Edit details', PENCIL, 'Change the name and the description. Double-clicking the name does the same.', editDetails);
  const copy = button('Save a copy', COPY, 'Keeps this version next to the first one.', saveCopy);
  title.addEventListener('dblclick', () => (current ? editDetails() : saveNew()));
  const rows = h('ul');
  const count = h('span', { class: 'count' });
  const library = h('details', { class: 'fold' }, h('summary', {}, 'My patches', count), rows);
  const el = h('section', { id: 'patch', 'aria-label': 'Patch' }, h('div', { class: 'patch-name' }, title, note), text, h('div', { class: 'row-buttons' }, saveButton, details, copy), library);

  function row(p) {
    const sure = h('button', { type: 'button', class: 'drop', 'aria-label': `Delete ${p.name}`, title: 'Delete', html: icon(CLOSE), onclick() {
      if (sure.dataset.sure) return remove(p.id);
      sure.dataset.sure = true; // it cannot be brought back, so ask once more
      sure.textContent = 'Delete?';
      sure.addEventListener('blur', show, { once: true });
      sure.focus();
    } });
    return h('li', { class: p.id === current?.id ? 'open' : null },
      h('button', { type: 'button', class: 'pick-patch', onclick: () => open(p) }, h('b', {}, p.name), h('small', {}, p.about || new Date(p.at).toLocaleDateString(undefined, { dateStyle: 'medium' }))), sure);
  }
  function show() {
    title.textContent = current?.name ?? 'Untitled patch';
    text.textContent = current?.about ?? '';
    text.hidden = !current?.about;
    details.hidden = copy.hidden = !current;
    count.textContent = list.length;
    rows.replaceChildren(...(list.length ? list.map(row) : [h('li', { class: 'empty' }, 'Nothing here yet. Save a patch and it shows up here.')]));
  }
  // id: the saved patch on the bench, or null. Called after every change.
  let shown;
  let kept; // that patch as text, to compare with
  function update(id) {
    const next = find(id);
    if (next !== current || list !== shown) {
      current = next;
      shown = list;
      kept = current && flat(current.bench);
      show();
    }
    const changed = !current || flat(bench()) !== kept;
    note.textContent = current ? (changed ? 'Changed' : 'Saved') : 'Not saved';
    note.classList.toggle('ok', !changed);
    saveButton.disabled = !changed;
  }
  addEventListener('storage', (e) => {
    if (e.key !== STORE) return;
    list = read();
    update(current?.id);
  });
  return { el, update, save: () => (saveButton.disabled ? toast('Nothing has changed since you saved it.') : save()), has: (id) => !!find(id) };
}
