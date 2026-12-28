import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { makeRng } from '../js/sim/rng.js';
import { firstGenome, readGenes, writeGene, phenotype } from '../js/sim/genome.js';
import { moveBodies, spread } from '../js/sim/bodies.js';
import { W, P } from '../js/sim/config.js';

// Lab animals: the first cell plus a few hand-written genes. Never used in a real run.
const rng = makeRng(9), h = 0.5;
function add(g, ...genes) {
  for (;;) {
    const d = Uint8Array.from([...g, 0, 3, 0, 0, 3, 0, 0, 3, 0, 0, ...genes.flatMap((x) => [...new Array(12).fill(1), ...writeGene(rng, ...x)])]), got = readGenes(d).slice(-genes.length);
    if (got.every((q, i) => q.protein[0] === genes[i][0] && q.protein.length === 13)) return d;
    g = g.slice(0, g.length - 1 - rng.int(8));
  }
}
const plant = add(firstGenome(rng), ['L', 5, [h, 0.6, h, h]]), GLUE = ['P', 5, [0.6, h, 0.2, h]], MUSCLE = ['V', 4, [0.8, 0.9, h, h]];

function raise(dna, ticks = 2600, still = true) {
  const w = new World(3, { populate: false, mutating: false, genome: dna });
  if (still) { w.env.fx.fill(0); w.env.fy.fill(0); w.env.updateFlow = () => {}; }
  for (let i = 0; i < 12; i++) w.spawn(dna, phenotype(dna), 150 + i * 200, 130, phenotype(dna).divide * 0.9, 0, -1);
  for (let t = 0; t < ticks; t++) w.step();
  return w;
}
const biggest = (w) => [...w.bodies].sort((a, b) => b.cells.length - a.cells.length)[0];

test('one founder cell grows into a body, and all links stay consistent', () => {
  const w = raise(add(plant, GLUE));
  assert.ok(biggest(w).cells.length >= 4);
  for (const B of w.bodies) B.cells.forEach((c, k) => {
    assert.equal(w.bodyOf[c], B); assert.equal(w.state[c], 1);
    if (k === 0) assert.equal(w.up[c], -1); else assert.ok(B.cells.indexOf(w.up[c]) < k && w.up[c] >= 0, 'parents come before children');
  });
  for (let i = 0; i < w.top; i++) if (w.state[i] === 1 && w.bodyOf[i]) assert.ok(w.bodies.has(w.bodyOf[i]));
});

test('bending bodies swim; a limp chain and a single hinge get nowhere', () => {
  // Neutral buoyancy, so the only thing that can move a body is its own bending.
  const sink = P.sinkSpeed; P.sinkSpeed = 0;
  const middle = (w, B) => { let X = 0, Y = 0; const a = B.cells[0]; for (const c of B.cells) { let d = w.x[c] - w.x[a]; d -= W * Math.round(d / W); X += d; Y += w.y[c]; } return [w.x[a] + X / B.cells.length, Y / B.cells.length]; };
  const reach = (dna, size) => {
    const w = raise(dna, 2300), list = [...w.bodies].filter((B) => B.cells.length >= size), ticks = 200;
    w.tumble.fill(0);
    const step = (n) => { for (let t = 0; t < n; t++) { moveBodies(w); w.tick++; } }; // mechanics only: no growth, no jostling
    step(150);
    const from = new Map(list.map((B) => [B, middle(w, B)])); step(ticks);
    const alive = list.filter((B) => w.bodies.has(B));
    return alive.reduce((s, B) => { const a = from.get(B), b = middle(w, B); let d = b[0] - a[0]; d -= W * Math.round(d / W); return s + Math.hypot(d, b[1] - a[1]) / ticks; }, 0) / alive.length;
  };
  const worm = reach(add(plant, ['P', 5, [0.6, h, 0.2, 0]], MUSCLE), 4), limp = reach(add(plant, ['P', 5, [0.6, h, 0.2, 0]]), 4), hinge = reach(add(plant, ['P', 5, [0, h, 0.2, 0]], MUSCLE), 2);
  P.sinkSpeed = sink;
  assert.ok(worm > 0.12 && limp < worm / 4 && hinge < worm / 2, `net speed: worm ${worm.toFixed(3)}, limp ${limp.toFixed(3)}, hinge ${hinge.toFixed(3)}`);
});

