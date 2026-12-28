// The documentary: decides what is worth watching, how long to stay, and what to say about it.
// It only reads the world. Filming never changes what happens, and every caption is checked against the simulation.
import { W, P } from './sim/config.js';
import { spread, travel } from './sim/bodies.js';

const ALIVE = 1, SKIP = 40;                 // time runs this many times faster between scenes
const SKIP_DAYS = 6, SKIP_SECONDS = 8;      // the longest it skips without stopping to look
const FOOD = ['sunlight', 'sulfide', 'dead matter', 'other living things'];
// Scenes to wait before showing the same kind of thing again.
const REST = { hunt: 8, birth: 7, young: 7, last: 6, species: 5, biggest: 9, fast: 10, sheet: 8, forest: 12, vent: 14, common: 12, sun: 14, nerves: 10, fossil: 7, slide: 12, ice: 9 };
const GENERAL = new Set(['opening', 'first', 'common']); // scenes any similar cell can carry on
const ARRIVE = 4;                           // seconds before a caption may change, so nobody misses the first one
const WIDE = new Set(['air', 'rich', 'dying', 'cold']), TOP = new Set(['ice', 'snow', 'thaw']);

export const day = (t) => Math.floor(t / P.dayLength) + 1;
const num = (v) => Math.round(v).toLocaleString('en-US');
const some = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
const a = (name) => `${/^[AEIO]/.test(name) ? 'an' : 'a'} ${name}`;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const wrap = (d) => d - W * Math.round(d / W);

export class Director {
  constructor(w) {
    this.w = w; this.clock = 0; this.count = 0; this.scene = null; this.shown = new Map(); this.stars = []; this.fossils = new Set(); this.said = '';
    this.marks = w.tick < 600 ? 0 : w.milestones.length; this.news = []; this.lastTick = w.tick; this.meals = []; this.looked = -1; this.run = 0; this.over = false;
    w.onEat = (i, j) => { if (this.meals.length < 200) this.meals.push({ by: w.id[i], group: w.bodyOf[i], at: i, prey: w.id[j], sp: w.sp[j] }); };
  }

  stop() { this.w.onEat = null; }

  /** How fast time should run right now. */
  get speed() { return this.scene?.skip ? SKIP : 1; }

  /** Call often with the real time passed, in seconds. Returns a message when the picture or the words should change. */
  update(dt) {
    this.clock += dt;
    this.gather();
    const s = this.scene;
    if (!s) this.play(this.w.tick < 2000 ? this.opening() : this.choose(0) || this.skip());
    else if (this.w.alive === 0) { if (s.kind !== 'end') this.play(this.ending()); else if (this.clock > s.until) this.over = true; }
    else if (s.skip) this.skipping(s);
    else { this.watch(s); if (this.clock > s.until) this.next(); }
    this.meals.length = 0;
    return this.tell();
  }

  /** Leave this scene: straight to something hot, or else ahead in time. */
  next() {
    const hot = this.run < 2 ? this.choose(68) : null;
    this.play(hot || this.skip());
  }

  play(s) {
    s.n = ++this.count; s.from = this.clock; s.until = this.clock + (s.time || 9);
    if (s.skip) { this.run = 0; this.looked = this.clock; } else {
      this.run++; this.shown.set(s.kind, this.count);
      if (s.i >= 0) { this.stars.push(this.w.sp[s.i]); if (this.stars.length > 4) this.stars.shift(); }
      if (s.kind === 'fossil') this.fossils.add(s.fossil);
      if (s.news) this.news = this.news.filter((q) => q !== s.news);
    }
    this.scene = s;
  }

  skip() { return { kind: 'skip', skip: true, start: this.w.tick, view: 'wide', title: '', text: 'Skipping ahead' }; }

