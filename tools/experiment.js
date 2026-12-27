// Did life really adapt, or just change? Let worlds evolve, take random survivors, and
// race each one against the original first cell in a fresh ocean with mutation off.
//   node tools/experiment.js [ticks] [seed seed ...]
// An evenly matched pair scores 50%. "control" races the first cell against itself.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { World } from '../js/sim/world.js';
import { compete } from './compete.js';

if (isMainThread) {
  const [ticks = 40000, ...given] = process.argv.slice(2).map(Number), seeds = given.length ? given : [1, 2, 3, 4];
  const all = await Promise.all(seeds.map((seed) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { seed, ticks } }); w.on('message', ok); w.on('error', no); })));
  const pct = (v) => `${(v * 100).toFixed(0)}%`.padStart(5), won = [];
  console.log(`Share of descendants after the race, evolved cell vs first cell (${ticks} ticks of evolution)`);
  for (const r of all) for (const site of ['vents', 'anywhere']) {
    won.push(...r[site]);
    console.log(`seed ${String(r.seed).padEnd(4)} ${site.padEnd(9)} control ${pct(r.control[site])}   evolved ${r[site].map(pct).join('')}   (generation ${r.gen})`);
  }
  console.log(`Evolved cells won ${won.filter((v) => v > 0.5).length} of ${won.length} races.`);
} else {
  const { seed, ticks } = workerData, w = new World(seed);
  for (let t = 0; t < ticks; t++) w.step();
  const live = []; for (let i = 0; i < w.top; i++) if (w.state[i] === 1) live.push(i);
  const picks = Array.from({ length: 5 }, () => w.dna[live[w.rng.int(live.length)]]);
  const race = (a, near, k) => compete(a, w.ancestor, { seed: 1000 + seed * 10 + k, near, ticks: 4000, pairs: 200 }).share;
  const out = { seed, gen: Math.round(w.census().gen), control: {} };
  for (const [site, near] of [['vents', 'vents'], ['anywhere', null]]) { out[site] = picks.map((g, k) => race(g, near, k)); out.control[site] = race(w.ancestor, near, 7); }
  parentPort.postMessage(out);
}
