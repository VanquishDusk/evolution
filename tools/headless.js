// Run a world without graphics and print what happens.
//   node tools/headless.js [seed] [ticks]
import { World } from '../js/sim/world.js';
const seed = +process.argv[2] || 1, ticks = +process.argv[3] || 60000, every = Math.max(1, Math.floor(ticks / 15));
const w = new World(seed), m0 = w.totalMatter();
let t0 = performance.now(), told = 0;
for (let t = 0; t <= ticks; t++) {
  if (t % every === 0) {
    const c = w.census(), ms = (performance.now() - t0) / every; t0 = performance.now();
    console.log(`t${String(t).padStart(7)} gen ${c.gen.toFixed(0).padStart(4)} pop ${String(c.pop).padStart(4)} (light ${c.light} sulf ${c.sulfide} dead ${c.dead}) corpses ${w.corpses} spp ${c.species} size ${c.size.toFixed(2)} spd ${c.speed.toFixed(2)} el ${c.elong.toFixed(2)} dna ${c.genome.toFixed(0)} genes ${c.genes.toFixed(1)} mut ${(c.mutation * c.genome).toFixed(2)} sense ${c.sense.toFixed(2)} depth ${c.depth.toFixed(0)} ${ms.toFixed(2)}ms/tick`);
    for (; told < w.milestones.length; told++) console.log('   *', w.milestones[told].tick, w.milestones[told].title);
  }
  w.step();
}
console.log('matter drift', ((w.totalMatter() / m0 - 1) * 100).toFixed(4) + '%');
console.log(w.speciesTable(12));