  skipping(s) {
    const gone = this.clock - s.from, days = (this.w.tick - s.start) / P.dayLength, late = gone > SKIP_SECONDS || days > SKIP_DAYS;
    if (gone < 2.2 || (!late && this.clock - this.looked < 0.35)) return;
    this.looked = this.clock;
    const found = this.choose(late ? 0 : gone > 4.5 ? 58 : 70);
    if (found) this.play(found); else if (late) { s.from = this.clock - 2.2; s.start = this.w.tick; }
  }

  /** What the page needs to know, but only when it has changed. */
  tell() {
    const s = this.scene; if (!s) return null;
    const m = { n: s.n, kind: s.kind, skip: !!s.skip, view: s.view, id: s.i >= 0 ? s.id : -1, fossil: s.fossil ?? -1, x: s.x, y: s.y, span: s.span, title: s.title, latin: s.latin || '', name: s.name || '', text: s.text }, key = JSON.stringify(m);
    if (key === this.said) return null;
    this.said = key; return m;
  }

  // ---- what is going on -----------------------------------------------------

  /** Collect things that have just happened. Old news is dropped. */
  gather() {
    const { w } = this;
    if (w.tick === this.lastTick) return;
    for (; this.marks < w.milestones.length; this.marks++) { const m = w.milestones[this.marks]; if (m.key !== 'end' && m.key !== 'origin') this.news.push({ mark: m, tick: m.tick }); }
    for (const id of w.species.live) { const s = w.species.list[id]; if (s.established && s.namedAt >= this.lastTick && s.parent >= 0) this.news.push({ species: s, tick: s.namedAt }); }
    this.lastTick = w.tick;
    this.news = this.news.filter((q) => w.tick - q.tick < P.dayLength * (q.mark ? 7 : 3));
  }

  /** The best thing to film now, or null if nothing scores this high. */
  choose(least) {
    const list = [...this.breaking(), ...this.action(), ...this.sights()];
    let best = null;
    for (const c of list) {
      const last = this.shown.get(c.kind);
      if (!c.news?.mark && last && this.count + 1 - last < (REST[c.kind] || 1)) continue;
      if (c.i >= 0 && this.stars.includes(this.w.sp[c.i])) c.score -= 12;
      if (c.score >= least && (!best || c.score > best.score)) best = c;
    }
    return best;
  }

  name(sp) { const s = this.w.species.list[sp]; return s?.established ? s.name : ''; }
  /** The label under the title: its species, or the nearest named relative. */
  label(sp) { const { species } = this.w, s = species.list[sp], a = s.established ? null : species.ancestorOf(s); return s.established ? { name: s.name, latin: s.name } : a ? { name: '', latin: a.name } : {}; }
  size(i) { return this.w.bodyOf[i]?.cells.length || 1; }
  star(kind, i, score, more) { return { kind, view: 'star', i, id: this.w.id[i], group: this.w.bodyOf[i], score, ...this.label(this.w.sp[i]), ...more }; }

  *living() { const { w } = this; for (let i = 0; i < w.top; i++) if (w.state[i] === ALIVE) yield i; }
  /** The living cell that scores highest, or -1. With `last`, one likely to live through the scene. */
  most(f, last = false) {
    const { w } = this; let best = -1, top = 0;
    for (const i of this.living()) { let v = f(i); if (last && v > 0) v *= (0.2 + Math.max(0, w.health[i])) * (0.2 + Math.min(1, (3 * w.E[i]) / (w.storeCap[i] * w.m[i] + 1e-9))); if (v > top) { top = v; best = i; } }
    return best;
  }

  opening() {
    const v = this.w.env.vents[0], i = this.most((k) => 1 / (40 + Math.hypot(wrap(this.w.x[k] - v.x), this.w.y[k] - v.y)), true);
    return i < 0 ? this.skip() : { ...this.star('opening', i, 100), latin: '', time: 11, title: 'It starts here', text: 'One kind of cell, living on sulfide from a hot vent. Everything in this ocean will descend from it.' };
  }

  ending() { return { kind: 'end', view: 'wide', i: -1, time: 11, title: 'Life has died out', text: `The last cell died on day ${day(this.w.tick)}. A new world will begin in a moment.` }; }

