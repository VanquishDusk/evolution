// Bodies: cells that stay joined after dividing.
//
// A body is a tree of cells grown from one founder by rules in its DNA: which way each
// cell buds, how often it forks, how many rounds it grows, and which genes switch on where.
// There is no list of body parts and no stored shape.
//
// Movement solves the real force balance for tiny swimmers. Water resists sideways motion
// of a thin body more than lengthwise motion, so a bending body only travels if its wave
// actually pushes water; flapping back and forth in place gets it nowhere (Purcell's scallop).
import { W, CELL, GX, P } from './config.js';

export const MAX_BODY = 240;
const TAU = Math.PI * 2;

export class Body {
  constructor(cells) { this.cells = cells; this.px = 0; this.py = 0; this.turn = 0; this.speed = 0; this.vx = 0; this.vy = 0; this.mass = 0; this.phase = 0; this.fresh = true; this.count = 0; }
}

/** How fast a body gets anywhere, leaving out the wriggling. */
export const travel = (B) => Math.hypot(B.vx, B.vy);

/** Where a parent's next bud would go: angle from its own back, and which side that is. */
export function budSite(f, k) {
  if (f.fork === 1) return [f.bud, 0];
  if (f.fork === 3 && k === 2) return [0, 0];
  const a = Math.max(0.4, Math.abs(f.bud));
  return k === 0 ? [-a, -1] : [a, 1];          // paired buds mirror each other
}

/** Work out every cell's place relative to the founder, from the founder outward. */
export function pose(w, B) {
  const { up, lx, ly, la, r, elong, joint, bend, slack } = w, c = B.cells;
  lx[c[0]] = ly[c[0]] = la[c[0]] = 0;
  for (let k = 1; k < c.length; k++) {
    const i = c[k], p = up[i], out = la[p] + Math.PI + joint[i] + bend[i] + slack[i];
    const len = (r[p] * Math.sqrt(elong[p]) + r[i] * Math.sqrt(elong[i])) * 0.86;
    lx[i] = lx[p] + Math.cos(out) * len; ly[i] = ly[p] + Math.sin(out) * len; la[i] = out - Math.PI;
  }
}

/** Cut the joint above cell c. Its branch goes on as a separate body, or as a single cell. */
export function sever(w, c) {
  const B = w.bodyOf[c], p = w.up[c];
  if (!B || p < 0) return;
  const cut = new Set([c]), stay = [], go = [];
  for (const i of B.cells) { if (i !== c && cut.has(w.up[i])) cut.add(i); (cut.has(i) ? go : stay).push(i); }
  if (w.young[c]) { w.young[c] = 0; w.nursing[p] = 0; } else w.kids[p]--;
  w.up[c] = -1; w.joint[c] = 0; w.bend[c] = 0; w.slack[c] = 0; w.anchored[c] = 0;
  settle(w, B, stay);
  settle(w, null, go);
}

function settle(w, B, cells) {
  if (cells.length < 2) {
    if (B) w.bodies.delete(B);
    for (const i of cells) w.bodyOf[i] = null;
    return;
  }
  if (!B) { B = new Body(cells); B.phase = w.rng() * TAU; w.bodies.add(B); }
  B.cells = cells; B.fresh = true;
  for (const i of cells) w.bodyOf[i] = B;
}

const gap = (w, i, j) => { let d = w.x[j] - w.x[i]; d -= W * Math.round(d / W); return Math.hypot(d, w.y[j] - w.y[i]); };
const touching = (w, i, j) => gap(w, i, j) < (w.r[i] + w.r[j]) * 1.02;
/** Which individual a cell belongs to: a bud being nursed is not yet its parent's body. */
const owner = (w, i) => { while (!w.young[i] && w.up[i] >= 0) i = w.up[i]; return i; };

