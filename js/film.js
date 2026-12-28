// The documentary on screen: flies the camera to whatever the director picked and shows the caption.
import { Camera } from './camera.js';
import { H, P } from './sim/config.js';

const $ = (s) => document.querySelector(s);
const HIDE_AFTER = 3200; // ms without a pointer or key before the controls fade
const POINT = 5500;      // ms the star stays outlined, so you know who the caption means
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Film {
  /** on: { filming(bool), next(), pause(), inspect(id), fossil(id) } */
  constructor(cam, renderer, on) {
    this.cam = cam; this.renderer = renderer; this.on = on; this.live = false; this.scene = null; this.at = 0; this.moved = 0; this.lock = null; this.cutting = 0; this.box = null;
    $('#film-play').onclick = () => on.pause();
    $('#film-next').onclick = () => on.next();
    $('#film-look').onclick = () => { const s = this.scene; this.stop(); if (s?.fossil >= 0) on.fossil(s.fossil); else if (s?.id >= 0) on.inspect(s.id); };
    $('#film-leave').onclick = () => this.stop();
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(e, () => this.wake());
    document.addEventListener('visibilitychange', () => { if (this.live && !document.hidden) this.stayAwake(); });
  }

  start() {
    if (this.live) return;
    this.live = true; this.scene = null; this.box = null; document.body.classList.add('filming'); $('#film').hidden = false; $('#film-cap').hidden = true;
    this.on.filming(true); this.wake(); this.stayAwake();
  }

  stop() {
    if (!this.live) return;
    this.live = false; this.scene = null; document.body.classList.remove('filming', 'idle'); $('#film').hidden = true; $('#film-fade').classList.remove('dark'); this.cutting = 0;
    this.lock?.release().catch(() => {}); this.lock = null; this.cam.follow = -1; this.on.filming(false);
  }

  /** Keep a phone or tablet from dimming while the show is on. */
  stayAwake() { navigator.wakeLock?.request('screen').then((l) => { if (this.live) this.lock = l; else l.release(); }).catch(() => {}); }

  wake() { this.moved = performance.now(); document.body.classList.remove('idle'); }

  paused(p) { $('#film-play').classList.toggle('off', p); $('#film-play').setAttribute('aria-label', p ? 'Play' : 'Pause'); if (p) this.wake(); }

  /** A new scene, or new words for the one that is on. */
  show(m) {
    if (!this.live) return;
    const fresh = m.n !== this.scene?.n, now = performance.now();
    this.scene = m;
    if (fresh) { this.at = now; this.box = null; this.cutting = 0; this.push = 1; }
    const cap = $('#film-cap'), head = cap.querySelector('h2'), kin = cap.querySelector('.latin'), text = cap.querySelector('.say');
    cap.hidden = false; cap.classList.toggle('skip', m.skip); cap.setAttribute('aria-live', m.skip ? 'off' : 'polite');
    if (!m.skip && (fresh || head.textContent !== m.title)) { cap.classList.remove('in'); void cap.offsetWidth; cap.classList.add('in'); }
    if (!m.skip) head.textContent = m.title;
    kin.textContent = m.name || (m.latin ? `Close to ${m.latin}` : ''); kin.hidden = !kin.textContent; text.textContent = m.text;
    $('#film-look').hidden = m.skip || (m.id < 0 && m.fossil < 0);
  }

  /** The star and everything joined to it: where it is and how much room it takes. */
  cast(frame) {
    const { f, i32, stride: S, n, px, py } = frame, at = new Map(); let star = -1;
    for (let i = 0; i < n; i++) if (f[i * S + 11] >= 0) { at.set(i32[i * S + 1], i); if (i32[i * S] === this.scene.id) star = i; }
    if (star < 0) return null;
    const root = (i) => { for (let k = 0; k < 300; k++) { const up = i32[i * S + 28]; if (up < 0 || !at.has(up)) break; i = at.get(up); } return i; }, r0 = root(star);
    let x0 = 0, x1 = 0, y0 = Infinity, y1 = -Infinity; const ids = new Set();
    for (let i = 0; i < n; i++) if (f[i * S + 11] >= 0 && root(i) === r0) { ids.add(i32[i * S]); const d = Camera.wrap(px[i] - px[star]), r = f[i * S + 6]; x0 = Math.min(x0, d - r); x1 = Math.max(x1, d + r); y0 = Math.min(y0, py[i] - r); y1 = Math.max(y1, py[i] + r); }
    return { x: px[star] + (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, ids };
  }

  /** Once per drawn frame. Returns which cells and fossil to outline. */
  update(dt, frame) {
    const { cam, scene: s } = this, now = performance.now();
    const cap = $('#film-cap'); cam.lift = Math.max(cap.offsetHeight + 40, innerHeight - cap.offsetTop - cap.offsetHeight / 2);
    if (now - this.moved > HIDE_AFTER && !$('#film-play').classList.contains('off') && !$('#film-bar').matches(':hover')) document.body.classList.add('idle');
    if (!s) { cam.update(dt); return {}; }
    if (s.skip) cap.querySelector('h2').textContent = `Day ${(Math.floor((frame?.tick || 0) / P.dayLength) + 1).toLocaleString('en-US')}`;
    let x = cam.tx, y = cam.ty, z = cam.tz, found = true; const wide = Math.min(cam.w, cam.h * 1.6);
    if (s.view === 'star') {
      const c = frame && this.cast(frame); if (c) this.box = c; found = !!this.box;
      if (this.box) { const b = this.box; x = b.x; y = b.y; z = Math.min(6.5, Math.max(1.2, Math.min(cam.w * 0.5 / b.w, (cam.h - cam.lift) * 0.5 / b.h))); if (s.kind === 'hunt') z = Math.min(z, wide / 170); }
    } else if (s.view === 'place') { x = s.x; y = s.y; z = wide / s.span; }
    else if (s.view === 'fossil') { const q = this.renderer.fossils.find((k) => k.id === s.fossil); if (q) { const b = q.cells.map((c) => this.renderer.bedded(q, c)); x = b[0][0]; y = b.reduce((a, c) => a + c[1], 0) / b.length; z = Math.min(5, wide / 150); } else found = false; }
    else { x = cam.tx + (calm.matches ? 0 : dt * 9); y = H / 2; z = cam.minZoom; }
    if (!found) { cam.update(dt); return {}; }
    if (s.view !== 'wide' && !calm.matches) { this.push = Math.min(1.14, this.push + dt * 0.011); z *= this.push; } // a slow push in
    // From close up to somewhere far away, cut. Otherwise fly there.
    const far = Math.abs(Camera.wrap(x - cam.x)) * cam.zoom > cam.w * 1.6 || Math.abs(y - cam.y) * cam.zoom > cam.h * 1.8;
    if (!this.cutting && s.n !== this.flown && ((far && cam.zoom > cam.minZoom * 1.6 && s.view !== 'wide') || calm.matches)) { this.cutting = now; $('#film-fade').classList.add('dark'); }
    if (this.cutting && now - this.cutting < 320) { cam.update(dt, 3); return {}; }
    if (this.cutting) { this.cutting = 0; $('#film-fade').classList.remove('dark'); cam.jump(x, y, z); cam.goto(x, y, z); cam.x = cam.tx; cam.y = cam.ty; }
    this.flown = s.n;
    cam.goto(x, y, z);
    if (s.view === 'wide') cam.update(dt, 2.2, 1.6); else cam.update(dt, 3.4, 1.7);
    return { stars: s.view === 'star' && now - this.at < POINT ? this.box.ids : null, fossil: s.fossil };
  }
}