  /** Firsts and new species. */
  breaking() {
    const { w } = this, out = [];
    for (const q of this.news) {
      if (q.mark) {
        const m = q.mark, base = { news: q, title: m.title, text: `${m.detail}.`, time: 10 };
        if (WIDE.has(m.key)) out.push({ kind: 'first', view: 'wide', i: -1, score: 92, ...base });
        else if (TOP.has(m.key)) out.push({ kind: 'first', view: 'place', i: -1, score: 92, ...this.surface(), ...base });
        else { const i = this.most(this.shows(m.key), true); if (i >= 0) out.push(this.star('first', i, 88, base)); }
      } else {
        const s = q.species; if (s.pop < 5) continue;
        const i = this.most((k) => (w.sp[k] === s.id ? this.size(k) + (w.y[k] > 30 ? 0.5 : 0) : 0), true), a = w.species.ancestorOf(s); if (i < 0) continue;
        const live = this.lives(s.id), n = this.size(i), turned = a && a.live !== undefined && a.live !== live && (s.peak >= 20);
        const from = a ? (turned ? `Its ancestor ${a.name} lived on ${FOOD[a.live]}. This one lives on ${FOOD[live]}.` : `It split from ${a.name} on day ${day(s.born)}, and lives on ${FOOD[live]}.`) : `It lives on ${FOOD[live]}.`;
        out.push(this.star('species', i, turned ? 74 : 50, { news: q, title: 'A new species', text: n > 1 ? `${from} The one here has ${num(n)} cells.` : from }));
      }
    }
    return out;
  }

  /** What most members of a species live on. */
  lives(sp) { const { w } = this, c = [0, 0, 0, 0]; for (const i of this.living()) if (w.sp[i] === sp) c[w.livelihood(i)]++; return c.indexOf(Math.max(...c)); }

  /** For each first, how to spot the cells that show it best. */
  shows(key) {
    const { w } = this, B = (i) => w.bodyOf[i], f = (i) => w.body[i], deep = (i) => (w.y[i] > 25 ? 1 : 0.5);
    const flat = (i) => { const b = B(i); if (!b) return 0; let d = 0; for (const c of b.cells) d += w.touch[c]; return d >= b.cells.length * 0.7 ? b.cells.length : 0; };
    return {
      light: (i) => (w.livelihood(i) === 0 ? w.incL[i] * deep(i) : 0), dead: (i) => (w.livelihood(i) === 2 ? w.incO[i] * deep(i) : 0), hunt: (i) => (w.livelihood(i) === 3 ? this.size(i) : 0),
      swim: (i) => (f(i).speed > 0.12 ? f(i).speed * deep(i) : 0), steer: (i) => (f(i).speed > 0.12 && f(i).receptors.some((r) => Math.abs(r.gain) > 0.12) ? f(i).speed * deep(i) : 0),
      float: (i) => (f(i).density > 0.02 ? f(i).density * deep(i) : 0), store: (i) => (f(i).storage > 0.03 ? f(i).storage : 0), big: (i) => (f(i).divide > 6 ? w.m[i] : 0), long: (i) => (f(i).elong > 2.1 ? f(i).elong : 0),
      shelf: (i) => (w.y[i] < 200 ? w.y[i] : 0), body: (i) => (B(i) ? this.size(i) : 0), large: (i) => this.size(i), huge: (i) => this.size(i), flat, sheet: flat,
      mixed: (i) => (B(i) && B(i).cells.some((c) => w.body[c] !== f(B(i).cells[0])) ? this.size(i) : 0), muscle: (i) => (B(i) && Math.abs(f(i).muscleAmp) > 0.12 ? travel(B(i)) + 0.01 : 0), nerve: (i) => (B(i) && f(i).nerve > 0.01 ? this.size(i) : 0),
      forest: (i) => (B(i) && w.anchored[B(i).cells[0]] ? this.size(i) : 0), graze: (i) => (w.touch[i] && w.livelihood(i) === 2 ? w.incO[i] : 0), split: (i) => (w.split1[i] > 0.6 && w.livelihood(i) === 0 ? w.incL[i] * deep(i) : 0),
    }[key] || ((i) => 1 + w.m[i]);
  }

