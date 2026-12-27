// The family tree: every named species as a band through time, as thick as its population.
import { P } from './sim/config.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const svg = (tag, attrs = {}, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; };
const num = (v) => Math.round(v).toLocaleString('en-US');
const rgb = (c) => `rgb(${c.map((v) => Math.round(Math.min(1, v * 1.08 + 0.04) * 255)).join(' ')})`;
const day = (t) => Math.floor(t / P.dayLength) + 1;
const LIVED = ['light', 'sulfide', 'dead matter', 'living prey'];
const ROW = 26, HEAD = 74;

/**
 * Order the rows so that no two branches ever cross: each species is followed by its
 * descendants, the latest branch first. `split` is when its line left its named ancestor's.
 */
export function arrange(rows, livingOnly = false) {
  const kids = new Map(), out = [];
  for (const s of rows) { if (livingOnly && !s.on) continue; if (!kids.has(s.parent)) kids.set(s.parent, []); kids.get(s.parent).push(s); }
  for (const k of kids.values()) k.sort((a, b) => b.split - a.split || b.id - a.id);
  const walk = [...(kids.get(-1) || [])].reverse();
  while (walk.length) { const s = walk.pop(); out.push(s); const k = kids.get(s.id); if (k) for (let i = k.length - 1; i >= 0; i--) walk.push(k[i]); }
  return out;
}

/** The unbroken line of named ancestors, from this species back to the first cell. */
export function lineage(rows, id) {
  const by = new Map(rows.map((s) => [s.id, s])), line = [];
  for (let s = by.get(id); s; s = by.get(s.parent)) line.push(s);
  return line;
}

