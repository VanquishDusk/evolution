import { W, H, GX, GY } from './sim/config.js';

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const float WW = ${W}.0, HH = ${H}.0; const vec2 GRID = vec2(${GX}.0, ${GY}.0);
`;
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

export const seaVS = HEAD + `void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;

export const seaFS = HEAD + NOISE + `
uniform vec2 uView; uniform vec3 uCam; uniform float uTime, uDay, uPx; uniform int uMode;
uniform sampler2D uA, uB, uFloor, uLow, uStrata; uniform vec4 uSlide; uniform vec2 uRock, uPlanet; // oxygen in the air, iron rusted so far
uniform vec3 uVents[3];
out vec4 o;
float floorAt(float x) {
  float f = fract(x / WW) * 640.0; int i = int(f);
  return mix(texelFetch(uFloor, ivec2(i, 0), 0).r, texelFetch(uFloor, ivec2((i + 1) % 640, 0), 0).r, fract(f));
}
vec3 ramp(float v, vec3 c) { return mix(vec3(0.015, 0.035, 0.045), c, v) + smoothstep(0.75, 1.0, v) * 0.18; }
// Tiny drifting specks: the dead matter actually present in that patch of water.
float specks(vec2 p, float size, float amount, float t) {
  p += vec2(t * 2.0, -t * 3.2); vec2 c = floor(p / size), f = p / size - c; float h = hash(c);
  if (h > amount) return 0.0;
  vec2 at = 0.2 + 0.6 * vec2(hash(c + 3.7), hash(c + 9.1)) + 0.1 * vec2(sin(t * 0.7 + h * 40.0), cos(t * 0.6 + h * 70.0));
  float d = length(f - at) * size, r = 0.35 + 0.8 * hash(c + 5.5);
  return smoothstep(r + uPx, r - uPx * 0.3, d) * (0.35 + 0.65 * hash(c + 1.3));
}
void main() {
  vec2 s = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
  vec2 w = uCam.xy + (s - uView * 0.5) / uCam.z;
  float fl = floorAt(w.x);
  float wave = sin(w.x * 0.045 + uTime * 0.9) * 1.6 + sin(w.x * 0.021 - uTime * 0.6) * 2.2 + sin(w.x * 0.11 + uTime * 1.7) * 0.5;
  vec2 uv = vec2(w.x / WW, w.y / HH);
  vec4 a = texture(uA, uv), b = texture(uB, uv), low = texture(uLow, vec2(uv.x, 0.5));
  float ice = low.g; wave *= 1.0 - ice;
  vec3 L = a.rgb * a.rgb;
  float temp = a.a * 1.1, org = b.r * b.r * 3.0, sul = b.g * b.g * 12.0, mnr = b.b * b.b * 2.0;
  float day = uDay;
  vec3 c;
  if (uMode > 0) {
    // Measured maps: one hue each, brighter means more.
    if (uMode == 1) c = ramp(dot(L, vec3(0.333)) , vec3(0.95, 0.86, 0.48));
    else if (uMode == 2) c = ramp(clamp(b.r, 0.0, 1.0), vec3(0.93, 0.42, 0.62));
    else if (uMode == 3) c = ramp(clamp(b.b * 1.05, 0.0, 1.0), vec3(0.45, 0.72, 0.98));
    else if (uMode == 4) c = ramp(clamp(b.g * 1.5, 0.0, 1.0), vec3(0.95, 0.72, 0.22));
    else if (uMode == 5) c = ramp(clamp(temp, 0.0, 1.0), vec3(0.96, 0.44, 0.28));
    else c = ramp(b.a, vec3(0.42, 0.93, 0.80));
    if (w.y > fl) c = vec3(0.055, 0.062, 0.064) + 0.02 * noise(w * 0.05);
    if (w.y < wave) c = vec3(0.02, 0.03, 0.035);
    c = mix(c, vec3(0.5, 0.6, 0.6), 0.35 * smoothstep(1.6 / uCam.z + 0.2, 0.0, abs(w.y - fl)));
    o = vec4(c, 1); return;
  }
  // Water glows with whatever light really reaches it.
  float shafts = 0.0;
  if (w.y > 0.0) {
    float q = w.x + w.y * 0.32;
    shafts = fbm(vec2(q * 0.017, uTime * 0.05)) * fbm(vec2(q * 0.041 + 9.0, uTime * 0.08));
    shafts = smoothstep(0.16, 0.42, shafts) * exp(-w.y / 330.0) * smoothstep(0.0, 14.0, w.y) * day;
  }
  // Dissolved iron turns the sea green. Without it, clear blue is left.
  vec3 lit = L * mix(vec3(0.05, 0.47, 0.66), vec3(0.17, 0.62, 0.30), smoothstep(0.02, 0.55, low.b)) * mix(0.12, 1.0, day);
  c = vec3(0.004, 0.020, 0.030) + lit * vec3(0.72, 0.74, 0.86) + vec3(0.13, 0.27, 0.22) * shafts * (0.4 + L.g);
  c += vec3(0.02, 0.045, 0.07) * (1.0 - day) * exp(-w.y / 260.0);
  c = mix(c, vec3(0.34, 0.11, 0.045) * (0.25 + 0.75 * dot(L, vec3(0.5)) * mix(0.2, 1.0, day)), 0.62 * low.a * smoothstep(0.3, 0.75, fbm(w * vec2(0.014, 0.008) - vec2(0.0, uTime * 0.03)))); // rust clouds
  float murk = fbm(w * 0.011 + vec2(uTime * 0.012, -uTime * 0.02));
  c *= 0.86 + 0.28 * murk;
  // Vents: heat glow and sulfide smoke, from the real temperature and chemistry.
  float smoke = fbm(vec2(w.x * 0.045, w.y * 0.03 + uTime * 0.42) + 1.6 * fbm(w * 0.02 + vec2(0.0, uTime * 0.2)));
  float plume = smoothstep(0.25, 3.2, sul);
  c = mix(c, vec3(0.30, 0.235, 0.085), plume * (0.16 + 0.75 * smoothstep(0.3, 0.75, smoke)) * 0.72);
  c += vec3(0.42, 0.115, 0.02) * pow(max(0.0, temp - 0.3), 2.0) * 0.75;
  if (w.y > wave && w.y < fl) {
    float am = clamp(org * 0.5, 0.0, 0.85);
    float sp = specks(w, 9.0, am, uTime) * smoothstep(0.5, 1.6, uCam.z) + specks(w + 31.0, 21.0, am, uTime * 0.7);
    c += vec3(0.50, 0.44, 0.36) * sp * (0.16 + 0.45 * dot(L, vec3(0.333)) * day) ;
  }
  // The layer of food on the bottom, thicker where more has settled.
  float thick = low.r * low.r * 11.0 + (noise(w * vec2(0.16, 0.02)) - 0.35) * 5.0 * low.r;
  if (thick > 0.2 && w.y > fl - thick && w.y < fl + 1.0) {
    float up = (fl - w.y) / thick;
    vec3 film = mix(vec3(0.20, 0.17, 0.10), vec3(0.33, 0.31, 0.15), up) * (0.7 + 0.6 * noise(w * vec2(0.5, 0.9))) * (0.45 + 1.5 * dot(L, vec3(0.45)) * mix(0.2, 1.0, day));
    c = mix(c, film, 0.88 * smoothstep(thick, thick - 0.8 - uPx, fl - w.y));
  }
  if (w.y > fl - 0.5) {
    // Below lies old bedrock. Above it, every layer is a real stretch of this world's past, the newest on top.
    float d = w.y - fl, grain = fbm(w * 0.055), strata = fbm(vec2(w.x * 0.006, (w.y + 26.0 * fbm(w * 0.01)) * 0.06));
    vec3 rock = mix(vec3(0.050, 0.055, 0.062), vec3(0.150, 0.130, 0.115), grain * 0.50 + strata * 0.55);
    float k = (d + 5.0 * (noise(w * 0.021) - 0.5) * smoothstep(0.0, 12.0, d)) * uRock.x, old = k * uRock.y;
    if (k < 1.03) {
      vec4 past = texture(uStrata, vec2(clamp(k, 0.0, 1.0), 0.5));
      float fine = noise(vec2(w.x * 0.004, old * 0.42)), thin = noise(vec2(w.x * 0.009, old * 1.7));
      vec3 bed = mix(vec3(0.150, 0.138, 0.120), vec3(0.270, 0.240, 0.200), 0.55 * fine + 0.45 * thin);
      bed = mix(bed, vec3(0.055, 0.046, 0.042), 0.72 * past.b * smoothstep(0.35, 0.75, thin));          // black shale: buried remains
      bed = mix(bed, vec3(0.470, 0.130, 0.062) * (0.65 + 0.6 * fine), min(0.92, past.r * 1.15) * smoothstep(0.22, 0.58, 0.5 * fine + 0.5 * thin)); // banded iron
      vec2 g = floor(w / 8.0), q = (w / 8.0 - g - 0.3 - 0.4 * vec2(hash(g + 2.3), hash(g + 5.9))) * vec2(1.0, 1.35); // dropstones
      float size = 0.10 + 0.17 * hash(g + 8.1), stones = step(0.62, hash(g + 1.7)) * smoothstep(size + uPx * 0.13, size - uPx * 0.13, length(q));
      bed = mix(bed, mix(vec3(0.300, 0.272, 0.240) * (0.74 + 0.35 * thin), vec3(0.42, 0.37, 0.32), stones), 0.90 * smoothstep(0.15, 0.6, past.g)); // pale rubble dropped by melting ice
      rock = mix(bed * (0.84 + 0.34 * grain), rock, smoothstep(0.985, 1.03, k));
    }
    rock *= 0.62 + 0.38 * exp(-d / 150.0);
    vec3 sun = L * vec3(0.7, 1.15, 1.0) * mix(0.15, 1.0, day);
    vec3 r = rock * (0.80 + 2.0 * sun * exp(-d / 34.0));
    r += vec3(0.17, 0.15, 0.12) * exp(-d / 3.2) * (0.16 + 1.2 * dot(sun, vec3(0.4))) * (0.6 + 0.6 * noise(w * 0.5)); // sediment lip
    for (int i = 0; i < 3; i++) {
      float dx = w.x - uVents[i].x; dx -= WW * floor(dx / WW + 0.5);
      float g = exp(-dx * dx / 260.0) * exp(-max(0.0, w.y - uVents[i].y) / 26.0);
      r += vec3(1.0, 0.30, 0.05) * g * (0.45 + 0.35 * noise(vec2(w.x * 0.35, w.y * 0.22 - uTime * 0.9))) * smoothstep(0.32, 0.62, noise(w * vec2(0.42, 0.13)) + g * 0.28);
    }
    c = mix(c, r, smoothstep(-0.5, 0.5 + uPx, d));
  }
  if (uSlide.w < 5.0 && w.y < fl + 1.0) { // a mudslide settling
    float dx = w.x - uSlide.x; dx -= WW * floor(dx / WW + 0.5);
    float t = uSlide.w, high = uSlide.z * (1.0 + 0.9 * smoothstep(0.0, 1.4, t)), e = smoothstep(uSlide.y * 1.35, uSlide.y * 0.7, abs(dx)) * smoothstep(high, high * 0.25, fl - w.y);
    c = mix(c, vec3(0.30, 0.245, 0.18) * (0.55 + 0.7 * fbm(w * 0.05 + vec2(t * 0.8, -t * 0.4))), e * smoothstep(0.0, 0.35, t) * smoothstep(5.0, 1.6, t) * 0.93);
  }
  if (w.y < wave + 1.0) {
    // The young Earth's air is thick methane haze. Oxygen clears it, and the sky turns blue.
    float h = clamp(-w.y / 90.0, 0.0, 1.0);
    vec3 sky = mix(vec3(0.80, 0.56, 0.36), vec3(0.42, 0.30, 0.27), h) * (0.75 + 0.35 * fbm(vec2(w.x * 0.008 + uTime * 0.01, w.y * 0.03)));
    vec3 blue = mix(vec3(0.62, 0.76, 0.84), vec3(0.20, 0.42, 0.68), h) * (0.88 + 0.2 * fbm(vec2(w.x * 0.006 + uTime * 0.01, w.y * 0.02)));
    sky = mix(sky, blue, smoothstep(0.01, 0.22, uPlanet.x));
    sky = mix(vec3(0.030, 0.034, 0.050), sky, smoothstep(0.0, 0.9, day));
    c = mix(c, sky, smoothstep(1.0, -uPx - 0.4, w.y - wave));
  }
  if (ice > 0.02) { // sea ice: snow on top, blue and ragged beneath
    float base = ice * (20.0 + 16.0 * noise(vec2(w.x * 0.03, 2.0)) + 5.0 * noise(vec2(w.x * 0.16, 7.0))), top = -ice * (5.0 + 5.0 * noise(vec2(w.x * 0.02, 5.0)));
    if (w.y > top && w.y < base) {
      float q = (w.y - top) / (base - top);
      vec3 slab = mix(vec3(0.86, 0.92, 0.95), vec3(0.26, 0.50, 0.60), smoothstep(0.12, 1.0, q)) * (0.86 + 0.24 * noise(w * vec2(0.07, 0.3))) * mix(0.14, 0.95, day);
      c = mix(c, slab, smoothstep(base, base - 1.0 - uPx, w.y) * smoothstep(top, top + 0.6 + uPx, w.y) * 0.96);
    }
  }
  c += (1.0 - ice) * vec3(0.35, 0.42, 0.36) * exp(-abs(w.y - wave) / (0.7 + uPx)) * (0.15 + 0.6 * day);
  c += (hash(gl_FragCoord.xy * 0.013 + fract(uTime)) - 0.5) / 255.0; // hides banding in the deep
  o = vec4(c, 1);
}`;

