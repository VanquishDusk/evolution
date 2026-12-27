import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { compete } from '../tools/compete.js';

// Cells specialise: a sea-floor grazer or an oxygen-breather has no business in a brand-new
// ocean. So each survivor races the first cell in the water it actually lives in.
test('evolved cells beat the first cell in their own habitat, and the contest itself is fair', () => {
  const w = new World(1);
  for (let i = 0; i < 50000; i++) w.step();
  const live = []; for (let i = 0; i < w.top; i++) if (w.state[i] === 1) live.push(i);
  const race = (g, i, k) => compete(g, w.ancestor, { home: w, spot: { x: w.x[i], y: w.y[i] }, ticks: 3000, pairs: 150, seed: 500 + k }).share;
  const picks = Array.from({ length: 6 }, () => live[w.rng.int(live.length)]), avg = (a) => a.reduce((p, q) => p + q) / a.length;
  const control = avg(picks.slice(0, 4).map((i, k) => race(w.ancestor, i, 50 + k))), evolved = picks.map((i, k) => race(w.dna[i], i, k));
  assert.ok(Math.abs(control - 0.5) < 0.12, `control ${control}`);
  assert.ok(avg(evolved) > 0.62, `evolved ${evolved}`);
});
