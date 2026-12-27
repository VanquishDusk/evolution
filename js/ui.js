// Panels: species list, firsts, trends and the cell inspector.
import { P } from './sim/config.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const svg = (tag, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const num = (v) => Math.round(v).toLocaleString('en-US');
const rgb = (c) => `rgb(${c.map((v) => Math.round(Math.min(1, v * 1.08 + 0.04) * 255)).join(' ')})`;
const LIVING = ['Lives on light', 'Lives on sulfide', 'Lives on dead matter', 'Hunts living cells'];
const SOURCES = [['light', 'Light', 'var(--light)'], ['sulfide', 'Sulfide', 'var(--sulfide)'], ['dead', 'Dead matter', 'var(--dead)'], ['prey', 'Living prey', 'var(--prey)']];
const day = (t) => Math.floor(t / P.dayLength) + 1;
const TRENDS = [
  ['oxygen', 'Oxygen in the air, % of today', (v) => (v < 0.1 ? '0%' : `${v < 10 ? v.toFixed(1) : num(v)}%`)],
  ['celsius', 'Temperature at the surface, °C', (v) => `${num(v)}°`],
  ['species', 'Species alive', (v) => num(v)],
  ['share', 'Cells living in bodies, %', (v) => `${num(v)}%`],
  ['largest', 'Cells in the largest body', (v) => num(v)],
  ['speed', 'Swimming speed', (v) => v.toFixed(2)],
  ['size', 'Mass when dividing', (v) => v.toFixed(2)],
  ['genome', 'DNA length, bases', (v) => num(v)],
  ['errors', 'Copying mistakes per division', (v) => v.toFixed(2)],
];

export class Panels {
  constructor(on) {
    this.on = on; this.tab = 'species'; this.focus = -1; this.reset();
    for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => this.show(b.dataset.tab);
    $('#panel-close').onclick = () => document.body.classList.add('closed');
    $('#panel-open').onclick = () => document.body.classList.toggle('closed');
    if (innerWidth <= 760) document.body.classList.add('closed');
  }

  page(name) { return $(`[data-page="${name}"]`); }

  reset() {
    this.history = []; this.keepEvery = 1; this.skipped = 0; this.last = null; this.cellId = -1; this.focus = -1; this.fossilTold = ''; this.cellTab(false); this.fossilTab(false);
    for (const p of document.querySelectorAll('.page')) p.replaceChildren();
    this.speciesRows = new Map(); this.firstCount = -1;
  }

