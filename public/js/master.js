// The last stop before the speakers, shared by every page: volume and a safety limiter.

export function createMaster(ctx) {
  const gain = (value) => new GainNode(ctx, { gain: value });
  const mix = gain(1); // everything audible; the screens listen here
  const volume = gain(0.4);

  // Transparent up to 0.7, then bends smoothly towards 1.
  const RANGE = 4;
  const curve = new Float32Array(4097).map((_, i) => {
    const x = (i / 2048 - 1) * RANGE;
    const m = Math.abs(x);
    return Math.sign(x) * (m < 0.7 ? m : 0.7 + 0.3 * Math.tanh((m - 0.7) / 0.3));
  });
  mix.connect(volume).connect(gain(1 / RANGE)).connect(new WaveShaperNode(ctx, { curve })).connect(ctx.destination);

  return { mix, setVolume: (v) => volume.gain.setTargetAtTime(v * v, ctx.currentTime, 0.012) };
}
