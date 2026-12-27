// The non-living world: sea floor, vents, currents, light, heat and chemistry.
import { W, H, CELL, GX, GY, MX, P } from './config.js';

const N = GX * GY;
export const FLOOR_SAMPLES = 640;
const FIELD_STEP = 4;

export class Environment {
  constructor(rng) {
    this.rng = rng;
    this.floor = new Float32Array(FLOOR_SAMPLES);
    this.solid = new Uint8Array(N);
    this.mineral = new Float32Array(N);
    this.organic = new Float32Array(N);
    this.sulfide = new Float32Array(N);
    this.temp = new Float32Array(N); this.temp0 = new Float32Array(N);
    this.oxygen = new Float32Array(N); this.iron = new Float32Array(N);
    this.mat = new Float32Array(MX);      // food lying on the sea floor
    this.bed = new Int32Array(GX); this.matTop = new Float32Array(GX);
    this.ice = new Float32Array(GX); this.open = new Float32Array(GX).fill(1);
    this.rock = P.rock0; this.flour = 0;  // minerals in rock, and ground up under ice
    this.airO2 = 0; this.rust = 0; this.co2 = 0.75; this.volcano = 1; this.warm = 0.03; this.cover = 0; this.buried = 0;
    this.pole = rng() * 6.2832;
    this.light = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    this.scent = new Float32Array(N); // smell of living cells, spreading and fading
    this.uv = new Float32Array(GY);
    this.shade = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    this.psi = new Float32Array(GX * (GY + 1));
    this.fx = new Float32Array(N); // flow through the left face of each square
    this.fy = new Float32Array(N); // flow through the top face of each square
    this.next = new Float32Array(N);
    this.day = 1;
    this.buildFloor();
    this.findBed();
    this.buildTemperature();
    this.updateFlow(0);
    let water = 0;
    for (let i = 0; i < N; i++) if (!this.solid[i]) { water++; this.mineral[i] = P.mineral0; this.organic[i] = P.organic0; this.iron[i] = P.iron0; }
    this.water = water;
    for (let i = 0; i < 1500; i++) this.stepFields(); // let the vents smoke for a while before life begins
    this.updateLight(0);
  }

