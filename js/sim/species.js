// Species are labels drawn around clusters of similar cells after the fact.
// Nothing in the simulation reads them; they exist so people can follow the story.
import { P } from './config.js';

const START = ['Pro', 'Thal', 'Lum', 'Vor', 'Cal', 'Ner', 'Ozo', 'Pyr', 'Sal', 'Tri', 'Vel', 'Xan', 'Aph', 'Bry', 'Cor', 'Dra', 'Eo', 'Fil', 'Gly', 'Hal', 'Ich', 'Jun', 'Kry', 'Myx', 'Nod', 'Oph', 'Pel', 'Rho', 'Syn', 'Umb', 'Zo', 'Meth', 'Sper', 'Lac', 'Tor', 'Bel'];
const MID = ['o', 'a', 'i', 'e', 'ato', 'ido', 'omi', 'ula', 'ero', 'ina', 'olo', 'ari', 'ena', 'umo', 'ypo', 'itri'];
const END = ['monas', 'coccus', 'bacter', 'spira', 'nema', 'plasma', 'cystis', 'thrix', 'phila', 'vibrio', 'soma', 'morpha', 'bia', 'ella', 'philum', 'spora'];
const PLAIN = ['vulgaris', 'simplex', 'errans', 'incerta', 'mutabilis', 'novella', 'communis', 'altera', 'mirabilis', 'tenax', 'fortuita', 'varians', 'humilis', 'obscura', 'peregrina', 'solitaria'];

export class SpeciesBook {
  constructor(rng) { this.rng = rng; this.list = []; this.names = new Set(); this.live = new Set(); }

  distance(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }

  /** Find the label for a newborn, starting from its parent's label. */
  classify(parentId, f, tick) {
    const parent = this.list[parentId];
    if (parent && this.distance(parent.vec, f.vec) < P.speciesDistance) return parentId;
    if (parent) {
      // Did it land on a close relative that already has a label?
      let best = -1, bd = P.speciesDistance * 0.8;
      for (const id of this.live) {
        const s = this.list[id];
        if (s.parent !== parentId && id !== parent.parent && s.parent !== parent.parent) continue;
        const d = this.distance(s.vec, f.vec);
        if (d < bd) { bd = d; best = id; }
      }
      if (best >= 0) return best;
    }
    const s = { id: this.list.length, parent: parentId, vec: f.vec, color: f.color, born: tick, died: -1, pop: 0, peak: 0, established: false, name: '', genus: '', epithet: '' };
    this.list.push(s); this.live.add(s.id);
    return s.id;
  }

  join(id) { const s = this.list[id]; s.pop++; if (s.pop > s.peak) s.peak = s.pop; }

  leave(id, tick) {
    const s = this.list[id];
    if (--s.pop === 0) { s.died = tick; this.live.delete(id); }
  }

  ancestorOf(s) { let p = this.list[s.parent]; while (p && !p.established) p = this.list[p.parent]; return p || null; }

  /** Name clusters that have grown big enough to count. Returns the newly named ones. */
  settle(tick, traitsOf) {
    const fresh = [];
    for (const id of this.live) {
      const s = this.list[id];
      if (s.established || s.pop < P.establishAt) continue;
      s.established = true; s.namedAt = tick;
      this.name(s, traitsOf(id));
      fresh.push(s);
    }
    return fresh;
  }

  // A new genus is coined when a lineage has moved far from its ancestor;
  // the second word describes something true about the cells being named.
  name(s, t) {
    const { rng } = this, pick = (a) => a[rng.int(a.length)], a = this.ancestorOf(s);
    const keep = a && this.distance(a.vec, s.vec) < P.speciesDistance * 1.7;
    const facts = [];
    if (t) {
      s.color = t.color;
      if (t.speed > 0.3) facts.push('natans', 'velox'); if (t.speed > 0.8) facts.push('celer');
      if (t.elong > 1.9) facts.push('gracilis', 'elongata');
      if (t.divide > 5) facts.push('magna', 'gigantea'); if (t.divide < 1.2) facts.push('minuta', 'pusilla');
      if (t.topt > 0.62) facts.push('calida', 'fervens'); if (t.topt < 0.26) facts.push('frigida', 'gelida');
      if (t.depth > 800) facts.push('profunda', 'abyssalis'); if (t.depth < 160) facts.push('superna', 'litoralis');
      if (t.density > 0.02) facts.push('fluitans'); if (t.density < -0.02) facts.push('ponderosa');
      if (t.wall > 0.6) facts.push('robusta', 'loricata');
      if (t.live === 0) facts.push('lucida', 'solaris'); if (t.live === 1) facts.push('sulfurea', 'fumaria'); if (t.live === 2) facts.push('necans', 'fossor'); if (t.live === 3) facts.push('vorax', 'edax', 'rapax');
      if (t.rounds > 0.5) facts.push('socialis', 'catenata'); if (t.fork > 1.5) facts.push('ramosa'); if (t.muscle > 0.15) facts.push('flexilis', 'vermis'); if (t.grip > 0.5) facts.push('radicata');
    }
    for (let i = 0; i < 40; i++) {
      s.genus = keep ? a.genus : pick(START) + pick(MID) + pick(END);
      s.epithet = facts.length && i < 14 ? pick(facts) : pick(PLAIN);
      if (i > 28) s.epithet = pick(PLAIN) + ' ' + ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][rng.int(8)];
      s.name = s.genus + ' ' + s.epithet;
      if (!this.names.has(s.name)) break;
    }
    this.names.add(s.name);
  }
}
