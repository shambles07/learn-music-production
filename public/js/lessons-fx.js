// The effects course.
//
// fx: { unit, kind, kinds, views, params }  one effect, the sounds offered with it, and the pictures shown.
//     { board: true, ... }                  the pedalboard: all effects, in any order.
// A task's done(s) can use s.p(key), s.playing, s.seen(tag), s.count(prefix), and what main says in fx.js.

export const FX_LESSONS = [
  {
    id: 'copy', part: 'Copies', title: 'Two copies of one sound',
    fx: { unit: 'shift', kind: 'sine', kinds: ['sine', 'saw'], views: ['lanes', 'response'] },
    body: `
      <p>An <b>effect</b>, or <b>FX</b>, changes a sound after it has been made. There are hundreds, but a surprising number share one recipe:</p>
      <ol>
        <li><b>Copy</b> the sound.</li>
        <li>Make the copy <b>late</b>.</li>
        <li><b>Add</b> the two together.</li>
      </ol>
      <p>Look at the three lanes. The top is the original, the middle is the copy, and the bottom is the sum: what you hear.</p>
      <p>When the peaks line up, the sum gets bigger. When a peak meets a dip, they <b>cancel</b>, and two sounds add up to silence.</p>
      <p class="fact">This tone repeats every 5 ms. A copy that is half a cycle late, 2.5 ms, is exactly upside down.</p>`,
    tasks: [
      { text: 'Press Play', at: 'src.play', coach: 'Start the sound', done: (s) => s.playing },
      { text: 'Raise Delay to 2.5 ms and make the sound vanish', at: 'shift.time', coach: 'Turn slowly and watch the bottom lane', done: (s) => s.playing && s.p('src.kind') === 'sine' && Math.abs(s.p('shift.time') - 0.0025) < 0.00012 },
      { text: 'Keep going to 5 ms, where it comes back at full strength', at: 'shift.time', coach: 'One whole cycle late', done: (s) => s.playing && Math.abs(s.p('shift.time') - 0.005) < 0.00015 },
      { text: 'Switch to the Saw and sweep Delay again', at: 'src.kind', coach: 'This one has many harmonics', done: (s) => s.playing && s.seen('sweptsaw') },
    ],
  },
  {
    id: 'late', part: 'Copies', title: 'How late is late?',
    fx: { unit: 'copy', kind: 'noise', kinds: ['noise', 'saw', 'riff', 'beat'], views: ['lanes', 'response'], params: { 'copy.time': 0.0005, 'copy.level': 0.9 }, span: 1.5 },
    body: `
      <p>A saw did not vanish, because one delay cannot cancel every harmonic. It removes <i>some</i> and boosts others. Plot what survives and you get a row of teeth: a <b>comb filter</b>.</p>
      <p>So the same circuit does very different things, depending only on how late the copy is:</p>
      <ul>
        <li><b>Under 10 ms</b>: too quick to hear as a copy. You hear a change of <b>tone</b>. This is where flangers live.</li>
        <li><b>15 to 35 ms</b>: still one sound, but <b>thicker</b>. This is chorus territory.</li>
        <li><b>Over about 50 ms</b>: your ear splits them, and you hear an <b>echo</b>.</li>
      </ul>
      <p class="fact">There is no hard border. Sharp sounds like drums separate into echoes sooner than soft, slow ones.</p>`,
    tasks: [
      { text: 'Play the noise and sweep Delay slowly from 0.5 to 5 ms', at: 'copy.time', coach: 'It whooshes like a jet as the teeth slide', done: (s) => s.playing && s.p('copy.time') > 0.004 && s.p('copy.time') < 0.01 },
      { text: 'Switch to Drums and set Delay between 15 and 35 ms', at: 'src.kind', coach: 'Now try something with sharp hits', done: (s) => s.playing && s.p('src.kind') === 'beat' && s.p('copy.time') >= 0.015 && s.p('copy.time') <= 0.035 },
      { text: 'Turn Delay past 150 ms, until the copy becomes an echo', at: 'copy.time', coach: 'Listen for the moment it splits in two', done: (s) => s.playing && s.p('copy.time') > 0.15 },
    ],
  },
  {
    id: 'delay', part: 'Copies', title: 'Delay and feedback',
    fx: { unit: 'delay', kind: 'stab', kinds: ['stab', 'riff', 'beat'], views: ['lanes'], params: { 'delay.feedback': 0, 'delay.mix': 0.45 } },
    body: `
      <p>Make the copy late enough to hear and you have a <b>delay</b>, or echo, effect.</p>
      <p>One echo is a start. To get more, take the copy and send it round <b>again</b>. That loop is called <b>feedback</b>. Each trip is a bit quieter, so the echoes fade away.</p>
      <p>At 50% feedback every repeat is half as strong as the one before. Near 100% they hardly fade at all. Past 100% they would grow until something overloads, which is how dub producers get those runaway swells. This knob stops at 95%.</p>
      <p class="fact"><b>In time:</b> at 120 beats per minute one beat lasts 500 ms. A delay of 375 ms is three quarters of a beat, a favourite that bounces between the notes.</p>`,
    tasks: [
      { text: 'Play the Stab and find its single echo in the middle lane', at: 'src.play', coach: 'Press Play', done: (s) => s.playing },
      { text: 'Turn Feedback above 60% and count the repeats', at: 'delay.feedback', coach: 'Send the copy round again', done: (s) => s.playing && s.p('delay.feedback') > 0.6 },
      { text: 'Turn Tone below 1.5 kHz. Each repeat gets darker', at: 'delay.tone', coach: 'Like old tape', done: (s) => s.playing && s.p('delay.feedback') > 0.3 && s.p('delay.tone') < 1500 },
      { text: 'Turn Time while it plays, and hear the echoes change pitch', at: 'delay.time', coach: 'Squeezing the gap squeezes the wave', done: (s) => s.playing && s.seen('delay.time') },
    ],
  },
  {
    id: 'chorus', part: 'Moving copies', title: 'Chorus',
    fx: { unit: 'chorus', kind: 'chords', kinds: ['chords', 'riff', 'saw'], views: ['lanes'], params: { 'chorus.mix': 0, 'chorus.rate': 0.6 }, cycles: 3 },
    body: `
      <p>Ten violins never play in perfect unison. Each is a little early or late, a little sharp or flat. That blur is what makes a section sound rich.</p>
      <p>A <b>chorus</b> fakes it. It makes copies around 20 ms late, and an <b>LFO</b> keeps nudging each delay. You met LFOs in Modulation. This one is pointed at a delay time.</p>
      <p>Moving a delay bends the pitch. As the copy catches up it sounds sharp, and as it falls behind it sounds flat, like a passing siren. So every copy drifts gently in and out of tune.</p>
      <p class="fact">Choose the Saw to freeze the picture. You can watch the three copies slide around under a steady original.</p>`,
    tasks: [
      { text: 'Play the chords, then bring Mix up to 50%', at: 'chorus.mix', coach: 'Hear it widen as the copies arrive', done: (s) => s.playing && s.p('chorus.mix') >= 0.45 },
      { text: 'Switch to the Saw and watch the copies drift', at: 'src.kind', coach: 'Pick Saw', done: (s) => s.playing && s.p('src.kind') === 'saw' },
      { text: 'Overdo it: Depth above 80% and Rate above 4 Hz', at: 'chorus.depth', coach: 'Seasick yet?', done: (s) => s.playing && s.p('chorus.depth') > 0.8 && s.p('chorus.rate') > 4 },
      { text: 'Compare one copy with three', at: 'chorus.voices', coach: 'Fewer copies, thinner blur', done: (s) => s.playing && s.seen('chorus.voices') },
    ],
  },
  {
    id: 'flanger', part: 'Moving copies', title: 'Flanger',
    fx: { unit: 'flanger', kind: 'noise', kinds: ['noise', 'chords', 'riff', 'saw', 'beat'], views: ['response', 'lanes'], params: { 'flanger.feedback': 0 }, cycles: 3 },
    body: `
      <p>Take the chorus and make the copy <b>much less late</b>: under 10 ms. Now the copy cannot be heard on its own. You hear the comb filter instead, and the LFO makes its teeth sweep up and down. That is a <b>flanger</b>.</p>
      <p>It began with two tape machines playing the same recording. Leaning a finger on one reel’s rim, the <b>flange</b>, slowed it a hair, and the mix whooshed like a jet.</p>
      <p>Add <b>feedback</b> and the comb’s teeth grow tall and sharp, for a metallic, ringing sweep.</p>
      <p class="fact">The teeth are always <b>evenly spaced</b>. With a 1 ms delay, notches fall at 500, 1500, 2500 Hz and so on. Remember that for the next lesson.</p>`,
    tasks: [
      { text: 'Play the noise and follow the teeth as they sweep', at: 'src.play', coach: 'Press Play and watch the curve', done: (s) => s.playing },
      { text: 'Turn Feedback above 60% and watch the teeth sharpen', at: 'flanger.feedback', coach: 'Up for a metallic edge', done: (s) => s.playing && s.p('flanger.feedback') > 0.6 },
      { text: 'Try negative Feedback, below −50%', at: 'flanger.feedback', coach: 'Now the other way. It turns hollow', done: (s) => s.playing && s.p('flanger.feedback') < -0.5 },
      { text: 'Flange the drums or the guitar', at: 'src.kind', coach: 'Noise shows it best, music shows why you want it', done: (s) => s.playing && ['beat', 'riff'].includes(s.p('src.kind')) },
    ],
  },
  {
    id: 'phaser', part: 'Moving copies', title: 'Phaser',
    fx: { unit: 'phaser', kind: 'chords', kinds: ['noise', 'chords', 'riff', 'saw'], views: ['response', 'lanes'], cycles: 3 },
    body: `
      <p>A <b>phaser</b> sounds like the flanger’s smoother cousin. It cuts notches too, but it gets them another way.</p>
      <p>A delay makes the whole copy late by one fixed <i>time</i>. A phaser uses <b>all-pass filters</b>. They let every frequency through at full level, but shift the <b>phase</b> of each one by a different amount.</p>
      <p>Mix that with the original and frequencies cancel wherever the two end up opposite. An LFO sweeps those points up and down.</p>
      <ul>
        <li><b>Flanger</b>: many notches, evenly spaced. Metallic, like a jet.</li>
        <li><b>Phaser</b>: a few notches, unevenly spaced. Soft and watery.</li>
      </ul>
      <p class="fact">Two stages make one notch. A 4-stage phaser has 2 notches, and a 12-stage one has 6. The highest ones can slide off the right edge of the picture.</p>`,
    tasks: [
      { text: 'Play it and count the notches', at: 'src.play', coach: 'Press Play and watch the curve', done: (s) => s.playing },
      { text: 'Choose 12 stages and count again', at: 'phaser.stages', coach: 'More stages, more notches', done: (s) => s.playing && s.p('phaser.stages') === 12 },
      { text: 'Turn Mix to 100%. With no original to cancel against, the notches disappear', at: 'phaser.mix', coach: 'All the way up', done: (s) => s.playing && s.p('phaser.mix') > 0.97 },
      { text: 'Set Mix back near 50% and slow Rate below 0.2 Hz', at: 'phaser.mix', coach: 'Notches need both signals', done: (s) => s.playing && Math.abs(s.p('phaser.mix') - 0.5) < 0.1 && s.p('phaser.rate') < 0.2 },
    ],
  },
  {
    id: 'room', part: 'Reverb', title: 'Reverb is a room',
    fx: { unit: 'room', kind: 'beat', kinds: ['beat', 'riff', 'stab'], views: ['room'], clap: true },
    body: `
      <p>This effect existed before electricity. Clap in a church and the sound flies off in every direction, hits the walls, and comes back to you by thousands of different paths.</p>
      <p>Each path is a <b>copy</b>, made <b>late</b> by its distance. Each bounce loses some energy, and high frequencies fade first. The first few echoes tell your brain how big the space is. After that they pile up into a smooth wash, called the <b>tail</b>.</p>
      <p>So reverb is a delay effect too, with so many delays that you cannot hear any single one.</p>
      <p class="fact">Sound travels about 343 metres per second, or 1 metre every 3 ms. The echoes you hear now are calculated from the room on screen.</p>`,
    tasks: [
      { text: 'Clap, and watch the sound bounce', at: 'src.clap', coach: 'Clap your hands', done: (s) => s.seen('clap') },
      { text: 'Make the room at least 20 m long and clap again', at: 'room.size', coach: 'The echoes will take longer to arrive', done: (s) => s.seen('clap:big') },
      { text: 'Shrink it below 5 m, cover it in tiles, and clap', at: 'room.walls', coach: 'A tiny tiled room. You know this one', done: (s) => s.seen('clap:bathroom') },
      { text: 'Drag the listener right next to the speaker', at: 'room.to', coach: 'Up close, the direct sound wins', done: (s) => s.seen('close') },
    ],
  },
  {
    id: 'plate', part: 'Reverb', title: 'Plate reverb',
    fx: { unit: 'plate', kind: 'beat', kinds: ['beat', 'riff', 'stab', 'chords'], views: ['plate', 'lanes'], params: { 'plate.mix': 0.35 } },
    body: `
      <p>Not every studio owns a church. In 1957 the German company EMT began selling a way round that: the EMT 140, a thin <b>steel sheet</b> of about 2 square metres, hung on springs in a long wooden box.</p>
      <p>A small driver, much like the inside of a loudspeaker, shakes the plate with your sound. Ripples race through the steel and bounce off the edges, and pickups listen to the result.</p>
      <p>Steel carries sound quickly and the plate is small, so the echoes are dense <b>right from the start</b>. There is no gap like the one in a big room. The result is bright, smooth and instant, and it has flattered singers and snare drums ever since.</p>
      <p class="fact">The box weighed roughly 270 kg. Today’s “plate” button is a simulation of it.</p>`,
    tasks: [
      { text: 'Knock on the plate in 3 places', at: 'plate.sheet', coach: 'Click anywhere on the steel', done: (s) => s.strikes >= 3 },
      { text: 'Play the drums through it', at: 'src.play', coach: 'Watch the driver shake the sheet', done: (s) => s.playing },
      { text: 'Turn Decay below 0.8 s for a tight, damped plate', at: 'plate.decay', coach: 'This winds the damper in', done: (s) => s.playing && s.p('plate.decay') < 0.8 },
    ],
  },
  {
    id: 'spring', part: 'Reverb', title: 'Spring reverb',
    fx: { unit: 'spring', kind: 'riff', kinds: ['riff', 'beat', 'stab', 'chords'], views: ['spring', 'lanes'], params: { 'spring.mix': 0.45 } },
    body: `
      <p>Plates were huge. A <b>spring</b> is not. Hammond put springs in its organs, guitar amps followed, and they became <i>the</i> sound of surf guitar and dub.</p>
      <p>It works like the plate. Sound shakes one end of a coiled spring, the wave travels along it, and a pickup listens at the other end. The wave reflects and goes back and forth, over and over.</p>
      <p>Springs have a quirk. High frequencies travel along the coil more slowly than low ones, so a click goes in and comes out as a tiny rising <b>chirp</b>. That is the famous “drip”.</p>
      <p class="fact"><b>Go on, grab it.</b> Pull the coil and let go. Anyone who has kicked a guitar amp knows that crash. If you pull it while music plays, the pitch wobbles too.</p>`,
    tasks: [
      { text: 'Grab the spring, stretch it, and let go', at: 'spring.coil', coach: 'Drag me, then release', done: (s) => s.hardest > 0.5 },
      { text: 'Play the guitar through it', at: 'src.play', coach: 'Watch the wave run along the coil', done: (s) => s.playing },
      { text: 'Bother the spring while the music plays', at: 'spring.coil', coach: 'Shake it up and down', done: (s) => s.seen('bothered') },
      { text: 'Turn Tension above 80% and flick it again', at: 'spring.tension', coach: 'Tighter spring, quicker bounces', done: (s) => s.seen('tight') },
    ],
  },
  {
    id: 'drive', part: 'Bending the wave', title: 'Overdrive and its family',
    fx: { unit: 'drive', kind: 'sine', kinds: ['sine', 'riff', 'chords', 'bass', 'beat'], views: ['lanes', 'curve'], cycles: 3, params: { 'drive.gain': 1.5 } },
    body: `
      <p>Something new: no copy and no delay. These effects <b>bend the wave itself</b>.</p>
      <p>Every circuit has a ceiling. Turn a sound up until it hits, and its peaks get squashed. A new shape means <b>new harmonics</b>, so distortion adds overtones that were never played. How it bends gives each type its name:</p>
      <ul>
        <li><b>Saturator</b>: rounds the peaks. Tape, transformers. Warmth.</li>
        <li><b>Tube</b>: bends one half more, adding <i>even</i> harmonics.</li>
        <li><b>Overdrive</b>: clean when soft, gritty when loud. Blues amps.</li>
        <li><b>Distortion</b>: cuts peaks flat. Hard rock.</li>
        <li><b>Fuzz</b>: crushes nearly everything into a lopsided square. Think of the riff in “Satisfaction”.</li>
        <li><b>Wavefolder</b>: folds the peaks back down.</li>
      </ul>
      <p class="fact">Start with the Sine. It has one harmonic, so every other bar you see was made by the drive. The loudness is roughly evened out, so you compare tone and not volume.</p>`,
    tasks: [
      { text: 'Play the Sine and raise Drive above +20 dB', at: 'drive.gain', coach: 'Watch the wave flatten and new bars appear', done: (s) => s.playing && s.p('src.kind') === 'sine' && s.p('drive.gain') > 10 },
      { text: 'Choose Tube and find the blue, even harmonics', at: 'drive.type', coach: 'One side bends more than the other', done: (s) => s.playing && s.p('drive.type') === 'tube' },
      { text: 'Listen to all six types', at: 'drive.type', coach: 'Watch the bend change shape', done: (s) => s.playing && s.count('drive.type:') >= 6 },
      { text: 'Play the guitar through the Fuzz', at: 'src.kind', coach: 'Now something musical', done: (s) => s.playing && s.p('src.kind') === 'riff' && s.p('drive.type') === 'fuzz' },
    ],
  },
  {
    id: 'heft', part: 'Bending the wave', title: 'Drive inside a synth',
    fx: { unit: 'heft', kind: 'bass', kinds: ['bass', 'saw', 'sine'], views: ['lanes', 'curve'], cycles: 3 },
    body: `
      <p>Drive is not only a pedal. In many analog synths it is built in, and it is a large part of what people mean by a <b>fat</b> sound.</p>
      <p>The <b>Moog Matriarch</b> is a good example. Its four oscillators meet in a mixer. Keep the levels low and they stay clean. Turn them past the middle and together they <b>overload</b> what comes next, so the peaks round off. There is no knob marked Drive, because the oscillator levels are the drive.</p>
      <p>Where it happens matters. The drive sits <b>before the filter</b>:</p>
      <ol>
        <li>Drive glues the oscillators together and adds harmonics.</li>
        <li>The low-pass filter then smooths off the harsh ones.</li>
      </ol>
      <p>What is left is weight, not fizz. Put the same drive after the filter and the raw edges stay.</p>
      <p class="fact">Owners of the older Minimoog pushed it further by plugging its output back into its own input. It is feedback again, this time for dirt.</p>`,
    tasks: [
      { text: 'Play the bass and turn Mixer level above 75%', at: 'heft.level', coach: 'Past the middle, it starts to push back', done: (s) => s.playing && s.p('heft.level') > 0.75 },
      { text: 'Move the drive to after the filter and compare', at: 'heft.place', coach: 'Same drive, other side of the filter', done: (s) => s.playing && s.p('heft.place') === 'after' && s.p('heft.level') > 0.5 },
      { text: 'Put it back, then sweep Cutoff above 1.5 kHz', at: 'heft.place', coach: 'Now open the filter to hear what it was hiding', done: (s) => s.playing && s.seen('heft.place') && s.p('heft.place') === 'before' && s.p('heft.cutoff') > 1500 },
    ],
  },
  {
    id: 'crush', part: 'Throwing data away', title: 'Bitcrusher',
    fx: { unit: 'crush', kind: 'sine', kinds: ['sine', 'riff', 'chords', 'beat'], views: ['lanes'], cycles: 2 },
    body: `
      <p>The odd one out. A delay adds copies. A drive bends the wave smoothly. A <b>bitcrusher</b> does neither. It <b>throws information away</b>, and it only makes sense because digital sound is a list of numbers.</p>
      <ul>
        <li><b>Sample rate</b> is how <i>often</i> the wave is measured. Lower it and the steps get wider.</li>
        <li><b>Bits</b> is how <i>finely</i> each measurement is written down. Lower it and the steps get taller.</li>
      </ul>
      <p>Rough steps add a gritty noise. A low sample rate does something stranger: frequencies too high to be measured properly come back as wrong, lower ones. That is <b>aliasing</b>. A drive’s new harmonics fit the note. Aliases do not, so they sound robotic.</p>
      <p class="fact">A CD uses 16 bits, 44,100 times a second. Early samplers used 8 or 12 bits at lower rates, and people still love that crunch in drums.</p>`,
    tasks: [
      { text: 'Play the Sine and lower Bits to 3. Look for the stairs', at: 'crush.bits', coach: 'Turn down slowly, and count the levels', done: (s) => s.playing && Math.round(s.p('crush.bits')) <= 3 },
      { text: 'Reset Bits to 16 and lower Sample rate below 3 kHz', at: 'crush.divide', coach: 'Double-click Bits to reset it. Then turn this down', done: (s) => s.playing && Math.round(s.p('crush.bits')) >= 14 && s.p('crush.divide') > 16 },
      { text: 'Crush the drums to 6 bits or less', at: 'src.kind', coach: 'Hello, 1987', done: (s) => s.playing && s.p('src.kind') === 'beat' && Math.round(s.p('crush.bits')) <= 6 },
    ],
  },
  {
    id: 'stereo', part: 'Space', title: 'From mono to stereo',
    fx: { unit: 'stereo', kind: 'riff', kinds: ['riff', 'chords', 'saw', 'beat'], views: ['stereo'] },
    body: `
      <p>Here is something many people only notice after years of making music: <b>most instruments are mono</b>.</p>
      <p>An electric guitar has one output jack. So do a bass and most classic synths, and one microphone on a singer is one signal. Everything you have played in this whole course was mono until an effect touched it.</p>
      <p>The wide sound of a finished record is mostly <b>added later</b>, while recording and mixing. Stereo only means that left and right get <i>different</i> signals, and there are several ways to make them differ:</p>
      <ul>
        <li><b>Pan</b> it to one side.</li>
        <li>Delay one side by a few milliseconds.</li>
        <li>Use a <b>stereo effect</b>: chorus, ping-pong delay, reverb.</li>
        <li>Record the part <b>twice</b> and put one take on each side. No two takes are alike.</li>
      </ul>
      <p>There are exceptions. Pianos and drum kits are often recorded with two or more microphones, and some keyboards have stereo outputs. The Matriarch turns stereo at its two filters and its stereo delay.</p>
      <p class="fact"><b>Headphones on.</b> Then try <b>Mono check</b> with the short delay. Left and right are two copies, one late. Add them and the comb filter from lesson 2 is back.</p>`,
    tasks: [
      { text: 'Play the guitar in mono. The stereo picture is a single line', at: 'src.play', coach: 'Press Play', done: (s) => s.playing },
      { text: 'Try all the other methods and watch the picture open up', above: true, at: 'stereo.how', coach: 'Four ways to make left and right differ', done: (s) => s.playing && s.count('stereo.how:') >= 5 },
      { text: 'Choose Short delay, then switch to Mono check. Hear it go hollow', at: 'stereo.check', coach: 'What a phone speaker would play', done: (s) => s.playing && s.p('stereo.how') === 'haas' && s.p('stereo.check') === 'mono' },
    ],
  },
  {
    id: 'board', part: 'Play', title: 'Your pedalboard',
    fx: { board: true, kind: 'riff', kinds: ['riff', 'chords', 'stab', 'bass', 'beat'], views: [] },
    recipes: true,
    body: `
      <p>Everything from this course, in one chain. Sound flows from left to right. Switch pedals on, move them, and play your own notes on the keys.</p>
      <p><b>Order matters.</b> Reverb into distortion turns the whole tail into a wall of noise. Distortion into reverb is a distorted guitar in a nice room. A common starting point is:</p>
      <p class="path">Drive → Modulation → Delay → Reverb</p>
      <p>Then break the rule on purpose.</p>
      <p class="fact">Almost everything here was a copy, a delay and some feedback. Now you know what to listen for. The last course, <b>MIDI</b>, is about how all this gear talks to each other.</p>`,
    tasks: [
      { text: 'Load 3 recipes and listen to each', at: 'recipes', coach: 'Pick one and listen', done: (s) => s.playing && s.count('recipe:') >= 3 },
      { text: 'Put the reverb before the drive, with both switched on', at: 'board.verb', coach: 'Use the arrows to move a pedal', done: (s) => s.playing && s.before('verb', 'drive') },
      { text: 'Play it yourself on the keys', at: 'kbd', coach: 'Hold a few at once', done: (s) => s.seen('note') },
    ],
  },
];