  buildFloor() {
    const { rng, floor } = this, wave = [];
    for (let k = 1; k <= 9; k++) wave.push([k, rng() * 6.283, (k < 3 ? 26 : 58 / k) * (0.6 + rng() * 0.8)]);
    const shelf = rng() * W, shelfW = 330 + rng() * 120, shelfTop = 190 + rng() * 60;
    const mount = shelf + W * (0.42 + rng() * 0.16), mountTop = 330 + rng() * 220;
    const wrap = (d) => d - W * Math.round(d / W);
    for (let i = 0; i < FLOOR_SAMPLES; i++) {
      const x = (i / FLOOR_SAMPLES) * W;
      let y = 1090;
      for (const [k, ph, a] of wave) y += a * Math.sin((k * x * 6.283) / W + ph);
      const s = 1 / (1 + Math.exp((Math.abs(wrap(x - shelf)) - shelfW) / 48));
      y = y * (1 - s) + (shelfTop + 22 * Math.sin(x / 41) + 14 * Math.sin(x / 17)) * s;
      const m = Math.exp(-Math.pow(wrap(x - mount) / 120, 2));
      y = y * (1 - m) + Math.min(y, mountTop) * m;
      y += 5 * Math.sin(x / 13 + 1.3) + 3 * Math.sin(x / 5.1);
      floor[i] = Math.min(H - 50, Math.max(150, y));
    }
    // One vent sits on the seamount, a bridge between the dark and the light; the rest open in the deepest places.
    const spots = Array.from({ length: 300 }, () => rng() * W).sort((a, b) => this.floorAt(b) - this.floorAt(a));
    this.vents = [];
    const summit = { x: ((mount % W) + W) % W, y: 0, power: 0.75 + rng() * 0.3 };
    const taken = (x, gap) => [...this.vents, summit].some((v) => Math.abs(wrap(v.x - x)) <= gap);
    for (const gap of [520, 300, 120]) for (const x of spots) {
      if (this.vents.length >= P.ventCount - 1) break;
      if (!taken(x, gap)) this.vents.push({ x, y: 0, power: 0.75 + rng() * 0.5 });
    }
    this.vents.push(summit);
    for (const v of this.vents) {
      for (let i = 0; i < FLOOR_SAMPLES; i++) {
        const d = wrap((i / FLOOR_SAMPLES) * W - v.x);
        floor[i] -= 46 * v.power * Math.exp(-Math.pow(d / 15, 2)) + 20 * Math.exp(-Math.pow(d / 60, 2));
      }
      v.y = this.floorAt(v.x);
    }
    for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
      this.solid[gy * GX + gx] = (gy + 0.5) * CELL > this.floorAt((gx + 0.5) * CELL) ? 1 : 0;
    }
    for (const v of this.vents) {
      const gx = Math.floor(v.x / CELL) % GX;
      let gy = Math.min(GY - 1, Math.floor(v.y / CELL));
      while (gy > 0 && this.solid[gy * GX + gx]) gy--;
      v.cell = gy * GX + gx;
    }
  }

  /** Bottom water square of each column, and how high the rock reaches in it. */
  findBed() {
    for (let gx = 0; gx < GX; gx++) {
      let gy = GY - 1; while (gy > 0 && this.solid[gy * GX + gx]) gy--;
      this.bed[gx] = gy * GX + gx;
      let top = H; for (let x = 0; x <= CELL; x += 2) top = Math.min(top, this.floorAt(gx * CELL + x));
      this.matTop[gx] = top;
    }
  }

  /** Oxygen in the air, where 1 is about today's level. */
  get air() { return this.airO2 / P.airSize; }

  /**
   * The planet's thermostat. Volcanoes add carbon dioxide and warm rain removes it. Methane made by
   * life keeps a world without oxygen warm. Ice reflects sunlight, so a cold spell can feed itself.
   */
  stepClimate(dt, alive) {
    const { rng } = this, k = dt / P.carbonTime;
    this.volcano += (1 - this.volcano) * dt / 16000 + rng.normal() * 0.028 * Math.sqrt(dt / 60);
    this.volcano = Math.min(2.2, Math.max(0.25, this.volcano));
    const rain = Math.pow(this.co2, 0.3) * Math.exp(3.2 * this.warm) * (1 - 0.92 * this.cover);
    this.co2 = Math.max(0.05, this.co2 + k * (this.volcano - rain));
    const methane = P.methane * Math.min(1, alive / 300) / (1 + this.air / 0.03);
    const target = P.greenhouse * Math.log(this.co2) + methane - P.coolBias - P.albedo * this.cover;
    this.warm += (target - this.warm) * Math.min(1, dt / 900);
    const want = Math.min(1, Math.max(0, (-this.warm - 0.05) / 0.11));
    this.cover += (want - this.cover) * Math.min(1, dt / 2200);
    for (let gx = 0; gx < GX; gx++) {
      const lat = 0.5 + 0.5 * Math.cos((gx / GX) * 6.2832 - this.pole); // coldest at the pole, last to freeze opposite
      this.ice[gx] = this.cover < 0.02 ? 0 : Math.min(1, Math.max(0, (this.cover * 0.9 - (1 - lat)) * 7));
      this.open[gx] = 1 - 0.93 * this.ice[gx];
    }
    for (let gy = 0, c = 0; gy < GY; gy++) { const w = this.warm * (0.35 + 0.65 * Math.exp((-gy * CELL) / 320)); for (let gx = 0; gx < GX; gx++, c++) this.temp[c] = Math.max(0, this.temp0[c] + w); }
    // Rain on bare rock feeds the sea; ice grinds rock to flour that washes in when it melts.
    let out = Math.min(this.rock, this.rock * P.weathering * dt * Math.exp(3.2 * this.warm) * (1 - 0.95 * this.cover));
    this.rock -= out;
    const grind = Math.min(this.rock, this.rock * P.weathering * 0.8 * dt * this.cover); this.rock -= grind; this.flour += grind;
    const wash = this.flour * Math.min(1, dt / 5000) * Math.max(0, 1 - this.cover * 2.2); this.flour -= wash; out += wash;
    for (let gx = 0; gx < GX; gx++) this.mineral[gx] += out / GX;
    this.airO2 = Math.max(0, this.airO2 - P.airSink * dt * this.volcano * this.air / (0.02 + this.air));
  }

  /** Dead matter settles onto the floor, where it is stirred up, rots, or is buried. */
  stepFloor(dt) {
    const { mat, bed, organic, mineral, oxygen } = this, per = MX / GX;
    for (let gx = 0; gx < GX; gx++) {
      const c = bed[gx], fall = organic[c] * P.settle * dt; organic[c] -= fall;
      for (let k = gx * per; k < (gx + 1) * per; k++) {
        const q = mat[k], up = q * P.stirUp * dt, rot = q * P.floorRot * dt * (0.4 + 1.6 * Math.min(1, oxygen[c])), sunk = q * P.burial * dt;
        mat[k] = q + fall / per - up - rot - sunk;
        organic[c] += up; mineral[c] += rot; this.rock += sunk; this.buried += sunk;
        oxygen[c] = Math.max(0, oxygen[c] - rot * P.oxygenPer);
      }
    }
  }

  floorAt(x) {
    let f = (x / W) * FLOOR_SAMPLES;
    f -= FLOOR_SAMPLES * Math.floor(f / FLOOR_SAMPLES);
    const i = f | 0, t = f - i, j = i + 1 === FLOOR_SAMPLES ? 0 : i + 1;
    return this.floor[i] * (1 - t) + this.floor[j] * t;
  }

  buildTemperature() {
    for (let gy = 0; gy < GY; gy++) for (let gx = 0; gx < GX; gx++) {
      const x = (gx + 0.5) * CELL, y = (gy + 0.5) * CELL;
      let t = 0.16 + 0.36 * Math.exp(-y / 230);
      for (const v of this.vents) {
        const dx = x - v.x - W * Math.round((x - v.x) / W), dy = v.y - y; // dy > 0 above the vent
        const wide = 46 + Math.max(0, dy) * 0.22, tall = dy > 0 ? 170 : 45;
        t += 0.78 * v.power * Math.exp(-(dx * dx) / (wide * wide)) * Math.exp(-(dy * dy) / (tall * tall));
      }
      this.temp[gy * GX + gx] = this.temp0[gy * GX + gx] = Math.min(1.1, t);
    }
  }

  // Currents come from a stream function, so water is never created or destroyed.
  updateFlow(tick) {
    const { psi, fx, fy, solid } = this, t = tick / 5200;
    for (let j = 0; j <= GY; j++) for (let i = 0; i < GX; i++) {
      const x = i * CELL, y = j * CELL, fl = this.floorAt(x), d = y / fl;
      if (d <= 0 || d >= 1) { psi[j * GX + i] = 0; continue; }
      const u = (x / W) * 6.2832;
      let s = Math.sin(3 * u + 1.3 * Math.sin(t * 1.7)) * 0.75 + Math.sin(5 * u - t * 2.3 + 2 * d) * 0.45 + 0.55 * Math.sin(2 * u + t) * Math.cos(d * 5 + t * 1.1);
      s *= 75 * P.flow;
      for (const v of this.vents) {
        const dx = x - v.x - W * Math.round((x - v.x) / W);
        s += 30 * v.power * (dx / 60) * Math.exp(-(dx * dx) / 9000) * Math.min(1, d * 1.6);
      }
      psi[j * GX + i] = s * Math.sin(Math.PI * Math.sqrt(d));
    }
    // Rock blocks flow: corners touching rock carry no stream.
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) if (solid[j * GX + i]) {
      const r = i + 1 === GX ? 0 : i + 1;
      psi[j * GX + i] = psi[j * GX + r] = psi[(j + 1) * GX + i] = psi[(j + 1) * GX + r] = 0;
    }
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const r = i + 1 === GX ? 0 : i + 1, a = psi[j * GX + i];
      fx[j * GX + i] = (psi[(j + 1) * GX + i] - a) / CELL;
      fy[j * GX + i] = -(psi[j * GX + r] - a) / CELL;
    }
  }

  // Beer-Lambert light: each square dims the ones beneath it, and pigments cast coloured shade.
  updateLight(tick) {
    const { light, shade, solid, uv } = this;
    const s = Math.sin((tick / P.dayLength) * 6.2832);
    this.day = Math.min(1, Math.max(0, 0.5 + s * 1.1));
    for (let gy = 0; gy < GY; gy++) uv[gy] = Math.exp(-P.uvAbsorb * (gy + 0.5) * CELL) / (1 + 9 * this.air); // oxygen makes ozone
    for (let b = 0; b < 3; b++) {
      const L = light[b], S = shade[b], kw = P.waterAbsorb[b] * CELL, ks = P.biomassShade / CELL;
      for (let gx = 0; gx < GX; gx++) {
        let I = this.open[gx]; // share of daylight that gets this far; multiply by .day for the actual light
        for (let gy = 0; gy < GY; gy++) {
          const c = gy * GX + gx;
          if (solid[c]) { L[c] = 0; I = 0; continue; }
          const k = kw + ks * S[c];
          L[c] = I * Math.exp(-k * 0.5);
          I *= Math.exp(-k);
        }
      }
    }
  }

  stepFields() {
    this.transport(this.mineral, 0);
    this.transport(this.organic, P.organicSink);
    this.transport(this.sulfide, 0);
    this.transport(this.oxygen, 0);
    this.transport(this.iron, 0);
    const { mineral, organic, sulfide, oxygen, iron, open } = this, keep = 1 - P.sulfideLoss * FIELD_STEP, rot = P.organicBreakdown * FIELD_STEP;
    for (let i = 0; i < N; i++) {
      sulfide[i] *= keep;
      const r = organic[i] * rot;
      organic[i] -= r; mineral[i] += r;
      const o = oxygen[i];
      if (o > 0) { // iron rusts and sulfide burns wherever oxygen reaches
        const a = 0.35 * Math.min(o, iron[i]), b = 0.25 * Math.min(o - a, sulfide[i]);
        iron[i] -= a; this.rust += a; sulfide[i] -= b;
        oxygen[i] = Math.max(0, o - a - b - r * P.oxygenPer);
      }
    }
    for (let gx = 0; gx < GX; gx++) { // surface water breathes with the air, except under ice
      const q = Math.max(-this.airO2 / GX, (oxygen[gx] - this.air) * P.airExchange * FIELD_STEP * open[gx]);
      oxygen[gx] -= q; this.airO2 += q;
    }
    this.stepFloor(FIELD_STEP);
    for (const v of this.vents) { sulfide[v.cell] += P.ventSulfide * v.power * FIELD_STEP; iron[v.cell] += P.ventIron * v.power * FIELD_STEP; }
  }

  // Upwind transport + diffusion written as fluxes between squares, so matter is conserved exactly.
  transport(F, sink) {
    const { fx, fy, solid, next } = this;
    const k = FIELD_STEP / CELL, D = (P.diffusion * FIELD_STEP) / (CELL * CELL);
    next.set(F);
    for (let j = 0; j < GY; j++) {
      const row = j * GX;
      for (let i = 0; i < GX; i++) {
        const c = row + i;
        if (solid[c]) continue;
        const l = i === 0 ? row + GX - 1 : c - 1;
        if (!solid[l]) {
          const u = fx[c] * k, q = (u > 0 ? u * F[l] : u * F[c]) + D * (F[l] - F[c]);
          next[c] += q; next[l] -= q;
        }
        if (j > 0) {
          const t = c - GX;
          if (!solid[t]) {
            const v = (fy[c] + sink) * k, q = (v > 0 ? v * F[t] : v * F[c]) + D * (F[t] - F[c]);
            next[c] += q; next[t] -= q;
          }
        }
      }
    }
    F.set(next);
  }

  /** Smooth lookup between grid squares; rock is ignored. */
  sample(F, x, y) {
    let fx = x / CELL - 0.5, fy = y / CELL - 0.5;
    let i = Math.floor(fx), j = Math.floor(fy);
    const tx = fx - i, ty = fy - j;
    const i0 = (i + GX) % GX, i1 = (i + 1 + GX) % GX;
    const j0 = j < 0 ? 0 : j >= GY ? GY - 1 : j, j1 = j + 1 < 0 ? 0 : j + 1 >= GY ? GY - 1 : j + 1;
    const a = j0 * GX + i0, b = j0 * GX + i1, c = j1 * GX + i0, d = j1 * GX + i1, s = this.solid;
    let w = 0, v = 0, k;
    if (!s[a]) { k = (1 - tx) * (1 - ty); w += k; v += k * F[a]; }
    if (!s[b]) { k = tx * (1 - ty); w += k; v += k * F[b]; }
    if (!s[c]) { k = (1 - tx) * ty; w += k; v += k * F[c]; }
    if (!s[d]) { k = tx * ty; w += k; v += k * F[d]; }
    return w > 1e-6 ? v / w : 0;
  }
}
export { FIELD_STEP };