export const cellVS = HEAD + `
layout(location=0) in vec4 aPos;   // x, y, angle, radius
layout(location=1) in vec4 aForm;  // elongation, division progress, health (-1 = dead), random seed
layout(location=2) in vec4 aTint;  // rgb, highlight
layout(location=3) in vec4 aParts; // pigment, sulfur, enzymes, reserves
layout(location=4) in vec4 aMore;  // gas, wall, light here, holdfast
layout(location=5) in vec4 aBody;  // nerve, muscle, signal, eyespot
layout(location=6) in vec4 aHunt;  // engulfing skin, prey inside, joined, -
uniform vec2 uView; uniform vec3 uCam;
out vec2 vP; flat out vec4 vForm, vTint, vParts, vMore, vBody, vHunt; flat out vec3 vDim; out float vPx;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float r = max(aPos.w, 1.15 / uCam.z), se = sqrt(aForm.x), g = smoothstep(0.35, 1.0, aForm.y);
  float a = r * se * mix(1.0, 1.43, g), b = r / se * mix(1.0, 0.72, g);
  float pad = 2.0 + r * 0.35 + 2.0 / uCam.z;
  vP = q * (vec2(a, b) + pad);
  float ca = cos(aPos.z), sa = sin(aPos.z);
  vec2 w = aPos.xy + vec2(vP.x * ca - vP.y * sa, vP.x * sa + vP.y * ca);
  vec2 s = (w - uCam.xy) * uCam.z / uView * 2.0;
  gl_Position = vec4(s.x, -s.y, 0, 1);
  vForm = aForm; vTint = aTint; vParts = aParts; vMore = aMore; vBody = aBody; vHunt = aHunt; vDim = vec3(a, b, g); vPx = 1.0 / uCam.z;
}`;

