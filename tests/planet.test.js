import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { makeRng } from '../js/sim/rng.js';
import { firstGenome, readGenes, writeGene, phenotype } from '../js/sim/genome.js';
import { removeCell } from '../js/sim/bodies.js';
import { W } from '../js/sim/config.js';

const rng = makeRng(9), h = 0.5;
function add(g, ...genes) {
  for (;;) {
    const d = Uint8Array.from([...g, 0, 3, 0, 0, 3, 0, 0, 3, 0, 0, ...genes.flatMap((x) => [...new Array(12).fill(1), ...writeGene(rng, ...x)])]), got = readGenes(d).slice(-genes.length);
    if (got.every((q, i) => q.protein[0] === genes[i][0] && q.protein.length === 13)) return d;
    g = g.slice(0, g.length - 1 - rng.int(8));
  }
}
const sum = (F) => F.reduce((a, b) => a + b, 0);
function grow(dna, ticks, y = 130) {
  const w = new World(3, { populate: false, mutating: false, genome: dna }), b = phenotype(dna);
  for (let i = 0; i < 40; i++) w.spawn(dna, b, (i + 0.5) * W / 40, y, b.divide * 0.8, 0, -1);
  for (let t = 0; t < ticks; t++) w.step();
  return w;
}

test('oxygen comes only from life that splits water', () => {
  // The third setting of a light gene is the electron donor: low uses iron, high splits water.
  const iron = add(firstGenome(rng), ['L', 5, [h, 0.6, 0.02, h]]), water = add(firstGenome(rng), ['L', 5, [h, 0.6, 0.98, h]]);
  assert.ok(phenotype(iron).split < 0.3 && phenotype(water).split > 0.7, `split ${phenotype(iron).split} ${phenotype(water).split}`);
  const a = grow(iron, 3000), b = grow(water, 3000);
  assert.ok(a.alive > 20 && b.alive > 20, `alive ${a.alive} ${b.alive}`);
  // Iron users rust iron too, straight from the water, so what counts is free oxygen.
  const free = (w) => sum(w.env.oxygen) + w.env.airO2;
  assert.ok(free(b) > 5 && free(b) > 10 * free(a), `oxygen ${free(a)} ${free(b)}`);
});

test('matter is conserved through rock, floor, ice and flour', () => {
  const w = new World(6), start = w.totalMatter();
  for (let i = 0; i < 1500; i++) w.step();
  w.env.co2 = 0.05; w.env.warm = -0.3; // force an ice age
  for (let i = 0; i < 4000; i++) w.step();
  assert.ok(w.env.cover > 0.5 && w.env.flour > 0, `ice ${w.env.cover} flour ${w.env.flour}`);
  w.env.co2 = 8; w.env.warm = 0.15;    // and a thaw
  for (let i = 0; i < 4000; i++) w.step();
  assert.ok(sum(w.env.mat) > 0);
  assert.ok(Math.abs(w.totalMatter() / start - 1) < 1e-4, `${w.totalMatter() / start}`);
});

test('ice ages come and go, and neither ice nor heat ever runs away', () => {
  for (const [co2, warm, cover] of [[0.05, -0.3, 1], [60, 0.4, 0]]) {
    const { env } = new World(2); Object.assign(env, { co2, warm, cover, airO2: 300 });
    let run = 0, longest = 0, thawed = false;
    for (let t = 0; t < 200000; t += 60) {
      env.stepClimate(60, 500);
      assert.ok(Number.isFinite(env.warm) && Math.abs(env.warm) < 0.6 && env.cover >= 0 && env.cover <= 1, `warm ${env.warm}`);
      run = env.cover > 0.5 ? run + 60 : 0; longest = Math.max(longest, run); if (env.cover < 0.1) thawed = true;
      assert.ok(Math.min(...env.open) >= 0.05 && Math.max(...env.open) > 0.5, 'some water always stays open');
    }
    assert.ok(thawed && longest < 60000, `from ${warm}: longest ice age ${longest}`);
    assert.ok(env.warm < 0.25, `still hot: ${env.warm}`);
  }
});

test('cells resting on the bottom feed on the layer there', () => {
  const dna = add(firstGenome(rng), ['I', 5, [h, h, h, h]]);
  const eat = (food) => {
    const w = new World(3, { populate: false, mutating: false, genome: dna }), b = phenotype(dna);
    w.env.mat.fill(food);
    for (let i = 0; i < 60; i++) { const x = (i + 0.5) * W / 60; w.spawn(dna, b, x, w.env.floorAt(x) - 4, b.divide * 0.7, 0, -1); }
    for (let t = 0; t < 400; t++) w.step();
    return w.grazed;
  };
  const rich = eat(4), bare = eat(0);
  assert.ok(rich > 1 && rich > bare * 5, `rich ${rich} bare ${bare}`);
});

test('a body that loses a cell keeps consistent links', () => {
  const dna = add(firstGenome(rng), ['L', 5, [h, 0.6, h, h]], ['P', 5, [0.6, h, 0.2, h]]), w = grow(dna, 2600);
  const list = [...w.bodies].filter((B) => B.cells.length >= 4);
  assert.ok(list.length, 'some bodies grew');
  for (const B of list) removeCell(w, B.cells[1]);
  for (const B of w.bodies) B.cells.forEach((c, k) => {
    assert.equal(w.bodyOf[c], B);
    if (k === 0) assert.equal(w.up[c], -1); else assert.ok(w.up[c] >= 0 && B.cells.indexOf(w.up[c]) < k, 'parents come before children');
  });
});
