// The world's memory: how many of each species lived when, what the planet was doing,
// and the fossils in the rock. Life never reads any of this.
import { W, P } from './config.js';
import { makeRng } from './rng.js';

const MOST = 640, MOST_FOSSILS = 600; // samples kept (thinned by half when full) and fossils kept
const WINDOW = 10; // days over which a wave of extinctions is counted

export class Record {
  constructor(seed) {
    this.rng = makeRng(seed ^ 0x2f6e2b1); // its own dice, so remembering never changes what happens
    this.every = 300; this.n = 0;
    this.oxygen = []; this.ice = []; this.rust = []; this.burial = []; // planet, per sample
    this.series = new Map();   // species id -> { from: first sample, pops: [] }
    this.portraits = new Map(); // species id -> its biggest body seen so far
    this.fossils = []; this.found = 0; this.dyings = []; this.lastRust = 0; this.lastBuried = 0; this.slide = null;
  }

  /** Called every 60 ticks; writes a line in the diary when one is due. */
  observe(w) {
    if (w.tick < this.n * this.every) return;
    const { env, species } = w, k = this.n++;
    this.oxygen.push(env.air); this.ice.push(env.cover);
    this.rust.push(env.rust - this.lastRust); this.burial.push(env.buried - this.lastBuried); this.lastRust = env.rust; this.lastBuried = env.buried;
    const lives = new Map();
    for (let i = 0; i < w.top; i++) if (w.state[i] === 1) { let c = lives.get(w.sp[i]); if (!c) lives.set(w.sp[i], (c = [0, 0, 0, 0])); c[w.livelihood(i)]++; }
    for (const [id, c] of lives) {
      const s = species.list[id]; s.live = c.indexOf(Math.max(...c));
      let q = this.series.get(id); if (!q) this.series.set(id, (q = { from: k, pops: [] }));
      q.pops.push(s.pop);
    }
    for (const id of this.series.keys()) if (species.list[id].died >= 0 && !species.list[id].established) this.series.delete(id);
    this.portray(w, lives);
    if (this.n === MOST) this.thin();
    this.countLosses(w);
  }

  /** Halve the detail but keep the whole story. */
  thin() {
    const pair = (a, f) => Array.from({ length: Math.ceil(a.length / 2) }, (_, i) => f(a[2 * i], a[2 * i + 1] ?? a[2 * i]));
    const mean = (a, b) => (a + b) / 2, add = (a, b) => a + b;
    this.oxygen = pair(this.oxygen, mean); this.ice = pair(this.ice, mean); this.rust = pair(this.rust, add); this.burial = pair(this.burial, add);
    for (const q of this.series.values()) { if (q.from & 1) q.pops.unshift(0); q.from >>= 1; q.pops = pair(q.pops, Math.max); }
    this.n /= 2; this.every *= 2;
  }

  portray(w, lives) {
    const one = (i, x, y) => ({ x, y, r: w.r[i], c: w.body[i].color });
    for (const B of w.bodies) {
      const id = w.sp[B.cells[0]], old = this.portraits.get(id);
      if (!w.species.list[id].established || (old && old.length >= B.cells.length)) continue;
      const a = B.cells[0]; this.portraits.set(id, B.cells.map((i) => one(i, wrap(w.x[i] - w.x[a]), w.y[i] - w.y[a])));
    }
    if ([...lives.keys()].every((id) => this.portraits.has(id) || !w.species.list[id].established)) return;
    for (let i = 0; i < w.top; i++) if (w.state[i] === 1 && !this.portraits.has(w.sp[i]) && w.species.list[w.sp[i]].established) this.portraits.set(w.sp[i], [one(i, 0, 0)]);
  }

  /** Named species whose line has living members: they, or a descendant, are still here. */
  livingLines(book) {
    const on = new Set();
    for (const id of book.live) for (let p = book.list[id]; p && !on.has(p.id); p = book.list[p.parent]) on.add(p.id);
    return on;
  }