/** Take a dying cell out. Cells pressed together have bonded, so a sheet closes round the hole. */
export function removeCell(w, i) {
  const B = w.bodyOf[i];
  if (!B) return;
  const hung = B.cells.filter((c) => w.up[c] === i);
  if (!hung.length) { sever(w, i); return; }
  const own = new Map(B.cells.map((c) => [c, owner(w, c)])), p0 = w.up[i];
  if (w.young[i]) { w.nursing[p0] = 0; w.young[i] = 0; }
  const rest = new Set(B.cells); rest.delete(i);
  const old = new Map([...rest].map((c) => [c, w.up[c]]));
  w.bodyOf[i] = null; w.up[i] = -1;
  let first = B;
  for (const start of [...rest]) {
    if (!rest.has(start)) continue;
    // The part left behind starts again from its first cell and re-roots through whatever it touches.
    if (w.young[start]) { const p = old.get(start); if (p >= 0 && p !== i) w.nursing[p] = 0; w.young[start] = 0; }
    w.up[start] = -1; w.joint[start] = w.bend[start] = w.slack[start] = 0; if (start !== B.cells[0]) w.anchored[start] = 0;
    rest.delete(start);
    const line = [start];
    for (let k = 0; k < line.length; k++) {
      const p = line[k], links = [], held = [];
      for (const c of rest) { if (old.get(c) === p) links.push(c); else if (!w.young[c] && ((old.get(p) === c && !w.young[p]) || (own.get(c) === own.get(p) && touching(w, p, c)))) held.push(c); }
      for (const c of links) { rest.delete(c); line.push(c); w.up[c] = p; }
      for (const c of held) {
        let dx = w.x[c] - w.x[p]; dx -= W * Math.round(dx / W);
        rest.delete(c); line.push(c); w.up[c] = p; w.bend[c] = w.slack[c] = 0;
        let q = Math.atan2(w.y[c] - w.y[p], dx) - w.ang[p] - Math.PI; q -= TAU * Math.round(q / TAU); w.joint[c] = q;
        w.ang[c] = w.ang[p] + q;
      }
    }
    for (const c of line) w.kids[c] = 0;
    for (const c of line) if (w.up[c] >= 0 && !w.young[c]) w.kids[w.up[c]]++;
    settle(w, first, line); first = null;
  }
}

/** Cells packed inside a body see less water. Count the neighbours pressed against each one. */
function feelNeighbours(w, B) {
  const c = B.cells;
  for (const i of c) w.pressed[i] = 0;
  for (let a = 1; a < c.length; a++) for (let b = 0; b < a; b++) if (touching(w, c[a], c[b])) { w.pressed[c[a]]++; w.pressed[c[b]]++; }
}

/** A body cell gained a daughter: if it is part of a young bud that is now big enough, let the bud go. */
export function grown(w, i) {
  while (i >= 0 && !w.young[i]) i = w.up[i];
  if (i >= 0 && ++w.budCells[i] >= w.young[i]) sever(w, i);
}

/**
 * Join newborn j to its parent i. Returns false if there is no room there.
 * With `young`, j is a new individual, nursed on its parent's flank like a Hydra bud.
 */
export function attach(w, i, j, young = 0) {
  const f = w.body[i], [angle, side] = young ? [w.rng() < 0.5 ? 1.35 : -1.35, 0] : budSite(f, w.kids[i]);
  let B = w.bodyOf[i];
  const out = w.ang[i] + Math.PI + angle, len = (w.r[i] * Math.sqrt(w.elong[i]) + w.r[j] * Math.sqrt(w.elong[j])) * 0.86;
  const x = w.x[i] + Math.cos(out) * len, y = w.y[i] + Math.sin(out) * len;
  if (y < 2 || y > w.env.floorAt(x) - 1) return false;
  if (B) for (const c of B.cells) {
    if (c === i) continue;
    let dx = w.x[c] - x; dx -= W * Math.round(dx / W);
    if (Math.hypot(dx, w.y[c] - y) < (w.r[c] + w.r[j]) * 0.62) return false;
  }
  if (!B) { B = new Body([i]); B.phase = w.rng() * TAU; w.bodyOf[i] = B; w.up[i] = -1; w.bodies.add(B); }
  B.cells.push(j); B.fresh = true; B.count = 0; w.slack[j] = 0;
  w.bodyOf[j] = B; w.up[j] = i; w.kids[j] = 0; w.nursing[j] = 0; w.budCells[j] = 1; w.young[j] = young;
  if (young) w.nursing[i] = 1; else w.kids[i]++;
  w.joint[j] = angle; w.bend[j] = 0; w.act[j] = 0; w.anchored[j] = 0;
  w.x[j] = x - W * Math.floor(x / W); w.y[j] = y; w.ang[j] = out - Math.PI;
  return side;
}