  /** Things about to happen: a chase, a birth, the end of a line. */
  action() {
    const { w } = this, out = [];
    const chase = this.chase();
    if (chase) {
      const prey = this.prey(chase.i, w.sp[chase.j]);
      out.push(this.star('hunt', chase.i, 76 - chase.gap * 0.3, { prey: w.id[chase.j], preyAt: chase.j, time: 13, title: 'A hunter closes in', text: `It feeds on living cells, and ${prey || 'smaller prey'} is close by.` }));
    }
    for (const id of w.species.live) {
      const s = w.species.list[id]; if (!s.established || s.pop > 3 || s.peak < 40) continue;
      const i = this.most((k) => (w.sp[k] === id ? 1 + w.m[k] : 0)); if (i < 0) continue;
      out.push(this.star('last', i, 66 + Math.min(8, s.peak / 50), { species: s, time: 11, title: s.pop === 1 ? 'The last one' : `The last ${s.pop}`, text: `At its peak there were ${num(s.peak)} cells like this. The species is ${some(Math.max(1, day(w.tick) - day(s.born)), 'day')} old.` }));
    }
    let ripe = -1, top = 0.965, nurse = -1, bud = 0;
    for (const i of this.living()) {
      const q = w.m[i] / w.divide[i];
      if (!w.bodyOf[i] && q > top && q < 1 && w.E[i] > w.dna[i].length * P.copyCost + 0.15 && w.b[i] > 0.05) { top = q; ripe = i; }
      if (w.young[i] > 2 && w.budCells[i] > 1) { const g = w.budCells[i] / w.young[i]; if (g < 1 && g > bud) { bud = g; nurse = i; } }
    }
    if (ripe >= 0) out.push(this.star('birth', ripe, 46, { mass: w.m[ripe], time: 13, title: 'About to divide', text: 'This cell has nearly doubled its weight. Next it copies its DNA and splits in two.' }));
    if (nurse >= 0) {
      let root = w.up[nurse]; while (w.up[root] >= 0) root = w.up[root];
      out.push(this.star('young', root, 40 + 18 * bud, { bud: nurse, budId: w.id[nurse], time: 13, title: 'Carrying young', text: `A bud of ${some(w.budCells[nurse], 'cell')} is growing on its side. It lets go at ${num(w.young[nurse])}.` }));
    }
    return out;
  }

  /** How to speak of what hunter i eats. */
  prey(i, sp) { const what = this.name(sp); return sp === this.w.sp[i] ? 'one of its own species' : what && a(what); }

  /** The hungry hunter with the nearest thing it could swallow. */
  chase() {
    const { w } = this, hunters = [];
    for (const i of this.living()) if (w.mouth[i] > 0.004 && w.gut[i] < w.m[i] * 0.3 && w.livelihood(i) === 3) hunters.push(i);
    const every = Math.ceil(hunters.length / 60); let best = null;
    for (let h = 0; h < hunters.length; h += every) {
      const i = hunters[h], A = w.bodyOf[i], reach = w.m[i] * (A ? Math.sqrt(A.cells.length) : 1) * P.biteSize;
      for (const j of this.living()) {
        const B = w.bodyOf[j]; if (i === j || (A && A === B) || w.dna[i] === w.dna[j] || (B ? B.mass || Infinity : w.m[j]) > reach) continue;
        const dx = wrap(w.x[j] - w.x[i]), dy = w.y[j] - w.y[i]; if (Math.abs(dx) > 60 || Math.abs(dy) > 60) continue;
        const gap = Math.hypot(dx, dy) - w.r[i] - w.r[j]; if (gap > 5 && gap < 40 && (!best || gap < best.gap)) best = { i, j, gap };
      }
    }
    return best;
  }

