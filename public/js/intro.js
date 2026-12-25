// The opening screen: the logo and name as solid objects floating in space, blown away by a drag or a swipe.
//
// No 3D library. The name is drawn once on a flat canvas and turned into a map of distances to its outline.
// A shader then walks each ray of light through the scene, with that map giving the letters their depth.

import { reducedMotion } from './ui.js';

const FOV = Math.tan((34 / 2) * (Math.PI / 180));
const REACH = 0.6; // how far from an outline the distance map still counts, in scene units
const PUFF = 1.9; // seconds until the last smoke is gone
const SMOKE = 1500; // clouds

/* ---------- the name, as distances ---------- */

// Exact distance to the nearest zero, squared, along one row or column (Felzenszwalb and Huttenlocher).
function spread(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q * q - r * r) / (2 * (q - r));
    } while (s <= z[k] && --k > -1);
    v[++k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = f[v[k]] + (q - v[k]) ** 2;
  }
}
function distances(grid, w, h) {
  const size = Math.max(w, h);
  const [f, d, z] = [new Float64Array(size), new Float64Array(size), new Float64Array(size + 1)];
  const v = new Int32Array(size);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    spread(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
    spread(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
  }
}
// lines: the text. Returns the map and its size in scene units, with letters about 1 unit tall.
function drawName(lines) {
  const unit = 92; // pixels per scene unit
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const font = `800 ${unit * 1.36}px Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  g.font = font;
  const line = unit * 1.45;
  const w = (canvas.width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + unit * 1.3));
  const h = (canvas.height = Math.ceil(line * lines.length + unit * 1.1));
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * line));
  const { data } = g.getImageData(0, 0, w, h);
  const outside = new Float64Array(w * h);
  const inside = new Float64Array(w * h);
  const solid = [];
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255; // a half-covered pixel is half a pixel from the outline
    outside[i] = a === 1 ? 0 : a === 0 ? 1e20 : Math.max(0, 0.5 - a) ** 2;
    inside[i] = a === 1 ? 1e20 : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2;
    if (a > 0.5) solid.push(i);
  }
  distances(outside, w, h);
  distances(inside, w, h);
  const map = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) map[i] = Math.max(-REACH, Math.min(REACH, (Math.sqrt(outside[i]) - Math.sqrt(inside[i])) / unit));
  const at = (i) => [((i % w) + 0.5 - w / 2) / unit, (h / 2 - Math.floor(i / w) - 0.5) / unit];
  return { map, w, h, size: [w / unit, h / unit], point: () => at(solid[Math.floor(Math.random() * solid.length)]) };
}

/* ---------- shaders ---------- */

const CAMERA = `
uniform vec2 u_view;   // half the picture's width and height, at a distance of 1
uniform vec2 u_look;   // where the camera is, as angles
uniform float u_far;   // how far away it is
uniform vec2 u_shift;  // how far the objects have been dragged
mat3 camera() {
  float a = u_look.x, b = u_look.y;
  vec3 back = vec3(sin(a) * cos(b), sin(b), cos(a) * cos(b));
  vec3 right = normalize(cross(vec3(0, 1, 0), back));
  return mat3(right, cross(back, right), back);
}`;

const SCENE_V = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0, 1); }`;

const SCENE_F = `#version 300 es
precision highp float;
out vec4 o_colour;
uniform vec2 u_pixels;
uniform float u_time, u_puff;
uniform vec2 u_wind, u_size, u_name, u_logo; // size of the name; where name and logo sit
uniform float u_big;                         // size of the logo
uniform sampler2D u_map;
${CAMERA}
mat2 turn(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
float hash(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// The world around the objects: soft coloured lights. Also what they reflect.
vec3 sky(vec3 d) {
  float t = u_time * .12;
  vec3 c = mix(vec3(.13, .05, .36), vec3(.42, .08, .46), smoothstep(-.6, .5, d.y + .3 * d.x));
  c = mix(c, vec3(.98, .30, .36), smoothstep(.62, 0., length(d.xy - vec2(.55 + .1 * sin(t * 2.), .30))));
  c = mix(c, vec3(1., .66, .20), .95 * smoothstep(.42, 0., length(d.xy - vec2(.62, .08 + .06 * cos(t * 3.)))));
  c = mix(c, vec3(.06, .62, .72), smoothstep(.66, 0., length(d.xy - vec2(-.62 + .08 * cos(t * 2.3), -.26))));
  c = mix(c, vec3(.35, .28, .95), .8 * smoothstep(.6, 0., length(d.xy - vec2(-.38, .42 + .05 * sin(t * 3.)))));
  return c;
}
float capsule(vec3 p, vec2 a, vec2 b, float r) {
  vec2 q = p.xy - a, e = b - a;
  return length(vec3(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.), p.z)) - r;
}
vec3 toLogo(vec3 p) {
  p -= vec3(u_logo + vec2(0, .09 * sin(u_time * 1.1)), 0);
  p.xz *= turn(.42 * sin(u_time * .6)); p.xy *= turn(.05 * sin(u_time * .8));
  return p / u_big;
}
// Distance to the nearest surface, and which one: 1 name, 2 tile, 3 the wave on it.
vec2 scene(vec3 p) {
  p.xy -= u_shift;
  vec3 q = p; q.xy -= u_name; q.y -= .07 * sin(u_time * .9 + q.x * .55); q.z -= .12 * sin(u_time * .7 + q.x * .4);
  vec2 out2 = max(abs(q.xy) - u_size * .5 + .02, 0.);
  float flat2 = texture(u_map, vec2(.5 + q.x / u_size.x, .5 - q.y / u_size.y)).r + length(out2);
  vec2 w = vec2(flat2 + .05, abs(q.z) - .24);
  vec2 res = vec2(min(max(w.x, w.y), 0.) + length(max(w, 0.)) - .05, 1);
  vec3 l = toLogo(p);
  vec3 b = abs(l) - vec3(.62, .62, .06);
  float tile = (length(max(b, 0.)) + min(max(b.x, max(b.y, b.z)), 0.) - .34) * u_big;
  if (tile < res.x) res = vec2(tile, 2);
  l.z -= .44;
  float wave = min(min(capsule(l, vec2(-.64, -.29), vec2(-.06, .41), .105), capsule(l, vec2(-.06, .41), vec2(-.06, -.29), .105)),
                   min(capsule(l, vec2(-.06, -.29), vec2(.64, .41), .105), capsule(l, vec2(.64, .41), vec2(.64, -.29), .105))) * u_big;
  if (wave < res.x) res = vec2(wave, 3);
  return res;
}
vec3 facing(vec3 p) {
  vec2 e = vec2(.006, -.006);
  return normalize(e.xyy * scene(p + e.xyy).x + e.yyx * scene(p + e.yyx).x + e.yxy * scene(p + e.yxy).x + e.xxx * scene(p + e.xxx).x);
}
vec3 rainbow(float x) {
  vec3 a = vec3(.95, .26, .24), b = vec3(1., .68, .16), c = vec3(.16, .74, .52), d = vec3(.28, .50, .98), e = vec3(.62, .36, .95);
  x = clamp(x, 0., 1.) * 4.;
  return x < 1. ? mix(a, b, x) : x < 2. ? mix(b, c, x - 1.) : x < 3. ? mix(c, d, x - 2.) : mix(d, e, x - 3.);
}
void main() {
  vec2 uv = (gl_FragCoord.xy / u_pixels * 2. - 1.) * u_view;
  mat3 cam = camera();
  vec3 from = cam[2] * u_far, ray = normalize(cam * vec3(uv, -1));
  float fade = 1. - smoothstep(.18, .62, u_puff);
  vec2 s = gl_FragCoord.xy / u_pixels - .5;
  vec3 back = sky(vec3(s * vec2(1.7, 1.25) + vec2(u_look.x, u_look.y) * -.35, 0.)) * (1.06 - .75 * dot(s, s));
  vec4 colour = vec4(back, 1) * fade;
  // Only rays that pass through the box around the objects need walking.
  vec3 room = vec3(max(u_size.x * .5, u_big) + .35, 4.2, 1.6);
  vec3 o = from - vec3(u_shift, 0), n1 = (-room - o) / ray, n2 = (room - o) / ray, near = min(n1, n2), far = max(n1, n2);
  float t = max(max(near.x, near.y), near.z), end = min(min(far.x, far.y), far.z);
  if (t < end && u_puff < .5) {
    float pixel = 2. * u_view.y / u_pixels.y, closest = 1e9, best = t, hit = 0.;
    for (int i = 0; i < 80 && t < end; i++) {
      float d = scene(from + ray * t).x;
      if (d / t < closest) { closest = d / t; best = t; }
      if (d < .0012 * t) { hit = 1.; break; }
      t += d * .88;
    }
    float cover = max(hit, 1. - smoothstep(0., pixel * 1.4, closest)); // soft edges
    if (cover > 0.) {
      vec3 p = from + ray * best, n = facing(p), l = normalize(vec3(-.5, .85, .75));
      float what = scene(p).y, side = 1. - smoothstep(.35, .8, abs(n.z));
      vec3 base, bounce = sky(reflect(ray, n));
      float gloss = .18;
      if (what < 1.5) base = mix(vec3(.97, .96, 1.), rainbow((p.x - u_shift.x) / u_size.x + .5), side);
      else if (what < 2.5) { base = vec3(.055, .07, .11); gloss = .5; }
      else { base = vec3(1., .63, .10); gloss = .22; }
      float light = max(dot(n, l), 0.), rim = pow(1. - max(dot(n, -ray), 0.), 3.);
      float shade = clamp(scene(p + n * .22).x / .22, .35, 1.) * clamp(scene(p + l * .3).x / .2, .45, 1.);
      vec3 lit = base * (.34 + .8 * light * shade) + bounce * (gloss * .55 + rim * .6) + pow(max(dot(reflect(ray, n), l), 0.), 48.) * .7;
      // Blown away: it crumbles from the side the wind comes from.
      float gone = u_puff * 5.2 - .5 * (dot(p.xy - u_shift, u_wind) / room.x + 1.) - .55 * noise(p * 5.) ;
      cover *= u_puff > 0. ? 1. - smoothstep(0., .12, gone) : 1.;
      colour = mix(colour, vec4(lit, 1), cover);
    }
  }
  colour.rgb += (hash(vec3(gl_FragCoord.xy, 1.)) - .5) / 255. * colour.a; // no bands in the gradient
  o_colour = colour;
}`;

const SMOKE_V = `#version 300 es
in vec3 a_at; in vec4 a_luck;
uniform float u_puff, u_across, u_tall; uniform vec2 u_wind;
out float v_alpha; out vec3 v_tint; out vec2 v_seed;
${CAMERA}
void main() {
  float along = dot(a_at.xy, u_wind) / u_across * .5 + .5;
  float t = u_puff - .02 - along * .12 - a_luck.x * .08, life = .75 + a_luck.y * .9;
  vec3 p = a_at + vec3(u_shift, 0);
  float gust = 1. - exp(-2.4 * max(t, 0.));
  p.xy += u_wind * gust * (1.2 + 5.2 * a_luck.z * a_luck.z);
  p.xy += vec2(sin(a_at.y * 2.3 + t * 3.1 + a_luck.w * 6.3), cos(a_at.x * 1.9 + t * 2.7 + a_luck.x * 6.3)) * gust * .62;
  p.y += .35 * t * t; p.z += (a_luck.w - .4) * gust * 2.4;
  vec3 c = transpose(camera()) * p; c.z -= u_far;
  gl_Position = vec4(c.xy / u_view, 0, -c.z);
  gl_PointSize = t < 0. ? 0. : min(500., (.28 + 1.5 * gust * (.5 + a_luck.y)) / -c.z / u_view.y * u_tall * .5);
  v_alpha = smoothstep(0., .07, t) * pow(clamp(1. - t / life, 0., 1.), 1.6) * .20;
  v_tint = mix(vec3(1), mix(vec3(1., .74, .62), vec3(.72, .74, 1.), a_luck.w), .45);
  v_seed = a_luck.xw * 40.;
}`;
const SMOKE_F = `#version 300 es
precision highp float;
in float v_alpha; in vec3 v_tint; in vec2 v_seed; out vec4 o_colour;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float cloud = noise(p * 2.2 + v_seed) * .65 + noise(p * 5. + v_seed) * .35;
  float a = smoothstep(1., .05, length(p) + (cloud - .5) * .8) * v_alpha;
  o_colour = vec4(v_tint * (.8 + .3 * cloud), 1) * a;
}`;

function program(gl, ...sources) {
  const p = gl.createProgram();
  sources.forEach((source, i) => {
    const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || gl.getShaderInfoLog(gl.getAttachedShaders(p)[1]));
  const at = {};
  return { p, u: (name) => (at[name] ??= gl.getUniformLocation(p, name)) };
}

function createScene(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const tall = innerWidth / innerHeight < 0.85;
  const name = drawName(tall ? ['Learn', 'Synth', 'Lab'] : ['Learn Synth Lab']);
  const layout = tall ? { name: [0, -1.35], logo: [0, 2.05], big: 0.95, half: 3.5 } : { name: [0, -1.35], logo: [0, 1.05], big: 1.15, half: 2.75 };
  const scene = program(gl, SCENE_V, SCENE_F);
  const smoke = program(gl, SMOKE_V, SMOKE_F);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, name.w, name.h, 0, gl.RED, gl.FLOAT, name.map);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);

  // Smoke starts all over the letters and the logo.
  const clouds = new Float32Array(SMOKE * 7);
  for (let i = 0; i < SMOKE; i++) {
    const [x, y] = i % 4 ? name.point().map((v, k) => v + layout.name[k]) : layout.logo.map((v) => v + (Math.random() * 2 - 1) * layout.big * 0.95);
    clouds.set([x, y, (Math.random() - 0.5) * 0.5, Math.random(), Math.random(), Math.random(), Math.random()], i * 7);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, clouds, gl.STATIC_DRAW);
  [['a_at', 3, 0], ['a_luck', 4, 12]].forEach(([n, size, offset]) => {
    const at = gl.getAttribLocation(smoke.p, n);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 28, offset);
  });
  const nothing = gl.createVertexArray();
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let sharp = Math.min(devicePixelRatio || 1, 1.5);
  const view = () => {
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const far = Math.max(layout.half, (name.size[0] / 2 + 0.1) / aspect) / FOV + 1;
    return { aspect, far, perPixel: (2 * FOV * far) / canvas.clientHeight };
  };
  return {
    view,
    easier() { sharp = Math.max(0.5, sharp * 0.72); }, // a slow graphics chip: draw fewer pixels
    draw({ time, look, shift, puff, wind }) {
      const w = Math.round(canvas.clientWidth * sharp);
      const h = Math.round(canvas.clientHeight * sharp);
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const { aspect, far } = view();
      const common = ({ p, u }) => {
        gl.useProgram(p);
        gl.uniform2f(u('u_view'), FOV * aspect, FOV);
        gl.uniform2f(u('u_look'), ...look);
        gl.uniform1f(u('u_far'), far);
        gl.uniform2f(u('u_shift'), ...shift);
        gl.uniform1f(u('u_puff'), puff);
        gl.uniform2f(u('u_wind'), ...wind);
      };
      common(scene);
      gl.uniform2f(scene.u('u_pixels'), w, h);
      gl.uniform1f(scene.u('u_time'), time);
      gl.uniform2f(scene.u('u_size'), ...name.size);
      gl.uniform2f(scene.u('u_name'), ...layout.name);
      gl.uniform2f(scene.u('u_logo'), ...layout.logo);
      gl.uniform1f(scene.u('u_big'), layout.big);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(nothing);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!puff) return;
      common(smoke);
      gl.uniform1f(smoke.u('u_across'), name.size[0] / 2);
      gl.uniform1f(smoke.u('u_tall'), h);
      gl.enable(gl.BLEND);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.POINTS, 0, SMOKE);
    },
    end: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

