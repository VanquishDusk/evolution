import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { arrange, lineage } from '../js/tree.js';
import { P, W } from '../js/sim/config.js';

const old = new World(5); for (let i = 0; i < 30000; i++) old.step();

test('the family tree has one root, and every branch starts inside its ancestor\'s time', () => {
  const { rows, tick } = old.record.tree(old), by = new Map(rows.map((s) => [s.id, s]));
  assert.ok(rows.length >= 3, `${rows.length} species`);
  assert.equal(rows.filter((s) => s.parent < 0).length, 1);
  for (const s of rows) {
    assert.ok(s.split <= s.born && s.born <= tick && (s.died < 0 || s.died > s.born));
    if (s.parent >= 0) { const p = by.get(s.parent); assert.ok(p && p.born <= s.split && (p.died < 0 || p.died >= s.split), `${s.name} branched off after ${p?.name} was gone`); }
    assert.equal(lineage(rows, s.id).at(-1).parent, -1, 'every line leads back to the first cell');
    if (s.died < 0) assert.ok(s.on && s.pop > 0);
  }
});

test('branches never cross in the drawing', () => {
  // A made-up tree with many random branches, drawn the way the page draws it.
  const rng = old.rng, rows = [{ id: 0, parent: -1, split: 0, born: 0, died: -1, on: true }];
  for (let i = 1; i < 120; i++) { const p = rows[rng.int(rows.length)], split = p.split + 1 + rng() * 100; rows.push({ id: i, parent: p.id, split, born: split, died: -1, on: true }); }
  const out = arrange(rows), at = new Map(out.map((s, i) => [s.id, i]));
  assert.equal(out.length, rows.length);
  for (const s of out) if (s.parent >= 0) {
    const a = at.get(s.parent), b = at.get(s.id); assert.ok(a < b, 'ancestors come first');
    for (let i = a + 1; i < b; i++) assert.ok(out[i].split >= s.split, 'nothing lies across a branch');
  }
});

test('the diary thins out but keeps the whole story, and populations stay on time', () => {
  const w = new World(2), R = w.record;
  const real = w.census().pop; assert.ok(real > 0);
  for (let t = 0; t <= 640 * 300; t += 300) { w.tick = t; R.observe(w); } // no life, only the clock
  assert.equal(R.every, 600); assert.equal(R.oxygen.length, R.n); assert.equal(R.rust.length, R.n);
  const s = R.series.get(0); assert.equal(s.from, 0); assert.equal(s.pops.length, R.n); assert.equal(s.pops[0], 60);
});

test('a mudslide buries bodies whole, keeps matter, and leaves fossils in order of age', () => {
  const w = new World(5); for (let i = 0; i < 9000; i++) w.step();
  const start = w.totalMatter(); let alive = w.alive;
  for (let k = 0; k < 300; k++) w.mudslide();
  assert.ok(w.alive < alive && w.record.fossils.length > 0, `alive ${alive} -> ${w.alive}, fossils ${w.record.fossils.length}`);
  assert.ok(Math.abs(w.totalMatter() / start - 1) < 1e-5);
  assert.equal(w.alive, 60 + w.births - w.deaths);
  for (const B of w.bodies) for (const c of B.cells) assert.ok(w.state[c] === 1 && w.bodyOf[c] === B);
  for (const v of w.env.vents) for (const f of w.record.fossils) if (f.tick === w.tick) { const d = f.x - v.x; assert.ok(Math.abs(d - W * Math.round(d / W)) > 100, 'vents stay clear'); }
  for (let i = 0; i < 1200; i++) w.step(); // life goes on
  const f = w.record.fossils; for (let i = 1; i < f.length; i++) assert.ok(f[i].tick >= f[i - 1].tick);
  const about = w.record.describe(w, f[0].id); assert.ok(about.name && about.n === f[0].cells.length);
});

test('fossils are capped without losing the first or the biggest of a kind', () => {
  const w = new World(3), cell = w.sp.findIndex((_, i) => w.state[i] === 1), R = w.record;
  R.rng = Object.assign(() => 0, { int: () => 0 }); // everything lasts
  for (let k = 0; k < 700; k++) R.press(w, [cell], w.x[cell]);
  assert.equal(R.fossils.length, 600); assert.equal(R.fossils[0].id, 1); assert.equal(R.found, 700);
});
