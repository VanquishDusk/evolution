import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../js/sim/rng.js';
import { K, readGenes, develop, replicate, firstGenome, writeGene, divergence } from '../js/sim/genome.js';

test('the first cell has only basic vent-life genes', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const f = develop(firstGenome(makeRng(seed))), used = f.genes.filter((g) => g.expr >= 0.1).map((g) => g.kind);
    assert.deepEqual(used, [K.chemo, K.organic, K.mineral, K.divisome, K.wall, K.chaperone, K.repair]);
    assert.ok(f.photo < 0.02, 'no working photosynthesis at the start');
  }
});

test('DNA is read with the standard genetic code', () => {
  // AGGAGG + spacer, then ATG CTG GCT GCA GCC GCG GAA TAA = Met Leu Ala Ala Ala Ala Glu Stop
  const dna = Uint8Array.from('AGGAGGTCTATGCTGGCTGCAGCCGCGGAATAA', (c) => 'ACGT'.indexOf(c)), [g] = readGenes(dna);
  assert.equal(g.protein, 'LAAAAE'); assert.equal(g.kind, K.photo);
  const silent = dna.slice(); silent[17] = 0; // GCT -> GCA still means alanine
  assert.equal(readGenes(silent)[0].protein, 'LAAAAE');
  const shifted = Uint8Array.from([...dna.slice(0, 15), 2, ...dna.slice(15)]); // one extra base scrambles what follows
  assert.notEqual(readGenes(shifted)[0]?.protein, 'LAAAAE');
});

test('a weaker binding site means less protein', () => {
  const rng = makeRng(3), strong = develop(Uint8Array.from(writeGene(rng, 'L', 6, [0.5, 0.5, 0.5, 0.5]))), weak = develop(Uint8Array.from(writeGene(rng, 'L', 2, [0.5, 0.5, 0.5, 0.5])));
  assert.ok(strong.photo > weak.photo * 2);
});

test('copying makes mistakes at about the set rate', () => {
  const rng = makeRng(9), dna = firstGenome(rng);
  let changed = 0; for (let i = 0; i < 4000; i++) if (replicate(dna, 0.001, rng) !== dna) changed++;
  const expected = 1 - Math.exp(-0.0011 * dna.length);
  assert.ok(Math.abs(changed / 4000 - expected) < 0.06, `${changed / 4000} vs ${expected}`);
  assert.equal(divergence(dna, dna), 0);
});