/* ---------- the show ---------- */

// Plays in an open dialog and closes it. Resolves once it is gone.
export function intro(dialog) {
  const old = dialog.querySelector('canvas');
  const canvas = old.cloneNode(); // a canvas whose drawing context has ended cannot be used again
  old.replaceWith(canvas);
  dialog.className = '';
  let scene = null;
  try { scene = createScene(canvas); } catch (e) { console.warn('Opening screen shown without 3D:', e.message); }
  dialog.classList.toggle('flat', !scene);
  dialog.querySelector('#start').focus();

  return new Promise((resolve) => {
    const calm = reducedMotion.matches;
    const stop = new AbortController();
    const on = (type, fn) => dialog.addEventListener(type, fn, { signal: stop.signal });
    const mouse = [0, 0]; // -1..1 across the window
    const look = [-0.5, 0.25];
    const shift = [0, 0];
    let drag = null;
    let wind = [1, 0];
    let puffed = 0; // when it was blown away
    let frame = 0;

    const finish = () => {
      stop.abort();
      cancelAnimationFrame(frame);
      dialog.close();
      dialog.className = '';
      scene?.end();
      resolve();
    };
    const blow = (dx, dy) => {
      if (puffed) return;
      const length = Math.hypot(dx, dy) || 1;
      wind = [dx / length, -dy / length]; // up is positive in the scene
      puffed = performance.now();
      drag = null;
      dialog.classList.add('leaving');
      if (calm || !scene) setTimeout(finish, 350);
    };

    on('pointermove', (e) => {
      mouse[0] = (e.clientX / innerWidth) * 2 - 1;
      mouse[1] = (e.clientY / innerHeight) * 2 - 1;
      if (drag?.id === e.pointerId) Object.assign(drag, { dx: e.clientX - drag.x, dy: e.clientY - drag.y });
    });
    on('pointerdown', (e) => {
      if (e.button || drag || e.target.closest('button')) return;
      dialog.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, t: performance.now() };
    });
    const release = (e) => {
      if (drag?.id !== e.pointerId) return;
      const { dx, dy, t } = drag;
      const far = Math.hypot(dx, dy);
      drag = null;
      if (e.type === 'pointerup' && (far > 70 || (far > 24 && far / (performance.now() - t) > 0.35))) blow(dx, dy);
    };
    on('pointerup', release);
    on('pointercancel', release);
    on('click', (e) => e.target.closest('#start') && blow(1, -0.35));
    on('cancel', (e) => {
      e.preventDefault(); // Escape: leave the same way
      blow(1, -0.35);
    });
    if (!scene) return;

    const begun = performance.now();
    let last = begun;
    let slow = 0;
    frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // the first frame can carry a time before `begun`
      // Two frames in three too slow over a while: make it easier.
      slow = Math.max(0, slow + (now - last > 26 ? 1 : -2));
      if (slow > 10) { scene.easier(); slow = 0; }
      last = now;
      const time = calm ? 0 : Math.max(0, now - begun) / 1000;
      const ease = 1 - Math.exp(-dt * 4);
      const { perPixel } = scene.view();
      look[0] += (mouse[0] * 0.55 + 0.1 * Math.sin(time * 0.5) - look[0]) * ease;
      look[1] += (mouse[1] * 0.32 + 0.05 * Math.cos(time * 0.43) - look[1]) * ease;
      const pull = drag ? [drag.dx * perPixel * 0.5, -drag.dy * perPixel * 0.5] : puffed ? shift : [0, 0];
      const follow = 1 - Math.exp(-dt * 12);
      for (const k of [0, 1]) shift[k] += (pull[k] - shift[k]) * follow;
      const puff = puffed && !calm ? Math.max(0.001, (now - puffed) / 1000) : 0;
      scene.draw({ time, look, shift, puff, wind });
      if (puff > PUFF) finish();
    });
  });
}
