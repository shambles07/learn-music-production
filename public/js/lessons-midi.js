// The MIDI course. Same shape as lessons.js. `midi` sets up the page:
//   panel: which controls to show (see midi.js)   listen: channels with a sound on them
//   sounds: channel -> sound number   wheels: show the pitch and modulation wheels   params: starting values

export const MIDI_LESSONS = [
  {
    id: 'idea', part: 'The language', title: 'Messages, not sound',
    midi: { panel: 'rig', listen: [1] },
    body: `
      <p>Until 1983, a keyboard from one company could rarely play a synth from another. <b>MIDI</b>, the <b>Musical Instrument Digital Interface</b>, gave them all one language.</p>
      <p>The most important thing about it: <b>MIDI carries no sound</b>. It carries instructions. “Key 60 went down, this hard.” What that sounds like is up to whoever receives it.</p>
      <p>Think of sheet music, or the holes in a player piano’s roll. The same roll on another piano plays the same tune with a different sound.</p>
      <p>Every message is a few <b>bytes</b>. A byte is a number made of eight ones and zeros. On this page, the synth hears <i>nothing but those bytes</i>, and you can read each one as it goes by.</p>
      <p class="fact">On your modular bench, a note needed a pitch cable and a gate cable. MIDI sends both down one cable, as numbers, for 16 instruments at once.</p>`,
    tasks: [
      { text: 'Play a key and watch the bytes cross the cable', at: 'kbd', coach: 'Press any key', onNote: true, done: () => true },
      { text: 'Let go. That sends a message too', at: 'midi.log', coach: 'Every message is listed here', done: (s) => s.seen('msg:noteoff') },
      { text: 'Play 4 different keys and find the number that changes', at: 'midi.bytes', coach: 'Watch the second byte', done: (s) => s.count('note:') >= 4 },
    ],
  },
  {
    id: 'notes', part: 'The language', title: 'Note On, Note Off',
    midi: { panel: 'velocity', listen: [1] },
    body: `
      <p>A note is two messages: <b>Note On</b> when the key goes down, and <b>Note Off</b> when it comes up. In between, the cable is silent. The synth simply remembers.</p>
      <p>Note On has three bytes:</p>
      <ol>
        <li>The <b class="byte-status">status byte</b> says what kind of message this is, and for which channel.</li>
        <li>A <b class="byte-data">data byte</b> says which key. Middle C is 60, and each semitone adds 1.</li>
        <li>A second <b class="byte-data">data byte</b> says how fast the key went down: its <b>velocity</b>.</li>
      </ol>
      <p>Look at the first bit. In a status byte it is always 1, and in a data byte it is always 0. That is how a receiver finds its place. It also leaves only <b>7 bits</b> for the data, so most MIDI values run from <b>0 to 127</b>. Remember that number. It explains a lot of what follows.</p>
      <p class="fact">If a Note Off gets lost, for instance because someone pulls the cable, the note plays on. That is a <b>stuck note</b>, and it is why gear has a “panic” button.</p>`,
    tasks: [
      { text: 'Play a C on the A key, then the C above it on K. The notes differ by 12', at: 'kbd', coach: 'Try A, then K', done: (s) => s.octave() },
      { text: 'Turn Velocity under 30 and play softly', at: 'midi.velocity', coach: 'Your computer’s keys cannot feel speed, so set it here', onNote: true, done: (s) => s.p('midi.velocity') < 30 },
      { text: 'Turn it over 110 and play hard. Louder, and brighter', at: 'midi.velocity', coach: 'Now up', onNote: true, done: (s) => s.p('midi.velocity') > 110 },
    ],
  },
  {
    id: 'channels', part: 'The language', title: 'Sixteen channels',
    midi: { panel: 'channels', listen: [1, 2, 3, 10], sounds: { 2: 1, 3: 2, 10: 3 } },
    body: `
      <p>One cable can address a whole room of instruments. Every note and control message is labelled with a <b>channel</b> from <b>1 to 16</b>.</p>
      <p>It works like television. All the channels arrive on the same cable, and each instrument tunes in to its own and ignores the rest.</p>
      <p>Why 16? The channel is stored in the last four bits of the status byte, and four bits can count 16 things. Look at the byte display while you switch.</p>
      <p>So a laptop can play bass on 1, piano on 2 and drums on 10 through a single cable. When you need more than 16, you add another cable. In MIDI terms, that is another <b>port</b>.</p>
      <p class="fact">People count channels from 1 to 16, but the byte says 0 to 15. Drums live on channel 10 by a convention called General MIDI.</p>`,
    tasks: [
      { text: 'Send on channel 2, and play the bass', at: 'midi.channel', coach: 'Choose 2, then play', onNote: true, done: (s) => s.p('midi.channel') === 2 },
      { text: 'Find the drums', at: 'midi.channel', coach: 'They are usually on 10', onNote: true, done: (s) => s.p('midi.channel') === 10 },
      { text: 'Play on a channel where nobody is listening. The bytes go out, and nothing sounds', at: 'midi.channel', coach: 'Try 7', onNote: true, done: (s) => ![1, 2, 3, 10].includes(s.p('midi.channel')) },
    ],
  },
  {
    id: 'cc', part: 'Control', title: 'Control Change',
    midi: { panel: 'map', listen: [1], wheels: true },
    body: `
      <p>Notes are half the story. A <b>Control Change</b>, or <b>CC</b>, says “controller number <i>this</i> is now at <i>that</i>”.</p>
      <p>There are <b>128 controller numbers</b> on each channel, 0 to 127, and each has 128 possible values. That is enough to put nearly every knob of a synth within reach of software. A DAW can record your knob movements, edit them and play them back.</p>
      <p>Some numbers have agreed jobs: 1 is the modulation wheel, 7 is volume, 10 is pan, 64 is the sustain pedal and 74 is usually the filter cutoff. The last eight, 120 to 127, are reserved for commands such as All Notes Off.</p>
      <p>Nothing forces a knob to have one job, though. Deciding which controller moves which setting is called <b>mapping</b>. Most software does it with <b>MIDI learn</b>: click what you want to control, then move a knob.</p>
      <p class="fact">128 steps is fine for volume. On a filter sweep with high resonance you may hear the steps, which is called <b>zipper noise</b>.</p>`,
    tasks: [
      { text: 'Press Learn next to Cutoff, then turn knob A', at: 'learn.cutoff', coach: 'Press Learn, then turn a knob', done: (s) => s.seen('learned:cutoff') },
      { text: 'Hold a note and sweep the cutoff with that knob', at: 'knob.a', coach: 'Hold a key and turn', done: (s) => s.playing && s.seen('moved:cutoff') },
      { text: 'Map a different knob to Release or Volume', at: 'learn.release', coach: 'Learn again, then turn another knob', done: (s) => s.seen('learned:release') || s.seen('learned:level') },
      { text: 'Raise the modulation wheel. It is CC 1, and already mapped to vibrato', at: 'wheel.mod', coach: 'Up', done: (s) => s.seen('moved:vibrato') },
    ],
  },
  {
    id: 'bend', part: 'Control', title: 'Pitch bend and 14 bits',
    midi: { panel: 'bend', listen: [1], wheels: true, params: { 'bend.range': 24 } },
    body: `
      <p>The pitch wheel has a message of its own, because 128 steps are not enough for it.</p>
      <p>With one 7-bit byte, the centre takes one value. That leaves 64 steps down and only 63 up. The ear is very good at pitch, so you hear a wide bend climb a tiny <b>staircase</b>. It sounds <b>quantized</b>: the pitch snaps from point to point.</p>
      <p>So Pitch Bend sends <b>two</b> data bytes and joins them into one <b>14-bit</b> number. That gives 16,384 values with zero in the middle: <b>8192 steps down and 8191 up</b>.</p>
      <ul>
        <li>The <b>most significant byte</b> (MSB) is the coarse part. It makes big moves.</li>
        <li>The <b>least significant byte</b> (LSB) is the fine part. It fills in 128 steps between each of those.</li>
      </ul>
      <p>Control Changes can pair up in the same way. CC 1 is the coarse modulation wheel and CC 33 is its fine partner. Numbers 0 to 31 each have a partner 32 higher.</p>
      <p class="fact">How far a full bend reaches is set on the synth. The wider the range, the bigger each step: at ±2 semitones 7 bits gives about 3 cents per step, which is hard to hear. At ±24 it is over 37 cents, more than a third of a semitone.</p>`,
    tasks: [
      { text: 'Hold a note, bend up with the pitch wheel, and let the spring bring it back', at: 'wheel.bend', coach: 'Drag up, then release', done: (s) => s.seen('bent') && s.seen('sprung') },
      { text: 'Switch to 7 bits, hold a note and press Slow bend. Listen for the staircase', at: 'bend.bits', coach: 'Choose 7 bits, then Slow bend', done: (s) => s.seen('swept:7') },
      { text: 'Do the same with 14 bits', at: 'bend.bits', coach: 'Now 14, and Slow bend again', done: (s) => s.seen('swept:14') },
      { text: 'Set the range to ±2 and try 7 bits again. The steps nearly disappear', at: 'bend.range', coach: 'Smaller range, smaller steps', done: (s) => s.seen('swept:7:2') },
    ],
  },
  {
    id: 'clock', part: 'Time', title: 'Clock and transport',
    midi: { panel: 'clock', listen: [1], sounds: { 1: 1 } },
    body: `
      <p>On the modular bench, a clock was a cable full of pulses. In MIDI, <b>Clock</b> is a message of one byte, <b>F8</b>, sent <b>24 times per quarter note</b>. It does not say what the tempo is. The receiver works it out from the spacing.</p>
      <p>Three more one-byte messages work like the buttons on a tape machine. Together they are called <b>transport control</b>:</p>
      <ul>
        <li><b>Start</b> (FA): play from the beginning</li>
        <li><b>Stop</b> (FC): stop where you are</li>
        <li><b>Continue</b> (FB): carry on from there</li>
      </ul>
      <p>With these, a drum machine, a sequencer and a computer begin on the same beat and stay together. The device that sends the clock is in charge, and the rest follow.</p>
      <p class="fact">These are <b>real-time</b> messages. They have no channel, because everyone needs them. They may even jump in between the bytes of another message, so that the beat is never late. Why 24? It divides evenly by 2, 3, 4, 6, 8 and 12, which covers sixteenths and triplets.</p>`,
    tasks: [
      { text: 'Press Start and watch 24 clocks fill each beat', at: 'clock.start', coach: 'Off we go', done: (s) => s.seen('msg:start') && s.seen('msg:clock') },
      { text: 'Change the tempo while it runs. Only the spacing changes', at: 'clock.tempo', coach: 'Turn this', done: (s) => s.playing && s.seen('clock.tempo') },
      { text: 'Stop it partway through the pattern, then press Continue', at: 'clock.stop', coach: 'Stop, then Continue', done: (s) => s.seen('msg:stop') && s.seen('msg:continue') },
      { text: 'Stop, then press Start. This time it begins again from step 1', at: 'clock.start', coach: 'Start always goes back to the top', done: (s) => s.seen('restarted') },
    ],
  },
  {
    id: 'nrpn', part: 'Beyond 128', title: 'NRPN: more and finer',
    midi: { panel: 'nrpn', listen: [1], params: { 'nrpn.number': '1' } },
    body: `
      <p>By now you know the two limits of a Control Change: 128 controllers, and 128 steps each. A big synth has more settings than that, and some of them need finer steps.</p>
      <p>The answer was built from what already existed. An <b>NRPN</b>, or <b>Non-Registered Parameter Number</b>, is a sentence made of four ordinary Control Changes:</p>
      <ol>
        <li><b>CC 99</b>: which parameter, coarse half</li>
        <li><b>CC 98</b>: which parameter, fine half</li>
        <li><b>CC 6</b>: its value, coarse half</li>
        <li><b>CC 38</b>: its value, fine half</li>
      </ol>
      <p>That is the MSB and LSB trick again, used twice. It gives <b>16,384 parameters with 16,384 steps each</b>.</p>
      <p>“Non-registered” means that each maker decides what the numbers do, so you look them up in the synth’s manual. <b>RPNs</b> are the few that mean the same everywhere. They use CC 101 and 100, and RPN 0 sets the pitch bend range.</p>
      <p class="fact">The price is size: twelve bytes to move one knob once, against three for a plain CC. That will matter two lessons from now.</p>`,
    tasks: [
      { text: 'Hold a note and turn Value. Find the four messages in the list', at: 'nrpn.value', coach: 'Each move sends four CCs', done: (s) => s.playing && s.seen('nrpn:1') },
      { text: 'Choose a different parameter and move it', at: 'nrpn.number', coach: 'CC 98 changes with it', done: (s) => s.seen('nrpn:2') || s.seen('nrpn:3') },
      { text: 'Send RPN 0 to set the pitch bend range', at: 'nrpn.rpn', coach: 'The same idea, but the same on every synth', done: (s) => s.seen('rpn') },
    ],
  },
  {
    id: 'family', part: 'Beyond 128', title: 'The rest of the family',
    midi: { panel: 'family', listen: [1], wheels: true },
    body: `
      <p>MIDI messages come in two families.</p>
      <p><b>Channel messages</b> are for one instrument:</p>
      <ul>
        <li>Note On and Note Off, Control Change, Pitch Bend</li>
        <li><b>Program Change</b>: switch to another sound</li>
        <li><b>Channel Pressure</b>, or aftertouch: how hard you lean on the keys after they are down</li>
        <li><b>Poly Pressure</b>: the same, for each key by itself</li>
      </ul>
      <p><b>System messages</b> are for everybody:</p>
      <ul>
        <li>Clock, Start, Stop and Continue</li>
        <li><b>Song Position</b>: jump to a place in the song</li>
        <li><b>System Exclusive</b>, or <b>SysEx</b>: mostly private messages, for one maker’s own devices. They can be any length, and are used to save sounds or update a synth’s software.</li>
      </ul>
      <p class="fact">Program Change has only one data byte, because a sound number is all it needs. Count the bytes as you send each one.</p>`,
    tasks: [
      { text: 'Send a Program Change, then play the new sound', at: 'family.program', coach: 'Pick a sound', onNote: true, done: (s) => s.seen('msg:program') },
      { text: 'Hold a note and raise Pressure to lean on it', at: 'family.pressure', coach: 'Aftertouch opens the filter here', done: (s) => s.playing && s.seen('msg:pressure') },
      { text: 'Send a SysEx message that asks “who are you?”', at: 'family.sysex', coach: 'Look at its first and last bytes', done: (s) => s.seen('msg:sysex') },
      { text: 'Send Song Position and All Notes Off', at: 'family.position', coach: 'And the panic button', done: (s) => s.seen('msg:position') && s.seen('panic') },
    ],
  },
  {
    id: 'wire', part: 'Beyond 128', title: 'How much fits in the cable',
    midi: { panel: 'wire', listen: Array.from({ length: 16 }, (_, i) => i + 1), sounds: Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i + 1, 2])) },
    body: `
      <p>A classic MIDI cable carries <b>31,250 bits per second</b>. Each byte needs 10 bits, because it travels with a start bit and a stop bit. So:</p>
      <ul>
        <li>1 byte takes 0.32 ms</li>
        <li>1 note takes 3 bytes, about <b>1 ms</b></li>
        <li>the whole cable carries about <b>1000 notes or CCs per second</b></li>
      </ul>
      <p>MIDI is also <b>serial</b>: messages go one at a time, in single file. The notes of a chord never leave together. Ten notes take almost 10 ms, which sounds like one chord. Ten notes on all 16 channels take 154 ms, and you hear them <b>smear</b>.</p>
      <p>All 16 channels share that one stream. Add clocks, pitch bends and a few moving knobs, and it can fill up. Then notes arrive late.</p>
      <p>What helps: fewer CCs, putting the drums first, more than one port, and <b>running status</b>. That last one skips the status byte when it is the same as the one before, and saves a third.</p>
      <p class="fact">MIDI over <b>USB</b> is far quicker, but the messages and their 7-bit values are the same. If there is an old five-pin plug anywhere along the way, its speed is the limit.</p>`,
    tasks: [
      { text: 'Send a chord on 1 channel. All ten notes fit in under 10 ms', at: 'wire.go', coach: 'Press this', done: (s) => s.seen('wire:1') },
      { text: 'Send it on 16 channels, and listen to the chord smear', at: 'wire.channels', coach: 'Choose 16, then send', done: (s) => s.seen('wire:16') },
      { text: 'Switch Running status on and compare the time', at: 'wire.running', coach: 'Turn it on, then send again', done: (s) => s.seen('wire:16:running') },
      { text: 'Now send it over USB', at: 'wire.speed', coach: 'Same messages, faster road', done: (s) => s.seen('wire:16:usb') },
    ],
  },
  {
    id: 'why', part: 'Why it matters', title: 'Forty years, one language',
    midi: { panel: 'studio', listen: [1], sounds: { 1: 1 }, wheels: true },
    body: `
      <p>In January 1983, at a trade show in California, a <b>Sequential Circuits Prophet-600</b> was joined to a <b>Roland Jupiter-6</b>. Two rival makers, one cable. Playing one played the other.</p>
      <p>The language they spoke is the one you just learned. A Note On from 1983 has the same three bytes as a Note On from today. So a new laptop, with a small <b>USB MIDI interface</b>, can play, automate and synchronise a synth from the early 1980s. Very little technology of that age still plugs straight in.</p>
      <p>It is also inside everything modern. The piano roll in your DAW, the pads on a controller and the plug-ins on your screen all pass each other MIDI.</p>
      <p>Knowing the basics pays off when something goes wrong:</p>
      <ul>
        <li>Silence? Check the <b>channel</b>.</li>
        <li>A note that never ends? A lost <b>Note Off</b>.</li>
        <li>Steppy knobs? <b>7 bits</b>. Look for a 14-bit or NRPN mode.</li>
        <li>Out of time? Find out who sends the <b>clock</b>.</li>
        <li>Sloppy, late notes? Too much on one <b>cable</b>.</li>
      </ul>
      <p class="fact"><b>MIDI 2.0</b> arrived in 2020 with much finer values and devices that can ask each other what they support. It was designed to live alongside MIDI 1.0, so the old gear keeps working.</p>`,
    tasks: [
      { text: 'Start the clock, so the laptop runs the 1983 synth', at: 'clock.start', coach: 'Press Start', done: (s) => s.seen('msg:start') },
      { text: 'Turn its cutoff from software while it plays', at: 'knob.a', coach: 'This knob sends CC 74', done: (s) => s.playing && s.seen('moved:cutoff') },
      { text: 'Play along on top, and bend a note', at: 'wheel.bend', coach: 'Hold a key and push the wheel', done: (s) => s.seen('bent') },
    ],
  },
  {
    id: 'yours', part: 'Your turn', title: 'Plug in your own controller',
    midi: { panel: 'yours', listen: Array.from({ length: 16 }, (_, i) => i + 1), sounds: { 10: 3 }, wheels: true },
    body: `
      <p>Everything so far used the keys on this page. A real <b>MIDI controller</b> sends the same messages, and your browser can read them.</p>
      <ol>
        <li>Plug the controller into your computer with a USB cable, and switch it on.</li>
        <li>Press <b>Connect a controller</b>. Your browser asks for permission, because a website may not listen to your devices without it.</li>
        <li>Play. Every byte in the monitor now comes from your own hands.</li>
      </ol>
      <p>Look for things the computer keys could never do. <b>Velocity</b> changes with every note. Knobs and sliders send a <b>Control Change</b>, and the monitor shows you which number each one uses. Pads often play on <b>channel</b> 10, which is where the drums are here.</p>
      <p>It works in the other courses and in the Lab too. There, open <b>Settings</b> (the sliders at the top) and choose <b>Link a knob</b> to give a knob on your controller a job. That is <b>MIDI learn</b>, for real.</p>
      <p class="fact">No sound from an old synth with a five-pin plug? It needs a <b>USB MIDI interface</b> in between. And no controller at all is fine: skip this one, or come back later.</p>`,
    tasks: [
      { text: 'Connect a controller', at: 'midi.connect', coach: 'Your browser will ask first', done: (s) => s.connected() },
      { text: 'Play one note softly and one hard, and compare the third byte', at: 'midi.bytes', coach: 'Velocity, from your own fingers', done: (s) => s.seen('soft') && s.seen('hard') },
      { text: 'Move a knob, a slider or a wheel, and find its number', at: 'midi.log', coach: 'Turn anything on your controller', done: (s) => s.seen('moved') },
    ],
  },
];
