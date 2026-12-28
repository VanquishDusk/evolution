// The living world. Cells take in energy and matter, pay their running costs, move,
// divide with copying mistakes, and die. There is no fitness score and no goal:
// whoever leaves descendants leaves descendants.
import { W, H, CELL, GX, GY, MX, MAX_CELLS, P } from './config.js';
import { makeRng } from './rng.js';
import { Environment, FIELD_STEP } from './environment.js';
import { phenotype, replicate, firstGenome, divergence, dnaString, KINDS, CHANNELS } from './genome.js';
import { SpeciesBook } from './species.js';
import { Record } from './record.js';
import { MAX_BODY, attach, grown, moveBodies, spread, travel, removeCell, budSite } from './bodies.js';

export const EMPTY = 0, ALIVE = 1, DEAD = 2;
const F32 = () => new Float32Array(MAX_CELLS), I32 = () => new Int32Array(MAX_CELLS);
const BUCKET = 32, BX = W / BUCKET, BY = H / BUCKET;
const SENSE_EVERY = 2, CROWD_EVERY = 2;
const FIELDS = ['x', 'y', 'ang', 'spin', 'm', 'b', 'n', 'E', 'health', 'r', 'growth', 'photo', 'aR', 'aG', 'aB', 'chemo', 'chemoK', 'organic', 'organicK', 'mineral', 'mineralK',
  'speed', 'thrustAng', 'power', 'tumble', 'drive', 'density', 'storeCap', 'elong', 'wall', 'screen', 'repair', 'topt', 'twidth', 'divide', 'incL', 'incS', 'incO', 'surf', 'now', 'was', 'idle', 'gut', 'mouth', 'incP',
  'lx', 'ly', 'la', 'ox', 'oy', 'joint', 'bend', 'act', 'thrust', 'fall', 'tilt', 'slack', 'split1', 'guard'];

