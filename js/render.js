// Draws the ocean and every visible cell. Each cell's look is read off its body:
// pigments, sulfur grains, reserves, gas, wall and flagella are only there if its genes built them.
import { W, H, CELL, GX, GY, MX, MAX_CELLS } from './sim/config.js';
import { FLOOR_SAMPLES } from './sim/environment.js';
import { Camera } from './camera.js';
import { seaVS, seaFS, cellVS, cellFS, tailVS, tailFS, joinVS, joinFS } from './shaders.js';

const CELL_F = 28, TAIL_F = 12, JOIN_F = 16;

export class Renderer {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }));
    if (!gl) throw new Error('webgl2');
    this.canvas = canvas; this.scale = 1;
    this.sea = this.program(seaVS, seaFS); this.cell = this.program(cellVS, cellFS); this.tail = this.program(tailVS, tailFS); this.join = this.program(joinVS, joinFS); this.where = new Int32Array(MAX_CELLS);
    this.empty = gl.createVertexArray();
    this.cells = this.instances(CELL_F); this.tails = this.instances(TAIL_F); this.joins = this.instances(JOIN_F);
    this.texA = this.texture(); this.texB = this.texture(); this.texFloor = this.texture(); this.texLow = this.texture(); this.air = 0; this.rust = 0;
    this.light = null; this.ready = false;
  }

  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, u };
  }

  instances(floats) {
    const gl = this.gl, vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (let i = 0; i < floats / 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, floats * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    return { vao, vbo, data: new Float32Array(floats * 1024), n: 0, floats };
  }

  room(set, extra) {
    const need = (set.n + extra) * set.floats;
    if (need > set.data.length) { const d = new Float32Array(need * 2); d.set(set.data); set.data = d; }
    return set.data;
  }

  texture() { return this.gl.createTexture(); }

  upload(tex, w, h, internal, format, type, data, filter, wrapS) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  setWorld(floor, vents) {
    const gl = this.gl;
    this.vents = new Float32Array(9); vents.forEach((v, i) => this.vents.set([v.x, v.y, v.power], i * 3));
    this.upload(this.texFloor, FLOOR_SAMPLES, 1, gl.R32F, gl.RED, gl.FLOAT, floor, gl.NEAREST, gl.REPEAT);
  }

  setFields(bytes, { low, air, rust }) {
    const gl = this.gl, half = bytes.length / 2;
    this.light = bytes.subarray(0, half);
    this.upload(this.texA, GX, GY, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, this.light, gl.LINEAR, gl.REPEAT);
    this.upload(this.texB, GX, GY, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bytes.subarray(half), gl.LINEAR, gl.REPEAT);
    this.upload(this.texLow, MX, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, low, gl.LINEAR, gl.REPEAT);
    this.air = air; this.rust = rust;
    this.ready = true;
  }

  resize(cssW, cssH) {
    const d = Math.min(2, window.devicePixelRatio || 1) * this.scale, w = Math.max(1, Math.round(cssW * d)), h = Math.max(1, Math.round(cssH * d));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.ratio = w / cssW;
  }

  /** view: { cam, frame, time, day, mode, selected, species } */
  draw({ cam, frame, time, day, mode, selected, species }) {
    const gl = this.gl;
    if (!this.ready || !this.vents) return;
    this.collect(cam, frame, day, selected, species, mode);
    const vw = this.canvas.width, vh = this.canvas.height, z = cam.zoom * this.ratio;
    gl.viewport(0, 0, vw, vh); gl.disable(gl.BLEND);
    const use = (prog) => { gl.useProgram(prog.p); gl.uniform2f(prog.u.uView, vw, vh); gl.uniform3f(prog.u.uCam, cam.x, cam.y, z); if (prog.u.uTime) gl.uniform1f(prog.u.uTime, time); return prog.u; };
    let u = use(this.sea);
    gl.uniform1f(u.uDay, day); gl.uniform1f(u.uPx, 1 / z); gl.uniform1i(u.uMode, mode); gl.uniform3fv(u.uVents, this.vents);
    gl.uniform2f(u.uPlanet, this.air, this.rust);
    [this.texA, this.texB, this.texFloor, this.texLow].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.uniform1i(u.uA, 0); gl.uniform1i(u.uB, 1); gl.uniform1i(u.uFloor, 2); gl.uniform1i(u.uLow, 3);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE4); // keep later uploads from disturbing bound units
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.tails.n) { use(this.tail); this.flush(this.tails, 32); }
    if (this.joins.n) { use(this.join); this.flush(this.joins, 4); }
    u = use(this.cell); gl.uniform1f(u.uGlow, mode > 0 ? 1 : 0); this.flush(this.cells, 4);
    gl.bindVertexArray(null);
  }

  flush(set, verts) {
    const gl = this.gl;
    gl.bindVertexArray(set.vao); gl.bindBuffer(gl.ARRAY_BUFFER, set.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, set.data.subarray(0, set.n * set.floats), gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, verts, set.n);
  }

  brightness(x, y, day) {
    const L = this.light, c = (Math.max(0, Math.min(GY - 1, (y / CELL) | 0)) * GX + (((x / CELL) | 0) + GX) % GX) * 4;
    const v = (L[c] * L[c] + L[c + 1] * L[c + 1] + L[c + 2] * L[c + 2]) / 195075, hot = L[c + 3] / 255;
    return Math.min(1.12, 0.60 + 0.55 * Math.sqrt(v) * (0.35 + 0.65 * day) + 0.22 * hot);
  }

  collect(cam, frame, day, selected, species, mode) {
    const { cells, tails, joins, where } = this;
    cells.n = tails.n = joins.n = 0;
    if (!frame) return;
    const { n, stride, f, i32, px, py, pa } = frame, hw = cam.w / 2 / cam.zoom + 40, hh = cam.h / 2 / cam.zoom + 40, showTails = cam.zoom > 0.42;
    this.room(cells, n);
    const focus = species >= 0;
    where.fill(-1); for (let i = 0; i < n; i++) where[i32[i * stride + 1]] = i;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
      const o = i * stride, dead = f[o + 11] < 0;
      if ((pass === 0) !== dead) continue;             // the dead drift behind the living
      const dx = Camera.wrap(px[i] - cam.x), y = py[i];
      if (dx > hw || dx < -hw || y < cam.y - hh || y > cam.y + hh) continue;
      const x = cam.x + dx, r = f[o + 6], el = f[o + 7], a = pa[i], id = i32[o], seed = ((id * 0.6180339887) % 1);
      const mark = id === selected ? 2 : !focus || i32[o + 2] === species ? 1 : 0;
      const light = this.brightness(px[i], y, day), d = cells.data, k = cells.n++ * CELL_F;
      d[k] = x; d[k + 1] = y; d[k + 2] = a; d[k + 3] = r;
      d[k + 4] = el; d[k + 5] = dead ? 0 : f[o + 12]; d[k + 6] = f[o + 11]; d[k + 7] = seed;
      d[k + 8] = f[o + 8]; d[k + 9] = f[o + 9]; d[k + 10] = f[o + 10]; d[k + 11] = mark;
      d[k + 12] = f[o + 13]; d[k + 13] = f[o + 14]; d[k + 14] = f[o + 15]; d[k + 15] = f[o + 16];
      d[k + 16] = f[o + 17]; d[k + 17] = f[o + 18]; d[k + 18] = light; d[k + 19] = f[o + 35];
      d[k + 20] = f[o + 29]; d[k + 21] = f[o + 30]; d[k + 22] = f[o + 31]; d[k + 23] = f[o + 32]; d[k + 24] = f[o + 33]; d[k + 25] = f[o + 34];
      const up = dead ? -1 : i32[o + 28], pi = up >= 0 ? where[up] : -1;
      if (pi >= 0 && f[pi * stride + 11] >= 0) {
        const j = this.room(joins, 1), q = joins.n++ * JOIN_F, po = pi * stride, X = x + Camera.wrap(px[pi] - px[i]);
        j[q] = x; j[q + 1] = y; j[q + 2] = X; j[q + 3] = py[pi];
        j[q + 4] = (r / Math.sqrt(el)) * 0.72; j[q + 5] = (f[po + 6] / Math.sqrt(f[po + 7])) * 0.72; j[q + 6] = mode > 0 ? 1 : light; j[q + 7] = mark ? 1 : 0.35;
        for (let z = 0; z < 3; z++) { j[q + 8 + z] = f[o + 8 + z]; j[q + 12 + z] = f[po + 8 + z]; }
      }
      const tn = f[o + 19];
      if (!showTails || dead || !tn) continue;
      const t = this.room(tails, tn), half = r * Math.sqrt(el), wide = r / Math.sqrt(el);
      for (let j = 0; j < tn; j++) {
        const pw = f[o + 21 + j * 2], back = f[o + 20 + j * 2] + Math.PI, q = tails.n++ * TAIL_F;
        const lx = Math.cos(back) * half * 0.94, ly = Math.sin(back) * wide * 0.94, ca = Math.cos(a), sa = Math.sin(a);
        t[q] = x + lx * ca - ly * sa; t[q + 1] = y + lx * sa + ly * ca; t[q + 2] = a + back; t[q + 3] = r * (1.1 + Math.min(2.6, pw * 34));
        t[q + 4] = Math.min(0.9, 0.22 + pw * 5) * (r / 6); t[q + 5] = 7 + Math.min(16, pw * 220); t[q + 6] = seed * 6.28 + j; t[q + 7] = mark ? 1 : 0.25;
        const l = mode > 0 ? 1 : light;
        t[q + 8] = (f[o + 8] * 0.6 + 0.34) * l; t[q + 9] = (f[o + 9] * 0.6 + 0.34) * l; t[q + 10] = (f[o + 10] * 0.6 + 0.34) * l; t[q + 11] = 0.78;
      }
    }
  }
}