  /** Portraits and places, for when nothing much is happening. */
  sights() {
    const { w } = this, out = [], { env, record } = w, bodies = [...w.bodies], n = (B) => B.cells.length;
    const eats = (i) => `It lives on ${FOOD[w.livelihood(i)]}.`, top = (list, f) => list.reduce((a, b) => (!a || f(b) > f(a) ? b : a), null);
    const big = top(bodies, n);
    if (big && n(big) >= 8) out.push(this.star('biggest', big.cells[0], 42 + Math.min(20, n(big) / 3), { title: 'The largest body alive', text: `${num(n(big))} cells joined as one. ${eats(big.cells[0])}` }));
    const flat = top(bodies.filter((B) => n(B) >= 8 && B.cells.filter((i) => w.touch[i]).length >= n(B) * 0.7), n);
    if (flat) { const s = spread(w, flat); if (s.wide > s.high * 3) out.push(this.star('sheet', flat.cells[0], 44 + Math.min(20, n(flat)), { title: 'A living carpet', text: `${num(n(flat))} cells lie spread along the bottom, ${num(s.wide / s.high)} times as wide as they are high. ${eats(flat.cells[0])}` })); }
    const wood = top(bodies.filter((B) => n(B) >= 5 && w.anchored[B.cells[0]]), n);
    if (wood) out.push(this.star('forest', wood.cells[0], 38 + Math.min(16, n(wood) / 2), { title: 'Rooted to the bottom', text: `It grips the rock, grows upward and waits for the current to bring food. ${num(n(wood))} cells.` }));
    const nervy = top(bodies.filter((B) => n(B) >= 4 && travel(B) > 0.05 && B.cells.filter((i) => w.body[i].nerve > 0.01).length > 1 && B.cells.some((i) => Math.abs(w.body[i].muscleAmp) > 0.12)), travel);
    if (nervy) out.push(this.star('nerves', nervy.cells[0], 50, { title: 'Nerves and muscle', text: 'Signals pass from cell to cell and make its joints bend. That is all that moves it: nobody programmed a swimming stroke.' }));
    const pace = (i) => (w.bodyOf[i] ? travel(w.bodyOf[i]) : w.body[i].speed * (w.r[i] / 5)), quick = this.most(pace);
    if (quick >= 0 && pace(quick) > 0.2) {
      const B = w.bodyOf[quick]; let long = 2 * w.r[quick] * Math.sqrt(w.elong[quick]);
      if (B) for (const a of B.cells) for (const b of B.cells) long = Math.max(long, Math.hypot(wrap(w.x[a] - w.x[b]), w.y[a] - w.y[b]) + w.r[a] + w.r[b]);
      const sec = long / (pace(quick) * 30);
      out.push(this.star('fast', quick, 43, { title: 'The fastest swimmer alive', text: `It covers its own length about every ${sec < 1.5 ? 'second' : `${num(sec)} seconds`}. ${eats(quick)}` }));
    }
    const counts = new Map(); for (const i of this.living()) counts.set(w.sp[i], (counts.get(w.sp[i]) || 0) + 1);
    const [sp, many] = [...counts].filter(([id]) => w.species.list[id].established).sort((a, b) => b[1] - a[1])[0] || [];
    if (many) { const i = this.most((k) => (w.sp[k] === sp ? this.size(k) + (w.y[k] > 30 ? 0.5 : 0) : 0), true); out.push(this.star('common', i, 36, { title: 'The most common species', text: `${num(many)} of the ${num(w.alive)} cells alive belong to it. ${eats(i)}` })); }
    for (const v of env.vents) {
      let near = 0, own = 0; for (const i of this.living()) if (Math.abs(wrap(w.x[i] - v.x)) < 130 && Math.abs(w.y[i] - v.y) < 200) { near++; if (w.livelihood(i) === 1) own++; }
      if (near >= 25) out.push({ kind: 'vent', view: 'place', i: -1, x: v.x, y: v.y - 60, span: 330, score: 30 + Math.min(12, near / 20), title: 'Around the vent', text: own ? `${num(near)} cells crowd round this vent, and ${own === near ? 'all of them' : num(own)} live on the sulfide it pours out.` : `${num(near)} cells crowd round this vent, though none live on its sulfide any more.` });
    }
    const strip = new Array(16).fill(0); for (const i of this.living()) if (w.y[i] < 170 && w.livelihood(i) === 0) strip[(w.x[i] / W * 16) | 0]++;
    const s = strip.indexOf(Math.max(...strip)); if (strip[s] >= 12) out.push({ kind: 'sun', view: 'place', i: -1, x: (s + 0.5) * W / 16, y: 95, span: 330, score: 34, title: 'Life in the light', text: `Light-eaters gather near the surface, ${num(strip[s])} of them in this stretch. They shade everything below.` });
    if (env.cover > 0.5) out.push({ kind: 'ice', i: -1, score: 48, ...this.surface(), view: 'place', title: 'A frozen sea', text: `Ice covers ${num(env.cover * 100)}% of the ocean, and little light gets through.` });
    const slide = record.slide;
    if (slide && w.tick - slide.tick < 90) { const prints = record.fossils.filter((f) => f.tick === slide.tick).length; if (prints) out.push({ kind: 'slide', view: 'place', i: -1, x: slide.x, y: env.floorAt(slide.x) - 20, span: slide.half * 3.2, score: 56, title: 'A mudslide', text: `Mud has slumped over this stretch of sea floor. ${prints === 1 ? 'One thing it buried will become a fossil.' : `${num(prints)} of the things it buried will become fossils.`}` }); }
    const old = top(record.fossils.filter((f) => !this.fossils.has(f.id) && w.tick - f.tick > P.dayLength * 8), (f) => f.cells.length);
    if (old) {
      const f = record.describe(w, old.id), left = f.heirs.length || (f.on && f.died >= 0) ? 'Its descendants are still alive.' : f.died < 0 ? 'Its species is still alive.' : 'It left no living descendants.';
      out.push({ kind: 'fossil', view: 'fossil', i: -1, fossil: old.id, score: 34 + Math.min(18, f.n), title: `A fossil from day ${num(day(f.tick))}`, latin: f.name || '', name: f.exact ? f.name : '', text: `${some(f.n, 'cell')}, buried alive in a mudslide. It lived on ${FOOD[f.live]}. ${left}` });
    }
    return out;
  }