export class World {
  constructor(seed = 1, options = {}) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.env = new Environment(this.rng);
    this.species = new SpeciesBook(makeRng(seed ^ 0x5bd1e995));
    this.record = new Record(seed);
    this.tick = 0;
    this.nextId = 1;
    this.grazed = 0; this.births = 0; this.deaths = 0; this.eaten = 0;
    this.maxGen = 0;
    this.state = new Uint8Array(MAX_CELLS);
    for (const f of FIELDS) this[f] = F32();
    this.id = I32(); this.born = I32(); this.gen = I32(); this.sp = I32(); this.tag = I32(); this.up = I32().fill(-1);
    this.kids = new Uint8Array(MAX_CELLS); this.left = new Uint8Array(MAX_CELLS); this.place = new Uint8Array(MAX_CELLS); this.anchored = new Uint8Array(MAX_CELLS);
    this.young = new Uint8Array(MAX_CELLS); this.nursing = new Uint8Array(MAX_CELLS); this.budCells = new Uint8Array(MAX_CELLS);
    this.touch = new Uint8Array(MAX_CELLS); this.pressed = new Uint8Array(MAX_CELLS); // resting on the floor; neighbours in the same body
    this.bodyOf = new Array(MAX_CELLS).fill(null); this.bodies = new Set(); this.recN = new Uint8Array(MAX_CELLS);
    this.recCh = new Uint8Array(MAX_CELLS * 4); this.recGain = new Float32Array(MAX_CELLS * 4);
    this.recTau = new Float32Array(MAX_CELLS * 4); this.recMem = new Float32Array(MAX_CELLS * 4);
    this.dna = new Array(MAX_CELLS).fill(null);
    this.body = new Array(MAX_CELLS).fill(null);
    this.free = []; this.top = 0; this.alive = 0; this.corpses = 0;
    this.head = new Int32Array(BX * BY); this.link = I32();
    this.milestones = [];
    this.seen = new Set();
    this.onEat = null;
    this.log = [];         // species events since last read
    this.mutating = options.mutating !== false;
    this.ancestor = options.genome || firstGenome(this.rng);
    if (options.populate !== false) this.begin(options.count || 60);
  }

  /** Life starts as identical copies of one clumsy cell around the vents. */
  begin(count) {
    const body = phenotype(this.ancestor);
    for (let i = 0; i < count; i++) {
      const v = this.env.vents[i % this.env.vents.length];
      this.spawn(this.ancestor, body, v.x + this.rng.normal() * 45, v.y - 30 - this.rng() * 90, body.divide * (0.5 + this.rng() * 0.4), 0, i ? 0 : -1);
    }
    this.mark('origin', 'Life begins', 'One kind of simple cell, living on vent sulfide');
  }

  slot() { return this.free.length ? this.free.pop() : this.top < MAX_CELLS ? this.top++ : -1; }

  /** Matter for hand-placed cells is taken from the water so the total never changes. */
  spawn(dna, body, x, y, mass, gen, parentSpecies) {
    const i = this.slot();
    if (i < 0) return -1;
    this.setBody(i, dna, body);
    this.x[i] = x - W * Math.floor(x / W); this.y[i] = Math.min(y, this.env.floorAt(x) - 4);
    this.ang[i] = this.rng() * 6.2832; this.spin[i] = 0;
    this.m[i] = mass; this.b[i] = 0; this.n[i] = 0; this.E[i] = mass * 1.4; this.health[i] = 1;
    this.incL[i] = this.incS[i] = this.incO[i] = this.incP[i] = this.gut[i] = 0;
    this.single(i, body); this.gen[i] = gen; this.id[i] = this.nextId++; this.born[i] = this.tick; this.state[i] = ALIVE; this.alive++;
    this.sp[i] = this.species.classify(parentSpecies, body, this.tick); this.species.join(this.sp[i]);
    this.resize(i);
    const F = this.env.mineral, each = mass / this.env.water;
    for (let c = 0; c < F.length; c++) if (!this.env.solid[c]) F[c] -= each;
    return i;
  }

  /** Start life alone, with the whole growth plan still ahead. */
  single(i, f) {
    this.bodyOf[i] = null; this.up[i] = -1; this.kids[i] = 0; this.young[i] = 0; this.nursing[i] = 0; this.budCells[i] = 1; this.left[i] = f.rounds; this.place[i] = 0; this.anchored[i] = 0;
    this.joint[i] = this.bend[i] = this.act[i] = this.thrust[i] = this.fall[i] = this.tilt[i] = this.slack[i] = 0; this.touch[i] = this.pressed[i] = 0;
  }

  setBody(i, dna, f) {
    this.dna[i] = dna; this.body[i] = f;
    this.growth[i] = f.growth; this.photo[i] = f.photo; this.split1[i] = f.split; this.guard[i] = f.guard; this.aR[i] = f.absorb[0]; this.aG[i] = f.absorb[1]; this.aB[i] = f.absorb[2];
    this.chemo[i] = f.chemo; this.chemoK[i] = f.chemoK; this.organic[i] = f.organic; this.organicK[i] = f.organicK;
    this.mineral[i] = f.mineral; this.mineralK[i] = f.mineralK;
    this.speed[i] = f.speed; this.thrustAng[i] = Math.atan2(f.thrustY, f.thrustX); this.power[i] = f.power; this.tumble[i] = f.tumble;
    this.density[i] = f.density; this.mouth[i] = f.mouth; this.storeCap[i] = P.energyCap + P.storageCap * f.storage; this.elong[i] = f.elong;
    this.wall[i] = f.wallEff; this.screen[i] = f.screenEff; this.repair[i] = f.repairEff; this.topt[i] = f.topt; this.twidth[i] = f.twidth; this.divide[i] = f.divide;
    this.drive[i] = 0; this.now[i] = this.was[i] = 0; this.recN[i] = f.receptors.length;
    for (let k = 0; k < f.receptors.length; k++) {
      const r = f.receptors[k], j = i * 4 + k;
      this.recCh[j] = r.channel; this.recGain[j] = r.gain; this.recTau[j] = SENSE_EVERY / r.memory; this.recMem[j] = NaN;
    }
  }

  resize(i) {
    const q = Math.sqrt(this.m[i]);
    this.r[i] = 5 * q;
    this.idle[i] = q * Math.sqrt(q); // mass^0.75
    this.surf[i] = q * (1 + 0.22 * (this.elong[i] - 1)); // long cells have more skin for the same volume
  }

  step() {
    const t = this.tick, env = this.env;
    if (t % FIELD_STEP === 0) env.stepFields();
    if (t % 10 === 0) { this.castShade(); env.updateLight(t); }
    if (t % 200 === 0) env.updateFlow(t);
    if (t % CROWD_EVERY === 0) this.jostle();
    this.live();
    moveBodies(this);
    if (t % 60 === 0) { env.stepClimate(60, this.alive); if (this.rng() < 60 / P.slideEvery * (0.5 + 0.5 * env.volcano)) this.mudslide(); this.observe(); this.record.observe(this); }
    this.tick++;
  }

  castShade() {
    const [sr, sg, sb] = this.env.shade;
    const scent = this.env.scent, next = this.env.next, solid = this.env.solid;
    for (let c = 0; c < scent.length; c++) { // spread a little, fade a little
      const l = c % GX ? scent[c - 1] : scent[c + GX - 1], r = (c + 1) % GX ? scent[c + 1] : scent[c - GX + 1];
      next[c] = solid[c] ? 0 : 0.8 * (0.4 * scent[c] + 0.15 * (l + r + (c >= GX ? scent[c - GX] : 0) + (c + GX < scent.length ? scent[c + GX] : 0)));
    }
    scent.set(next);
    sr.fill(0); sg.fill(0); sb.fill(0);
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] === EMPTY) continue;
      const c = ((this.y[i] / CELL) | 0) * GX + ((this.x[i] / CELL) | 0), m = this.m[i], o = 0.012 * m;
      if (this.state[i] === ALIVE) scent[c] += 0.25 * m;
      sr[c] += this.aR[i] * m + o; sg[c] += this.aG[i] * m + o; sb[c] += this.aB[i] * m + o;
    }
  }

  // Cells are soft: overlapping neighbours push each other apart.
  jostle() {
    const { head, link, x, y, r, state } = this;
    head.fill(-1);
    for (let i = 0; i < this.top; i++) {
      if (state[i] !== ALIVE) continue;
      const c = ((y[i] / BUCKET) | 0) * BX + ((x[i] / BUCKET) | 0);
      link[i] = head[c]; head[c] = i;
    }
    for (let by = 0; by < BY; by++) for (let bx = 0; bx < BX; bx++) {
      const c = by * BX + bx;
      if (head[c] < 0) continue;
      const rgt = bx + 1 === BX ? 0 : bx + 1, lft = bx === 0 ? BX - 1 : bx - 1, dn = by + 1 < BY;
      for (let i = head[c]; i >= 0; i = link[i]) {
        for (let j = link[i]; j >= 0; j = link[j]) this.push(i, j);
        for (let j = head[by * BX + rgt]; j >= 0; j = link[j]) this.push(i, j);
        if (dn) {
          for (let j = head[(by + 1) * BX + bx]; j >= 0; j = link[j]) this.push(i, j);
          for (let j = head[(by + 1) * BX + rgt]; j >= 0; j = link[j]) this.push(i, j);
          for (let j = head[(by + 1) * BX + lft]; j >= 0; j = link[j]) this.push(i, j);
        }
      }
    }
  }

  push(i, j) {
    const A = this.bodyOf[i], B = this.bodyOf[j];
    if ((A && A === B) || this.state[i] !== ALIVE || this.state[j] !== ALIVE) return;
    const { x, y, r } = this;
    let dx = x[j] - x[i]; const dy = y[j] - y[i], R = (r[i] + r[j]) * 0.95;
    if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R || d2 < 1e-9) return;
    if ((this.mouth[i] > 0.004 && this.swallow(i, j)) || (this.mouth[j] > 0.004 && this.swallow(j, i))) return;
    const d = Math.sqrt(d2), k = ((R - d) / d) * 0.3, wi = this.m[j] / (this.m[i] + this.m[j]);
    if (A) { A.px -= dx * k * wi; A.py -= dy * k * wi; } else if (!this.anchored[i]) { x[i] -= dx * k * wi; y[i] -= dy * k * wi; }
    if (B) { B.px += dx * k * (1 - wi); B.py += dy * k * (1 - wi); } else if (!this.anchored[j]) { x[j] += dx * k * (1 - wi); y[j] += dy * k * (1 - wi); }
  }

  /** Cell i tries to wrap itself around j. Only size, skin and luck decide. */
  swallow(i, j) {
    const m = this.m[i], other = this.bodyOf[j], prey = other ? other.mass || Infinity : this.m[j];
    const mine = this.bodyOf[i], reach = mine ? m * Math.sqrt(mine.cells.length) : m; // a body holds bigger prey than one cell can
    if (prey > reach * P.biteSize || this.gut[i] > m * 0.4 || this.dna[i] === this.dna[j]) return false; // clones know their own coat
    const air = this.env.oxygen[((this.y[i] / CELL) | 0) * GX + Math.min(GX - 1, (this.x[i] / CELL) | 0)]; // hunting is hard work without oxygen
    if (this.rng() > this.mouth[i] * P.biteChance * (0.2 + 1.1 * air / (air + P.oxygenHalf)) * (1 - 0.7 * this.wall[j])) return false;
    this.onEat?.(i, j); // lets the documentary see it; nothing here depends on it
    removeCell(this, j);
    this.gut[i] += this.m[j] + this.b[j] + this.n[j] + this.gut[j];
    this.E[i] = Math.min(this.storeCap[i] * m, this.E[i] + this.E[j] * 0.5);
    this.m[j] = this.b[j] = this.n[j] = this.E[j] = this.gut[j] = 0;
    this.alive--; this.deaths++; this.eaten++; this.species.leave(this.sp[j], this.tick);
    this.corpses++; this.clear(j);
    return true;
  }

  live() {
    const { rng, env, tick } = this;
    const { x, y, ang, m, b, n, E, health, r, state } = this;
    const { mineral, organic, sulfide, temp, light, fx, fy, solid, oxygen, iron, mat, matTop, open } = env;
    const [LR, LG, LB] = light, uvRow = env.uv, day = env.day;
    const sensing = tick % SENSE_EVERY === 0, top = this.top;
    for (let i = 0; i < top; i++) {
      const st = state[i];
      if (st === EMPTY) continue;
      if (x[i] < 0) x[i] += W; else if (x[i] >= W) x[i] -= W;
      if (y[i] < 2) y[i] = 2; else if (y[i] > H - 1) y[i] = H - 1;
      const gx = Math.min(GX - 1, (x[i] / CELL) | 0), gy = (y[i] / CELL) | 0;
      let c = gy * GX + gx;
      while (c >= GX && solid[c]) c -= GX; // resting on rock: exchange with the water just above

      if (st === DEAD) {
        const leak = Math.min(m[i], 0.004 + m[i] * 0.006);
        m[i] -= leak;
        if (y[i] > env.floorAt(x[i]) - r[i] - 3) mat[Math.min(MX - 1, (x[i] * MX / W) | 0)] += leak; else organic[c] += leak; // carcasses feed the sea floor
        y[i] += 0.16 + fy[c]; x[i] += fx[c];
        const fl = env.floorAt(x[i]) - r[i] * 0.5;
        if (y[i] > fl) y[i] = fl;
        if (m[i] < 0.02) { organic[c] += m[i]; m[i] = 0; this.clear(i); }
        continue;
      }

      const mass = m[i], S = this.surf[i];
      const ox = oxygen[c], aer = ox / (ox + P.oxygenHalf); // how much of the good of oxygen this cell can get
      const work = Math.max(0, mass - P.overheadMass), stale = mass / (P.spreadLimit * (1 + 0.8 * aer));
      const fall = P.sinkSpeed * (r[i] / 5) * (1 + this.wall[i] * 0.8 - this.density[i] * 60);
      const swim = this.speed[i] * (r[i] / 5) * (1 + 0.18 * (this.elong[i] - 1));
      const B = this.bodyOf[i], N = B ? B.cells.length : 1;
      const past = B ? B.speed * Math.sqrt(N) : this.anchored[i] ? 2 * Math.hypot(fx[c], fy[c]) : swim + Math.abs(fall);
      const skin = S * (1 + Math.min(1, P.stir * past * (r[i] / 5))) * (B ? 1 - this.pressed[i] * (0.05 + 0.011 * Math.min(6, this.pressed[i])) : 1);
      const T = temp[c], dT = (T - this.topt[i]) / this.twidth[i], rate = Math.exp(-dT * dT);
      const cap = this.storeCap[i] * mass;
      let e = E[i];

      // --- earn energy ---
      let gain = 0, auto = 0, earned = 0;
      if (this.photo[i] > 0) {
        gain = (P.photoRate * rate / (1 + stale * stale * 0.5)) * (this.aR[i] * LR[c] + this.aG[i] * LG[c] + this.aB[i] * LB[c]) * day * Math.min(work, S * 1.6);
        // Without the knack of splitting water, light only pays where there is iron or sulfide to use.
        const old = 1 - this.split1[i], fe = iron[c], hs = sulfide[c], donor = fe + hs;
        gain *= this.split1[i] * P.splitCost + old * donor / (donor + 0.05);
        if (old > 0 && donor > 0) { const used = Math.min(donor * 0.3, gain * old * P.ironUse), q = used / donor; iron[c] -= fe * q; sulfide[c] -= hs * q; env.rust += fe * q; }
        this.incL[i] += (gain - this.incL[i]) * 0.004; auto += this.photo[i];
        e += gain; earned += gain;
      } else this.incL[i] *= 0.996;
      if (this.chemo[i] > 0) {
        const s = sulfide[c], take = Math.min(s * 0.3, P.chemoRate * rate * this.chemo[i] * skin * (work / mass) * s / (this.chemoK[i] + s));
        if (e < cap) { sulfide[c] -= take; gain = take * P.sulfideGain; e += gain; } else gain = 0;
        earned += gain;
        this.incS[i] += (gain - this.incS[i]) * 0.004; auto += this.chemo[i];
      } else this.incS[i] *= 0.996;

      // --- take in matter ---
      const roomB = mass * 0.5 - b[i];
      let ate = 0;
      if (this.organic[i] > 0 && roomB > 0) {
        const o = organic[c];
        ate = Math.min(o * 0.3, roomB, P.organicRate * rate * this.organic[i] * skin * (work / mass) * o / (this.organicK[i] + o));
        organic[c] -= ate; b[i] += ate;
      }
      if (!B) this.touch[i] = y[i] + r[i] * 1.15 + 2 > matTop[gx] && y[i] + r[i] * 1.15 + 2 > env.floorAt(x[i]) ? 1 : 0;
      if (this.touch[i] && this.organic[i] > 0 && roomB - ate > 0) {
        // Digesting the floor through the skin: enzymes leak away from a lone cell, a spread-out body traps them.
        const k = Math.min(MX - 1, (x[i] * MX / W) | 0), q = mat[k], trap = 0.12 + 0.88 * (B ? B.seal : 0);
        const bite = Math.min(q * 0.2, roomB - ate, P.grazeRate * rate * this.organic[i] * trap * (r[i] / 5) * (work / mass) * q / (P.grazeHalf + q));
        mat[k] -= bite; b[i] += bite; ate += bite; this.grazed += bite;
      }
      this.incO[i] += (ate * P.respireGain - this.incO[i]) * 0.004;
      let meal = 0;
      if (this.gut[i] > 0) {
        const bit = Math.min(this.gut[i], P.digest * mass * rate, Math.max(0, mass * 0.5 - b[i]) / (1 - P.digestLoss));
        this.gut[i] -= bit; meal = bit * (1 - P.digestLoss); b[i] += meal; organic[c] += bit - meal;
        if (this.gut[i] < 1e-6) { organic[c] += this.gut[i]; this.gut[i] = 0; }
      }
      this.incP[i] += (meal * P.respireGain - this.incP[i]) * 0.004;
      this.now[i] += ((earned + (ate + meal) * P.respireGain) / mass - this.now[i]) * 0.2;
      const roomN = mass * 0.4 - n[i];
      if (roomN > 0) {
        const N0 = mineral[c];
        const take = Math.min(N0 * 0.3, roomN, skin * N0 * (P.mineralBase * 0.05 + P.mineralRate * rate * this.mineral[i] / (this.mineralK[i] + N0)));
        mineral[c] -= take; n[i] += take;
      }

      // --- build and burn ---
      if (auto > 0 && n[i] > 0 && e > cap * 0.18) {
        const fix = Math.min(n[i], P.fixRate * auto * work, (e - cap * 0.18) / P.fixCost, Math.max(0, mass * 0.5 - b[i]));
        n[i] -= fix; b[i] += fix; e -= fix * P.fixCost;
        if (this.split1[i] > 0) oxygen[c] += fix * P.oxygenPer * this.split1[i] * this.incL[i] / (this.incL[i] + this.incS[i] + 1e-9);
      }
      if (e < cap * 0.45 && b[i] > 0) {
        const burn = Math.min(b[i], P.respireRate * mass);
        b[i] -= burn; mineral[c] += burn;
        const air = Math.min(burn * aer, oxygen[c] * 0.3 / P.oxygenPer); oxygen[c] -= air * P.oxygenPer;
        e += burn * P.respireGain + air * P.oxygenBonus;
      }
      const drive = this.power[i] * mass;
      e -= P.muscleCost * Math.abs(this.act[i] * this.body[i].muscle) * mass + P.maintenance * (B ? mass * Math.pow(B.mass || mass, -0.25) : this.idle[i]) * (1 + 0.05 * (this.elong[i] - 1)) + P.swimCost * drive;
      if (e > cap * 0.12 && b[i] > 0 && mass < this.divide[i] * 1.1) {
        const g = Math.min(b[i], (P.growRate * rate * this.growth[i] * work * 2) / (1 + stale * stale * stale), (e - cap * 0.12) / P.buildCost);
        b[i] -= g; m[i] += g; e -= g * P.buildCost;
        this.resize(i);
      }
      if (e > cap) e = cap;
      if (e < 0) { // starving: the cell digests itself
        const eat = Math.min(m[i], -e / P.respireGain + 0.0005 * mass);
        m[i] -= eat; mineral[c] += eat; e = Math.max(0, e + eat * P.respireGain);
        this.resize(i);
      }
      E[i] = e;

      // --- wear and tear ---
      const armour = 1 - 0.65 * this.wall[i];
      let hurt = P.aging * (1 - 0.6 * this.repair[i]);
      hurt += P.uvDamage * day * uvRow[gy] * open[gx] * (1 - 0.92 * this.screen[i]) * (5 / r[i]) * (1 - 0.35 * this.repair[i]) / (1 + 0.08 * (N - 1)); // neighbours cast shade
      hurt += P.oxygenDamage * Math.min(1.5, ox) * (1 - 0.93 * this.guard[i]);
      if (dT > 1) hurt += P.heatDamage * (dT - 1);
      if (sulfide[c] > 0.4) hurt += (P.sulfideDamage * Math.min(3, sulfide[c])) / (1 + 14 * this.chemo[i]);
      health[i] -= hurt * armour;
      if (health[i] <= 0 || m[i] < this.divide[i] * 0.22 || m[i] < P.overheadMass || rng() < P.accident) { this.die(i); continue; }

      // --- sense: like E. coli, compare now with a moment ago and turn less when life improves ---
      const sp = this.speed[i];
      if (sensing && (sp > 0.002 || B)) {
        const was0 = this.was[i], change = (this.now[i] - was0) / (was0 + 0.002);
        this.was[i] = was0 + (this.now[i] - was0) * 0.05;
        let sig = 0;
        for (let k = i * 4, z = k + this.recN[i]; k < z; k++) {
          const now = this.feel(this.recCh[k], x[i], y[i]), was = this.recMem[k];
          if (was !== was) { this.recMem[k] = now; continue; }
          sig += this.recGain[k] * (now - was);
          this.recMem[k] = was + (now - was) * this.recTau[k];
        }
        const nv = B && this.recN[i] ? this.body[i].nerve : 0;
        if (nv > 0.004) { // a body is wide enough to compare its left with its right, if nerves connect them
          const span = 5 + 2.5 * Math.sqrt(N), lx = Math.sin(ang[i]) * span, ly = -Math.cos(ang[i]) * span;
          let tilt = 0;
          for (let k = i * 4, z = k + this.recN[i]; k < z; k++) tilt += this.recGain[k] * (this.feel(this.recCh[k], x[i] - lx, Math.max(1, y[i] - ly)) - this.feel(this.recCh[k], x[i] + lx, Math.max(1, y[i] + ly)));
          this.tilt[i] = tilt * this.body[i].sense;
        } else this.tilt[i] = 0;
        this.drive[i] = sig * 45 + change * P.energyTaxis;
      }

      // --- move ---
      const R = r[i], el = this.elong[i];
      if (B) { // joined cells only push; the body decides where that takes them
        const go = 1 + this.act[i] * Math.min(1, this.body[i].nerve * 25) + this.drive[i] * 0.6;
        this.thrust[i] = swim * (go < 0 ? 0 : go > 1.7 ? 1.7 : go); this.fall[i] = fall;
        if (m[i] >= this.divide[i]) this.split(i);
        continue;
      }
      if (this.anchored[i]) { ang[i] += (Math.PI / 2 - ang[i]) * 0.05; if (m[i] >= this.divide[i]) this.split(i); continue; }
      const still = Math.min(1, Math.max(0.05, (matTop[gx] - y[i]) / P.stillWater)); // water slows to a stop at the bottom
      let vx = fx[c] * still, vy = fy[c] * still;
      const wob = P.jitter / (R * 0.2);
      vx += wob * (rng() - 0.5); vy += wob * (rng() - 0.5);
      vy += fall;
      if (sp > 0.002) {
        const v = swim, a = ang[i] + this.thrustAng[i];
        vx += v * Math.cos(a); vy += v * Math.sin(a);
        const d = this.drive[i];
        if (rng() < this.tumble[i] * Math.exp(d > 2.5 ? -2.5 : d < -2.5 ? 2.5 : -d)) ang[i] += (rng() - 0.5) * 5;
        ang[i] += this.body[i].spin * 0.9;
      }
      ang[i] += (rng() - 0.5) * 0.22 / (R * 0.2 * el);
      x[i] += vx; y[i] += vy;
      if (x[i] < 0) x[i] += W; else if (x[i] >= W) x[i] -= W;
      if (y[i] < R * 0.6) y[i] = R * 0.6;
      const fl = env.floorAt(x[i]) - R * 0.7;
      if (y[i] > fl) { y[i] = fl; if (this.body[i].grip) { this.anchored[i] = 1; ang[i] -= 2 * Math.PI * Math.round((ang[i] - Math.PI / 2) / (2 * Math.PI)); } }

      if (m[i] >= this.divide[i]) this.split(i);
    }
  }

  feel(ch, x, y) {
    const e = this.env;
    switch (ch) {
      case 0: return Math.log(0.02 + e.day * (e.sample(e.light[0], x, y) + e.sample(e.light[1], x, y) + e.sample(e.light[2], x, y)));
      case 1: return Math.log(0.02 + Math.max(0, e.sample(e.organic, x, y)));
      case 2: return Math.log(0.05 + Math.max(0, e.sample(e.sulfide, x, y)));
      case 3: return Math.log(0.02 + Math.max(0, e.sample(e.mineral, x, y)));
      case 4: return 3 * e.sample(e.temp, x, y);
      case 5: return y * 0.004;
      default: return 0.5 * Math.log(0.1 + e.sample(e.scent, x, y));
    }
  }

  split(i) {
    if (this.nursing[i]) return; // busy feeding a bud
    const dna = this.dna[i], cost = dna.length * P.copyCost;
    if (this.E[i] < cost + 0.1) return;
    const { rng } = this, f = this.body[i], B = this.bodyOf[i];
    const grow = f.rounds > 0 && this.left[i] > 0 && this.kids[i] < f.fork && (!B || B.cells.length < MAX_BODY);
    // Only the founder and the tips carry young; cells in between pass their food along.
    if (!grow && f.brood > 1 && this.up[i] >= 0 && this.kids[i] > 0) { this.renew(i); return; }
    const j = this.slot();
    if (j < 0) { this.full = true; return; }
    this.E[i] -= cost;
    // Growing a body copies DNA cleanly; mistakes enter when a new individual sets off.
    const step = (this.place[i] / 3 | 0) + 1;
    if (grow) {
      const side = budSite(f, this.kids[i])[1], bf = phenotype(dna, step, side);
      this.setBody(j, dna, bf); this.halve(i, j);
      this.single(j, bf);
      if (attach(this, i, j) !== false) {
        this.left[j] = this.left[i] - 1; this.place[j] = step * 3 + side + 1; this.gen[j] = this.gen[i];
        this.sp[j] = this.sp[i]; this.species.join(this.sp[j]);
        grown(this, i);
        return;
      }
      this.left[i] = 0; // hemmed in: this cell stops adding to the body
    } else this.halve(i, j);
    const copy = this.mutating ? replicate(dna, f.mutation, rng) : dna;
    const body = phenotype(copy);
    this.setBody(j, copy, body); this.single(j, body);
    const nursed = f.brood > 1 && body.brood > 1 && (!B || B.cells.length < MAX_BODY) && attach(this, i, j, f.brood) !== false;
    this.gen[j] = ++this.gen[i]; if (this.gen[i] > this.maxGen) this.maxGen = this.gen[i];
    this.resize(j);
    if (nursed) { this.sp[j] = copy === dna ? this.sp[i] : this.species.classify(this.sp[i], body, this.tick); this.species.join(this.sp[j]); return; }
    if (B || this.anchored[i]) { // a founder cell sets off from the body
      const a = B ? this.ang[i] + Math.PI : -Math.PI / 2 + (rng() - 0.5), q = this.r[i] * 1.5;
      this.x[j] = this.x[i] + Math.cos(a) * q; this.x[j] -= W * Math.floor(this.x[j] / W); this.y[j] = Math.max(2, Math.min(this.env.floorAt(this.x[j]) - 2, this.y[i] + Math.sin(a) * q));
      this.ang[j] = a;
      this.sp[j] = copy === dna ? this.sp[i] : this.species.classify(this.sp[i], body, this.tick); this.species.join(this.sp[j]);
      return;
    }
    const d = this.r[i] * Math.sqrt(this.elong[i]) * 0.72, ca = Math.cos(this.ang[i]) * d, sa = Math.sin(this.ang[i]) * d;
    this.ang[j] = this.ang[i] + (rng() - 0.5) * 0.3;
    let xi = this.x[i] + ca, xj = this.x[i] - ca;
    if (xi < 0) xi += W; else if (xi >= W) xi -= W;
    if (xj < 0) xj += W; else if (xj >= W) xj -= W;
    this.y[j] = Math.max(2, this.y[i] - sa); this.y[i] = Math.max(2, this.y[i] + sa); this.x[i] = xi; this.x[j] = xj;
    this.y[i] = Math.min(this.y[i], this.env.floorAt(xi) - 2); this.y[j] = Math.min(this.y[j], this.env.floorAt(xj) - 2);
    this.sp[j] = copy === dna ? this.sp[i] : this.species.classify(this.sp[i], body, this.tick);
    this.species.join(this.sp[j]);
  }

  /** A full-grown cell with nowhere to divide replaces its worn parts instead. */
  renew(i) {
    const cost = 0.02 * this.m[i];
    if (this.health[i] > 0.9 || this.E[i] < cost * 4) return;
    this.E[i] -= cost; this.health[i] = Math.min(1, this.health[i] + 0.004);
  }

  halve(i, j) {
    for (const k of ['m', 'b', 'n', 'E', 'gut', 'incP']) { this[k][i] *= 0.5; this[k][j] = this[k][i]; }
    // Growth dilutes damage, so dividing cells stay young and idle ones wear out.
    this.health[i] = this.health[j] = 1 - (1 - this.health[i]) * 0.5;
    this.incL[j] = this.incL[i] *= 0.5; this.incS[j] = this.incS[i] *= 0.5; this.incO[j] = this.incO[i] *= 0.5;
    this.state[j] = ALIVE; this.alive++; this.births++;
    this.id[j] = this.nextId++; this.born[j] = this.tick; this.tag[j] = this.tag[i];
    this.resize(i); this.resize(j);
  }

  die(i) {
    removeCell(this, i); this.anchored[i] = 0;
    this.state[i] = DEAD; this.alive--; this.deaths++; this.corpses++;
    this.m[i] += this.b[i] + this.n[i] + this.gut[i]; this.gut[i] = this.b[i] = this.n[i] = this.E[i] = 0;
    this.aR[i] = this.aG[i] = this.aB[i] = 0;
    this.species.leave(this.sp[i], this.tick);
  }

  /** Mud slumps over a stretch of sea floor and buries whatever lies there. The best fossils on Earth began this way. */
  mudslide() {
    const { rng, env, state } = this, half = 40 + rng() * 70, deep = 20 + rng() * 45;
    const near = (a, b) => Math.abs(a - b - W * Math.round((a - b) / W));
    let x = -1;
    for (let k = 0; k < 12 && x < 0; k++) { // mud does not settle on cliffs, and vents blow themselves clear
      const at = rng() * W;
      if (Math.abs(env.floorAt(at + half) - env.floorAt(at - half)) < half * 1.3 && env.vents.every((v) => near(v.x, at) > half + 110)) x = at;
    }
    if (x < 0) return;
    const under = (i) => near(this.x[i], x) < half && this.y[i] + this.r[i] > env.floorAt(this.x[i]) - deep;
    const lost = [];
    for (const B of this.bodies) { let n = 0; for (const i of B.cells) if (under(i)) n++; if (n >= B.cells.length * 0.6) lost.push([...B.cells]); } // a body mostly above the mud pulls free
    for (let i = 0; i < this.top; i++) if (state[i] !== EMPTY && !this.bodyOf[i] && under(i)) lost.push([i]);
    for (const cells of lost) {
      if (state[cells[0]] === ALIVE) this.record.press(this, cells, this.x[cells[0]]);
      for (const i of cells) {
        if (state[i] === ALIVE) { removeCell(this, i); this.alive--; this.deaths++; this.corpses++; this.species.leave(this.sp[i], this.tick); }
        // The remains rot in the mud and feed the sea floor; only the print stays in the rock.
        env.mat[Math.min(MX - 1, (this.x[i] / W * MX) | 0)] += this.m[i] + this.b[i] + this.n[i] + this.gut[i];
        this.m[i] = this.b[i] = this.n[i] = this.gut[i] = this.E[i] = 0; this.anchored[i] = 0; this.clear(i);
      }
    }
    this.record.slide = { x, half, deep, tick: this.tick };
  }

  clear(i) { this.state[i] = EMPTY; this.corpses--; this.dna[i] = this.body[i] = null; this.free.push(i); }

  /** Everything made of matter, for checking that none is created or lost. */
  totalMatter() {
    let s = this.env.rock + this.env.flour;
    for (let k = 0; k < MX; k++) s += this.env.mat[k];
    for (let c = 0; c < GX * GY; c++) s += this.env.mineral[c] + this.env.organic[c];
    for (let i = 0; i < this.top; i++) if (this.state[i]) s += this.m[i] + this.b[i] + this.n[i] + this.gut[i];
    return s;
  }

  // How a cell actually makes its living: 0 light, 1 sulfide, 2 dead matter, 3 living prey.
  livelihood(i) {
    const l = this.incL[i], s = this.incS[i], o = this.incO[i], p = this.incP[i];
    if (p > l && p > s && p > o) return 3;
    return l > s && l > o ? 0 : s >= o ? 1 : 2;
  }

  mark(key, title, detail) {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.milestones.push({ key, title, detail, tick: this.tick, gen: this.maxGen });
  }

  /** Look at the living world and note anything that has never been seen before. */
  observe() {
    let light = 0, dead = 0, swim = 0, steer = 0, floats = 0, stores = 0, big = 0, shelf = 0, long = 0, cold = 0, hunt = 0, graze = 0, splits = 0;
    const live = this.alive;
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE) continue;
      const f = this.body[i], k = this.livelihood(i), moving = f.speed > 0.12;
      if (k === 0 && this.incL[i] > 0.0005) light++; else if (k === 2) dead++; else if (k === 3) hunt++;
      if (k === 2 && this.touch[i]) graze++;
      if (k === 0 && this.split1[i] > 0.6) splits++;
      if (moving) swim++;
      if (moving && f.receptors.some((r) => Math.abs(r.gain) > 0.12)) steer++;
      if (f.density > 0.02) floats++;
      if (f.storage > 0.03) stores++;
      if (f.divide > 6) big++;
      if (f.elong > 2.1) long++;
      if (this.y[i] < 200) shelf++;
      if (this.env.temp[Math.min(GY - 1, (this.y[i] / CELL) | 0) * GX + ((this.x[i] / CELL) | 0)] < 0.2) cold++;
    }
    const n = 25;
    if (light >= n) this.mark('light', 'Photosynthesis', 'A lineage now lives mainly on sunlight');
    if (dead >= n) this.mark('dead', 'Scavengers', 'A lineage now lives mainly on dead matter');
    if (swim >= n) this.mark('swim', 'Swimming', 'Working flagella have spread');
    if (steer >= n) this.mark('steer', 'Steering', 'Swimmers can now sense and respond to their surroundings');
    if (floats >= n) this.mark('float', 'Buoyancy', 'Cells that float instead of sinking');
    if (stores >= n) this.mark('store', 'Energy storage', 'Cells that build up energy reserves');
    if (big >= n) this.mark('big', 'Giants', 'Cells that grow to more than twice the first cell\'s mass');
    if (long >= n) this.mark('long', 'Rod shapes', 'Stretched bodies with more surface');
    if (shelf >= n) this.mark('shelf', 'Sunlit water reached', 'Life has spread to the top of the ocean');
    if (cold >= n * 4) this.mark('cold', 'Open ocean', 'Life is spreading through cold water, away from the vents');
    const B = this.bodyCensus();
    if (hunt >= n) this.mark('hunt', 'Predators', 'A lineage now lives by swallowing other cells');
    if (B.joined >= n * 2) this.mark('body', 'Bodies', 'Daughter cells now stay joined and live as one');
    if (B.flat >= n) this.mark('flat', 'Life lying flat', 'Soft bodies now rest on the sea floor');
    if (B.sheet) this.mark('sheet', 'A wide, flat body', `${B.sheet} cells spread over the sea floor like a mat, the way Dickinsonia lived`);
    if (B.largest >= 40) this.mark('huge', 'A body of 40 cells', 'Bigger than anything a world without oxygen usually holds');
    if (B.largest >= 12) this.mark('large', 'A body of 12 cells', 'Grown from a single founder cell');
    if (B.mixed >= n) this.mark('mixed', 'Division of labour', 'Cells with the same DNA now do different jobs in one body');
    if (B.muscle >= n) this.mark('muscle', 'Muscle', 'Bodies that move by bending');
    if (B.nerve >= n) this.mark('nerve', 'Nervous systems', 'Signals now pass from cell to cell');
    if (B.forest >= n) this.mark('forest', 'Rooted life', 'Bodies that grip the rock and grow upward');
    if (graze >= n) this.mark('graze', 'Grazers', 'Cells now feed on the layer of dead matter coating the sea floor');
    if (splits >= n) this.mark('split', 'Splitting water', 'A new kind of photosynthesis works without iron, and gives off oxygen');
    const e = this.env;
    if (e.air > 0.01) this.mark('air', 'Oxygen reaches the air', 'The iron in the sea has mostly rusted out, and the haze begins to clear');
    if (e.air > 0.4) this.mark('rich', 'Oxygen-rich air', 'Enough to power hunters and big bodies, and to shield the surface from UV');
    if (e.cover > 0.35) this.mark('ice', 'Ice age', 'Sea ice covers more than a third of the surface');
    if (e.cover > 0.85) this.mark('snow', 'Snowball', 'Only a strip of open water is left');
    if (this.seen.has('snow') && e.cover < 0.1) this.mark('thaw', 'The great thaw', 'Volcanic carbon dioxide melts the ice, and ground-up rock feeds the sea');
    if (live === 0) this.mark('end', 'Extinction', 'Every cell has died');
    for (const s of this.species.settle(this.tick, (id) => this.speciesTraits(id))) this.log.push({ type: 'new', id: s.id });
  }

  /** Count what bodies are out there. */
  bodyCensus() {
    const o = { flat: 0, bodies: 0, joined: 0, largest: 0, muscle: 0, nerve: 0, mixed: 0, forest: 0, sheet: 0 };
    for (const B of this.bodies) {
      const N = B.cells.length, a = this.body[B.cells[0]];
      o.bodies++; o.joined += N; if (N > o.largest) o.largest = N;
      let mus = 0, ner = 0, mix = false, down = 0;
      for (const i of B.cells) down += this.touch[i];
      if (N > 4 && down >= N * 0.7) o.flat += N;
      if (N >= 12 && N > o.sheet && down >= N * 0.7) { const s = spread(this, B); if (s.wide > s.high * 4) o.sheet = N; }
      for (const i of B.cells) { const f = this.body[i]; if (Math.abs(f.muscleAmp) > 0.12) mus++; if (f.nerve > 0.01) ner++; if (f !== a && !mix) mix = this.species.distance(f.vec, a.vec) > 0.3; }
      if (N > 2 && mus > 1 && travel(B) > 0.05) o.muscle += N; if (N > 2 && ner > 1) o.nerve += N; if (mix) o.mixed += N; if (N > 2 && this.anchored[B.cells[0]]) o.forest += N;
    }
    return o;
  }

  speciesTraits(id) {
    const o = { n: 0, speed: 0, elong: 0, divide: 0, topt: 0, depth: 0, density: 0, wall: 0, rounds: 0, fork: 0, muscle: 0, grip: 0, live: 0, color: [0, 0, 0] }, l = [0, 0, 0, 0];
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE || this.sp[i] !== id) continue;
      const f = this.body[i];
      o.n++; o.speed += f.speed; o.elong += f.elong; o.divide += f.divide; o.topt += f.topt; o.depth += this.y[i]; o.density += f.density; o.wall += f.wallEff; o.rounds += f.rounds; o.fork += f.fork; o.muscle += Math.abs(f.muscleAmp); o.grip += f.grip ? 1 : 0;
      l[this.livelihood(i)]++;
      for (let k = 0; k < 3; k++) o.color[k] += f.color[k];
    }
    if (!o.n) return null;
    for (const k of ['speed', 'elong', 'divide', 'topt', 'depth', 'density', 'wall', 'rounds', 'fork', 'muscle', 'grip']) o[k] /= o.n;
    o.color = o.color.map((v) => v / o.n);
    o.live = l.indexOf(Math.max(...l));
    return o;
  }

  /** A snapshot of averages for the charts and for the experiments. */
  census() {
    const s = { tick: this.tick, gen: 0, pop: 0, light: 0, sulfide: 0, dead: 0, prey: 0, size: 0, speed: 0, elong: 0, genome: 0, mutation: 0, genes: 0, sense: 0, mass: 0, depth: 0 };
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE) continue;
      const f = this.body[i]; s.pop++;
      s[['light', 'sulfide', 'dead', 'prey'][this.livelihood(i)]]++;
      s.gen += this.gen[i]; s.size += f.divide; s.speed += f.speed; s.elong += f.elong; s.genome += f.size; s.mutation += f.mutation; s.genes += f.genes.length; s.mass += this.m[i]; s.depth += this.y[i];
      if (f.speed > 0.05 && f.receptors.length) s.sense++;
    }
    const n = s.pop || 1;
    for (const k of ['gen', 'size', 'speed', 'elong', 'genome', 'mutation', 'genes', 'sense', 'depth']) s[k] /= n;
    Object.assign(s, this.bodyCensus()); s.alone = s.pop - s.joined; s.eaten = this.eaten;
    s.share = s.pop ? (100 * s.joined) / s.pop : 0;
    s.species = 0;
    for (const id of this.species.live) if (this.species.list[id].established) s.species++;
    s.day = this.env.day; s.oxygen = 100 * this.env.air; s.ice = 100 * this.env.cover; s.celsius = 15 + 115 * this.env.warm; s.floorFood = this.env.mat.reduce((a, b) => a + b, 0);
    return s;
  }

  speciesTable(limit = 40) {
    const rows = [];
    const counts = new Map(), sizes = new Map();
    for (const B of this.bodies) { const k = this.sp[B.cells[0]], v = sizes.get(k) || [0, 0]; v[0]++; v[1] += B.cells.length; sizes.set(k, v); }
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE) continue;
      let c = counts.get(this.sp[i]);
      if (!this.bodyOf[i]) { const v = sizes.get(this.sp[i]) || [0, 0]; v[0]++; v[1]++; sizes.set(this.sp[i], v); }
      if (!c) counts.set(this.sp[i], (c = [0, 0, 0, 0]));
      c[this.livelihood(i)]++;
    }
    for (const id of this.species.live) {
      const s = this.species.list[id];
      if (!s.established) continue;
      const b = sizes.get(id) || [1, 1], c = counts.get(id) || [0, 0, 0, 0];
      rows.push({ id, name: s.name, color: s.color, pop: s.pop, body: b[1] / b[0], born: s.born, live: c.indexOf(Math.max(...c)) });
    }
    rows.sort((a, b) => b.pop - a.pop);
    return { rows: rows.slice(0, limit), total: rows.length, ever: this.species.list.filter((s) => s.established).length };
  }

  /** The selected cell's whole body: where each cell sits, what it is, and its nerve signal. */
  sketch(i) {
    const B = this.bodyOf[i];
    if (!B) return null;
    const at = new Map(B.cells.map((c, k) => [c, k]));
    return B.cells.map((c) => {
      const f = this.body[c], jobs = [];
      for (const [k, name, min] of [['photo', 'light', 0.02], ['mouth', 'hunting', 0.01], ['organic', 'feeding', 0.03], ['power', 'swimming', 0.015], ['muscle', 'muscle', 0.008], ['nerve', 'nerve', 0.01], ['storage', 'storage', 0.03]]) if (f[k] > min) jobs.push(name);
      return { id: this.id[c], x: this.lx[c], y: this.ly[c], r: this.r[c], up: this.up[c] < 0 ? -1 : at.get(this.up[c]), color: f.color, act: this.act[c], nerve: f.nerve > 0.01, jobs, me: c === i };
    });
  }

  find(id) { for (let i = 0; i < this.top; i++) if (this.state[i] === ALIVE && this.id[i] === id) return i; return -1; }

  describe(i) {
    const f = this.body[i], s = this.species.list[this.sp[i]], line = [];
    for (let p = s.established ? s : this.species.ancestorOf(s); p; p = this.species.ancestorOf(p)) line.push(p.name);
    const sum = this.incL[i] + this.incS[i] + this.incO[i] + this.incP[i] || 1;
    return {
      id: this.id[i], species: s.established ? s.name : null, speciesId: s.id, kin: s.established ? s.id : this.species.ancestorOf(s)?.id ?? 0, line, color: f.color,
      age: this.tick - this.born[i], gen: this.gen[i], mass: this.m[i], divide: f.divide, energy: this.E[i] / (this.storeCap[i] * this.m[i]), health: this.health[i],
      income: [this.incL[i] / sum, this.incS[i] / sum, this.incO[i] / sum, this.incP[i] / sum], depth: this.y[i], temp: this.env.temp[((this.y[i] / CELL) | 0) * GX + ((this.x[i] / CELL) | 0)],
      body: this.sketch(i), anchored: !!this.anchored[i], speed: this.bodyOf[i] ? travel(this.bodyOf[i]) : f.speed * (this.r[i] / 5), topt: f.topt, mutation: f.mutation * f.size, growth: f.growth,
      senses: f.receptors.filter((r) => Math.abs(r.gain) > 0.05).map((r) => ({ what: CHANNELS[r.channel], toward: r.gain > 0 })),
      genes: f.genes.map((g) => ({ start: g.start, end: g.end, name: g.kind < 0 ? 'Unknown protein' : KINDS[g.kind].name, does: g.kind < 0 ? 'no known job' : KINDS[g.kind].does, kind: g.kind, share: g.share, p: g.p })),
      dna: dnaString(this.dna[i]), drift: divergence(this.dna[i], this.ancestor),
    };
  }
}
