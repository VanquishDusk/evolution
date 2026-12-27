// DNA -> proteins -> body.
//
// A genome is a string of bases (0=A 1=C 2=G 3=T). It is read the way real cells
// read theirs: find ATG, translate codons with the standard genetic code until a
// stop codon. How strongly a gene is expressed depends on how well the bases just
// before it match a ribosome binding site (AGGAGG). The first amino acid after the
// start decides what kind of protein it is; the hydropathy of the rest tunes it.
//
// Nothing here knows about "good" designs. Synonymous mutations, frame shifts,
// junk DNA and genes arising from noise all fall out of the reading rules.

import { P } from './config.js';

export const BASES = 'ACGT';
const CODE = 'KNKNTTTTRSRSIIMIQHQHPPPPRRRRLLLLEDEDAAAAGGGGVVVV*Y*YSSSS*CWCLFLF';
const AMINO = 'ACDEFGHIKLMNPQRSTVWY';
// Kyte-Doolittle hydropathy, rescaled to 0..1
const HYDRO = { I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5, M: 1.9, A: 1.8, G: -0.4, T: -0.7, S: -0.8, W: -0.9, Y: -1.3, P: -1.6, H: -3.2, E: -3.5, Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5 };
const value = {};
for (const a of AMINO) value[a] = (HYDRO[a] + 4.5) / 9;

export const KINDS = [
  { key: 'photo', name: 'Photosystem', does: 'captures light, using iron or sulfide, or by splitting water' },
  { key: 'chemo', name: 'Sulfide oxidase', does: 'gets energy from vent sulfide' },
  { key: 'organic', name: 'Organic uptake', does: 'eats dissolved dead matter' },
  { key: 'mineral', name: 'Mineral pump', does: 'pulls in raw minerals' },
  { key: 'flagellum', name: 'Flagellum', does: 'swims' },
  { key: 'receptor', name: 'Receptor', does: 'senses surroundings' },
  { key: 'density', name: 'Density control', does: 'floats or sinks' },
  { key: 'storage', name: 'Storage granule', does: 'stores energy' },
  { key: 'skeleton', name: 'Cytoskeleton', does: 'stretches the body' },
  { key: 'wall', name: 'Cell wall', does: 'slows damage' },
  { key: 'chaperone', name: 'Chaperone', does: 'sets preferred temperature' },
  { key: 'repair', name: 'DNA repair', does: 'copies DNA more carefully' },
  { key: 'divisome', name: 'Division control', does: 'sets body size' },
  { key: 'screen', name: 'Sunscreen pigment', does: 'blocks UV and mops up oxygen damage' },
  { key: 'glue', name: 'Cell glue', does: 'keeps daughters joined and shapes the body' },
  { key: 'muscle', name: 'Muscle fibre', does: 'bends the joint' },
  { key: 'nerve', name: 'Nerve channel', does: 'passes signals and links senses to movement' },
  { key: 'toggle', name: 'Gene switch', does: 'changes what cells become in part of the body' },
  { key: 'grip', name: 'Holdfast', does: 'grips rock' },
  { key: 'mouth', name: 'Engulfing skin', does: 'swallows smaller living cells' },
];
export const K = Object.fromEntries(KINDS.map((k, i) => [k.key, i]));
export const CHANNELS = ['light', 'dead matter', 'sulfide', 'minerals', 'warmth', 'depth', 'living cells'];

// Which protein family each amino acid announces. Every one of the twenty has a job.
const FAMILY = {
  L: K.photo, F: K.mouth, C: K.chemo, S: K.organic, P: K.glue, R: K.mineral,
  I: K.flagellum, V: K.muscle, T: K.receptor, Y: K.storage, G: K.density,
  A: K.nerve, K: K.skeleton, Q: K.wall, E: K.chaperone, D: K.repair, N: K.divisome,
  H: K.screen, W: K.grip, M: K.toggle,
};
const EXPRESSION = [0.015, 0.04, 0.1, 0.22, 0.45, 0.8, 1.2];
const SITE = [0, 2, 2, 0, 2, 2]; // AGGAGG
const SITE_OFFSET = 9;
const MIN_LEN = 6, MAX_LEN = 60;

