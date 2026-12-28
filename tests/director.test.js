import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../js/sim/world.js';
import { Director } from '../js/director.js';

/** Play the documentary without a screen: a tenth of a second at a time, at the pace it asks for. */
function play(w, seconds, d = new Director(w)) {
  const said = []; let owed = 0;
  for (let t = 0; t < seconds && !d.over; t += 0.1) {
    for (owed += 3 * d.speed; owed >= 1; owed--) w.step();
    const m = d.update(0.1); if (m) said.push({ t, ...m, there: m.id < 0 || w.find(m.id) >= 0 });
  }
  return { d, said };
}
const print = (w) => { let h = 0; for (let i = 0; i < w.top; i++) h = (h * 31 + w.state[i] * 7 + Math.round((w.x[i] + w.y[i] * 3 + w.m[i]) * 1e4)) % 1e15; return [w.tick, w.alive, w.births, w.deaths, h].join(); };

test('filming a world never changes what happens in it', () => {
  const a = new World(5), b = new World(5); play(a, 60);
  while (b.tick < a.tick) b.step();
  assert.ok(a.tick > 5000); assert.equal(print(a), print(b));
});

test('scenes follow living things, move on, and say something sensible', () => {
  const w = new World(2), { said } = play(w, 110), scenes = said.filter((m) => !m.skip);
  assert.equal(said[0].kind, 'opening');
  assert.ok(new Set(scenes.map((m) => m.n)).size >= 6 && new Set(scenes.map((m) => m.kind)).size >= 3, 'some variety');
  for (const m of scenes) {
    assert.ok(m.title && /[.!]$/.test(m.text), JSON.stringify(m)); assert.doesNotMatch(m.title + m.text, /undefined|NaN|null|Infinity| a [AEIO][a-z]+ [a-z]/);
    if (m.view === 'star' && !/died|Extinct/.test(m.title)) assert.ok(m.there, `the star of "${m.title}" is alive`);
    if (m.view === 'place') assert.ok(m.span > 50 && m.x >= 0 && m.y >= 0);
  }
  const jumps = said.filter((m) => m.skip); assert.ok(jumps.length >= 3, 'time jumps ahead between scenes');
});

test('when life dies out, the film says so and then ends', () => {
  const w = new World(3), d = new Director(w); play(w, 3, d);
  w.bodies.clear(); for (let i = 0; i < w.top; i++) if (w.state[i] === 1) { w.bodyOf[i] = null; w.state[i] = 2; w.alive--; w.corpses++; }
  const { said } = play(w, 30, d);
  assert.equal(said.at(-1).title, 'Life has died out'); assert.ok(d.over);
});
