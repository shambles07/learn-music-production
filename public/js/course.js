// How a course runs, whatever it teaches: lessons, tasks, saved progress, hints, volume, start-up.

import { h, initTooltips, toast, clearToast, rectOf, ui } from './ui.js';
import { PAGES } from './shell.js';
import { addShortcut } from './shortcuts.js';
import { view, saveView, toggleScreen, toggleScreens, toggleKeyboard, toggleLayout, toggleTheme } from './view.js';
import { explain } from './glossary.js';
import { initSettings, offerMidi } from './settings.js';
import { midiIn } from './midi-in.js';

const $ = (sel) => document.querySelector(sel);

// page: id in PAGES   store: where progress is kept   lessons: the course
// state: what a task's done(s) can look at (seen and count are added here)
// open(lesson, bench) / close(lesson): set up and clear away the page's own workspace
// snapshot(lesson): what the learner has made of that workspace. After a reload, open() gets it back as bench
// transport: { playing(), toggle() }, what Space and the Play button do
// frame(dt, lesson): draw   recipes: buttons for lessons that ask for them   onRecipe(recipe): load one
// welcome: { title, text, small }, shown above the first lesson
export function createCourse({ page, welcome, store, lessons, engine, state, transport, open, close, snapshot, frame, recipes = [], onRecipe, onTask }) {
  const tooltips = initTooltips();
  const nextPage = PAGES[PAGES.findIndex((p) => p.id === page) + 1];
  let lesson = lessons[0];
  let tasks = [];
  let events = new Set();
  let recipe = null;
  let quiet = false; // changes made by the app, not the learner

  const s = Object.assign(state, {
    seen: (tag) => events.has(tag),
    count: (prefix) => [...events].filter((e) => e.startsWith(prefix)).length,
  });
  const record = (tag) => !quiet && events.add(tag);
  function quietly(fn) {
    quiet = true;
    try { fn(); } finally { quiet = false; }
  }

  /* ---------- progress, remembered between visits ---------- */

  const saved = (() => {
    try {
      const { lesson: at, finished } = JSON.parse(localStorage.getItem(store)) ?? {};
      return { lesson: at, finished: Array.isArray(finished) ? finished : [] };
    } catch {
      return { finished: [] };
    }
  })();
  const finished = new Set(saved.finished);
  let told = false;
  const save = () => {
    try {
      localStorage.setItem(store, JSON.stringify({ lesson: lesson.id, finished: [...finished] }));
    } catch { // private browsing, or no space left
      if (finished.size && !told) toast('This browser is not saving your progress. It lasts until you leave this page.', 'warn');
      told ||= finished.size > 0;
    }
  };

  // The lesson in progress has its own place, so that a tab left open cannot undo what another one finished.
  const unfinished = `${store}-now`;
  const pack = () => JSON.stringify({ lesson: lesson.id, ticked: tasks.filter((t) => t.ok).map((t) => t.text), events: [...events], recipe: recipe?.name, bench: snapshot(lesson) });
  let packed;
  function keep() {
    const now = pack();
    if (now === packed) return;
    try { localStorage.setItem(unfinished, (packed = now)); } catch { /* private browsing: not kept */ }
  }
  function unpack(id) {
    try {
      const was = JSON.parse(localStorage.getItem(unfinished));
      return was?.lesson === id && Array.isArray(was.ticked) && Array.isArray(was.events) ? was : null;
    } catch {
      return null;
    }
  }

  /* ---------- lesson panel ---------- */

  const nav = $('#steps');
  nav.hidden = lessons.length < 2;
  lessons.forEach((l, i) => {
    nav.append(h('button', {
      type: 'button', class: i && l.part !== lessons[i - 1].part ? 'part-start' : null, 'data-tip-title': `${i + 1}. ${l.title}`, onclick: () => go(i),
    }, i + 1));
  });

  // was: how this lesson was left, when the page is opened again
  function go(index, was) {
    const next = lessons[index];
    if (!next) return;
    clearToast();
    quietly(() => {
      close(lesson);
      lesson = next;
      events = new Set(was?.events);
      open(lesson, was?.bench);
    });
    // A choice that is already showing counts as tried.
    for (const [key, v] of Object.entries(engine.params)) if (typeof v === 'string') events.add(`${key}:${v}`);
    tasks = lesson.tasks.map((t) => ({ ...t, ok: !!was?.ticked.includes(t.text) }));

    const last = index === lessons.length - 1;
    $('#part').replaceChildren(h('b', {}, lesson.part), lessons.length > 1 ? `Lesson ${index + 1} of ${lessons.length}` : '');
    $('#title').replaceChildren(h('span', {}, lesson.title)); // a new element, so that it animates in
    $('#text').innerHTML = lesson.body;
    if (welcome && index === 0) $('#text').prepend(h('div', { class: 'hello' }, h('h3', {}, welcome.title), h('p', {}, welcome.text), h('p', { class: 'small' }, welcome.small)));
    explain($('#text'), !!engine.units?.env);
    $('#recipes h3').textContent = lesson.recipesTitle ?? 'Recipes';
    $('#try').hidden = !tasks.length;
    $('#recipes').hidden = !lesson.recipes;
    showRecipe(recipes.find((r) => r.name === was?.recipe));
    $('#tasks').replaceChildren(...tasks.map((t) => (t.el = h('li', {}, h('i', { 'aria-hidden': 'true' }), h('span', {}, t.text)))));
    explain($('#tasks'), !!engine.units?.env);
    $('#prev').disabled = index === 0;
    $('#next').hidden = last && !nextPage;
    $('#next').textContent = !last ? `Next: ${lessons[index + 1].title}` : nextPage ? `Next${nextPage.id === 'lab' ? '' : ' course'}: ${nextPage.name}` : '';
    $('#lesson').scrollTop = 0;
    save();
    showProgress();
  }

  function showProgress() {
    const index = lessons.indexOf(lesson);
    [...nav.children].forEach((b, i) => {
      const done = finished.has(lessons[i].id);
      b.classList.toggle('done', done);
      b.dataset.tip = i === index ? 'Click to start this lesson again.' : `Part: ${lessons[i].part}`;
      b.setAttribute('aria-label', `Lesson ${i + 1}: ${lessons[i].title}${done ? ', done' : ''}`);
      if (i === index) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    const current = tasks.find((t) => !t.ok);
    for (const t of tasks) {
      t.el.classList.toggle('ok', t.ok);
      t.el.classList.toggle('current', t === current);
    }
    $('#next').classList.toggle('ready', !current);
    const ok = tasks.filter((t) => t.ok).length;
    $('#tally').textContent = `${ok} of ${tasks.length}`;
    $('#try').style.setProperty('--done', tasks.length ? ok / tasks.length : 0);
  }

  function check(onNote = false) {
    if (quiet) return;
    let news = false;
    for (const t of tasks) {
      if (t.ok || (t.onNote && !onNote) || !t.done(s)) continue;
      t.ok = news = true;
    }
    if (!news) return;
    if (tasks.every((t) => t.ok)) {
      finished.add(lesson.id);
      save();
      toast(lesson !== lessons.at(-1) ? 'Lesson complete! Go on when you are ready.'
        : nextPage ? `Course complete! Next up: ${nextPage.name}.` : 'Course complete. It is all yours now.', 'good');
    }
    showProgress();
    // Only when the lesson has its own scrollbar: on phones this would pull the page away from the synth.
    if ($('#lesson').scrollHeight > $('#lesson').clientHeight) tasks.find((t) => !t.ok)?.el.scrollIntoView({ block: 'nearest' });
  }

  $('#prev').addEventListener('click', () => go(lessons.indexOf(lesson) - 1));
  $('#next').addEventListener('click', () => {
    if (lesson === lessons.at(-1)) location.href = nextPage.href;
    else go(lessons.indexOf(lesson) + 1);
  });

  function showRecipe(r = null) {
    recipe = r;
    $('#why').textContent = r?.why ?? '';
    explain($('#why'), !!engine.units?.env);
    [...$('#recipes .options').children].forEach((b, i) => b.setAttribute('aria-pressed', recipes[i] === r));
  }
  for (const r of recipes) {
    $('#recipes .options').append(h('button', {
      type: 'button',
      onclick() {
        quietly(() => onRecipe(r));
        record(`recipe:${r.name}`);
        showRecipe(r);
        check();
      },
    }, r.name));
  }

  engine.addEventListener('change', ({ detail: d }) => {
    if (quiet) return;
    if (d.type === 'param') {
      record(d.key);
      if (typeof d.value === 'string') record(`${d.key}:${d.value}`);
    }
    if (d.type === 'note' && recipe) record(`played:${recipe.name}`);
  });

  /* ---------- volume ---------- */

  const volume = $('#volume');
  volume.value = view.volume;
  const applyVolume = () => {
    $('#mute').setAttribute('aria-pressed', view.muted);
    engine.setVolume(view.muted ? 0 : view.volume / 100);
  };
  const setVolume = (change) => {
    Object.assign(view, change);
    applyVolume();
    saveView();
  };
  volume.addEventListener('input', () => setVolume({ volume: +volume.value, muted: false }));
  const mute = () => setVolume({ muted: !view.muted });
  const louder = (by) => {
    const silent = view.muted;
    volume.value = +volume.value + by;
    volume.dispatchEvent(new Event('input'));
    if (silent && by < 0) mute(); // asking for less should not bring the sound back
  };
  $('#mute').addEventListener('click', mute);
  applyVolume();

  // Browsers keep a page silent until the first click or key. A patch that plays by itself has started by then,
  // but nobody could hear it, so the press that wakes the sound must not also stop it.
  const asleep = () => engine.ctx.state !== 'running';
  let woke = false; // did the last click do that?
  addEventListener('pointerdown', () => { woke = asleep(); }, true);
  const toggle = (waking = asleep()) => { if (!waking || !transport.playing()) transport.toggle(); };

  const playButton = $('#transport');
  playButton.addEventListener('click', (e) => toggle(e.detail ? woke : asleep()));
  function showTransport() {
    const on = !asleep() && transport.playing();
    if (playButton.dataset.on === String(on)) return;
    playButton.dataset.on = on;
    playButton.textContent = on ? '■' : '▶';
    playButton.setAttribute('aria-label', on ? 'Stop the sound' : 'Play the sound');
  }

  /* ---------- keyboard shortcuts ---------- */

  addShortcut({ group: 'Listen', label: 'Play or stop', combo: 'Space', run: () => toggle(), at: '#transport' });
  addShortcut({ group: 'Listen', label: 'Mute', combo: 'M', run: mute, at: '#mute' });
  addShortcut({ group: 'Listen', label: 'Quieter', combo: '−', run: () => louder(-5), repeat: true });
  addShortcut({ group: 'Listen', label: 'Louder', combo: '+', run: () => louder(5), repeat: true });
  addShortcut({ group: 'Lessons', label: 'Next', combo: 'N', run: () => $('#next').click(), when: () => !$('#next').hidden, at: '#next' });
  addShortcut({ group: 'Lessons', label: 'Back', combo: 'B', run: () => $('#prev').click(), when: () => !$('#prev').disabled, listed: () => lessons.length > 1, at: '#prev' });
  PAGES.forEach((p, i) => addShortcut({
    group: 'Lessons', label: p.id === 'lab' ? p.name : `${p.name} course`, combo: `Shift+${i + 1}`, at: `#pages a:nth-child(${i + 1})`,
    run: () => p.id !== page && setTimeout(() => (location.href = p.href), 150), // long enough to see it flash
  }));
  const viewKey = (label, key, at, run) => addShortcut({ group: 'View', label, combo: `Shift+${key}`, at, run });
  viewKey('All screens', 'V', '#all-screens', toggleScreens);
  viewKey('Waveform', 'W', '[data-screen=wave]', () => toggleScreen('wave'));
  viewKey('Harmonics', 'H', '[data-screen=spectrum]', () => toggleScreen('spectrum'));
  viewKey('Spectrogram', 'S', '[data-screen=spectrogram]', () => toggleScreen('spectrogram'));
  viewKey('Screen layout', 'L', '#layout', toggleLayout);
  addShortcut({ group: 'View', label: 'Piano keyboard', combo: 'Shift+P', at: '#piano', run: toggleKeyboard, when: () => !$('#keyboard').hidden });
  viewKey('Dark mode', 'D', '#theme', toggleTheme);

  /* ---------- the hint that points at what to do next ---------- */

  const coach = $('#coach');
  let pointed = null;
  function placeCoach(task) {
    const busy = document.body.matches('.turning, .patching, .sizing, .moving, .mystery') || $('.testing') || tooltips.visible() || $('#welcome').open;
    // at: a control, or several to take the first that is on screen
    const target = !task || busy ? null : [task.at].flat().map((at) => document.querySelector(`[data-key="${at}"]`)).find((el, i, all) => el?.offsetWidth || i === all.length - 1);
    // On a small window the workspace scrolls. Bring the control into it once, when its task begins.
    const panel = target?.closest('.workspace, .bench-view');
    if (task !== pointed && target) {
      pointed = task;
      const [a, b] = [target, panel].map((el) => el && rectOf(el));
      if (b) panel.scrollTop += (a.bottom > b.bottom ? a.bottom - b.bottom + 60 : Math.min(0, a.top - b.top - 12)) / ui.size;
    }
    const r = target && rectOf(target);
    const room = panel ? rectOf(panel) : { top: 0, bottom: innerHeight };
    const middleY = r && (r.top + r.bottom) / 2;
    const visible = r?.width && r.left < innerWidth && r.right > 0 && middleY > Math.max(0, room.top) && middleY < Math.min(innerHeight, room.bottom);
    coach.classList.toggle('show', !!visible);
    if (!visible) return;
    if (coach.textContent !== task.coach) coach.textContent = task.coach;
    const [w, ht] = [coach.offsetWidth * ui.size, coach.offsetHeight * ui.size];
    const below = !task.above && r.bottom + ht + 14 < innerHeight;
    const middle = r.left + r.width / 2;
    const left = Math.max(8, Math.min(innerWidth - w - 8, middle - w / 2));
    coach.classList.toggle('above', !below);
    coach.style.setProperty('--tail', `${Math.max(14, Math.min(w - 14, middle - left)) / ui.size}px`);
    coach.style.left = `${left / ui.size}px`;
    coach.style.top = `${(below ? r.bottom + 10 : r.top - ht - 10) / ui.size}px`;
  }

  /* ---------- start ---------- */

  const wake = () => engine.ctx.state !== 'running' && engine.ctx.resume();

  // Call once the page's workspace exists.
  function start() {
    addEventListener('pointerdown', wake, true);
    addEventListener('keydown', wake, true);
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // sound on iPhone even with the silent switch on

    const index = Math.max(0, lessons.findIndex((l) => l.id === saved.lesson));
    go(index, snapshot ? unpack(lessons[index].id) : null);
    if (snapshot) {
      packed = pack();
      addEventListener('pagehide', keep);
      document.addEventListener('visibilitychange', () => document.hidden && keep()); // phones may close a hidden page without a word
    }

    const playIntro = async () => {
      $('#welcome').showModal(); // at once, so the page does not show first
      const { intro } = await import('./intro.js');
      await intro($('#welcome'));
      view.introSeen = true;
      saveView();
    };
    initSettings({
      playIntro,
      restart: lessons.length > 1 && {
        done: () => finished.size,
        run() {
          finished.clear();
          go(0);
        },
      },
    });
    midiIn.resume();
    if (view.intro === 'always' || (view.intro === 'first' && !view.introSeen)) playIntro().then(offerMidi);
    else offerMidi();

    let last = performance.now();
    requestAnimationFrame(function tick(t) {
      requestAnimationFrame(tick); // first, so that an error in one frame cannot stop every screen and cable for good
      const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); // a frame can carry a time from before the page was ready
      last = t;
      frame(dt, lesson);
      showTransport();
      const task = tasks.find((k) => !k.ok);
      onTask?.(task);
      placeCoach(task);
    });
  }

  return { start, record, check };
}