export const cellFS = HEAD + NOISE + `
in vec2 vP; flat in vec4 vForm, vTint, vParts, vMore, vBody, vHunt; flat in vec3 vDim; in float vPx;
uniform float uTime, uGlow;
out vec4 o;
// Scattered blobs inside the cell: x = coverage, y = highlight.
vec2 grains(vec2 p, float size, float amount, float seed) {
  vec2 c = floor(p / size), best = vec2(0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = c + vec2(i, j); float h = hash(g + seed);
    if (h > amount) continue;
    vec2 at = (g + 0.25 + 0.5 * vec2(hash(g + seed + 2.1), hash(g + seed + 7.7))) * size;
    float r = size * (0.24 + 0.20 * hash(g + seed + 4.4)), d = length(p - at);
    best = max(best, vec2(smoothstep(r + vPx * 0.7, r - vPx * 0.7, d), smoothstep(r * 0.55, 0.0, length(p - at + r * 0.3))));
  }
  return best;
}
void main() {
  float a = vDim.x, b = vDim.y, g = vDim.z, seed = vForm.w * 61.0; bool dead = vForm.z < 0.0;
  vec2 p = vP;
  float detail = smoothstep(3.0, 8.0, b / vPx);
  float ang = atan(p.y * a, p.x * b), soft = (1.0 - 0.75 * vMore.y) * b * 0.055;
  float wob = soft * (sin(ang * 3.0 + uTime * 1.3 + seed) + 0.7 * sin(ang * 5.0 - uTime * 0.9 + seed * 2.0));
  if (dead) wob = b * 0.16 * (noise(vec2(ang * 1.7 + seed, seed)) - 0.5) * 2.0;
  float w = b * (1.0 - 0.80 * smoothstep(0.35, 1.0, g) * exp(-pow(p.x / (b * 0.55), 2.0)));
  vec2 k = vec2(max(abs(p.x) - (a - b), 0.0), p.y);
  float d = length(k) - w + wob;                       // < 0 inside
  float edge = smoothstep(vPx * 0.8, -vPx * 0.8, d);
  float halo = 0.0;
  vec3 tint = vTint.rgb; float light = vMore.z;
  if (vTint.a > 1.5) halo = smoothstep(vPx * 1.4, 0.0, abs(d - 2.0 - vPx * 2.5)) ;
  if (edge < 0.003 && halo < 0.003) discard;
  float depth = clamp(-d / b, 0.0, 1.0);               // 0 at the membrane, 1 at the middle
  vec3 body = tint * (0.40 + 0.34 * depth), c = body; float alpha = 0.80;
  if (detail > 0.0 && !dead) {
    vec3 x = body * (0.90 + 0.22 * noise(p * 0.9 / max(0.35, b * 0.10) + seed));
    // Pigment membranes, stacked under the skin where light arrives.
    float bands = 0.5 + 0.5 * sin(depth * 26.0 + 1.2 * noise(p * 0.7 + seed));
    x = mix(x, tint * 1.22, vParts.x * bands * smoothstep(0.62, 0.12, depth) * 0.75);
    vec2 e = grains(p + 3.0, b * 0.46, vParts.z * 0.75, seed + 11.0);
    x = mix(x, vec3(0.62, 0.20, 0.36), e.x * 0.62) ;
    vec2 s = grains(p, b * 0.36, vParts.y * 0.80, seed + 23.0);
    x = mix(x, vec3(0.98, 0.84, 0.36), s.x * 0.85) + s.y * vec3(0.5, 0.45, 0.25) * step(0.01, vParts.y);
    vec2 r = grains(p - 5.0, b * 0.30, vParts.w * 0.85, seed + 37.0);
    x = mix(x, vec3(0.95, 0.96, 0.92), r.x * 0.80);
    vec2 v = grains(p * vec2(0.6, 1.3), b * 0.42, vMore.x * 0.85, seed + 53.0);
    x = mix(x, tint * 0.35 + 0.62, v.x * 0.55);
    // Muscle: fine stripes along the joint.
    x = mix(x, vec3(0.92, 0.42, 0.36), vBody.y * 0.65 * smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(p.x * 20.0 / b)) * smoothstep(0.05, 0.4, depth));
    // Swallowed prey, slowly dissolving.
    float meal = length((p - vec2(-a * 0.25, b * 0.12)) + b * 0.08 * noise(p * 3.0 / b + seed));
    x = mix(x, vec3(0.17, 0.10, 0.22), smoothstep(b * (0.12 + 0.46 * vHunt.y), b * (0.02 + 0.40 * vHunt.y), meal) * step(0.03, vHunt.y) * 0.9);
    // DNA: one tangled loop, pulled into two before the cell splits.
    vec2 n = vec2(abs(p.x) - a * 0.46 * smoothstep(0.05, 0.6, g), p.y);
    float nd = length(n * vec2(0.8, 1.15)) + b * 0.16 * (noise(p * 2.6 / (b * 0.32) + seed) - 0.5) * 2.0;
    float nuc = smoothstep(b * 0.40, b * 0.26, nd);
    x = mix(x, vec3(0.86, 0.90, 0.96), nuc * (0.24 + 0.30 * noise(p * 6.0 / (b * 0.32) + seed)));
    // Nerve: a branching thread that lights up as signals pass.
    float web = smoothstep(0.10, 0.0, abs(noise(p * 3.2 / b + seed) - 0.5)) * smoothstep(0.0, 0.3, depth);
    x = mix(x, vec3(0.62, 0.90, 1.0), web * vBody.x * (0.35 + 0.65 * max(0.0, vBody.z)));
    // Eyespot: pigment beside the light receptor, at the front.
    float eye = length(p - vec2(a * 0.52, 0.0));
    x = mix(x, vec3(0.05, 0.03, 0.05), smoothstep(b * 0.27, b * 0.20, eye) * smoothstep(0.12, 0.3, vBody.w));
    x += smoothstep(b * 0.09, b * 0.04, length(p - vec2(a * 0.52 + b * 0.07, -b * 0.08))) * smoothstep(0.12, 0.3, vBody.w) * 0.8;
    c = mix(c, x, detail);
  }
  float rimW = max(vPx * 1.1, b * 0.075);
  float rim = smoothstep(-rimW * 1.9, -rimW * 0.35, d);
  c = mix(c, tint * 1.08 + 0.13, rim * (0.75 + 0.2 * detail)); alpha = mix(alpha, 0.96, rim);
  c += vec3(0.20, 0.42, 0.50) * vBody.x * max(0.0, vBody.z) * 0.55; // signal flash, visible from afar
  if (vHunt.x > 0.05) c = mix(c, vec3(0.70, 0.42, 0.98), rim * min(1.0, vHunt.x * 1.6) * (0.55 + 0.45 * sin(ang * 14.0 + uTime * 5.0)));
  if (vMore.y > 0.06) { // cell wall: a second, paler skin
    float wallW = b * 0.16 * vMore.y; c = mix(c, vec3(0.80, 0.82, 0.76), smoothstep(-wallW - vPx, -wallW + vPx * 0.3, d) * 0.55 * detail);
  }
  if (dead) { c = mix(vec3(0.34, 0.29, 0.24), tint * 0.5, 0.35) * (0.75 + 0.5 * noise(p * 0.7 + seed)); alpha = 0.42; }
  else c = mix(vec3(dot(c, vec3(0.35))), c, 0.45 + 0.55 * smoothstep(0.0, 0.5, vForm.z)); // ailing cells grey out
  c *= mix(light, 1.0, uGlow);
  if (vTint.a < 0.5) { c = mix(c, vec3(0.05, 0.09, 0.10), 0.72); alpha *= 0.55; }
  c = mix(c, vec3(1.0, 0.97, 0.85), clamp(halo, 0.0, 1.0)); alpha = max(alpha * edge, halo);
  o = vec4(c * alpha, alpha);
}`;