export function moveBodies(w) {
  const { x, y, ang, r, m, b, n, E, storeCap, up, act, bend, body, lx, ly, la, thrust, fall, drive, anchored, rng, env, tick, slack, touch } = w;
  for (const B of w.bodies) {
    const c = B.cells, N = c.length, root = c[0], fr = body[root];

    // Joined cells share what they have.
    let mass = m[root];
    for (let k = 1; k < N; k++) {
      const i = c[k], p = up[i], mi = m[i], mp = m[p], q = P.share * Math.min(mi, mp);
      mass += mi;
      let d = (b[p] / mp - b[i] / mi) * q; b[p] -= d; b[i] += d;
      d = (n[p] / mp - n[i] / mi) * q; n[p] -= d; n[i] += d;
      const cp = storeCap[p] * mp, ci = storeCap[i] * mi;
      d = (E[p] / cp - E[i] / ci) * P.share * Math.min(cp, ci); E[p] -= d; E[i] += d;
    }
    B.mass = mass;

    if (B.count-- <= 0) { feelNeighbours(w, B); B.count = 40; }

    // Nerves: each cell answers its parent's signal after a delay, plus anything it senses.
    act[root] += (Math.tanh(1.4 * Math.sin((tick / fr.period) * TAU + B.phase) + fr.sense * drive[root]) - act[root]) / fr.lag;
    for (let k = 1; k < N; k++) {
      const i = c[k], f = body[i];
      act[i] += (Math.tanh(f.couple * act[up[i]] + f.sense * drive[i]) - act[i]) / f.lag;
      const stroke = (f.muscleAmp * act[i] - bend[i]) * 0.35, price = P.strokeCost * stroke * stroke * m[i];
      if (price < E[i]) { bend[i] += stroke; E[i] -= price; }   // a starved muscle goes limp
      drape(w, i, up[i]);
    }

    // Remember the old shape, take the new one, and see how each cell moved.
    if (B.fresh) { pose(w, B); B.fresh = false; }
    for (let k = 0; k < N; k++) { const i = c[k]; w.ox[i] = lx[i]; w.oy[i] = ly[i]; }
    pose(w, B);
    const ca = Math.cos(ang[root]), sa = Math.sin(ang[root]), sheltered = Math.pow(N, -0.35), row = Math.pow(N, -P.crowdedTails);
    let a11 = 0, a12 = 0, a22 = 0, a13 = 0, a23 = 0, a33 = 0, b1 = 0, b2 = 0, b3 = 0, wx = 0, wy = 0, motor = 0, rest = 0;
    for (let k = 0; k < N; k++) {
      const i = c[k], X = lx[i] * ca - ly[i] * sa, Y = lx[i] * sa + ly[i] * ca;
      let ux = lx[i] - w.ox[i], uy = ly[i] - w.oy[i];
      const jump = Math.hypot(ux, uy); if (jump > 20) { ux *= 20 / jump; uy *= 20 / jump; } // only guards against numerical accidents: clipping a real stroke would stop bodies swimming
      const gx = Math.min(GX - 1, (x[i] / CELL) | 0), g = ((y[i] / CELL) | 0) * GX + gx, still = Math.min(1, Math.max(0.05, (env.matTop[gx] - y[i]) / P.stillWater)), fx = env.fx[g] * still, fy = env.fy[g] * still;
      const vx = ux * ca - uy * sa - fx, vy = ux * sa + uy * ca - fy, h = ang[root] + la[i], ex = Math.cos(h), ey = Math.sin(h);
      // The bottom pushes back on whatever rests on it, which tips a leaning body over.
      let prop = 0; if (touch[i]) { rest++; prop = Math.min(0.4, Math.max(0, y[i] - env.floorAt(x[i]) + r[i] * 0.95) * 0.12); }
      const c0 = r[i] * 0.2, along = c0 * sheltered, side = along * P.sideDrag, A = side + (along - side) * ex * ex, C = side + (along - side) * ey * ey, D = (along - side) * ex * ey;
      const t = h + w.thrustAng[i], Fx = thrust[i] * row * c0 * Math.cos(t) - A * vx - D * vy, Fy = thrust[i] * row * c0 * Math.sin(t) + (fall[i] - prop) * c0 - D * vx - C * vy;
      motor += thrust[i] + Math.abs(bend[i]) * 0.2;
      a11 += A; a12 += D; a22 += C; a13 += -A * Y + D * X; a23 += -D * Y + C * X;
      a33 += X * (-D * Y + C * X) - Y * (-A * Y + D * X) + along * r[i] * r[i];
      b1 += Fx; b2 += Fy; b3 += X * Fy - Y * Fx; wx += fx; wy += fy;
    }
    let ox = 0, oy = 0, om;
    if (anchored[root]) {                        // held at the base: it can only sway
      om = b3 / a33 + (Math.PI / 2 - ang[root]) * 0.03;
      B.speed = 2 * Math.hypot(wx, wy) / N;      // the current brings food past it
    } else {
      const c11 = a22 * a33 - a23 * a23, c12 = a13 * a23 - a12 * a33, c13 = a12 * a23 - a13 * a22, det = a11 * c11 + a12 * c12 + a13 * c13 || 1e-9;
      const c22 = a11 * a33 - a13 * a13, c23 = a12 * a13 - a11 * a23, c33 = a11 * a22 - a12 * a12;
      ox = (c11 * b1 + c12 * b2 + c13 * b3) / det; oy = (c12 * b1 + c22 * b2 + c23 * b3) / det; om = (c13 * b1 + c23 * b2 + c33 * b3) / det;
      const sx = ox - wx / N, sy = oy - wy / N;
      B.vx += (sx - B.vx) * 0.015; B.vy += (sy - B.vy) * 0.015; // averaged over a few strokes
      B.speed += (Math.hypot(sx, sy) - B.speed) * 0.05;
      const d = drive[root];
      if (B.speed > 0.03 && motor > 0.02 * N && rng() < w.tumble[root] * Math.exp(d > 2.5 ? -2.5 : d < -2.5 ? 2.5 : -d)) B.turn += (rng() - 0.5) * 0.9 / Math.sqrt(N);
      let steer = 0; for (let k = 0; k < N; k++) steer += w.tilt[c[k]];
      if (steer) { steer *= P.steer * Math.min(1, B.speed * 4); B.turn += steer > 0.012 ? 0.012 : steer < -0.012 ? -0.012 : steer; }
      B.turn *= 0.88; om += B.turn + (rng() - 0.5) * (rest ? 0.02 : 0.1) / N;
      ox += B.px / N; oy += B.py / N;            // shoves from neighbours, felt by the whole body
    }
    B.px = B.py = 0;
    om = om > 1 ? 1 : om < -1 ? -1 : om;
    ang[root] += om;
    const X0 = x[root] + ox, Y0 = y[root] + oy, cb = Math.cos(ang[root]), sb = Math.sin(ang[root]);
    let lift = 0, sink = 0;
    for (let k = 0; k < N; k++) {
      const i = c[k]; let X = X0 + lx[i] * cb - ly[i] * sb; const Y = Y0 + lx[i] * sb + ly[i] * cb;
      X -= W * Math.floor(X / W); if (X >= W) X = 0;
      x[i] = X; y[i] = Y; if (k) ang[i] = ang[root] + la[i];
      const over = Y - (env.floorAt(X) - r[i] * 0.7); if (over > lift) lift = over;
      if (r[i] * 0.6 - Y > sink) sink = r[i] * 0.6 - Y;
    }
    if (anchored[root]) lift = Math.min(lift, 0);
    else if (lift > 0 && fr.grip && y[root] > env.floorAt(x[root]) - r[root] - 1.5) anchored[root] = 1;
    const shift = sink > 0 ? sink : -Math.min(lift, 3);
    if (shift) for (let k = 0; k < N; k++) y[c[k]] += shift;
    for (let k = 0; k < N; k++) { const i = c[k]; if (y[i] < 1) y[i] = 1; const fl = env.floorAt(x[i]); if (y[i] > fl - 0.5) y[i] = fl - 0.5; touch[i] = y[i] > fl - r[i] * 1.15 - 2 ? 1 : 0; }

    // Weak glue tears. Tough, collagen-like glue takes oxygen to make. Cells pressed against others are held anyway.
    for (let k = N - 1; k > 0; k--) {
      const i = c[k], air = env.oxygen[((y[i] / CELL) | 0) * GX + Math.min(GX - 1, (x[i] / CELL) | 0)];
      if (rng() < P.tear * Math.exp(-body[up[i]].glue * (45 + 130 * air / (air + 0.25)))) {
        if (N > 3 && c.some((o) => o !== i && o !== up[i] && up[o] !== i && touching(w, i, o) && owner(w, o) === owner(w, i))) continue;
        sever(w, i); break;
      }
    }
  }
}

/** Soft bodies sag: a cell hanging off one that rests on the bottom slowly comes down beside it. */
function drape(w, i, p) {
  const { x, y, slack, env } = w;
  const low = env.floorAt(x[p]) - y[p] < w.r[p] * 2.4;
  if (low && w.fall[i] > 0) {
    let dx = x[i] - x[p]; dx -= W * Math.round(dx / W);
    const g = w.up[p]; let dg = 0; if (g >= 0) { dg = x[g] - x[p]; dg -= W * Math.round(dg / W); }
    if (g < 0 || dg * dx < 0) { // never folded back under its own parent
      const reach = (w.r[p] + w.r[i]) * 0.86, side = dx < 0 ? -1 : 1;
      const aim = Math.atan2(env.floorAt(x[p] + side * reach) - w.r[i] * 0.85 - y[p], side * reach);
      let q = aim - Math.atan2(y[i] - y[p], dx); q -= TAU * Math.round(q / TAU);
      slack[i] += Math.max(-P.sag, Math.min(P.sag, q * 0.1)); if (slack[i] > 1.8) slack[i] = 1.8; else if (slack[i] < -1.8) slack[i] = -1.8;
      return;
    }
  }
  if (!low) slack[i] *= 0.985; // afloat, it springs back
}
