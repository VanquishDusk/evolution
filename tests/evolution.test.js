import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { compete } from '../tools/compete.js';

test('evolved cells beat the first cell on its home ground, and the contest itself is fair', () => {
  const w = new World(4);
  for (let i = 0; i < 25000; i++) w.step();
  const live = []; for (let i = 0; i < w.top; i++) if (w.state[i] === 1) live.push(w.dna[i]);
  const race = (g, k) => compete(g, w.ancestor, { near: 'vents', ticks: 3000, pairs: 200, seed: 500 + k }).share;
  const control = (race(w.ancestor, 0) + race(w.ancestor, 1)) / 2, evolved = [0, 1, 2, 3].map((k) => race(live[w.rng.int(live.length)], k));
  const mean = evolved.reduce((a, b) => a + b) / evolved.length;
  assert.ok(Math.abs(control - 0.5) < 0.12, `control ${control}`);
  assert.ok(mean > 0.65, `evolved ${evolved}`);
});