export const tailVS = HEAD + `
layout(location=0) in vec4 aRoot;  // x, y, direction, length
layout(location=1) in vec4 aBeat;  // width, beat speed, phase, fade
layout(location=2) in vec4 aTint;
uniform vec2 uView; uniform vec3 uCam; uniform float uTime;
out vec4 vC; out float vS;
void main() {
  float s = float(gl_VertexID >> 1) / 15.0, side = float(gl_VertexID & 1) * 2.0 - 1.0, L = aRoot.w;
  float k = 11.0, ph = s * k - uTime * aBeat.y + aBeat.z, amp = L * 0.085 * smoothstep(0.0, 0.3, s);
  float y = amp * sin(ph), dy = amp * k * cos(ph) / L;
  vec2 n = normalize(vec2(-dy, 1.0));
  float wd = max(aBeat.x * (1.0 - 0.65 * s), 0.55 / uCam.z);
  vec2 p = vec2(s * L, y) + n * side * wd;
  float ca = cos(aRoot.z), sa = sin(aRoot.z);
  vec2 q = (aRoot.xy + vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca) - uCam.xy) * uCam.z / uView * 2.0;
  gl_Position = vec4(q.x, -q.y, 0, 1); vC = vec4(aTint.rgb, aTint.a * aBeat.w); vS = s;
}`;
export const tailFS = HEAD + `in vec4 vC; in float vS; out vec4 o; void main() { float a = vC.a * (1.0 - 0.55 * vS); o = vec4(vC.rgb * a, a); }`;

