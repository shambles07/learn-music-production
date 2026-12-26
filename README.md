# Learn Synth Lab

An interactive introduction to synthesis and sound design, in five courses and a lab:

1. **Synthesis** (`index.html`): from a sine wave to a subtractive synthesizer the learner patches together by dragging cables.
2. **Modulation** (`modulation.html`): the same synth with an LFO and an attenuverter to set how far it reaches. Pitch, pulse width, filter, volume, retriggering, phase, random and slew. Then key tracking, sent to a delay.
3. **Modular** (`modular.html`): inputs and outputs, audio and CV, clocks, sequencers, copying and multiplying signals.
4. **Effects** (`effects.html`): delay, chorus, flanger, phaser, reverb, overdrive, bitcrushing, mono and stereo, and a pedalboard.
5. **MIDI** (`midi.html`): the messages, channels, controllers, 14-bit pitch bend, clock, NRPN and the limits of the cable. The last lesson uses your own controller.
6. **Lab** (`lab.html`): an open bench. Any module from the courses, as many of each as you like, patched however you like. Name the modules, write notes on the bench, and save patches with a description.

It is a static site with no build step, no dependencies and no external requests, so it also works on a network without internet access.

## Run it

```bash
python3 -m http.server 8080 --directory public
```

Open <http://localhost:8080>. Other devices on your network can use `http://<this computer's IP>:8080`. On a Mac, `ipconfig getifaddr en0` usually prints that address. If macOS asks whether Python may accept incoming connections, allow it.

To keep it running permanently, use Docker:

```bash
docker run -d --name first-patch --restart unless-stopped -p 8080:80 -v "$PWD/public:/usr/share/nginx/html:ro" nginx:alpine
```

## Use a MIDI controller

Browsers only allow MIDI on secure pages. It works at `http://localhost:8080` on the computer that runs the site, but not at `http://<IP address>:8080` on other devices. For those, put the site behind HTTPS. Chrome, Edge and Firefox support it. Safari does not.

Connect under **Settings** (the sliders at the top right). **Link a knob** there makes a knob on your controller turn one on the screen.

## Test it

```bash
node --test test/*.test.mjs
```

This covers the maths: tuning, wave harmonics, filter slopes, envelopes, LFO shapes, echoes, reverbs, distortion, bit reduction, clocks and MIDI messages.

## Where things are

| File | What it does |
| --- | --- |
| `public/js/lessons.js`, `lessons-lfo.js`, `lessons-modular.js`, `lessons-fx.js`, `lessons-midi.js` | Lesson text, tasks, starting points and recipes for each course. **Edit these to change what is taught.** |
| `public/js/shell.js` | The frame every page shares, and the list of pages in the header |
| `public/js/course.js` | Lesson flow, tasks, saved progress, hints and volume |
| `public/js/view.js`, `theme.js` | Dark mode, panel sizes, which panels show and where, and the X that hides them. Remembered per browser, shared by all pages |
| `public/js/glossary.js` | The explanations behind underlined words. A bold word in a lesson gets one if it is listed here |
| `public/js/intro.js` | The 3D opening screen, in plain WebGL. Only loaded when it is shown |
| `public/js/settings.js` | The settings panel, and the one-time question about MIDI controllers |
| `public/js/cables.js` | How cables hang, look and move |
| `public/js/midi-in.js` | Real MIDI controllers: permission, notes, pedal, wheels and linked knobs |
| `public/js/shortcuts.js` | Keyboard shortcuts and the list of them. Each part of the app adds its own with `addShortcut` |
| `public/js/keyboard.js`, `scopes.js`, `ui.js`, `master.js` | Shared parts: playable keys and wheels, screens, knobs, tooltips and the size of the interface, volume and limiter |
| `public/js/dsp.js`, `fx-dsp.js` | Pure maths shared by the sound, the screens and the tests |
| **Synthesis, Modulation, Modular and Lab** | |
| `public/js/main.js` | Ties the synth to the lessons |
| `public/js/modules.js` | Every module's knobs, jacks, default values and tooltips |
| `public/js/engine.js` | The sound: the modules in use, the cables between them, and everything that waits for a key or a clock |
| `public/js/module-sounds.js` | What is inside each module: its Web Audio nodes |
| `public/js/module-faces.js` | The small screens, readouts and lamps on the modules |
| `public/js/icons.js` | Every small drawing: on buttons, on modules, and on the choices of a module |
| `public/js/rack.js` | The patch bay: drawing, naming, moving, turning, minimizing and zooming modules, and dragging cables |
| `public/js/lab-mode.js` | The Lab page: choosing modules, starting points, undo and redo |
| `public/js/patches.js` | Saved patches, with their names and descriptions |
| `public/js/lab.js` | The harmonics lab, a Synthesis lesson |
| `public/js/ear-test.js` | "Name that wave", the listening quiz |
| **Effects** | |
| `public/js/fx.js` | Ties the effects to the lessons, and runs the pedalboard |
| `public/js/fx-units.js` | Every effect: its knobs, its wiring, and what the screens show about it |
| `public/js/fx-engine.js` | Test sounds and the effect chain |
| `public/js/fx-views.js` | The pictures: signal lanes, response, room, plate, spring, stereo |
| **MIDI** | |
| `public/js/midi.js` | The message monitor and each lesson's controls |
| `public/js/midi-codec.js` | Builds and explains MIDI bytes, and works out how long they take |
| `public/js/midi-synth.js` | A small synth that hears nothing but those bytes |