  /** The iciest or busiest stretch of the surface. */
  surface() { const { ice } = this.w.env, g = ice.reduce((a, v, k) => (v > ice[a] ? k : a), 0); return { x: (g + 0.5) * W / ice.length, y: 70, span: 520 }; }

  // ---- staying with a scene ---------------------------------------------------

  /** Keep the camera on something living, and change the words when something happens. */
  watch(s) {
    if (!(s.i >= 0)) return;
    const { w } = this, alive = (i, id) => w.state[i] === ALIVE && w.id[i] === id;
    const change = (title, text, more, stay = 5) => { Object.assign(s, { title, text, done: true }, more); s.until = this.clock + stay; };
    // Was it, or its body, just eaten?
    if (!alive(s.i, s.id)) {
      const end = this.meals.find((q) => q.prey === s.id), rest = s.group && w.bodies.has(s.group) ? s.group.cells.find((c) => w.state[c] === ALIVE) : undefined;
      if (rest !== undefined && !(s.species && w.sp[rest] !== s.species.id)) { s.i = rest; s.id = w.id[rest]; }
      else if (s.species) { this.farewell(s, change); return; }
      else if (s.gone) return;
      else if (!s.done && GENERAL.has(s.kind) && this.another(s)) return;
      else {
        s.gone = true;
        if (end && w.state[end.at] === ALIVE) { const who = this.name(w.sp[end.at]); change('Eaten', `${who ? cap(a(who)) : 'A hunter'} swallowed it whole.`, { i: end.at, id: end.by, group: w.bodyOf[end.at], latin: '', name: '', gone: false }); } else change('It has died', 'What is left of it will feed something else.', { latin: s.latin }, 4);
        return;
      }
    }
    if (s.species && s.species.pop === 0) { this.farewell(s, change); return; }
    if (s.done) return;
    if (s.kind === 'hunt') {
      const meal = s.meal ||= this.meals.find((q) => q.by === s.id || (s.group && q.group === s.group));
      if (meal && this.clock - s.from < ARRIVE) return;
      if (meal) { const what = this.prey(s.i, meal.sp); change('Caught', `It swallowed ${what || 'its prey'} whole, and will digest it slowly.`, {}, 5.5); return; }
      const j = s.preyAt, there = alive(j, s.prey), far = there ? Math.hypot(wrap(w.x[j] - w.x[s.i]), w.y[j] - w.y[s.i]) : 0;
      if (this.clock - s.from > 5 && there && far > 60 + w.r[s.i]) change('It got away', 'The hunter will have to find something else.', {}, 4);
    } else if (s.kind === 'birth') {
      if (w.m[s.i] < s.mass * 0.75) {
        if (this.clock - s.from < ARRIVE) return;
        let j = -1, near = 60; for (const k of this.living()) if (k !== s.i && w.tick - w.born[k] < 200 && w.gen[k] === w.gen[s.i]) { const d = Math.hypot(wrap(w.x[k] - w.x[s.i]), w.y[k] - w.y[s.i]); if (d < near) { near = d; j = k; } }
        change('One becomes two', j < 0 ? 'Two cells now, each with its own copy of the DNA.' : w.dna[j] === w.dna[s.i] ? 'The DNA was copied without a single mistake, so the two are identical.' : 'There was a mistake in the copy. The two are no longer quite the same, and that is how everything here began to differ.', {}, 7);
      } else s.mass = Math.max(s.mass, w.m[s.i]);
    } else if (s.kind === 'young') {
      if (!alive(s.bud, s.budId)) change('The bud is lost', 'The cell that joined it to its parent has died.', {}, 4);
      else if (!w.young[s.bud]) { if (this.clock - s.from >= ARRIVE) change('On its own', `The young one has let go. It sets off with ${some(this.size(s.bud), 'cell')}.`, { i: s.bud, id: s.budId, group: w.bodyOf[s.bud] }, 6); }
      else s.text = `A bud of ${some(w.budCells[s.bud], 'cell')} is growing on its side. It lets go at ${num(w.young[s.bud])}.`;
    }
  }

  /** The star has died, but a neighbour of the same species can take its place. */
  another(s) {
    const { w } = this, sp = this.stars.at(-1), x = w.x[s.i], y = w.y[s.i], i = this.most((k) => { const d = Math.hypot(wrap(w.x[k] - x), w.y[k] - y); return w.sp[k] === sp && d < 160 ? 1 / (20 + d) : 0; }, true);
    if (i < 0) return false;
    Object.assign(s, { i, id: w.id[i], group: w.bodyOf[i] }); return true;
  }

  farewell(s, change) {
    if (s.gone) return;
    const { w } = this, q = s.species;
    if (q.pop > 0) { const i = this.most((k) => (w.sp[k] === q.id ? 1 : 0)); if (i >= 0) { Object.assign(s, { i, id: w.id[i], group: w.bodyOf[i], title: q.pop === 1 ? 'The last one' : `The last ${q.pop}` }); return; } }
    s.gone = true;
    change('Extinct', `The last of its species is gone, after ${some(Math.max(1, day(w.tick) - day(q.born)), 'day')}. ${w.record.livingLines(w.species).has(q.id) ? 'Its descendants live on under other names.' : 'It left no descendants.'}`, {}, 6);
  }
}
