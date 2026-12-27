// The living world. Cells take in energy and matter, pay their running costs, move,
// divide with copying mistakes, and die. There is no fitness score and no goal:
// whoever leaves descendants leaves descendants.
import { W, H, CELL, GX, GY, MAX_CELLS, P } from './config.js';
import { makeRng } from './rng.js';
import { Environment, FIELD_STEP } from './environment.js';
import { develop, replicate, firstGenome, divergence, dnaString, KINDS, CHANNELS } from './genome.js';
import { SpeciesBook } from './species.js';

export const EMPTY = 0, ALIVE = 1, DEAD = 2;
const F32 = () => new Float32Array(MAX_CELLS), I32 = () => new Int32Array(MAX_CELLS);
const BUCKET = 32, BX = W / BUCKET, BY = H / BUCKET;
const SENSE_EVERY = 2, CROWD_EVERY = 2;
const FIELDS = ['x', 'y', 'ang', 'spin', 'm', 'b', 'n', 'E', 'health', 'r', 'growth', 'photo', 'aR', 'aG', 'aB', 'chemo', 'chemoK', 'organic', 'organicK', 'mineral', 'mineralK',
  'speed', 'thrustAng', 'power', 'tumble', 'drive', 'density', 'storeCap', 'elong', 'wall', 'screen', 'repair', 'topt', 'twidth', 'divide', 'incL', 'incS', 'incO', 'surf', 'now', 'was', 'idle'];

export class World {
  constructor(seed = 1, options = {}) {
    this.seed = seed;
    this.rng = makeRng(seed);
    this.env = new Environment(this.rng);
    this.species = new SpeciesBook(makeRng(seed ^ 0x5bd1e995));
    this.tick = 0;
    this.nextId = 1;
    this.births = 0; this.deaths = 0;
    this.maxGen = 0;
    this.state = new Uint8Array(MAX_CELLS);
    for (const f of FIELDS) this[f] = F32();
    this.id = I32(); this.born = I32(); this.gen = I32(); this.sp = I32(); this.tag = I32(); this.recN = new Uint8Array(MAX_CELLS);
    this.recCh = new Uint8Array(MAX_CELLS * 4); this.recGain = new Float32Array(MAX_CELLS * 4);
    this.recTau = new Float32Array(MAX_CELLS * 4); this.recMem = new Float32Array(MAX_CELLS * 4);
    this.dna = new Array(MAX_CELLS).fill(null);
    this.body = new Array(MAX_CELLS).fill(null);
    this.free = []; this.top = 0; this.alive = 0; this.corpses = 0;
    this.head = new Int32Array(BX * BY); this.link = I32();
    this.milestones = [];
    this.seen = new Set();
    this.log = [];         // species events since last read
    this.mutating = options.mutating !== false;
    this.ancestor = options.genome || firstGenome(this.rng);
    if (options.populate !== false) this.begin(options.count || 60);
  }

  /** Life starts as identical copies of one clumsy cell around the vents. */
  begin(count) {
    const body = develop(this.ancestor);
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
    this.incL[i] = this.incS[i] = this.incO[i] = 0;
    this.gen[i] = gen; this.id[i] = this.nextId++; this.born[i] = this.tick; this.state[i] = ALIVE; this.alive++;
    this.sp[i] = this.species.classify(parentSpecies, body, this.tick); this.species.join(this.sp[i]);
    this.resize(i);
    const F = this.env.mineral, each = mass / this.env.water;
    for (let c = 0; c < F.length; c++) if (!this.env.solid[c]) F[c] -= each;
    return i;
  }

  setBody(i, dna, f) {
    this.dna[i] = dna; this.body[i] = f;
    this.growth[i] = f.growth; this.photo[i] = f.photo; this.aR[i] = f.absorb[0]; this.aG[i] = f.absorb[1]; this.aB[i] = f.absorb[2];
    this.chemo[i] = f.chemo; this.chemoK[i] = f.chemoK; this.organic[i] = f.organic; this.organicK[i] = f.organicK;
    this.mineral[i] = f.mineral; this.mineralK[i] = f.mineralK;
    this.speed[i] = f.speed; this.thrustAng[i] = Math.atan2(f.thrustY, f.thrustX); this.power[i] = f.power; this.tumble[i] = f.tumble;
    this.density[i] = f.density; this.storeCap[i] = P.energyCap + P.storageCap * f.storage; this.elong[i] = f.elong;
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
    if (t % 60 === 0) this.observe();
    this.tick++;
  }