// Tissue bridging two joined cells, so a body reads as one animal.
export const joinVS = HEAD + `
layout(location=0) in vec4 aEnds;   // x1, y1, x2, y2
layout(location=1) in vec4 aSize;   // half-width at each end, light, fade
layout(location=2) in vec4 aTintA;
layout(location=3) in vec4 aTintB;
uniform vec2 uView; uniform vec3 uCam;
out vec2 vQ; out vec4 vC; flat out float vW;
void main() {
  float s = float(gl_VertexID >> 1), side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec2 d = aEnds.zw - aEnds.xy, n = normalize(vec2(-d.y, d.x) + 1e-5);
  float w = mix(aSize.x, aSize.y, s);
  vec2 q = (mix(aEnds.xy, aEnds.zw, s) + n * side * w - uCam.xy) * uCam.z / uView * 2.0;
  gl_Position = vec4(q.x, -q.y, 0, 1); vQ = vec2(s, side); vW = max(1.6 / (w * uCam.z), 0.16);
  vC = vec4(mix(aTintA.rgb, aTintB.rgb, s) * aSize.z, aSize.w);
}`;
export const joinFS = HEAD + `in vec2 vQ; in vec4 vC; flat in float vW; out vec4 o;
void main() {
  float waist = 0.92 * pow(max(0.0, 4.0 * vQ.x * (1.0 - vQ.x)), 0.42) + 0.001, e = abs(vQ.y) / waist; // rounded ends stay hidden under the cells
  if (e > 1.0) discard;
  float rim = smoothstep(1.0 - vW * 1.6, 1.0 - vW * 0.5, e), a = mix(0.80, 0.95, rim) * vC.a * smoothstep(1.0, 1.0 - vW * 0.4, e);
  o = vec4(mix(vC.rgb * 0.60, vC.rgb * 1.05 + 0.08, rim) * a, a);
}`;