## Worth knowing before extending it

- **Do not use `AudioWorklet`** unless you also set up HTTPS. Browsers disable it on plain `http://` network addresses. It would work on `localhost` and then fail on every other device.
- To add a module, describe it in `modules.js`, build its audio nodes in `module-sounds.js`, add it to `ORDER` in `rack.js`, give it a drawing in `MODULE_ICONS` in `icons.js`, and list it in a lesson's `modules`. Add it to `SHELVES` in `lab-mode.js` to offer it in the Lab. The rack draws it for you; give it a screen in `module-faces.js` if it needs one. A knob or jack marked `needs: ['lfo']` only appears when one of those modules is on the bench. List `'wheels'` to show the pitch and modulation wheels, and use `hide` to leave out a control the lesson has not taught yet.
- In the Lab every number on a module can be moved by a cable. Each knob gets a small input named after it (`lfo.rate` is both the knob and its input), made at the end of `modules.js`. Mark a knob `still: true` to leave that out, or give an existing jack `moves: 'tune'` if it already does the job. A sound reads a knob with `m.p('rate', t)`, which includes the voltage at its input. Put `lab: { max: 1100 }` in a knob or jack to change it on the Lab page only.
- LFOs and clocks must land exactly on time while their speed changes. `module-sounds.js` builds them on a "wheel" that is planned a moment ahead, and `level(name, t)` works out the same signal in numbers for the screens and the lamps. Change both together.
- To add an effect, describe it in `fx-units.js` and give it a lesson in `lessons-fx.js`. Add its id to `BOARD` to put it on the pedalboard, and to `EFFECTS` in `modules.js` to make it a module for the Lab.
- There can be several of a module. The first is `vco`, the next `vco:2`, and their knobs are `vco.tune` and `vco:2.tune`. `typeOf` in `modules.js` gives the kind.
- The interface size is CSS zoom on the whole page. Pointer positions and `rectOf` are in screen pixels, but lengths in a style are not: divide by `ui.size`.
- The MIDI course makes and reads its messages inside the page. Only its last lesson passes on the bytes of a real controller.
- Saved data still uses the site's first name, `first-patch`. Renaming those keys would lose everyone's progress.
- Browsers will not run a feedback loop shorter than about 3 ms with these nodes. The flanger lays its loop out as a row of delays instead.
- Progress is saved in each visitor's own browser, including the lesson in progress. Nothing is sent to the server.

## Record changes and release

Changes are tracked with [changie](https://changie.dev) (`brew install changie`), and versions follow [Semantic Versioning](https://semver.org).

With each change, run `changie new`, pick a kind and describe the change. Commit the small file it adds in `.changes/unreleased/`.

To release:

```bash
changie batch auto   # collects the unreleased changes and picks the next version
changie merge        # rebuilds CHANGELOG.md
git add .changes CHANGELOG.md
git commit -m "Release $(changie latest)"
git tag -a "$(changie latest)" -m "$(changie latest)"
git push --follow-tags
```

Pushing the tag starts `.github/workflows/release.yml`, which runs the tests and publishes the GitHub release with that version's notes.