  /** A mass extinction: most of the species alive ten days ago are gone and left no descendants. */
  countLosses(w) {
    const now = w.tick, then = now - WINDOW * P.dayLength, last = this.dyings.at(-1);
    if (then < 0 || (last && then < last.tick)) return;
    let of = 0, lost = 0; const on = this.livingLines(w.species);
    for (const s of w.species.list) if (s.established && s.namedAt <= then && (s.died < 0 || s.died > then)) { of++; if (!on.has(s.id)) lost++; }
    if (of >= 8 && lost >= of * 0.55) {
      this.dyings.push({ tick: now, of, lost });
      w.mark('dying', 'Mass extinction', `${lost} of ${of} species vanished within ${WINDOW} days and left no descendants`);
    }
  }

  /** Something was buried whole. Whether it lasts depends on how tough it was and on the water. */
  press(w, cells, x) {
    const rot = Math.min(1, w.env.sample(w.env.oxygen, x, w.y[cells[0]]));
    let wall = 0; const lives = [0, 0, 0, 0]; for (const i of cells) { wall += w.body[i].wallEff / cells.length; lives[w.livelihood(i)]++; }
    if (this.rng() > 0.15 + 0.5 * wall + 0.06 * (cells.length - 1) + 0.2 * (1 - rot)) return;
    const a = cells[0];
    this.fossils.push({ id: ++this.found, sp: w.sp[a], tick: w.tick, x: w.x[a], live: lives.indexOf(Math.max(...lives)), cells: cells.map((i) => [wrap(w.x[i] - w.x[a]), w.y[i] - w.y[a], w.r[i]]) });
    if (this.fossils.length <= MOST_FOSSILS) return;
    // Full: lose one of the commonest kind, never the oldest or the largest of its kind.
    const kinds = new Map(); for (const f of this.fossils) { const k = kinds.get(f.sp); if (k) k.push(f); else kinds.set(f.sp, [f]); }
    const most = [...kinds.values()].reduce((p, q) => (q.length > p.length ? q : p)), big = most.reduce((p, q) => (q.cells.length > p.cells.length ? q : p));
    const spare = most.filter((f) => f !== most[0] && f !== big), gone = spare.length ? spare[this.rng.int(spare.length)] : this.fossils[0];
    this.fossils.splice(this.fossils.indexOf(gone), 1);
  }

  /** Everything the family tree needs. Unnamed in-between forms are skipped over, but their time is kept. */
  tree(w) {
    const book = w.species, on = this.livingLines(book), marks = new Map(), rows = [];
    for (const f of this.fossils) { const m = marks.get(f.sp); if (m) m.push(f); else marks.set(f.sp, [f]); }
    for (const s of book.list) {
      if (!s.established) continue;
      let split = s.born, p = book.list[s.parent];
      while (p && !p.established) { split = p.born; p = book.list[p.parent]; }
      const q = this.series.get(s.id) || { from: 0, pops: [] }, f = marks.get(s.id) || [], best = f.reduce((a, b) => (!a || b.cells.length > a.cells.length ? b : a), null);
      rows.push({ id: s.id, parent: p ? p.id : -1, split, born: s.born, died: s.died, name: s.name, color: s.color, pop: s.pop, peak: s.peak, live: s.live || 0, on: on.has(s.id), from: q.from, pops: q.pops, portrait: this.portraits.get(s.id) || null, fossils: f.length, fossil: best ? best.id : -1 });
    }
    return { rows, tick: w.tick, every: this.every, oxygen: this.oxygen, ice: this.ice, dyings: this.dyings };
  }

  /** What one fossil was, as far as the record shows. */
  describe(w, id) {
    const f = this.fossils.find((q) => q.id === id); if (!f) return null;
    const book = w.species, s = book.list[f.sp], named = s.established ? s : book.ancestorOf(s), on = this.livingLines(book), heirs = [];
    for (const i of book.live) { const h = book.list[i]; if (!h.established || h === s) continue; for (let p = book.list[h.parent]; p; p = book.list[p.parent]) if (p === s) { heirs.push(h.name); break; } }
    return { id, tick: f.tick, n: f.cells.length, cells: f.cells, x: f.x, live: f.live, name: named?.name || null, exact: s.established, speciesId: named ? named.id : -1, died: s.died, on: on.has(s.id), heirs, same: this.fossils.filter((q) => q.sp === f.sp).length };
  }
}

const wrap = (d) => d - W * Math.round(d / W);
