import { Camera } from './camera.js';
import { Renderer } from './render.js';
import { Panels } from './ui.js';
import { Tree } from './tree.js';
import { Film } from './film.js';
import { MAX_CELLS, W, H } from './sim/config.js';

const STRIDE = 36; // must match js/worker.js
const $ = (s) => document.querySelector(s);
const canvas = $('#sea'), cam = new Camera();

function note(text, action, fn) {
  const n = $('#note'); n.hidden = false; n.querySelector('p').textContent = text;
  const b = n.querySelector('button'); b.textContent = action; b.onclick = () => { n.hidden = true; fn?.(); };
}

let renderer;
try { renderer = new Renderer(canvas); } catch (e) {
  console.error(e);
  note('This needs WebGL 2, which this browser has turned off or does not support. Try a current version of Chrome, Firefox or Safari.', 'Try again', () => location.reload());
  throw e;
}

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onerror = (e) => { console.error(e.message); note('The simulation stopped because of an error.', 'Restart', () => location.reload()); };

let epoch = 0, frame = null, selected = -1, focus = -1, speed = 1, paused = false, mode = 0, shownDay = 1, worldInfo = null, ended = false;
const slotId = new Int32Array(MAX_CELLS), slotX = new Float32Array(MAX_CELLS), slotY = new Float32Array(MAX_CELLS), slotA = new Float32Array(MAX_CELLS);
let arrived = 0, gap = 33, fossil = -1, digging = false;

const ui = new Panels({
  tree(id) { tree.show(id); },
  focus(id) {
    focus = id;
    if (id < 0 || !frame) return;
    // Fly to the member nearest the middle of the view.
    let best = -1, bd = Infinity;
    for (let i = 0; i < frame.n; i++) { const o = i * STRIDE; if (frame.i32[o + 2] !== id || frame.f[o + 11] < 0) continue; const d = Camera.wrap(frame.f[o + 3] - cam.x) ** 2 + (frame.f[o + 4] - cam.y) ** 2; if (d < bd) { bd = d; best = o; } }
    if (best >= 0) { cam.follow = -1; ui.following(false); cam.goto(frame.f[best + 3], frame.f[best + 4], Math.max(cam.tz, 1.6)); }
  },
  pick(id) { select(id); },
  follow() { cam.follow = cam.follow < 0 ? selected : -1; ui.following(cam.follow >= 0); },
});

const tree = new Tree({
  open(on) { worker.postMessage({ t: 'tree', on }); },
  find(id) { ui.focus = -1; ui.showSpecies(id); },
  fossil(id) { dig(id, true); },
});

const film = new Film(cam, renderer, {
  filming(on) {
    if (on) { $('#note').hidden = true; select(-1); dig(-1); focus = ui.focus = -1; }
    worker.postMessage({ t: 'film', on }); if (on) setSpeed(1); else { speed = 1; setSpeed(); }
    if (!on && ended) extinct();
  },
  next() { if (paused) setSpeed(1); worker.postMessage({ t: 'next' }); },
  pause() { paused = !paused; setSpeed(); },
  inspect(id) { ui.show('cell'); select(id); },
  fossil(id) { dig(id, true); },
});
/** Any move of your own hands you the camera. */
function takeOver() {
  if (!film.live) return;
  film.stop(); note('You have the camera now.', 'Back to the documentary', () => film.start());
  const n = $('#note').querySelector('p').textContent; setTimeout(() => { if ($('#note').querySelector('p').textContent === n) $('#note').hidden = true; }, 7000);
}
const extinct = () => note('Life has gone extinct in this world.', 'New world', () => start(randomSeed()));

/** Look at a fossil, or put it back with -1. */
function dig(id, fly = false) {
  fossil = id; digging = id >= 0;
  if (id >= 0) { select(-1); if (!ended) $('#note').hidden = true; } else ui.fossil(null);
  worker.postMessage({ t: 'fossil', id });
  const f = fly && renderer.fossils.find((q) => q.id === id);
  if (f) { cam.follow = -1; const [x, y] = renderer.bedded(f, f.cells[0]); cam.goto(x, y - 20, 3.2); }
}

function start(seed) {
  epoch++; frame = null; film.scene = null; ended = false; slotId.fill(0); dig(-1); select(-1); focus = -1; ui.reset(); tree.reset(); renderer.ready = false;
  history.replaceState(null, '', `?seed=${seed}`);
  worker.postMessage({ t: 'start', seed, epoch });
}

function setSpeed(v) {
  if (v !== undefined) { speed = v; paused = false; }
  worker.postMessage({ t: 'speed', v: paused ? 0 : speed });
  film.paused(paused); $('#play').classList.toggle('off', paused); $('#play').setAttribute('aria-label', paused ? 'Play' : 'Pause');
  for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', !paused && (b.dataset.speed === 'max' ? Infinity : +b.dataset.speed) === speed);
}

