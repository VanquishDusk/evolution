import { W, H } from './sim/config.js';

const SKY = 90, BED = 90; // how far past the water you can look

export class Camera {
  constructor() { this.x = W / 2; this.y = H / 2; this.zoom = 1; this.tx = this.x; this.ty = this.y; this.tz = 1; this.w = 1; this.h = 1; this.follow = -1; this.lift = 0; }

  resize(w, h) { this.w = w; this.h = h; this.clamp(); }
  get minZoom() { return Math.max(this.w / W, Math.min(this.h / (H + SKY + BED), this.w / 420)); }

  clamp() {
    this.tz = Math.min(14, Math.max(this.minZoom, this.tz));
    const half = this.h / 2 / this.tz, lo = -SKY + half, room = this.tz > this.minZoom * 1.2 ? Math.max(this.lift, 150) : this.lift;
    const hi = H + BED + room / this.tz - half; // room for the controls or panel covering the bottom
    this.ty = lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, this.ty));
  }

  /** Ease toward the target; the world wraps, so always take the short way round. */
  update(dt, glide = 9, zoomGlide = glide) {
    const k = 1 - Math.exp(-dt * glide), kz = 1 - Math.exp(-dt * zoomGlide);
    this.clamp();
    this.x += Camera.wrap(this.tx - this.x) * k; this.y += (this.ty - this.y) * k;
    this.zoom *= Math.pow(this.tz / this.zoom, kz);
  }

  jump(x, y, zoom) { this.x = this.tx = x; this.y = this.ty = y; this.zoom = this.tz = zoom; this.clamp(); this.y = this.ty; this.zoom = this.tz; }
  goto(x, y, zoom) { if (zoom) this.tz = zoom; this.tx = this.x + Camera.wrap(x - this.x); this.ty = y + this.lift / 2 / this.tz; this.clamp(); }
  pan(dx, dy) { this.follow = -1; this.tx -= dx / this.zoom; this.ty -= dy / this.zoom; this.x = this.tx; this.y = this.ty; this.clamp(); this.y = this.ty; }

  /** Zoom while keeping the point under the cursor still. */
  zoomAt(sx, sy, factor) {
    const before = this.tz;
    this.tz = Math.min(14, Math.max(this.minZoom, this.tz * factor));
    if (this.follow < 0) { const f = 1 / before - 1 / this.tz; this.tx += (sx - this.w / 2) * f; this.ty += (sy - this.h / 2) * f; }
    this.clamp();
  }

  toWorld(sx, sy) { return [this.x + (sx - this.w / 2) / this.zoom, this.y + (sy - this.h / 2) / this.zoom]; }
  static wrap(d) { return d - W * Math.round(d / W); }
}