export class Tree {
  constructor(on) {
    this.on = on; this.open = false; this.picked = -1; this.living = false; this.data = null;
    this.root = $('#tree'); this.scroll = $('#tree-scroll'); this.card = $('#tree-card');
    $('#tree-close').onclick = () => this.hide();
    for (const b of this.root.querySelectorAll('[data-lines]')) b.onclick = () => { this.living = b.dataset.lines === 'living'; for (const q of this.root.querySelectorAll('[data-lines]')) q.setAttribute('aria-pressed', q === b); this.draw(); };
    this.scroll.onclick = (e) => { const i = this.rowAt(e); this.pick(i >= 0 && this.rows[i].id !== this.picked ? this.rows[i].id : -1); };
    this.scroll.onpointermove = (e) => { if (e.pointerType === 'mouse') this.hover(e); };
    this.scroll.onpointerleave = () => { $('#tree-tip').hidden = true; };
    this.root.onkeydown = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.hide(); return; }
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !this.rows?.length || e.target.closest('button')) return;
      e.preventDefault();
      const at = this.rows.findIndex((s) => s.id === this.picked), to = Math.max(0, Math.min(this.rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      this.pick(this.rows[to].id, true);
    };
    addEventListener('resize', () => { if (this.open) this.draw(); });
  }

  show(id = -1) {
    this.open = true; this.root.hidden = false; this.picked = id; this.seek = true; this.back = document.activeElement;
    if (!this.data) this.card.hidden = true;
    this.scroll.focus({ preventScroll: true }); this.on.open(true); if (this.data) this.draw();
  }

  hide() { this.open = false; this.root.hidden = true; this.on.open(false); this.back?.focus?.({ preventScroll: true }); }
  reset() { this.data = null; this.picked = -1; this.scroll.replaceChildren(); this.card.hidden = true; if (this.open) this.hide(); }
  update(data) { this.data = data; if (this.open) this.draw(); }

  pick(id, seek = false) { this.picked = id; this.seek = seek; this.draw(); }

  rowAt(e) { if (!this.plot || !this.rows) return -1; const y = e.clientY - this.plot.getBoundingClientRect().top - 8, i = Math.floor(y / ROW); return i >= 0 && i < this.rows.length ? i : -1; }

  draw() {
    const d = this.data; if (!d) return;
    const box = this.scroll.clientWidth, small = box < 620, gutter = small ? 118 : 206, x0 = small ? 10 : 18, x1 = box - gutter, now = Math.max(d.tick, 1);
    const X = (t) => x0 + (t / now) * (x1 - x0), rows = (this.rows = arrange(d.rows, this.living)), at = new Map(rows.map((s, i) => [s.id, i]));
    if (this.picked >= 0 && !d.rows.some((s) => s.id === this.picked)) this.picked = -1;
    if (this.picked >= 0 && !at.has(this.picked)) { this.living = false; for (const q of this.root.querySelectorAll('[data-lines]')) q.setAttribute('aria-pressed', q.dataset.lines === 'all'); return this.draw(); }
    const line = new Set(lineage(d.rows, this.picked).map((s) => s.id)), focus = this.picked >= 0, tall = rows.length * ROW + 24;
    const top = Math.max(...rows.map((s) => s.peak), 1), mid = (i) => 8 + i * ROW + ROW / 2;
    this.X = X; this.x0 = x0; this.x1 = x1;

    // Sticky head: days, oxygen and ice on the same clock as the tree.
    const head = svg('svg', { width: box, height: HEAD, class: 'head', 'aria-hidden': true }), plot = svg('svg', { width: box, height: tall, 'aria-hidden': true });
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => (X(s * P.dayLength) - X(0)) > (small ? 52 : 74)) || 10000;
    for (let k = 0; k * step * P.dayLength <= now; k++) {
      const x = X(k * step * P.dayLength);
      if (x < x1 - 62 || k === 0) head.append(svg('text', { x, y: 15 }, `Day ${num(k * step + (k ? 0 : 1))}`));
      plot.append(svg('line', { x1: x, x2: x, y1: 0, y2: tall, class: 'grid' }));
    }
    head.append(svg('text', { x: x1, y: 15, 'text-anchor': 'middle', class: 'now' }, 'Now'));
    plot.append(svg('line', { x1, x2: x1, y1: 0, y2: tall, class: 'grid now' }));
    const span = d.every;
    let from = -1, labelled = -99;
    d.ice.forEach((v, k) => { // ice ages run down behind the whole tree
      if (v > 0.35 && from < 0) from = k;
      if (from >= 0 && (v <= 0.35 || k === d.ice.length - 1)) {
        const a = X(from * span), b = Math.min(x1, X(k * span)); from = -1;
        for (const s of [head, plot]) s.append(svg('rect', { x: a, width: Math.max(1.5, b - a), y: s === head ? 22 : 0, height: s === head ? HEAD - 22 : tall, class: 'ice' }));
        if (a - labelled > 52 && a < x1 - 20) { head.append(svg('text', { x: a + 3, y: 34, class: 'ice-name' }, 'Ice age')); labelled = a; }
      }
    });
    const most = Math.max(0.05, ...d.oxygen), oy = (v) => HEAD - 1 - (v / most) * 30, air = d.oxygen.map((v, k) => `${Math.min(x1, X(k * span)).toFixed(1)},${oy(v).toFixed(1)}`);
    if (air.length > 1 && most > 0.05) head.append(svg('path', { d: `M${x0},${HEAD - 1}L${air.join('L')}L${x1},${HEAD - 1}Z`, class: 'air' }), svg('text', { x: x1 + 8, y: HEAD - 18, class: 'air-name' }, small ? 'Oxygen' : 'Oxygen in the air'), svg('text', { x: x1 + 8, y: HEAD - 4, class: 'air-name' }, `${num(100 * d.oxygen.at(-1))}% of today`));
    head.append(svg('line', { x1: 0, x2: box, y1: HEAD - 0.5, y2: HEAD - 0.5, class: 'grid now' }));
    for (const q of d.dyings) { const x = X(q.tick); plot.append(svg('line', { x1: x, x2: x, y1: 0, y2: tall, class: 'dying' })); head.append(svg('path', { d: `M${x - 4},${HEAD - 9}l4,8l4,-8Z`, class: 'dying-mark' }), svg('text', { x: x + (x > x1 - 100 ? -7 : 7), y: 47, 'text-anchor': x > x1 - 100 ? 'end' : 'start', class: 'dying-name' }, 'Mass extinction')); }

    // Branches first, then bands, then names on top.
    const twigs = svg('g'), bands = svg('g'), names = svg('g');
    rows.forEach((s, i) => {
      const y = mid(i), hot = line.has(s.id), dim = focus && !hot, end = s.died < 0 ? now : s.died, col = rgb(s.color);
      if (s.id === this.picked) plot.append(svg('rect', { x: 4, width: box - 8, y: y - ROW / 2, height: ROW, rx: 7, class: 'chosen' }));
      if (s.parent >= 0 && at.has(s.parent)) {
        const x = X(s.split);
        twigs.append(svg('path', { d: `M${x.toFixed(1)},${mid(at.get(s.parent))}V${y}H${Math.max(x, X(s.born)).toFixed(1)}`, class: `twig${hot ? ' hot' : ''}${dim ? ' dim' : ''}` }));
      }
      const up = [], down = [], n = s.pops.length, hop = Math.max(1, Math.floor(n / 260));
      const put = (t, p) => { const h = p > 0 ? Math.max(0.9, Math.sqrt(p / top) * (ROW / 2 - 2)) : 0.7, x = Math.max(X(s.born), Math.min(X(end), X(t))).toFixed(1); up.push(`${x},${(y - h).toFixed(1)}`); down.push(`${x},${(y + h).toFixed(1)}`); };
      put(s.born, 1);
      for (let k = 0; k < n; k += hop) { let p = 0; for (let j = k; j < Math.min(n, k + hop); j++) p = Math.max(p, s.pops[j]); put((s.from + k) * span, p); }
      put(end, s.died < 0 ? s.pop : 0);
      bands.append(svg('path', { d: `M${up.join('L')}L${down.reverse().join('L')}Z`, fill: col, class: `band${s.died < 0 ? '' : ' gone'}${dim ? ' dim' : ''}` }));
      const [genus, ...rest] = s.name.split(' ');
      names.append(svg('text', { x: X(end) + 7, y: y + 4.5, class: `name${s.died < 0 ? '' : ' gone'}${dim ? ' dim' : ''}` }, small ? `${genus[0]}. ${rest.join(' ')}` : s.name));
    });
    plot.append(twigs, bands, names);
    const keep = this.scroll.scrollTop;
    this.scroll.replaceChildren(head, plot); this.plot = plot; this.scroll.scrollTop = keep;
    if (this.seek && focus) { const y = mid(at.get(this.picked)); if (y < keep + 20 || y > keep + this.scroll.clientHeight - HEAD - 40) this.scroll.scrollTop = Math.max(0, y - (this.scroll.clientHeight - HEAD) / 2); this.seek = false; }
    const alive = d.rows.filter((s) => s.died < 0).length;
    $('#tree-sum').textContent = `${num(d.rows.length)} named species so far, ${num(alive)} alive. A band is as thick as the species is common.`;
    this.describe(d);
  }

  describe(d) {
    const c = this.card, s = d.rows.find((q) => q.id === this.picked);
    c.hidden = !s; if (!s) { this.told = null; return; }
    const line = lineage(d.rows, s.id), heirs = d.rows.filter((q) => q.died < 0 && q.id !== s.id && lineage(d.rows, q.id).some((p) => p.id === s.id)).length;
    const fate = s.died < 0 ? `Alive since day ${num(day(s.born))}, ${num(s.pop)} ${s.pop === 1 ? 'cell' : 'cells'} now.` : `Lived from day ${num(day(s.born))} to day ${num(day(s.died))}.`;
    const after = heirs ? `${num(heirs)} living species ${heirs === 1 ? 'descends' : 'descend'} from it.` : s.died < 0 ? '' : s.on ? 'Its line lives on in forms too rare to name.' : 'It left no descendants.';
    const steps = line.length - 1, told = [s.id, fate, after, s.fossils, s.portrait?.length, s.live].join('|');
    if (told === this.told) return; // leave the buttons alone while nothing changed
    this.told = told;
    const n = s.portrait?.length || 1, acts = el('div', { className: 'row' });
    if (s.died < 0) acts.append(el('button', { textContent: 'Find in the ocean', className: 'main', onclick: () => { this.hide(); this.on.find(s.id); } }));
    if (s.fossil >= 0) acts.append(el('button', { textContent: s.died < 0 ? 'See a fossil' : 'See its best fossil', className: s.died < 0 ? '' : 'main', onclick: () => { this.hide(); this.on.fossil(s.fossil); } }));
    const lines = el('p', { className: 'line' }); 
    if (steps) { lines.append(`${num(steps)} ${steps === 1 ? 'step' : 'steps'} from the first cell: `); line.slice(1, 5).forEach((p, i) => { const b = el('button', { className: 'link', textContent: p.name, onclick: () => this.pick(p.id, true) }); lines.append(i ? ', from ' : 'came from ', b); }); if (steps > 4) lines.append(', and so on back'); lines.append('.'); }
    else lines.append('The first cell. Everything alive descends from it.');
    c.replaceChildren(portrait(s.portrait, rgb), el('div', {}, el('h3', { className: 'latin', textContent: s.name }), el('p', { textContent: `${fate} ${after}` }), el('p', { textContent: `Lives on ${LIVED[s.live]}. ${n > 1 ? `Largest body seen: ${n} cells.` : 'Single cells.'} At most ${num(s.peak)} cells at once.${s.fossils ? ` Fossils found: ${num(s.fossils)}.` : ''}`.replace(/^Lives/, s.died < 0 ? 'Lives' : 'Lived') }), lines, acts));
  }

  hover(e) {
    const tip = $('#tree-tip'), i = this.rowAt(e), s = this.rows?.[i], d = this.data; if (!s) { tip.hidden = true; return; }
    const box = this.scroll.getBoundingClientRect(), x = e.clientX - box.left, t = ((x - this.x0) / (this.x1 - this.x0)) * d.tick;
    if (t < s.born || t > (s.died < 0 ? d.tick : s.died)) { tip.hidden = true; return; }
    const pop = s.pops[Math.min(s.pops.length - 1, Math.max(0, Math.round(t / d.every) - s.from))] ?? 0;
    tip.hidden = false; tip.replaceChildren(el('em', { textContent: s.name }), ` Day ${num(day(t))}: ${num(pop)} cells`);
    const w = tip.offsetWidth; tip.style.left = `${Math.min(innerWidth - w - 8, e.clientX + 14)}px`; tip.style.top = `${e.clientY + 16}px`;
  }
}

/** A small drawing of a body: its real cells, in the places they really had. */
export function portrait(cells, color, cls = 'portrait') {
  const s = svg('svg', { class: cls, viewBox: '0 0 100 100', 'aria-hidden': true });
  if (!cells?.length) return s;
  const x0 = Math.min(...cells.map((c) => c.x - c.r)), x1 = Math.max(...cells.map((c) => c.x + c.r)), y0 = Math.min(...cells.map((c) => c.y - c.r)), y1 = Math.max(...cells.map((c) => c.y + c.r));
  const k = Math.min(84 / (x1 - x0), 84 / (y1 - y0), 5);
  for (const c of cells) s.append(svg('circle', { cx: (50 + (c.x - (x0 + x1) / 2) * k).toFixed(1), cy: (50 + (c.y - (y0 + y1) / 2) * k).toFixed(1), r: Math.max(1, c.r * k * 0.94).toFixed(1), fill: color(c.c) }));
  return s;
}