export const BOARD = ['drive', 'crush', 'phaser', 'flanger', 'chorus', 'delay', 'verb'];

export const FX_RECIPES = [
  {
    name: 'Surf', kind: 'riff', on: ['drive', 'verb'], why: 'A touch of overdrive and a lot of spring. Mostly drip.',
    params: { 'drive.type': 'overdrive', 'drive.gain': 2.5, 'drive.tone': 7000, 'verb.type': 'spring', 'verb.decay': 3, 'verb.mix': 0.5 },
  },
  {
    name: 'Dub echo', kind: 'stab', on: ['delay', 'verb'], why: 'One stab and a long, dark feedback loop. The Tone filter dulls every repeat.',
    params: { 'delay.time': 0.375, 'delay.feedback': 0.78, 'delay.tone': 1300, 'delay.mix': 0.5, 'verb.type': 'spring', 'verb.decay': 2.2, 'verb.mix': 0.25 },
  },
  {
    name: '80s clean', kind: 'chords', on: ['chorus', 'delay', 'verb'], why: 'Slow, wide chorus into a short delay and a plate. Shoulder pads optional.',
    params: { 'chorus.rate': 0.5, 'chorus.depth': 0.6, 'chorus.width': 1, 'chorus.mix': 0.5, 'delay.time': 0.33, 'delay.feedback': 0.25, 'delay.mix': 0.22, 'verb.type': 'plate', 'verb.decay': 2, 'verb.mix': 0.3 },
  },
  {
    name: 'Wall of sound', kind: 'chords', order: ['chorus', 'verb', 'drive', 'crush', 'phaser', 'flanger', 'delay'], on: ['chorus', 'verb', 'drive'], why: 'Reverb into fuzz, the “wrong” order. The drive flattens notes and tail together. Shoegaze bands built careers on it.',
    params: { 'verb.type': 'hall', 'verb.decay': 4, 'verb.mix': 0.55, 'drive.type': 'fuzz', 'drive.gain': 5, 'drive.tone': 3200, 'chorus.width': 1 },
  },
  {
    name: 'Old sampler', kind: 'beat', on: ['drive', 'crush'], why: 'Drums at low resolution, with a little saturation in front to thicken the hits.',
    params: { 'drive.type': 'saturator', 'drive.gain': 4, 'crush.bits': 7, 'crush.divide': 5, 'crush.mix': 1 },
  },
  {
    name: 'Jet bass', kind: 'bass', on: ['drive', 'flanger'], why: 'Drive first adds harmonics, which gives the flanger more to sweep through.',
    params: { 'drive.type': 'tube', 'drive.gain': 6, 'drive.tone': 5000, 'flanger.rate': 0.15, 'flanger.feedback': 0.65, 'flanger.time': 0.002 },
  },
];