function select(id) {
  if (id >= 0 && fossil >= 0) dig(-1);
  selected = id; cam.follow = id;
  worker.postMessage({ t: 'select', id }); ui.select(id);
  if (id >= 0 && !ended) $('#note').hidden = true;
}

worker.onmessage = ({ data: m }) => {
  if (m.t === 'frame') {
    if (m.epoch !== epoch) { worker.postMessage({ t: 'buffer', buffer: m.buffer }, [m.buffer]); return; }
    receive(m); return;
  }
  if (m.epoch !== epoch) return;
  if (m.t === 'world') {
    worldInfo = m; renderer.setWorld(m.floor, m.vents);
    const v = m.vents[0]; cam.jump(v.x, v.y - 70, Math.max(cam.minZoom, Math.min(cam.w, cam.h * 1.5) / 420));
  } else if (m.t === 'fields') renderer.setFields(m.data, m);
  else if (m.t === 'rock') renderer.setRock(m, (performance.now() / 1000) % 3600);
  else if (m.t === 'tree') tree.update(m.data);
  else if (m.t === 'fossil') { if (m.id === fossil) { ui.fossil(m.info, digging); digging = false; if (!m.info) fossil = -1; } }
  else if (m.t === 'body') ui.body(m);
  else if (m.t === 'scene') film.show(m);
  else if (m.t === 'over') { if (film.live) start(randomSeed()); }
  else if (m.t === 'info') {
    ui.info(m);
    if (m.census.pop === 0 && !ended) { ended = true; if (!film.live) extinct(); }
  }
};

// Frames arrive about 30 times a second; keep the last positions so motion can be smoothed between them.
function receive(m) {
  if (frame) worker.postMessage({ t: 'buffer', buffer: frame.f.buffer }, [frame.f.buffer]);
  const f = new Float32Array(m.buffer), i32 = new Int32Array(m.buffer), n = m.n;
  const fr = { n, stride: STRIDE, f, i32, tick: m.tick, day: m.day, x0: new Float32Array(n), y0: new Float32Array(n), a0: new Float32Array(n), px: new Float32Array(n), py: new Float32Array(n), pa: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, s = i32[o + 1], known = slotId[s] === i32[o];
    fr.x0[i] = known ? slotX[s] : f[o + 3]; fr.y0[i] = known ? slotY[s] : f[o + 4]; fr.a0[i] = known ? slotA[s] : f[o + 5];
    slotId[s] = i32[o]; slotX[s] = f[o + 3]; slotY[s] = f[o + 4]; slotA[s] = f[o + 5];
  }
  const now = performance.now();
  if (arrived) gap += (Math.min(200, now - arrived) - gap) * 0.2;
  arrived = now; frame = fr;
}

function blend(now) {
  const { n, f, x0, y0, a0, px, py, pa } = frame, t = Math.min(1, (now - arrived) / Math.max(16, gap));
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, x = x0[i] + Camera.wrap(f[o + 3] - x0[i]) * t;
    px[i] = x < 0 ? x + W : x >= W ? x - W : x; py[i] = y0[i] + (f[o + 4] - y0[i]) * t; pa[i] = a0[i] + (f[o + 5] - a0[i]) * t;
  }
}

let before = performance.now(), slow = 0;
function tick(now) {
  const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (frame) {
    blend(now);
    // Smoothing the daylight also averages out the flicker when days fly past.
    shownDay += (frame.day - shownDay) * (1 - Math.exp(-dt * 1.1));
    if (!film.live && cam.follow >= 0) for (let i = 0; i < frame.n; i++) if (frame.i32[i * STRIDE] === cam.follow) {
      if (frame.f[i * STRIDE + 11] < 0) { cam.follow = -1; break; }
      cam.goto(frame.px[i], frame.py[i], Math.max(cam.tz, 2)); break;
    }
  }
  let stars = null, print = fossil;
  if (film.live) ({ stars = null, fossil: print = -1 } = film.update(dt, frame));
  else { cam.lift = innerWidth <= 760 && !document.body.classList.contains('closed') ? cam.h - $('#panel').offsetTop : 0; cam.update(dt); }
  // If the graphics card struggles, draw at a lower resolution rather than stutter.
  slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 0.5);
  if (slow > 45 && renderer.scale > 0.5) { renderer.scale *= 0.8; slow = 0; }
  renderer.resize(cam.w, cam.h);
  renderer.draw({ cam, frame, time: (now / 1000) % 3600, day: shownDay, mode, selected, stars, species: focus, fossil: print });
  requestAnimationFrame(tick);
}

