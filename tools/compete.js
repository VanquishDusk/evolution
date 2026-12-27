// Head-to-head contests: equal numbers of two genomes, scattered in pairs through a
// fresh ocean with mutation switched off. Whoever ends with more descendants was fitter there.
import { World } from '../js/sim/world.js';
import { phenotype } from '../js/sim/genome.js';
import { W } from '../js/sim/config.js';

export function compete(a, b, { seed = 99, ticks = 7000, pairs = 300, near = null } = {}) {
  const w = new World(seed, { genome: b, populate: false, mutating: false });
  const bodies = [phenotype(a), phenotype(b)], dna = [a, b];
  for (let i = 0; i < pairs; i++) {
    let x = w.rng() * W, y = 20 + w.rng() * (w.env.floorAt(x) - 40);
    if (near === 'vents') { const v = w.env.vents[i % w.env.vents.length]; x = v.x + w.rng.normal() * 45; y = v.y - 30 - w.rng() * 90; }
    if (near === 'surface') y = 20 + w.rng() * Math.min(330, w.env.floorAt(x) - 40);
    for (const k of [0, 1]) {
      const j = w.spawn(dna[k], bodies[k], x + (k ? 6 : -6), y, bodies[k].divide * 0.7, 0, -1);
      w.tag[j] = k;
    }
  }
  for (let t = 0; t < ticks; t++) w.step();
  const n = [0, 0];
  for (let i = 0; i < w.top; i++) if (w.state[i] === 1) n[w.tag[i]]++;
  return { a: n[0], b: n[1], share: n[0] / (n[0] + n[1] || 1) };
}