/** Read every gene in a genome. */
export function readGenes(dna) {
  const genes = [];
  const n = dna.length;
  let i = 0;
  while (i + 2 < n) {
    if (!(dna[i] === 0 && dna[i + 1] === 3 && dna[i + 2] === 2)) { i++; continue; }
    let j = i + 3, protein = '';
    while (j + 2 < n && protein.length < MAX_LEN) {
      const aa = CODE[dna[j] * 16 + dna[j + 1] * 4 + dna[j + 2]];
      j += 3;
      if (aa === '*') break;
      protein += aa;
    }
    if (protein.length < MIN_LEN) { i++; continue; }
    let match = 0;
    for (let k = 0; k < 6; k++) if (i - SITE_OFFSET + k >= 0 && dna[i - SITE_OFFSET + k] === SITE[k]) match++;
    const sum = [0, 0, 0, 0], cnt = [0, 0, 0, 0];
    for (let k = 1; k < protein.length; k++) { sum[(k - 1) & 3] += value[protein[k]]; cnt[(k - 1) & 3]++; }
    const p = sum.map((s, k) => Math.min(1, Math.max(0, (s / cnt[k] - 0.5) * 1.3 + 0.5)));
    genes.push({ start: i, end: j, protein, kind: FAMILY[protein[0]], expr: EXPRESSION[match], p });
    i = j;
  }
  return genes;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const cache = new WeakMap();
export const MAX_STEP = 5;

/** What a cell becomes at one place in a body: how many joints from the founder, and which side. */
export function phenotype(dna, step = 0, side = 0) {
  let all = cache.get(dna);
  if (!all) cache.set(dna, (all = []));
  const s = Math.min(step, MAX_STEP), k = s * 3 + side + 1;
  return (all[k] ||= develop(dna, s, side));
}

// Gene switches: "in this part of the body, turn that kind of gene up or down".
function applySwitches(genes, step, side) {
  for (const s of genes) {
    if (s.kind !== K.toggle || s.expr < 0.04) continue;
    const [a, b, c, d] = s.p, where = Math.min(3, Math.floor(a * 4));
    const on = where === 0 ? step === 0 : where === 1 ? step > Math.floor(d * 4) : where === 2 ? step % 2 === 1 : side !== 0;
    if (!on) continue;
    const target = Math.min(KINDS.length - 1, Math.floor(b * KINDS.length)), k = Math.pow(c < 0.5 ? 0.1 : 3, Math.min(1, s.expr / 0.2));
    for (const g of genes) if (g.kind === target && g !== s) g.expr *= k;
  }
}

/** Turn a genome into the numbers the physics uses. */
export function develop(dna, step = 0, side = 0) {
  const genes = readGenes(dna);
  applySwitches(genes, step, side);
  // Proteome budget: a cell only has so much protein to go round, so every gene
  // it expresses takes room from all the others and from growth itself.
  let total = 1;
  for (const g of genes) total += g.expr * (0.6 + 0.4 * g.protein.length / 14);
  const f = {
    genes, size: dna.length, growth: 1 / total,
    photo: 0, split: 0, guard: 0, absorb: [0, 0, 0], chemo: 0, chemoK: 0, organic: 0, organicK: 0, mineral: 0, mineralK: 0,
    thrustX: 0, thrustY: 0, spin: 0, power: 0, tumble: 0, flagella: [], receptors: [],
    mouth: 0, glue: 0, brood: 1, bud: 0, fork: 1, rounds: 0, muscle: 0, muscleAmp: 0, nerve: 0, couple: 1.5, lag: 5, period: 30, sense: 0, grip: false, holdfast: 0, eye: 0,
    density: 0, storage: 0, elong: 1, wall: 0, topt: 0.42, twidth: 0.26, repair: 0, divide: 2, screen: 0,
  };
  let wDiv = 0.12, sDiv = 0.12 * 0.42, wT = 0.12, sT = 0.12 * 0.42, wE = 0.1, sE = 0, wTum = 0, sTum = 0;
  let sSplit = 0, sBud = 0, sFork = 0, sRound = 0, sBrood = 0, sBend = 0, nG = 0, nL = 0, nP = 0, nS = 0;
  for (const g of genes) {
    const share = g.expr / total, [a, b, c, d] = g.p;
    g.share = share;
    switch (g.kind) {
      case K.photo: {
        // Pigments absorb one part of the spectrum best; b slides it red -> green -> blue.
        const amt = share * (0.15 + 0.85 * a);
        f.photo += amt; sSplit += amt * clamp((c - 0.5) / 0.22, 0, 1); // the rare knack of splitting water
        const x = b * 2;
        for (let k = 0; k < 3; k++) f.absorb[k] += amt * Math.exp(-((x - k) * (x - k)) / 0.42);
        break;
      }
      // Transport trade-off: grabby pumps (low K) are slow, fast pumps need plenty around.
      case K.chemo: { const q = share * (0.15 + 0.85 * a); f.chemo += q * (0.4 + b); f.chemoK += q * (0.05 + 0.9 * b * b); break; }
      case K.organic: { const q = share * (0.15 + 0.85 * a); f.organic += q * (0.4 + b); f.organicK += q * (0.05 + 0.9 * b * b); break; }
      case K.mineral: { const q = share * (0.15 + 0.85 * a); f.mineral += q * (0.4 + b); f.mineralK += q * (0.05 + 0.9 * b * b); break; }
      case K.flagellum: {
        const pw = share * (0.15 + 0.85 * a), ang = (b - 0.5) * 1.7 * Math.PI;
        f.power += pw; f.thrustX += pw * Math.cos(ang); f.thrustY += pw * Math.sin(ang); f.spin += pw * Math.sin(ang);
        wTum += pw; sTum += pw * c;
        if (pw > 0.004) f.flagella.push({ angle: ang, power: pw });
        break;
      }
      case K.receptor:
        if (share > 0.004) f.receptors.push({ channel: Math.min(6, Math.floor(a * 7)), gain: (b - 0.5) * 2 * Math.min(1, share * 14), memory: 8 + 90 * c });
        break;
      case K.glue: f.glue += share; sRound += share * a; sBud += share * b; sFork += share * c; sBrood += share * d; break;
      case K.muscle: { const q = share * (0.3 + 0.7 * a); f.muscle += q; sBend += q * (b < 0.5 ? -1 : 1); break; }
      case K.nerve: f.nerve += share; nG += share * a; nL += share * b; nP += share * c; nS += share * d; break;
      case K.mouth: f.mouth += share * (0.2 + 0.8 * a); break;
      case K.grip: f.holdfast += share; break;
      case K.density: f.density += share * (a - 0.5) * 2; break;
      case K.storage: f.storage += share * (0.15 + 0.85 * a); break;
      case K.skeleton: wE += g.expr; sE += g.expr * a; break;
      case K.wall: f.wall += share * (0.3 + 0.7 * a); break;
      case K.chaperone: wT += g.expr; sT += g.expr * a; f.twidth += share * 0.35; break;
      case K.repair: f.repair += share * (0.2 + 0.8 * a); break;
      case K.divisome: wDiv += g.expr; sDiv += g.expr * a; break;
      case K.screen: f.screen += share * (0.2 + 0.8 * a); break;
    }
  }
  if (f.photo) f.split = sSplit / f.photo;
  if (f.chemo) f.chemoK /= f.chemo; if (f.organic) f.organicK /= f.organic; if (f.mineral) f.mineralK /= f.mineral;
  f.divide = 0.75 * Math.pow(16, sDiv / wDiv);   // 0.75 .. 12
  f.topt = clamp(sT / wT, 0, 1);
  f.twidth = clamp(f.twidth, 0.2, 0.42);
  f.elong = 1 + 2.6 * (sE / wE);
  f.tumble = 0.01 + 0.16 * (wTum ? sTum / wTum : 0.5);
  f.receptors.sort((x, y) => Math.abs(y.gain) - Math.abs(x.gain));
  f.receptors.length = Math.min(4, f.receptors.length);
  f.flagella.sort((x, y) => y.power - x.power);
  f.flagella.length = Math.min(4, f.flagella.length);
  f.wallEff = 1 - Math.exp(-f.wall * 9);
  if (f.glue > 0.006) {
    const a = sRound / f.glue, more = Math.max(0, a - 0.6); f.rounds = Math.round(1 + 6 * a + 60 * more * more);   // 1 .. 17
    f.bud = (sBud / f.glue - 0.5) * 1.7 * Math.PI;
    f.brood = Math.min(f.rounds + 1, 1 + Math.floor(5.99 * (sBrood / f.glue))); // young are let go at this many cells
    const k = sFork / f.glue; f.fork = k < 0.52 ? 1 : k < 0.8 ? 2 : 3;
  }
  if (f.muscle) f.muscleAmp = Math.min(0.8, f.muscle * 30) * (sBend / f.muscle);
  if (f.nerve) {
    // With no nerve genes, joined cells still leak signals to each other; nerves tune how.
    const k = Math.min(1, f.nerve * 25);
    f.couple += k * ((nG / f.nerve - 0.5) * 7 - f.couple); f.lag += k * (3 + 34 * (nL / f.nerve) - f.lag);
    f.period += k * (14 + 90 * (nP / f.nerve) - f.period); f.sense = k * (nS / f.nerve - 0.5) * 3;
  }
  f.mouth *= 1 - f.wallEff * 0.7;                 // a stiff wall cannot wrap around prey
  f.grip = f.holdfast > 0.012;
  for (const q of f.receptors) if (q.channel === 0) f.eye = Math.max(f.eye, Math.abs(q.gain));
  f.screenEff = 1 - Math.exp(-f.screen * 22);
  f.guard = 1 - Math.exp(-f.screen * 30 - f.repair * 12);
  f.repairEff = 1 - Math.exp(-f.repair * 18);
  f.mutation = P.mutation * (1 - 0.85 * f.repairEff);
  f.speed = P.swimSpeed * Math.hypot(f.thrustX, f.thrustY);
  f.color = bodyColor(f);
  f.vec = traitVector(f);
  return f;
}

/** Colour comes from what the cell is made of: a pigment shows the light it does not absorb. */
function bodyColor(f) {
  let r = 0.80, g = 0.80, b = 0.82, w = 0.055;
  let R = r * w, G = g * w, B = b * w;
  if (f.photo > 0) {
    const m = Math.max(f.absorb[0], f.absorb[1], f.absorb[2], 1e-6), a = f.absorb.map((v) => v / m);
    const pw = f.photo * 1.6;
    R += pw * (1 - 0.93 * a[0]) * 0.95; G += pw * (1 - 0.80 * a[1]) * 0.95; B += pw * (1 - 0.93 * a[2]) * 0.8; w += pw;
  }
  const add = (amt, cr, cg, cb) => { R += amt * cr; G += amt * cg; B += amt * cb; w += amt; };
  add(f.chemo * 0.75, 1.0, 0.80, 0.22);    // sulfur granules
  add(f.organic * 0.75, 0.86, 0.36, 0.52); // digestive enzymes / cytochromes
  add(f.mouth * 0.9, 0.60, 0.34, 0.86);    // the purple lining that wraps prey
  add(f.screen * 1.4, 1.0, 0.48, 0.12);    // carotenoids
  return [clamp(R / w, 0, 1), clamp(G / w, 0, 1), clamp(B / w, 0, 1)];
}

/** Position in trait space, used only for labelling species, never for deciding who lives. */
function traitVector(f) {
  const s = f.photo + f.chemo + f.organic + f.mouth + 0.02;
  const hue = f.photo > 0.01 ? (f.absorb[1] + 2 * f.absorb[2]) / (f.absorb[0] + f.absorb[1] + f.absorb[2] + 1e-9) / 2 : 0.5;
  return Float32Array.of(
    f.photo / s, f.chemo / s, f.organic / s,
    hue * 0.55 * Math.min(1, f.photo * 12),
    Math.log2(f.divide / 0.75) / 4 * 0.9,
    (f.elong - 1) / 2.6 * 0.6,
    Math.min(1, f.speed) * 0.7,
    f.wallEff * 0.35, f.screenEff * 0.4, f.repairEff * 0.2,
    clamp(f.density * 9, -1, 1) * 0.4,
    Math.min(1, f.storage * 6) * 0.35,
    f.topt * 0.8,
    f.rounds ? 0.25 + 0.1 * f.rounds * f.fork : 0, f.rounds ? f.bud * 0.12 : 0,
    Math.min(1, Math.abs(f.muscleAmp) * 2) * 0.4, Math.min(1, f.nerve * 20) * 0.3, f.grip ? 0.4 : 0, f.mouth / s,
    f.photo > 0.01 ? f.split * 0.45 : 0,
  );
}

const COMPLEMENT_TRANSITION = [2, 3, 0, 1]; // A<->G, C<->T happen more often, as in nature

/** Copy DNA with mistakes. Returns the same array if the copy was perfect. */
export function replicate(dna, rate, rng) {
  const L = dna.length;
  const subs = rng.poisson(rate * L), indels = rng.poisson(rate * P.indelShare * L);
  const big = rng() < P.bigMutation * (0.3 + 0.7 * rate / P.mutation);
  if (!subs && !indels && !big) return dna;
  let out = Array.from(dna);
  for (let i = 0; i < subs; i++) {
    const at = rng.int(L);
    out[at] = rng() < 0.6 ? COMPLEMENT_TRANSITION[out[at]] : (out[at] + 1 + rng.int(3)) & 3;
  }
  for (let i = 0; i < indels; i++) {
    const at = rng.int(out.length), len = 1 + rng.int(3);
    if (rng() < 0.5) out.splice(at, len);
    else out.splice(at, 0, ...Array.from({ length: len }, () => rng.int(4)));
  }
  if (big) {
    const len = 20 + rng.int(180), at = rng.int(Math.max(1, out.length - len)), seg = out.slice(at, at + len), roll = rng();
    if (roll < 0.45) out.splice(roll < 0.25 ? at + len : rng.int(out.length), 0, ...seg);       // duplicate
    else if (roll < 0.9) out.splice(at, len);                                                   // delete
    else { out.splice(at, len); out.splice(rng.int(out.length + 1), 0, ...seg); }               // move
  }
  if (out.length > P.maxGenome) out.length = P.maxGenome;
  return Uint8Array.from(out);
}

const codonsFor = {};
for (let c = 0; c < 64; c++) (codonsFor[CODE[c]] ||= []).push([c >> 4, (c >> 2) & 3, c & 3]);
const residues = AMINO.split('').filter((a) => a !== 'M');

/**
 * The first cell: a small, clumsy vent microbe. It can live on sulfide and nibble
 * at organics, badly. It has no photosynthesis, no movement and no senses; if any
 * of those ever show up, evolution made them.
 */
export function firstGenome(rng) {
  // Random junk sometimes contains a stray start codon that swallows a real gene,
  // so draw again until the cell can actually read all of its own DNA.
  for (;;) {
    const { dna, plan } = draftGenome(rng), genes = readGenes(dna).filter((g) => g.expr >= 0.1);
    if (genes.length === plan.length && plan.every(([lead, match], i) => genes[i].protein[0] === lead && genes[i].expr === EXPRESSION[match])) return dna;
  }
}

function draftGenome(rng) {
  const plan = [
    ['C', 4, [0.42, 0.45, 0.5, 0.5]],
    ['S', 3, [0.35, 0.45, 0.5, 0.5]],
    ['R', 3, [0.40, 0.45, 0.5, 0.5]],
    ['N', 2, [0.38, 0.5, 0.5, 0.5]],
    ['Q', 2, [0.40, 0.5, 0.5, 0.5]],
    ['E', 2, [0.50, 0.5, 0.5, 0.5]],
    ['D', 2, [0.35, 0.5, 0.5, 0.5]],
  ];
  const out = [];
  const junk = (n) => { for (let i = 0; i < n; i++) out.push(rng.int(4)); };
  junk(60);
  for (const [lead, match, params] of plan) {
    junk(10 + rng.int(14));
    out.push(...writeGene(rng, lead, match, params));
  }
  junk(140);
  return { dna: Uint8Array.from(out), plan };
}

/** Spell out DNA for one gene. Used for the first cell and for lab experiments, never during a run. */
export function writeGene(rng, lead, match, params) {
  const out = [], keep = new Set();
  const codon = (aa) => { const list = codonsFor[aa]; out.push(...list[rng.int(list.length)]); };
  while (keep.size < match) keep.add(rng.int(6));
  for (let k = 0; k < 6; k++) out.push(keep.has(k) ? SITE[k] : (SITE[k] + 1 + rng.int(3)) & 3);
  out.push(3, 1, 3);        // spacer
  out.push(0, 3, 2);        // ATG
  codon(lead);
  const sum = [0, 0, 0, 0];
  for (let k = 0; k < 12; k++) {
    const s = k & 3, done = k >> 2, want = ((params[s] - 0.5) / 1.3 + 0.5) * (done + 1) - sum[s];
    const near = residues.filter((a) => Math.abs(value[a] - want) < 0.16);
    const aa = near.length ? near[rng.int(near.length)] : residues.reduce((x, y) => (Math.abs(value[y] - want) < Math.abs(value[x] - want) ? y : x));
    sum[s] += value[aa];
    codon(aa);
  }
  out.push(...[[3, 0, 0], [3, 0, 2], [3, 2, 0]][rng.int(3)]);
  return out;
}

/** Share of 9-base words two genomes have in common, turned into a 0..1 difference. */
export function divergence(a, b) {
  const words = (g) => { const s = new Set(); let h = 0; for (let i = 0; i < g.length; i++) { h = ((h << 2) | g[i]) & 0x3ffff; if (i >= 8) s.add(h); } return s; };
  const A = words(a), B = words(b);
  let same = 0;
  for (const w of A) if (B.has(w)) same++;
  const j = same / (A.size + B.size - same || 1);
  return 1 - j;
}

export const dnaString = (dna) => { let s = ''; for (let i = 0; i < dna.length; i++) s += BASES[dna[i]]; return s; };
