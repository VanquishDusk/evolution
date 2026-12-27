import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { W, H } from '../js/sim/config.js';

const run = (seed, ticks) => { const w = new World(seed); for (let i = 0; i < ticks; i++) w.step(); return w; };

test('matter is never created or destroyed', () => {
  const w = new World(5), start = w.totalMatter();
  for (let i = 0; i < 9000; i++) w.step();
  assert.ok(w.alive > 100, `life is going: ${w.alive}`);
  assert.ok(Math.abs(w.totalMatter() / start - 1) < 1e-4);
});

test('every living cell was born from another cell', () => {
  const w = run(7, 6000);
  assert.equal(w.alive, 60 + w.births - w.deaths);
  assert.equal(w.species.list.filter((s) => s.parent < 0).length, 1, 'one root species');
});

test('the same seed replays the same history, a different seed does not', () => {
  const a = run(11, 5000).census(), b = run(11, 5000).census(), c = run(12, 5000).census();
  assert.deepEqual(a, b); assert.notDeepEqual(a, c);
});

test('numbers stay sane', () => {
  const w = run(3, 6000);
  for (let i = 0; i < w.top; i++) if (w.state[i]) {
    assert.ok(w.x[i] >= 0 && w.x[i] <= W && w.y[i] >= 0 && w.y[i] <= H, `cell ${i} at ${w.x[i]},${w.y[i]}`);
    for (const k of ['m', 'b', 'n', 'E', 'r', 'ang']) assert.ok(Number.isFinite(w[k][i]) && (k === 'ang' || w[k][i] >= 0), k);
  }
  for (const F of [w.env.mineral, w.env.organic, w.env.sulfide]) for (const v of F) assert.ok(v > -1e-4 && Number.isFinite(v));
});