// --- looking around ---
const touches = new Map(); let moved = 0, pinch = 0;
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 1) moved = 0; else moved = 99; pinch = 0; canvas.classList.add('drag'); };
canvas.onpointermove = (e) => {
  const p = touches.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
  moved += Math.abs(dx) + Math.abs(dy);
  p[0] = e.clientX; p[1] = e.clientY;
  if (film.live) { if (moved > 6) takeOver(); else return; }
  if (touches.size === 1) { if (moved > 6) { cam.pan(dx, dy); ui.following(false); } return; }
  const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  cam.pan(dx / 2, dy / 2); ui.following(false);
  if (pinch) { cam.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); cam.zoom = cam.tz; cam.x = cam.tx; cam.y = cam.ty; }
  pinch = d;
};
const lift = (e) => {
  if (!touches.delete(e.pointerId)) return;
  pinch = 0; if (!touches.size) canvas.classList.remove('drag');
  if (e.type === 'pointerup' && moved <= 6 && !touches.size) pickAt(e.clientX, e.clientY);
};
canvas.onpointerup = lift; canvas.onpointercancel = lift;
canvas.addEventListener('wheel', (e) => { e.preventDefault(); takeOver(); cam.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0016))); }, { passive: false });

function pickAt(sx, sy) {
  if (!frame || film.live) return; // while filming, a tap only brings back the controls
  const [x, y] = cam.toWorld(sx, sy); let best = -1, bd = Infinity;
  for (let i = 0; i < frame.n; i++) {
    const o = i * STRIDE; if (frame.f[o + 11] < 0) continue;
    const d = Math.hypot(Camera.wrap(frame.px[i] - x), frame.py[i] - y) - frame.f[o + 6];
    if (d < bd) { bd = d; best = frame.i32[o]; }
  }
  const old = y > renderer.floorAt(x) - 2 && bd > 0 ? renderer.fossilAt(x, y, 12 / cam.zoom) : null;
  if (old) dig(old.id); else if (bd < 14 / cam.zoom) select(best); else { if (selected >= 0) select(-1); if (fossil >= 0) dig(-1); }
}

// --- controls ---
const randomSeed = () => 1 + Math.floor(Math.random() * 999999);
$('#play').onclick = () => { paused = !paused; setSpeed(); };
for (const b of document.querySelectorAll('[data-speed]')) b.onclick = () => setSpeed(b.dataset.speed === 'max' ? Infinity : +b.dataset.speed);
$('#view').onchange = (e) => { mode = +e.target.value; };
$('#fit').onclick = () => { cam.follow = -1; ui.following(false); cam.goto(cam.x, H / 2, cam.minZoom); };
$('#film-open').onclick = (e) => { film.start(); if (!e.detail) $('#film-next').focus(); }; // opened from the keyboard: keep the focus on the controls
$('#tree-open').onclick = () => tree.show(selected >= 0 ? ui.last?.selected?.kin ?? -1 : -1);
$('#fresh').onclick = () => { $('#seed').value = randomSeed(); $('#new').returnValue = ''; $('#new').showModal(); };
$('#dice').onclick = () => { $('#seed').value = randomSeed(); };
$('#cancel').onclick = () => $('#new').close('');
$('#new').onclose = () => { if ($('#new').returnValue === 'go') { $('#note').hidden = true; start(+$('#seed').value); if (paused) setSpeed(speed); } };
addEventListener('keydown', (e) => {
  if (tree.open || e.target.closest('input, select, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
  const step = 60, k = e.key;
  if (film.live) {
    if (k === 'Escape' || k === 'd') { film.stop(); return; }
    if (k === 'n') { film.on.next(); return; }
    if (k === ' ' && !e.target.closest('button')) { e.preventDefault(); film.on.pause(); return; }
    if (!/^([1234+=t-]|Arrow.*)$/.test(k)) return;
    takeOver();
  } else if (k === 'd') { film.start(); return; }
  if (k === ' ' && !e.target.closest('button, summary')) { e.preventDefault(); $('#play').click(); }
  else if ('1234'.includes(k)) setSpeed([1, 4, 16, Infinity][+k - 1]);
  else if (k === '+' || k === '=') cam.zoomAt(cam.w / 2, cam.h / 2, 1.3); else if (k === '-') cam.zoomAt(cam.w / 2, cam.h / 2, 1 / 1.3);
  else if (k === 'ArrowLeft') cam.pan(step, 0); else if (k === 'ArrowRight') cam.pan(-step, 0); else if (k === 'ArrowUp') cam.pan(0, step); else if (k === 'ArrowDown') cam.pan(0, -step);
  else if (k === 't') tree.show();
  else if (k === 'Escape') { if (selected >= 0) select(-1); if (fossil >= 0) dig(-1); }
});
const fit = () => cam.resize(innerWidth, innerHeight);
addEventListener('resize', fit); fit();
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); note('The graphics card reset.', 'Reload', () => location.reload()); });

for (let i = 0; i < 3; i++) { const b = new ArrayBuffer(400 * STRIDE * 4); worker.postMessage({ t: 'buffer', buffer: b }, [b]); }
const asked = parseInt(new URLSearchParams(location.search).get('seed'), 10);
start(asked > 0 && asked < 1e9 ? asked : randomSeed());
setSpeed(1);
note('Everything here descends from one kind of cell. Tap any cell to read its DNA, or start the documentary and let the camera find the action.', 'Got it');
requestAnimationFrame(tick);