  show(tab) {
    this.tab = tab;
    document.body.classList.remove('closed');
    for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab);
    for (const p of document.querySelectorAll('.page')) p.hidden = p.dataset.page !== tab;
    if (this.last) this.render(true);
  }

  cellTab(on) { $('[data-tab="cell"]').hidden = !on; if (!on && this.tab === 'cell') this.show('species'); }

  fossilTab(on) { $('[data-tab="fossil"]').hidden = !on; if (!on && this.tab === 'fossil') this.show('species'); }

  /** What a tapped fossil was, as far as the rock can tell. */
  fossil(f, open) {
    if (!f) { this.fossilTab(false); this.fossilTold = ''; return; }
    const told = JSON.stringify([f.id, f.name, f.died, f.on, f.heirs, f.same]);
    if (told !== this.fossilTold) {
      this.fossilTold = told;
      const who = el('div', { className: 'who' }, el('span', { className: f.name ? 'latin' : '', textContent: f.name ? (f.exact ? f.name : `Close to ${f.name}`) : 'Unnamed kind' }));
      const xs = f.cells.map((c) => c[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2, ys = f.cells.map((c) => c[1]), my = (Math.min(...ys) + Math.max(...ys)) / 2;
      const print = svg('svg', { class: 'print', viewBox: '-140 -70 280 140', role: 'img', 'aria-label': `Print of ${f.n} ${f.n === 1 ? 'cell' : 'cells'}` }), k = Math.min(9, 120 / (Math.max(...f.cells.map((c) => Math.abs(c[0] - mid) + c[2]))), 60 / Math.max(...f.cells.map((c) => Math.abs(c[1] - my) + c[2])));
      for (const c of f.cells) for (const [r, o, fill, up] of [[1, 1, '#2a241d', 1.2], [0.96, 1, '#a08c6c', 0], [0.7, 0.55, '#7d6c52', 0]]) print.append(svg('circle', { cx: ((c[0] - mid) * k).toFixed(1), cy: ((c[1] - my) * k + up).toFixed(1), r: (c[2] * k * r * 0.95).toFixed(1), fill, opacity: o }));
      const heirs = f.heirs.length ? `Living species that came from it: ${f.heirs.slice(0, 4).join(', ')}${f.heirs.length > 4 ? ` and ${f.heirs.length - 4} more` : ''}.` : f.died < 0 ? 'Its kind is still alive.' : f.on ? 'Its line lives on in forms too rare to name.' : 'Its line died out and left no descendants.';
      const dl = el('dl');
      for (const [a, b] of [['Buried alive on', `Day ${num(day(f.tick))}`], ['Cells', num(f.n)], ['Lived on', ['Light', 'Sulfide', 'Dead matter', 'Living prey'][f.live]], ['Its kind', f.died < 0 ? 'Still alive' : `Gone since day ${num(day(f.died))}`], ['Fossils like this', num(f.same)]]) dl.append(el('dt', { textContent: a }), el('dd', { textContent: b }));
      const kids = [who, el('p', { className: 'line', textContent: 'A mudslide covered it, and the mud became rock. Deeper fossils are older.' }), print, dl, el('p', { className: 'lead', textContent: heirs })];
      kids.at(-1).style.marginTop = '12px';
      if (f.speciesId >= 0) kids.push(el('button', { className: 'wide', textContent: 'Show in the family tree', onclick: () => this.on.tree(f.speciesId) }));
      this.page('fossil').replaceChildren(...kids);
    }
    if (open) { this.fossilTab(true); this.show('fossil'); }
  }

  info(m) {
    const c = m.census; c.errors = c.mutation * c.genome;
    if (m.sample && c.pop && ++this.skipped >= this.keepEvery) {
      this.skipped = 0; this.history.push(c);
      if (this.history.length > 420) { this.history = this.history.filter((_, i) => i % 2 === 0); this.keepEvery *= 2; } // thin old records, keep the whole story
      this.stale = true;
    }
    this.last = m;
    $('#s-gen').textContent = `Generation ${num(c.gen)}`;
    $('#s-pop').textContent = `${num(c.pop)} ${c.pop === 1 ? 'cell' : 'cells'}`;
    $('#s-spp').textContent = `${m.species.total} species`;
    $('#s-bod').textContent = c.bodies ? `${num(c.bodies)} ${c.bodies === 1 ? 'body' : 'bodies'}` : ''; $('#s-bod').hidden = !c.bodies;
    $('#s-oxy').hidden = c.oxygen < 0.1 && c.ice < 5; $('#s-oxy').textContent = [c.oxygen >= 0.1 && `Oxygen ${c.oxygen < 10 ? c.oxygen.toFixed(1) : num(c.oxygen)}%`, c.ice >= 5 && `Ice ${num(c.ice)}%`].filter(Boolean).join(' · ');
    $('#s-day').textContent = `Day ${num(day(c.tick))}`;
    this.render();
  }

  render(force) {
    if (document.body.classList.contains('closed')) return;
    if (this.tab === 'species') this.species(this.last.species);
    else if (this.tab === 'firsts') this.firsts(this.last.milestones);
    else if (this.tab === 'trends' && (force || this.stale)) { this.trends(); this.stale = false; }
    else if (this.tab === 'cell') this.cell(this.last);
  }

  species({ rows, total, ever }) {
    const page = this.page('species');
    if (!this.spLead) { this.spLead = el('p', { className: 'lead' }); this.spList = el('div'); this.spMore = el('p', { className: 'more' }); }
    if (!page.contains(this.spLead)) page.replaceChildren(this.spLead, this.spList, this.spMore);
    this.spLead.textContent = total ? 'Select one to find it in the ocean.' : 'No group is big enough to name yet.';
    const seen = new Set();
    rows.forEach((s, i) => {
      let r = this.speciesRows.get(s.id);
      if (!r) {
        const dot = el('i'), name = el('span', { className: 'latin' }), n = el('span', { className: 'n' }), how = el('small');
        const b = el('button', { className: 'sp' }, dot, name, how, n);
        b.onclick = () => { this.focus = this.focus === s.id ? -1 : s.id; this.on.focus(this.focus); this.species(this.last.species); };
        dot.style.background = rgb(s.color); name.textContent = s.name;
        r = { b, n, how }; this.speciesRows.set(s.id, r);
      }
      r.n.textContent = num(s.pop); r.how.textContent = LIVING[s.live] + (s.body >= 1.5 ? `, about ${num(s.body)} cells to a body` : '');
      r.b.setAttribute('aria-pressed', this.focus === s.id);
      if (this.spList.children[i] !== r.b) this.spList.insertBefore(r.b, this.spList.children[i] || null);
      seen.add(s.id);
    });
    for (const [id, r] of this.speciesRows) if (!seen.has(id)) { r.b.remove(); this.speciesRows.delete(id); if (this.focus === id) { this.focus = -1; this.on.focus(-1); } }
    const gone = ever - total;
    this.spMore.textContent = [total > rows.length ? `${total - rows.length} more too rare to list.` : '', gone > 0 ? `${num(gone)} species ${gone === 1 ? 'has' : 'have'} gone extinct.` : ''].filter(Boolean).join(' ');
  }

  firsts(list) {
    if (list.length === this.firstCount && this.page('firsts').childElementCount) return;
    this.firstCount = list.length;
    const ul = el('ol', { className: 'firsts' });
    for (const m of [...list].reverse()) ul.append(el('li', {}, el('b', { textContent: m.title }), el('time', { textContent: `Day ${num(day(m.tick))}` }), el('span', { textContent: m.detail })));
    this.page('firsts').replaceChildren(el('p', { className: 'lead', textContent: 'Most are noticed once at least 25 living cells can do it. Nothing here is planned, and some worlds never get there.' }), ul);
  }

  trends() {
    const page = this.page('trends'), h = this.history;
    if (h.length < 3) { page.replaceChildren(el('p', { className: 'lead', textContent: 'Collecting the first measurements.' })); return; }
    const open = page.querySelector('details')?.open;
    const figs = [this.stack(h), ...TRENDS.map(([k, title, fmt]) => this.line(h, k, title, fmt))];
    const pick = Array.from({ length: Math.min(12, h.length) }, (_, i, a) => h[Math.round((i / (Math.min(12, h.length) - 1)) * (h.length - 1))]);
    const table = el('table', {}, el('tr', {}, ...['Day', 'Light', 'Sulfide', 'Dead m.', 'Prey', 'Oxygen', 'Species', 'In bodies'].map((t) => el('th', { textContent: t }))),
      ...pick.map((c) => el('tr', {}, ...[num(day(c.tick)), num(c.light), num(c.sulfide), num(c.dead), num(c.prey), `${num(c.oxygen)}%`, c.species, `${num(c.share)}%`].map((t) => el('td', { textContent: t })))));
    page.replaceChildren(...figs, el('details', { open: !!open }, el('summary', { textContent: 'Show as a table' }), table));
  }

  frame(h, max, height, min = 0) {
    const w = 296, L = 34, s = svg('svg', { viewBox: `0 0 ${w} ${height + 16}`, role: 'img' });
    const x = (i) => L + (i / (h.length - 1)) * (w - L - 4), y = (v) => height - ((v - min) / (max - min)) * (height - 6);
    for (const v of min ? [min, 0, max] : [0, max / 2, max]) s.append(svg('line', { x1: L, x2: w, y1: y(v), y2: y(v), stroke: v || min ? 'rgba(214,235,228,.10)' : 'rgba(214,235,228,.28)' }));
    const t0 = svg('text', { x: L, y: height + 13 }), t1 = svg('text', { x: w, y: height + 13, 'text-anchor': 'end' });
    t0.textContent = `Day ${num(day(h[0].tick))}`; t1.textContent = `Day ${num(day(h[h.length - 1].tick))}`; s.append(t0, t1);
    return { s, x, y, w, L, label: (v, text) => { const t = svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }); t.textContent = text; s.append(t); } };
  }

  stack(h) {
    const top = nice(Math.max(...h.map((c) => c.pop))), f = this.frame(h, top, 112), base = h.map(() => 0);
    [0, top / 2, top].forEach((v) => f.label(v, num(v)));
    const lines = [];
    for (const [k, , color] of SOURCES) {
      const up = h.map((c, i) => base[i] + c[k]), hi = up.map((v, i) => `${f.x(i).toFixed(1)},${f.y(v).toFixed(1)}`);
      const lo = base.map((v, i) => `${f.x(i).toFixed(1)},${f.y(v).toFixed(1)}`).reverse();
      const a = svg('path', { d: `M${hi.join('L')}L${lo.join('L')}Z` }); a.style.cssText = `fill:${color};fill-opacity:.42;stroke:var(--surface);stroke-width:2`;
      const l = svg('path', { d: `M${hi.join('L')}`, fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round' }); l.style.stroke = color;
      f.s.append(a); lines.push(l); up.forEach((v, i) => (base[i] = v));
    }
    f.s.append(...lines);
    f.s.setAttribute('aria-label', 'Number of cells living on light, sulfide, dead matter and living prey over time');
    const key = el('div', { className: 'key' }, ...SOURCES.map(([, n, c]) => { const s = el('span', { textContent: n }); s.style.setProperty('--c', c); return s; }));
    const fig = el('figure', {}, el('figcaption', {}, el('span', { textContent: 'What cells live on' })), key, f.s);
    this.hover(fig, f, h, 112, (c) => SOURCES.map(([k, n, col]) => [num(c[k]), n, col]));
    return fig;
  }

  line(h, key, title, fmt) {
    const vals = h.map((c) => c[key]), top = nice(Math.max(...vals, 1e-6)), low = Math.min(...vals), min = low < 0 ? -nice(-low) : 0, f = this.frame(h, top, 54, min), n = h.length - 1;
    if (min) f.label(min, String(+min.toFixed(2))); else f.label(0, '0'); f.label(top, key === 'species' || key === 'genome' ? num(top) : String(+top.toFixed(2)));
    const p = svg('path', { d: 'M' + vals.map((v, i) => `${f.x(i).toFixed(1)},${f.y(v).toFixed(1)}`).join('L'), fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round' }); p.style.stroke = 'var(--trend)';
    const dot = svg('circle', { cx: f.x(n), cy: f.y(vals[n]), r: 4, 'stroke-width': 2 }); dot.style.cssText = 'fill:var(--trend);stroke:var(--surface)';
    f.s.append(p, dot); f.s.setAttribute('aria-label', `${title} over time, now ${fmt(vals[n])}`);
    const fig = el('figure', {}, el('figcaption', {}, el('span', { textContent: title }), el('output', { textContent: fmt(vals[n]) })), f.s);
    this.hover(fig, f, h, 54, (c) => [[fmt(c[key]), title, 'var(--trend)']]);
    return fig;
  }

  hover(fig, f, h, height, rows) {
    let tip, bar;
    f.s.onpointermove = (e) => {
      const box = f.s.getBoundingClientRect(), k = f.w / box.width, i = Math.max(0, Math.min(h.length - 1, Math.round((((e.clientX - box.left) * k - f.L) / (f.w - f.L - 4)) * (h.length - 1))));
      if (!tip) { tip = el('div', { className: 'tip' }); bar = svg('line', { y1: 4, y2: height, stroke: 'rgba(234,241,237,.6)' }); fig.append(tip); f.s.append(bar); }
      bar.setAttribute('x1', f.x(i)); bar.setAttribute('x2', f.x(i));
      tip.replaceChildren(el('p', { textContent: `Day ${num(day(h[i].tick))}` }), ...rows(h[i]).map(([v, n, c]) => { const d = el('div', {}, el('b', { textContent: v }), n); d.style.setProperty('--c', c); return d; }));
      const px = f.x(i) / k; tip.style.top = `${f.s.offsetTop + 2 || 40}px`;
      tip.style.left = px > box.width / 2 ? 'auto' : `${px + 10}px`; tip.style.right = px > box.width / 2 ? `${box.width - px + 10}px` : 'auto';
    };
    f.s.onpointerleave = () => { tip?.remove(); bar?.remove(); tip = null; };
  }

  /** Light up a species in the ocean and in the list. */
  showSpecies(id) { this.focus = id; this.show('species'); if (innerWidth <= 760) document.body.classList.add('closed'); this.on.focus(id); }

  select(id) {
    this.cellId = id; this.built = -1; this.gone = false;
    this.cellTab(id >= 0);
    if (id >= 0) { this.page('cell').replaceChildren(); this.show('cell'); }
  }

  cell({ selected: c, lost }) {
    const page = this.page('cell');
    if (this.cellId < 0) return;
    if (!c || c.id !== this.cellId) {
      if (lost === this.cellId && !this.gone) { this.gone = true; const p = el('p', { className: 'lead', textContent: 'This cell has died. What is left of it will feed others.' }); if (this.built === this.cellId) { this.ui.line.replaceWith(p); this.ui.follow.remove(); } else page.replaceChildren(p); }
      return;
    }
    if (this.built !== c.id) this.buildCell(page, c);
    const u = this.ui, pct = (v) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
    u.name.textContent = c.species || 'Unnamed variety'; u.name.className = c.species ? 'latin' : '';
    const grow = (c.mass / c.divide - 0.5) * 2;
    for (const [k, v] of [['energy', c.energy], ['health', c.health], ['grow', grow]]) { u[k].i.style.setProperty('--v', pct(v)); u[k].b.textContent = pct(v); }
    c.income.forEach((v, i) => { u.split.children[i].style.setProperty('--v', Math.max(0, v)); u.split.children[i].hidden = v < 0.01; });
    u.income.textContent = SOURCES.map(([, n], i) => [c.income[i], n]).filter(([v]) => v >= 0.01).sort((a, b) => b[0] - a[0]).map(([v, n]) => `${pct(v)} ${n.toLowerCase()}`).join(', ') || 'Nothing yet';
    const warm = c.temp - c.topt;
    const facts = { Generation: num(c.gen), Age: `${(c.age / P.dayLength).toFixed(1)} days`, 'Water here': Math.abs(warm) < 0.12 ? 'Comfortable' : warm > 0 ? 'Too warm' : 'Too cold', Swimming: c.anchored ? 'Holds on to rock' : c.speed < 0.02 ? 'Drifts' : `${c.speed.toFixed(2)} units a tick`,
      Senses: (!c.body && c.speed < 0.02) || !c.senses.length ? 'None in use' : [...new Set(c.senses.map((s) => `${s.toward ? 'seeks' : 'avoids'} ${s.what}`))].join(', '), 'Mistakes per copy': c.mutation.toFixed(2), 'DNA unlike the first cell': pct(c.drift) };
    for (const k in facts) u.facts[k].textContent = facts[k];
  }

  buildCell(page, c) {
    this.built = c.id;
    const u = (this.ui = { facts: {} });
    u.name = el('span'); u.follow = el('button', { textContent: 'Follow' }); u.follow.setAttribute('aria-pressed', true);
    u.follow.onclick = () => this.on.follow();
    u.line = el('p', { className: 'line' });
    const line = c.species ? c.line.slice(1) : c.line;
    if (line.length) { u.line.append('Descended from '); line.slice(0, 4).forEach((n, i) => u.line.append(i ? ', then ' : '', el('em', { textContent: n }))); if (line.length > 4) u.line.append(` and ${line.length - 4} before that`); }
    else u.line.textContent = 'Still the founding species of this world.';
    const meters = ['energy', 'health', 'grow'].map((k) => { const i = el('i'), b = el('b'); u[k] = { i, b }; return el('div', { className: 'meter' }, { energy: 'Energy', health: 'Health', grow: 'Growth' }[k], i, b); });
    u.mapHead = el('h3', { hidden: true }); u.map = svg('svg', { id: 'body-map', viewBox: '0 0 296 168', role: 'img', 'aria-label': 'Map of the cells in this body' }); u.map.setAttribute('hidden', '');
    u.split = el('div', { className: 'split' }, ...SOURCES.map(([, , col]) => { const i = el('i'); i.style.setProperty('--c', col); return i; })); u.income = el('div', { className: 'lead' });
    const dl = el('dl');
    for (const k of ['Generation', 'Age', 'Water here', 'Swimming', 'Senses', 'Mistakes per copy', 'DNA unlike the first cell']) { const dd = (u.facts[k] = el('dd')); dl.append(el('dt', { textContent: k }), dd); }
    const dna = el('div', { className: 'dna', tabIndex: 0 }), marks = []; let at = 0;
    for (const g of c.genes) { dna.append(c.dna.slice(at, g.start)); const m = el('mark', { textContent: c.dna.slice(g.start, g.end) }); dna.append(m); marks.push(m); at = g.end; }
    dna.append(c.dna.slice(at));
    const genes = c.genes.map((g, i) => ({ g, i })).sort((a, b) => b.g.share - a.g.share).map(({ g, i }) => {
      const b = el('button', { className: 'gene' + (g.share < 0.02 || g.kind < 0 ? ' faint' : '') }, el('b', { textContent: g.name }), el('span', { textContent: g.share < 0.01 ? 'barely used' : `${Math.round(g.share * 100)}% of protein` }), el('small', { textContent: g.does }));
      b.onclick = () => { marks.forEach((m, j) => m.classList.toggle('on', j === i)); dna.scrollTop = marks[i].offsetTop - dna.offsetTop - 40; dna.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      return b;
    });
    setTimeout(() => this.body({ id: c.id, body: c.body }));
    u.kin = el('button', { className: 'wide', textContent: 'Show in the family tree', onclick: () => this.on.tree(this.last.selected?.kin ?? c.kin) });
    page.replaceChildren(el('div', { className: 'who' }, u.name, u.follow), u.line, ...meters, u.kin, u.mapHead, u.map, el('h3', { textContent: 'Energy comes from' }), u.split, u.income, dl,
      el('h3', { textContent: `${c.genes.length} genes` }), ...genes, el('h3', { textContent: `DNA, ${num(c.dna.length)} bases` }), el('p', { className: 'lead', textContent: 'Bright letters are genes. The rest is junk that mutation can turn into something.' }), dna);
  }

  /** Map of the whole body. Rings brighten as each nerve cell fires. */
  body({ id, body }) {
    const u = this.ui;
    if (id !== this.cellId || this.built !== id || this.gone) return;
    u.mapHead.hidden = !body; u.map.toggleAttribute('hidden', !body); if (!body) return;
    u.mapHead.textContent = `Part of a body of ${body.length} cells`;
    const x0 = Math.min(...body.map((c) => c.x - c.r)), x1 = Math.max(...body.map((c) => c.x + c.r)), y0 = Math.min(...body.map((c) => c.y - c.r)), y1 = Math.max(...body.map((c) => c.y + c.r));
    const k = Math.min(270 / (x1 - x0), 126 / (y1 - y0), 3.4), X = (c) => 148 + (c.x - (x0 + x1) / 2) * k, Y = (c) => 74 + (c.y - (y0 + y1) / 2) * k;
    if (u.nodes?.length !== body.length || u.nodes.some((n, i) => n.id !== body[i].id)) {
      u.map.replaceChildren();
      const lines = body.map(() => svg('line', { stroke: 'rgba(214,235,228,.45)', 'stroke-width': 3 }));
      u.nodes = body.map((c, i) => {
        const g = svg('g'), dot = svg('circle'), ring = svg('circle', { fill: 'none', stroke: '#bfeaff', 'stroke-width': 3 }), t = svg('title');
        g.append(ring, dot, t); g.addEventListener('click', () => this.on.pick(c.id)); return { id: c.id, g, dot, ring, t, line: lines[i] };
      });
      u.cap = svg('text', { x: 148, y: 160, 'text-anchor': 'middle' });
      u.map.append(...lines, ...u.nodes.map((n) => n.g), u.cap);
    }
    body.forEach((c, i) => {
      const n = u.nodes[i], p = body[c.up];
      if (p) for (const [a, v] of [['x1', X(c)], ['y1', Y(c)], ['x2', X(p)], ['y2', Y(p)]]) n.line.setAttribute(a, v.toFixed(1));
      for (const e of [n.dot, n.ring]) { e.setAttribute('cx', X(c).toFixed(1)); e.setAttribute('cy', Y(c).toFixed(1)); }
      n.dot.setAttribute('r', (c.r * k * 0.82).toFixed(1)); n.ring.setAttribute('r', (c.r * k * 0.82 + 4).toFixed(1));
      n.ring.style.opacity = c.nerve ? Math.max(0.15, c.act) : 0; n.dot.style.cssText = `fill:${rgb(c.color)};stroke:${c.me ? 'var(--focus)' : 'none'};stroke-width:3`;
      n.t.textContent = c.jobs.join(', ') || 'plain cell';
    });
    const me = body.find((c) => c.me), nerves = body.filter((c) => c.nerve).length;
    u.cap.textContent = `This cell: ${me?.jobs.join(', ') || 'plain'}${nerves ? `. Nerve cells: ${nerves}` : ''}`;
  }

  following(on) { this.ui?.follow?.setAttribute('aria-pressed', on); }
}

function nice(v) { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 4 ? 4 : m <= 6 ? 6 : m <= 8 ? 8 : 10) * p; }
