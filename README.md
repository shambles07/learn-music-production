# First Patch

An interactive introduction to synthesis and sound design, in five courses:

1. **Synthesis** (`index.html`): from a sine wave to a subtractive synthesizer the learner patches together by dragging cables.
2. **Modulation** (`modulation.html`): the same synth with an LFO. Pitch, pulse width, filter, volume, retriggering, phase, random and slew.
3. **Modular** (`modular.html`): inputs and outputs, audio and CV, clocks, sequencers, copying and multiplying signals.
4. **Effects** (`effects.html`): delay, chorus, flanger, phaser, reverb, overdrive, bitcrushing, mono and stereo, and a pedalboard.
5. **MIDI** (`midi.html`): the messages, channels, controllers, 14-bit pitch bend, clock, NRPN and the limits of the cable.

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
| `public/js/view.js`, `theme.js` | Dark mode, panel sizes, and which screens show and where. Remembered per browser, shared by all pages |
| `public/js/shortcuts.js` | Keyboard shortcuts and the list of them. Each part of the app adds its own with `addShortcut` |
| `public/js/keyboard.js`, `scopes.js`, `ui.js`, `master.js` | Shared parts: playable keys and wheels, screens, knobs and tooltips, volume and limiter |
| `public/js/dsp.js`, `fx-dsp.js` | Pure maths shared by the sound, the screens and the tests |
| **Synthesis, Modulation and Modular** | |
| `public/js/main.js` | Ties the synth to the lessons |
| `public/js/modules.js` | Every module's knobs, jacks, default values and tooltips |
| `public/js/engine.js` | The sound: Web Audio nodes, cables, envelopes, LFO, clock, sequencer |
| `public/js/rack.js` | The patch bay: drawing, moving, turning and minimizing modules, and dragging cables |
| `public/js/lab.js` | The harmonics lab |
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
- To add a module, describe it in `modules.js`, build its audio nodes in `Engine.#buildModules`, and list it in a lesson's `modules`. The rack draws it for you. A knob or jack marked `needs: ['lfo']` only appears when one of those modules is on the bench. List `'wheels'` to show the pitch and modulation wheels, and use `hide` to leave out a control the lesson has not taught yet.
- To add an effect, describe it in `fx-units.js` and give it a lesson in `lessons-fx.js`. Add its id to `BOARD` to put it on the pedalboard.
- The MIDI course makes and reads its messages inside the page. It does not talk to real MIDI devices: browsers only allow that over HTTPS or on `localhost`.
- Browsers will not run a feedback loop shorter than about 3 ms with these nodes. The flanger lays its loop out as a row of delays instead.
- Progress is saved in each visitor's own browser. Nothing is sent to the server.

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
