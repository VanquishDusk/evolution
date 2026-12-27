// Runs the world off the main thread, so the page stays smooth at any speed.
import { World, ALIVE, DEAD } from './sim/world.js';
import { GX, GY, MX, TICKS_PER_SECOND } from './sim/config.js';

export const STRIDE = 36;
const FRAME_MS = 30, INFO_MS = 250, FIELD_MS = 160, SLICE_MS = 22;

let world = null, speed = 1, last = 0, owed = 0, selected = -1, epoch = 0;
let buffers = [], lastFrame = 0, lastFrameTick = -1, lastInfo = 0, lastFields = 0, lastBody = 0, force = false;
let rateTicks = 0, rateAt = 0, rate = 0, nextSample = 0;

self.onmessage = ({ data }) => {
  if (data.t === 'start') {
    world = new World(data.seed);
    epoch = data.epoch; selected = -1; owed = 0; lastFrameTick = -1; nextSample = 0; force = true; last = performance.now();
    postMessage({ t: 'world', epoch, seed: data.seed, floor: world.env.floor, vents: world.env.vents.map(({ x, y, power }) => ({ x, y, power })) });
    lastInfo = lastFields = 0;
  } else if (data.t === 'speed') { speed = data.v; owed = 0; }
  else if (data.t === 'buffer') buffers.push(data.buffer);
  else if (data.t === 'select') { selected = data.id; force = true; lastInfo = 0; }
};

function loop() {
  const now = performance.now();
  if (world) {
    const end = now + SLICE_MS;
    if (speed === Infinity) {
      do { world.step(); rateTicks++; } while (performance.now() < end);
    } else if (speed > 0) {
      owed = Math.min(owed + ((now - last) / 1000) * TICKS_PER_SECOND * speed, 4 * speed + 4);
      while (owed >= 1 && performance.now() < end) { world.step(); rateTicks++; owed--; }
    }
    if (now - rateAt > 1000) { rate = (rateTicks * 1000) / (now - rateAt); rateTicks = 0; rateAt = now; }
    if (now - lastFields > FIELD_MS && (speed > 0 || !lastFields)) { sendFields(); lastFields = now; }
    if ((world.tick !== lastFrameTick || force) && now - lastFrame >= FRAME_MS && buffers.length) { sendFrame(); lastFrame = now; force = false; }
    if (selected >= 0 && speed > 0 && now - lastBody > 80) { // the body diagram shows signals live
      const i = world.find(selected); lastBody = now;
      if (i >= 0) postMessage({ t: 'body', epoch, id: selected, body: world.sketch(i) });
    }
    if (now - lastInfo > INFO_MS && (speed > 0 || !lastInfo)) { sendInfo(); lastInfo = now; }
  }
  last = now;
  setTimeout(loop, speed === Infinity ? 0 : 6);
}