test('matter survives eating, budding and bodies breaking up', () => {
  const eater = add(firstGenome(rng), ['F', 4, [0.7, h, h, h]], ['N', 4, [0.85, h, h, h]], ['I', 3, [0.6, h, h, h]]), prey = add(plant, ['P', 2, [0.6, 0.6, 0.6, 0.6]]);
  const w = new World(8, { populate: false, genome: prey }), start = w.totalMatter();
  for (let i = 0; i < 120; i++) { const g = i % 3 ? prey : eater; w.spawn(g, phenotype(g), w.rng() * W, 40 + w.rng() * 110, phenotype(g).divide * 0.8, 0, -1); }
  for (let t = 0; t < 5000; t++) w.step();
  assert.ok(w.eaten > 20, `eaten ${w.eaten}`); assert.ok(w.bodies.size > 3, `bodies ${w.bodies.size}`);
  assert.ok(Math.abs(w.totalMatter() / start - 1) < 1e-4, `${w.totalMatter() / start}`);
});

test('a clone is never eaten by its own kind', () => {
  const eater = add(plant, ['F', 5, [0.9, h, h, h]]), w = new World(4, { populate: false, mutating: false, genome: eater });
  for (let i = 0; i < 60; i++) w.spawn(eater, phenotype(eater), 1000 + w.rng() * 80, 60 + w.rng() * 60, i % 2 ? 2 : 0.6, 0, -1);
  for (let t = 0; t < 1500; t++) w.step();
  assert.equal(w.eaten, 0);
});

test('a soft body settles into a wide sheet on the bottom, a stiff one does not, and links survive the reshuffling', () => {
  const dna = add(firstGenome(rng), ['S', 5, [0.8, 0.6, h, h]], ['P', 4, [0.6, 0.6, 0.95, 0]]);
  const settle = (stiff) => {
    let ratio = 0, seen = 0;
    for (const seed of [3, 5, 8]) {
      const w = new World(seed, { populate: false, mutating: false, genome: dna }), f = phenotype(dna);
      w.env.oxygen.fill(1); w.env.airO2 = P.airSize; w.env.temp0.fill(0.4); w.env.temp.fill(0.4); w.env.mineral.fill(0.6);
      for (const x of [500, 1300, 2100]) w.spawn(dna, f, x, w.env.floorAt(x) - 8, f.divide * 0.8, 0, -1);
      for (let t = 1; t <= 1400; t++) {
        w.env.mat.fill(2); if (stiff) w.wall.fill(1);
        w.step();
        if (t < 600 || t % 40) continue;
        for (const B of w.bodies) {
          B.cells.forEach((c, k) => { assert.equal(w.bodyOf[c], B); assert.ok(k ? B.cells.indexOf(w.up[c]) < k && w.up[c] >= 0 : w.up[c] === -1, 'parents come before children'); assert.ok(Number.isFinite(w.x[c] + w.y[c] + w.ang[c])); });
          if (B.cells.length >= 10) { const s = spread(w, B); ratio += s.wide / s.high; seen++; }
        }
      }
    }
    return { ratio: ratio / seen, seen };
  };
  const soft = settle(false), stiff = settle(true);
  assert.ok(soft.seen > 20 && stiff.seen > 5, `soft ${soft.seen} stiff ${stiff.seen}`);
  assert.ok(soft.ratio > 2 && soft.ratio > stiff.ratio * 1.3, `soft ${soft.ratio.toFixed(2)} stiff ${stiff.ratio.toFixed(2)}`);
});