  castShade() {
    const [sr, sg, sb] = this.env.shade;
    sr.fill(0); sg.fill(0); sb.fill(0);
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] === EMPTY) continue;
      const c = ((this.y[i] / CELL) | 0) * GX + ((this.x[i] / CELL) | 0), m = this.m[i], o = 0.012 * m;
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
    const { x, y, r } = this;
    let dx = x[j] - x[i]; const dy = y[j] - y[i], R = (r[i] + r[j]) * 0.95;
    if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R || d2 < 1e-9) return;
    const d = Math.sqrt(d2), k = ((R - d) / d) * 0.3, wi = this.m[j] / (this.m[i] + this.m[j]);
    x[i] -= dx * k * wi; y[i] -= dy * k * wi;
    x[j] += dx * k * (1 - wi); y[j] += dy * k * (1 - wi);
  }

  live() {
    const { rng, env, tick } = this;
    const { x, y, ang, m, b, n, E, health, r, state } = this;
    const { mineral, organic, sulfide, temp, light, fx, fy, solid } = env;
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
        m[i] -= leak; organic[c] += leak;
        y[i] += 0.16 + fy[c]; x[i] += fx[c];
        const fl = env.floorAt(x[i]) - r[i] * 0.5;
        if (y[i] > fl) y[i] = fl;
        if (m[i] < 0.02) { organic[c] += m[i]; m[i] = 0; this.clear(i); }
        continue;
      }

      const mass = m[i], S = this.surf[i];
      const work = Math.max(0, mass - P.overheadMass);
      const fall = P.sinkSpeed * (r[i] / 5) * (1 + this.wall[i] * 0.8 - this.density[i] * 60);
      const swim = this.speed[i] * (r[i] / 5) * (1 + 0.18 * (this.elong[i] - 1));
      const skin = S * (1 + Math.min(1, P.stir * (swim + Math.abs(fall)) * (r[i] / 5)));
      const T = temp[c], dT = (T - this.topt[i]) / this.twidth[i], rate = Math.exp(-dT * dT);
      const cap = this.storeCap[i] * mass;
      let e = E[i];

      // --- earn energy ---
      let gain = 0, auto = 0, earned = 0;
      if (this.photo[i] > 0) {
        gain = P.photoRate * rate * (this.aR[i] * LR[c] + this.aG[i] * LG[c] + this.aB[i] * LB[c]) * day * Math.min(work, S * 1.6);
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
      this.incO[i] += (ate * P.respireGain - this.incO[i]) * 0.004;
      this.now[i] += ((earned + ate * P.respireGain) / mass - this.now[i]) * 0.2;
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
      }
      if (e < cap * 0.45 && b[i] > 0) {
        const burn = Math.min(b[i], P.respireRate * mass);
        b[i] -= burn; e += burn * P.respireGain; mineral[c] += burn;
      }
      const drive = this.power[i] * mass;
      e -= P.maintenance * this.idle[i] * (1 + 0.05 * (this.elong[i] - 1)) + P.swimCost * drive;
      if (e > cap * 0.12 && b[i] > 0) {
        const g = Math.min(b[i], P.growRate * rate * this.growth[i] * work * 2, (e - cap * 0.12) / P.buildCost);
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
      hurt += P.uvDamage * day * uvRow[gy] * (1 - 0.92 * this.screen[i]) * (5 / r[i]) * (1 - 0.35 * this.repair[i]);
      if (dT > 1) hurt += P.heatDamage * (dT - 1);
      if (sulfide[c] > 0.4) hurt += (P.sulfideDamage * Math.min(3, sulfide[c])) / (1 + 14 * this.chemo[i]);
      health[i] -= hurt * armour;
      if (health[i] <= 0 || m[i] < this.divide[i] * 0.22 || m[i] < P.overheadMass || rng() < P.accident) { this.die(i); continue; }

      // --- sense: like E. coli, compare now with a moment ago and turn less when life improves ---
      const sp = this.speed[i];
      if (sp > 0.002 && sensing) {
        const was0 = this.was[i], change = (this.now[i] - was0) / (was0 + 0.002);
        this.was[i] = was0 + (this.now[i] - was0) * 0.05;
        let sig = 0;
        for (let k = i * 4, z = k + this.recN[i]; k < z; k++) {
          const now = this.feel(this.recCh[k], x[i], y[i]), was = this.recMem[k];
          if (was !== was) { this.recMem[k] = now; continue; }
          sig += this.recGain[k] * (now - was);
          this.recMem[k] = was + (now - was) * this.recTau[k];
        }
        this.drive[i] = sig * 45 + change * P.energyTaxis;
      }

      // --- move ---
      const R = r[i], el = this.elong[i];
      let vx = fx[c], vy = fy[c];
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
      if (y[i] > fl) y[i] = fl;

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
      default: return y * 0.004;
    }
  }

  split(i) {
    const dna = this.dna[i], cost = dna.length * P.copyCost;
    if (this.E[i] < cost + 0.1) return;
    const j = this.slot();
    if (j < 0) { this.full = true; return; }
    const { rng } = this, f = this.body[i];
    this.E[i] -= cost;
    const copy = this.mutating ? replicate(dna, f.mutation, rng) : dna;
    const body = copy === dna ? f : develop(copy);
    this.setBody(j, copy, body);
    for (const k of ['m', 'b', 'n', 'E']) { this[k][i] *= 0.5; this[k][j] = this[k][i]; }
    // Growth dilutes damage, so dividing cells stay young and idle ones wear out.
    this.health[i] = this.health[j] = 1 - (1 - this.health[i]) * 0.5;
    this.incL[j] = this.incL[i] *= 0.5; this.incS[j] = this.incS[i] *= 0.5; this.incO[j] = this.incO[i] *= 0.5;
    this.state[j] = ALIVE; this.alive++; this.births++;
    this.id[j] = this.nextId++; this.born[j] = this.tick;
    this.tag[j] = this.tag[i];
    this.gen[j] = ++this.gen[i]; if (this.gen[i] > this.maxGen) this.maxGen = this.gen[i];
    this.resize(i); this.resize(j);
    const d = this.r[i] * Math.sqrt(this.elong[i]) * 0.72, ca = Math.cos(this.ang[i]) * d, sa = Math.sin(this.ang[i]) * d;
    this.ang[j] = this.ang[i] + (rng() - 0.5) * 0.3;
    let xi = this.x[i] + ca, xj = this.x[i] - ca;
    if (xi < 0) xi += W; else if (xi >= W) xi -= W;
    if (xj < 0) xj += W; else if (xj >= W) xj -= W;
    this.y[j] = Math.max(2, this.y[i] - sa); this.y[i] = Math.max(2, this.y[i] + sa); this.x[i] = xi; this.x[j] = xj;
    this.y[i] = Math.min(this.y[i], this.env.floorAt(xi) - 2); this.y[j] = Math.min(this.y[j], this.env.floorAt(xj) - 2);
    this.sp[j] = body === f ? this.sp[i] : this.species.classify(this.sp[i], body, this.tick);
    this.species.join(this.sp[j]);
  }

  die(i) {
    this.state[i] = DEAD; this.alive--; this.deaths++; this.corpses++;
    this.m[i] += this.b[i] + this.n[i]; this.b[i] = this.n[i] = this.E[i] = 0;
    this.aR[i] = this.aG[i] = this.aB[i] = 0;
    this.species.leave(this.sp[i], this.tick);
  }

  clear(i) { this.state[i] = EMPTY; this.corpses--; this.dna[i] = this.body[i] = null; this.free.push(i); }

  /** Everything made of matter, for checking that none is created or lost. */
  totalMatter() {
    let s = 0;
    for (let c = 0; c < GX * GY; c++) s += this.env.mineral[c] + this.env.organic[c];
    for (let i = 0; i < this.top; i++) if (this.state[i]) s += this.m[i] + this.b[i] + this.n[i];
    return s;
  }

  // How a cell actually makes its living: 0 light, 1 sulfide, 2 dead matter.
  livelihood(i) {
    const l = this.incL[i], s = this.incS[i], o = this.incO[i];
    return l > s && l > o ? 0 : s >= o ? 1 : 2;
  }

  mark(key, title, detail) {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.milestones.push({ key, title, detail, tick: this.tick, gen: this.maxGen });
  }

  /** Look at the living world and note anything that has never been seen before. */
  observe() {
    let light = 0, dead = 0, swim = 0, steer = 0, floats = 0, stores = 0, big = 0, shelf = 0, long = 0, cold = 0;
    const live = this.alive;
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE) continue;
      const f = this.body[i], k = this.livelihood(i), moving = f.speed > 0.12;
      if (k === 0 && this.incL[i] > 0.0005) light++; else if (k === 2) dead++;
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
    if (live > 400) this.boomed = true;
    if (live === 0) this.mark('end', 'Extinction', 'Every cell has died');
    for (const s of this.species.settle(this.tick, (id) => this.speciesTraits(id))) this.log.push({ type: 'new', id: s.id });
  }

  speciesTraits(id) {
    const o = { n: 0, speed: 0, elong: 0, divide: 0, topt: 0, depth: 0, density: 0, wall: 0, live: 0, color: [0, 0, 0] }, l = [0, 0, 0];
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE || this.sp[i] !== id) continue;
      const f = this.body[i];
      o.n++; o.speed += f.speed; o.elong += f.elong; o.divide += f.divide; o.topt += f.topt; o.depth += this.y[i]; o.density += f.density; o.wall += f.wallEff;
      l[this.livelihood(i)]++;
      for (let k = 0; k < 3; k++) o.color[k] += f.color[k];
    }
    if (!o.n) return null;
    for (const k of ['speed', 'elong', 'divide', 'topt', 'depth', 'density', 'wall']) o[k] /= o.n;
    o.color = o.color.map((v) => v / o.n);
    o.live = l.indexOf(Math.max(...l));
    return o;
  }

  /** A snapshot of averages for the charts and for the experiments. */
  census() {
    const s = { tick: this.tick, gen: 0, pop: 0, light: 0, sulfide: 0, dead: 0, size: 0, speed: 0, elong: 0, genome: 0, mutation: 0, genes: 0, sense: 0, mass: 0, depth: 0 };
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE) continue;
      const f = this.body[i]; s.pop++;
      s[['light', 'sulfide', 'dead'][this.livelihood(i)]]++;
      s.gen += this.gen[i]; s.size += f.divide; s.speed += f.speed; s.elong += f.elong; s.genome += f.size; s.mutation += f.mutation; s.genes += f.genes.length; s.mass += this.m[i]; s.depth += this.y[i];
      if (f.speed > 0.05 && f.receptors.length) s.sense++;
    }
    const n = s.pop || 1;
    for (const k of ['gen', 'size', 'speed', 'elong', 'genome', 'mutation', 'genes', 'sense', 'depth']) s[k] /= n;
    s.species = 0;
    for (const id of this.species.live) if (this.species.list[id].established) s.species++;
    s.day = this.env.day;
    return s;
  }

  speciesTable(limit = 40) {
    const rows = [];
    const counts = new Map();
    for (let i = 0; i < this.top; i++) {
      if (this.state[i] !== ALIVE) continue;
      let c = counts.get(this.sp[i]);
      if (!c) counts.set(this.sp[i], (c = [0, 0, 0]));
      c[this.livelihood(i)]++;
    }
    for (const id of this.species.live) {
      const s = this.species.list[id];
      if (!s.established) continue;
      const c = counts.get(id) || [0, 0, 0];
      rows.push({ id, name: s.name, color: s.color, pop: s.pop, born: s.born, live: c.indexOf(Math.max(...c)) });
    }
    rows.sort((a, b) => b.pop - a.pop);
    return { rows: rows.slice(0, limit), total: rows.length, ever: this.species.list.filter((s) => s.established).length };
  }

  find(id) { for (let i = 0; i < this.top; i++) if (this.state[i] === ALIVE && this.id[i] === id) return i; return -1; }

  describe(i) {
    const f = this.body[i], s = this.species.list[this.sp[i]], line = [];
    for (let p = s.established ? s : this.species.ancestorOf(s); p; p = this.species.ancestorOf(p)) line.push(p.name);
    const sum = this.incL[i] + this.incS[i] + this.incO[i] || 1;
    return {
      id: this.id[i], species: s.established ? s.name : null, speciesId: s.id, line, color: f.color,
      age: this.tick - this.born[i], gen: this.gen[i], mass: this.m[i], divide: f.divide, energy: this.E[i] / (this.storeCap[i] * this.m[i]), health: this.health[i],
      income: [this.incL[i] / sum, this.incS[i] / sum, this.incO[i] / sum], depth: this.y[i], temp: this.env.temp[((this.y[i] / CELL) | 0) * GX + ((this.x[i] / CELL) | 0)],
      speed: f.speed * (this.r[i] / 5), topt: f.topt, mutation: f.mutation * f.size, growth: f.growth,
      senses: f.receptors.filter((r) => Math.abs(r.gain) > 0.05).map((r) => ({ what: CHANNELS[r.channel], toward: r.gain > 0 })),
      genes: f.genes.map((g) => ({ start: g.start, end: g.end, name: g.kind < 0 ? 'Unknown protein' : KINDS[g.kind].name, does: g.kind < 0 ? 'no known job' : KINDS[g.kind].does, kind: g.kind, share: g.share, p: g.p })),
      dna: dnaString(this.dna[i]), drift: divergence(this.dna[i], this.ancestor),
    };
  }
}