function sendFrame() {
  let buffer = buffers.pop();
  const w = world, count = w.alive + w.corpses, row = STRIDE * 4;
  if (buffer.byteLength < count * row) buffer = new ArrayBuffer(Math.ceil(count * 1.4) * row);
  const f = new Float32Array(buffer), n32 = new Int32Array(buffer);
  let o = 0, n = 0;
  for (let i = 0; i < w.top; i++) {
    const st = w.state[i];
    if (st !== ALIVE && st !== DEAD) continue;
    const b = w.body[i], c = b.color;
    n32[o] = w.id[i]; n32[o + 1] = i; n32[o + 2] = w.sp[i];
    f[o + 3] = w.x[i]; f[o + 4] = w.y[i]; f[o + 5] = w.ang[i]; f[o + 6] = st === DEAD ? 5 * Math.sqrt(w.m[i]) : w.r[i]; f[o + 7] = b.elong;
    f[o + 8] = c[0]; f[o + 9] = c[1]; f[o + 10] = c[2];
    f[o + 11] = st === DEAD ? -1 : Math.max(0, w.health[i]);
    f[o + 12] = Math.max(0, Math.min(1, (w.m[i] / b.divide - 0.5) * 2));
    f[o + 13] = Math.min(1, b.photo * 5); f[o + 14] = Math.min(1, b.chemo * 5); f[o + 15] = Math.min(1, b.organic * 5);
    f[o + 16] = Math.min(1, b.storage * 9) * Math.min(1, w.E[i] / (w.storeCap[i] * w.m[i] + 1e-6));
    f[o + 17] = Math.max(0, Math.min(1, b.density * 14)); f[o + 18] = b.wallEff;
    f[o + 19] = b.flagella.length;
    for (let k = 0; k < 4; k++) { const g = b.flagella[k]; f[o + 20 + k * 2] = g ? g.angle : 0; f[o + 21 + k * 2] = g ? g.power : 0; }
    n32[o + 28] = w.up[i]; f[o + 29] = Math.min(1, b.nerve * 25); f[o + 30] = Math.min(1, Math.abs(b.muscleAmp) * 1.6); f[o + 31] = w.act[i];
    f[o + 32] = b.eye; f[o + 33] = Math.min(1, b.mouth * 12); f[o + 34] = Math.min(1, w.gut[i] / (w.m[i] * 0.4 + 1e-6)); f[o + 35] = w.anchored[i];
    o += STRIDE; n++;
  }
  lastFrameTick = w.tick;
  postMessage({ t: 'frame', epoch, buffer, n, tick: w.tick, day: w.env.day }, [buffer]);
}

// Light and chemistry, squeezed into bytes for the graphics card.
function sendFields() {
  const e = world.env, N = GX * GY, out = new Uint8Array(N * 8), low = new Uint8Array(MX * 4);
  const q = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0);
  for (let i = 0; i < N; i++) {
    let c = i;
    while (c >= GX && e.solid[c]) c -= GX; // rock borrows the water above it, so edges blend
    const a = i * 4, b = N * 4 + i * 4;
    out[a] = q(Math.sqrt(e.light[0][c])); out[a + 1] = q(Math.sqrt(e.light[1][c])); out[a + 2] = q(Math.sqrt(e.light[2][c])); out[a + 3] = q(e.temp[c] / 1.1);
    out[b] = q(Math.sqrt(e.organic[c] / 3)); out[b + 1] = q(Math.sqrt(e.sulfide[c] / 12)); out[b + 2] = q(Math.sqrt(e.mineral[c] / 2)); out[b + 3] = q(Math.sqrt(e.oxygen[c] / 1.5));
  }
  // One row along the sea: food on the floor, ice overhead, iron near the top, and rust falling out.
  for (let k = 0; k < MX; k++) {
    const gx = (k * GX / MX) | 0, nx = (gx + (k & 1 ? 1 : GX - 1)) % GX, blend = (F) => F[gx] * 0.75 + F[nx] * 0.25;
    let fe = 0, clash = 0, n = 0;
    for (let c = gx; c < N && n < 30 && !e.solid[c]; c += GX) { fe += e.iron[c]; clash += Math.min(e.iron[c], e.oxygen[c]); n++; }
    low[k * 4] = q(Math.sqrt(e.mat[k] / 12)); low[k * 4 + 1] = q(blend(e.ice)); low[k * 4 + 2] = q(fe / n / 1.2); low[k * 4 + 3] = q(clash / n * 12);
  }
  postMessage({ t: 'fields', epoch, data: out, low, air: e.air, rust: e.rust / e.water }, [out.buffer, low.buffer]);
}

function sendInfo() {
  const c = world.census(), sample = world.tick >= nextSample;
  if (sample) nextSample = world.tick + 150;
  const i = selected >= 0 ? world.find(selected) : -1;
  postMessage({
    t: 'info', epoch, census: c, sample, species: world.speciesTable(), milestones: world.milestones, rate, full: !!world.full,
    selected: i >= 0 ? world.describe(i) : null, lost: selected >= 0 && i < 0 ? selected : -1,
  });
}

loop();