// A fossil cell: a flattened print in the rock, lit from above so it reads as pressed in.
export const fossilVS = HEAD + `
layout(location=0) in vec4 aSpot;  // x, y, half-width, half-height
layout(location=1) in vec4 aLook;  // tilt of the layer, chosen, random seed, part of a body
uniform vec2 uView; uniform vec3 uCam;
out vec2 vP; flat out vec4 vL; flat out vec2 vR; out float vPx;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; float px = 1.0 / uCam.z;
  vec2 r = max(aSpot.zw, vec2(1.5, 1.0) * px); vP = q * (r + 3.0 * px);
  float c = cos(aLook.x), s = sin(aLook.x);
  vec2 w = (aSpot.xy + vec2(vP.x * c - vP.y * s, vP.x * s + vP.y * c) - uCam.xy) * uCam.z / uView * 2.0;
  gl_Position = vec4(w.x, -w.y, 0, 1); vL = aLook; vR = r; vPx = px;
}`;
export const fossilFS = HEAD + NOISE + `
in vec2 vP; flat in vec4 vL; flat in vec2 vR; in float vPx; out vec4 o;
void main() {
  vec2 n = vP / vR; float e = length(n), px = vPx / vR.y, wob = 0.10 * (noise(n * 2.3 + vL.z * 40.0) - 0.5);
  float inside = smoothstep(1.0 + px, 1.0 - px, e + wob), halo = vL.y * smoothstep(1.0 + 3.0 * px, 1.0 + px, e) * (1.0 - inside);
  if (inside < 0.01 && halo < 0.01) discard;
  float rim = smoothstep(0.55, 0.95, e), lit = -n.y * rim;               // raised edge catches the light
  float ribs = 0.5 + 0.5 * sin(e * 15.0 + vL.z * 9.0);
  vec3 c = mix(vec3(0.47, 0.40, 0.30), vec3(0.70, 0.62, 0.48), rim) * (0.80 + 0.14 * ribs + 0.34 * lit) * (0.86 + 0.28 * noise(vP * 1.1 + vL.z * 17.0));
  c = mix(c, vec3(0.98, 0.90, 0.62), vL.y * 0.42);
  float a = inside * mix(0.90, 0.97, rim);
  o = vec4(c * a + vec3(0.95, 0.90, 0.66) * halo, max(a, halo));
}`;
