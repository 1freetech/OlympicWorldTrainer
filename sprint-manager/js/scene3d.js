/* Olympic World: Sprint Program - 3D venues: outdoor Olympic stadium and indoor arena.
   Real track geometry: 84.39m straights, 36.5m inner bend radius, 1.22m lanes, chute for the 100m and 110m hurdles. */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Film } from './post.js';
import { texture } from './human.js';

export const OUT = { L: 84.39, R: 36.5, lanes: 9, lw: 1.22 };
export const IN = { L: 35, R: 17.2, lanes: 6, lw: 0.95, straightLanes: 8 };

// Point on a lane at distance s from the finish line (end of the home straight), running anticlockwise.
export function ovalAt(L, r, s) {
  const lap = 2 * L + 2 * Math.PI * r;
  s = ((s % lap) + lap) % lap;
  const b = Math.PI * r;
  if (s < b) { const th = Math.PI / 2 - s / r; return { x: L / 2 + r * Math.cos(th), z: r * Math.sin(th), tx: Math.sin(th), tz: -Math.cos(th), bend: true }; }
  s -= b;
  if (s < L) return { x: L / 2 - s, z: -r, tx: -1, tz: 0, bend: false };
  s -= L;
  if (s < b) { const th = -Math.PI / 2 - s / r; return { x: -L / 2 + r * Math.cos(th), z: r * Math.sin(th), tx: Math.sin(th), tz: -Math.cos(th), bend: true }; }
  s -= b;
  return { x: -L / 2 + s, z: r, tx: 1, tz: 0, bend: false };
}
export const lapLen = (L, r) => 2 * L + 2 * Math.PI * r;

function rand(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------- textures ----------
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: false }), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// tiling height field turned into rgb = normal, a = height
function reliefTex(n, seed, make, strength) {
  const h = make(n, rand(seed)), d = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const gx = (at(x - 1, y) - at(x + 1, y)) * strength, gy = (at(x, y - 1) - at(x, y + 1)) * strength, l = 1 / Math.hypot(gx, gy, 1), o = (y * n + x) * 4;
    d[o] = (gx * l * 0.5 + 0.5) * 255; d[o + 1] = (gy * l * 0.5 + 0.5) * 255; d[o + 2] = (l * 0.5 + 0.5) * 255; d[o + 3] = at(x, y) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 16; t.needsUpdate = true; return t;
}
const SHARED = {};
// packed rubber granules
const granules = () => SHARED.gran || (SHARED.gran = keep(reliefTex(512, 7, (n, r) => {
  const h = new Float32Array(n * n).fill(0.25);
  for (let i = 0; i < 15000; i++) { const cx = r() * n, cy = r() * n, a = 1.6 + r() * 3.2, v = 0.45 + r() * 0.55, R = Math.ceil(a); for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const q = (x * x + y * y) / (a * a); if (q < 1) { const k = (((cy + y) | 0) + n) % n * n + (((cx + x) | 0) + n) % n; h[k] = Math.max(h[k], v * (0.55 + 0.45 * Math.sqrt(1 - q))); } } }
  return h;
}, 2.2)));
// grass blades leaning every way
const blades = () => SHARED.grass || (SHARED.grass = keep(reliefTex(512, 3, (n, r) => {
  const h = new Float32Array(n * n).fill(0.1);
  for (let i = 0; i < 16000; i++) { let x = r() * n, y = r() * n; const a = r() * 6.28, L = 7 + r() * 12, v = 0.35 + r() * 0.65; for (let s = 0; s < L; s++) { const k = ((y | 0) + n) % n * n + ((x | 0) + n) % n; h[k] = Math.max(h[k], v * (0.3 + 0.7 * s / L)); x += Math.cos(a); y += Math.sin(a); } }
  return h;
}, 1.6)));
function keep(t) { t.userData.shared = true; return t; }

// Rain: shared by every ground material, switched on per venue.
const WET = { uWet: { value: 0 }, uRainT: { value: 0 }, uMirOn: { value: 0 }, tMir: { value: null }, uMir: { value: new THREE.Matrix4() } };
const GROUND_GLSL = `
uniform float uWet, uRainT, uMirOn; uniform sampler2D tMir; uniform mat4 uMir;
varying vec3 vW; uniform sampler2D tRel;
float gh(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 a = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y); }
float fbm(vec2 p){ return gh(p) * 0.55 + gh(p * 2.3 + 7.0) * 0.3 + gh(p * 5.1 + 3.0) * 0.15; }
vec2 drops(vec2 p){ vec2 n = vec2(0.0); for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 5.0 : 7.3) + float(k) * 3.7, c = floor(q); float h = gh(c * 1.37 + 0.5 + floor(uRainT * 1.9 + gh(c + 0.5) * 9.0) * 7.0), t = fract(uRainT * 1.9 + gh(c + 0.5) * 9.0); vec2 o = fract(q) - 0.3 - 0.4 * vec2(h, fract(h * 17.0)); float d = length(o); n += o / max(d, 0.01) * sin((d - t * 0.5) * 42.0) * smoothstep(0.10, 0.0, abs(d - t * 0.5)) * (1.0 - t); } return n; }`;
// Ground shader: world-space relief at two scales so nothing visibly tiles.
function groundMaterial(key, o, colour) {
  const m = new THREE.MeshStandardMaterial({ color: o.color || 0xffffff, roughness: o.roughness, metalness: 0, polygonOffset: !!o.offset, polygonOffsetFactor: -(o.offset || 0), polygonOffsetUnits: -(o.offset || 0) * 4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tRel = { value: o.relief }; Object.assign(s.uniforms, WET);
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = (GROUND_GLSL + '\n' + s.fragmentShader)
      .replace('#include <map_fragment>', `vec2 gp = vW.xz; vec4 rA = texture2D(tRel, gp * ${o.s1.toFixed(3)}), rB = texture2D(tRel, mat2(0.8, 0.6, -0.6, 0.8) * gp * ${o.s2.toFixed(3)}); float gd = length(vViewPosition); ${colour}
  float pud = uWet * ${o.film ? 'smoothstep(0.40, 0.66, fbm(gp * 0.42 + 11.0))' : '0.0'}; diffuseColor.rgb *= mix(1.0, ${o.film ? '0.50' : '0.72'}, uWet) * (1.0 - 0.25 * pud);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, mix(${W}, 0.05, pud), uWet);'.replace('${W}', o.film ? '0.34' : '0.6'))
      .replace('#include <opaque_fragment>', o.film ? `if (uMirOn > 0.0) { // the stadium mirrored in the water film
        vec3 nw = inverseTransformDirection(normal, viewMatrix); float cosV = clamp(normalize(cameraPosition - vW).y, 0.0, 1.0); vec4 mp = uMir * vec4(vW, 1.0); vec2 mu = mp.xy / mp.w + nw.xz * vec2(0.10, 0.16) * (0.35 + 0.65 * (1.0 - pud)); float lod = mix(3.6, 0.6, pud);
        vec3 mr = textureLod(tMir, mu, lod).rgb * 0.5 + textureLod(tMir, mu + vec2(0.0, 0.012), lod + 0.7).rgb * 0.25 + textureLod(tMir, mu - vec2(0.0, 0.012), lod + 0.7).rgb * 0.25;
        outgoingLight = outgoingLight - reflectedLight.indirectSpecular * 0.9 + min(mr, vec3(5.0)) * (0.03 + 0.80 * pow(1.0 - cosV, 4.0)) * mix(0.62, 1.0, pud) * uWet; } else if (uWet > 0.0) outgoingLight -= reflectedLight.indirectSpecular * 0.72;\n#include <opaque_fragment>` : '#include <opaque_fragment>')
      .replace('#include <normal_fragment_maps>', `{ float wd = uWet * (1.0 - smoothstep(6.0, 22.0, gd)); vec2 nn = (1.0 - 0.85 * pud - 0.35 * uWet) * ((rA.xy - 0.5) * 2.0 * ${o.bump.toFixed(2)} * (1.0 - smoothstep(8.0, 45.0, gd)) + (rB.xy - 0.5) * ${(o.bump * 0.7).toFixed(2)} * (1.0 - smoothstep(25.0, 90.0, gd))); if (wd > 0.0) nn += drops(gp) * wd * 0.16; normal = normalize((viewMatrix * vec4(normalize(inverseTransformDirection(normal, viewMatrix) + vec3(nn.x, 0.0, nn.y)), 0.0)).xyz); }`);
  };
  m.customProgramCacheKey = () => 'ground-' + key + (o.film ? 'f' : ''); return m;
}
const TRACK = { film: 1, s1: 1.9, s2: 0.43, bump: 0.55, roughness: 0.78 };
const trackMat = (hex, key) => groundMaterial('track', { ...TRACK, color: hex, relief: granules() }, `
  float m = fbm(gp * 0.35), sp = rA.a * 0.6 + rB.a * 0.4; diffuseColor.rgb *= (0.62 + 0.62 * sp) * (0.84 + 0.3 * m); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.15, 1.1), smoothstep(0.55, 0.8, rA.a) * 0.3 * (1.0 - smoothstep(4.0, 20.0, gd)));`);
const lineMat = (off = 1) => groundMaterial('line' + off, { ...TRACK, bump: 0.35, roughness: 0.62, relief: granules(), offset: off }, `
  float wear = smoothstep(0.16, 0.36, rA.a * 0.5 + fbm(gp * 3.0) * 0.5); diffuseColor.rgb = mix(vec3(0.42, 0.22, 0.17), vec3(0.70, 0.70, 0.675), 0.45 + 0.55 * wear) * (0.84 + 0.2 * rA.a);`);

// ---------- track geometry ----------
function ovalStrip(L, r0, r1, y, segs) {
  const pos = [], uv = [], idx = [], lap0 = lapLen(L, r0);
  for (let i = 0; i <= segs; i++) {
    const a = ovalAt(L, r0, (i / segs) * lap0), ox = -a.tz, oz = a.tx;
    pos.push(a.x, y, a.z, a.x + ox * (r1 - r0), y, a.z + oz * (r1 - r0)); uv.push((i / segs) * lap0, 0, (i / segs) * lap0, 1);
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  return geom(pos, idx, uv);
}
function geom(pos, idx, uv, col) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function rect(x0, x1, z0, z1, y) { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); return g; }
// vertical ribbon along the oval between two heights
function ovalWall(L, r, y0, y1, segs, lean = 0) {
  const pos = [], uv = [], idx = [], lap = lapLen(L, r);
  for (let i = 0; i <= segs; i++) { const a = ovalAt(L, r, (i / segs) * lap); pos.push(a.x, y0, a.z, a.x - a.tz * lean, y1, a.z + a.tx * lean); uv.push((i / segs) * lap, 0, (i / segs) * lap, 1); if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
  return geom(pos, idx, uv);
}
const box = (g, w, h, d, x, y, z, m, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.y = ry; b.castShadow = b.receiveShadow = true; g.add(b); return b; };
function laneNumber(g, n, x, z, size, y = 0.009) {
  const t = canvasTex(128, 128, (c) => { c.fillStyle = '#d4d4cf'; c.font = '700 118px "Barlow Condensed", "Arial Narrow", Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 64, 70); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m);
}

function buildTrack(group, T, apron) {
  const mat = trackMat('#8e3f2e'), outer = T.R + T.lanes * T.lw, lm = lineMat(1), lm2 = lineMat(2);
  const add = (geo, m) => { const x = new THREE.Mesh(geo, m); x.receiveShadow = true; group.add(x); return x; };
  add(ovalStrip(T.L, T.R - 0.3, outer + 0.9, 0, 480), mat);
  for (let k = 0; k <= T.lanes; k++) add(ovalStrip(T.L, T.R + k * T.lw - 0.025, T.R + k * T.lw + 0.025, 0.003, 480), lm);
  const kerb = new THREE.MeshStandardMaterial({ color: 0xd8dadd, roughness: 0.35, metalness: 0.5 });
  add(ovalWall(T.L, T.R, 0, 0.05, 480), kerb).material.side = THREE.DoubleSide; add(ovalStrip(T.L, T.R - 0.05, T.R, 0.05, 480), kerb);
  const z0 = T.R, z1 = outer, H = T.L / 2;
  add(rect(-H - 32, -H, z0, z1 + 0.9, 0.001), mat); add(rect(H, H + 24, z0, z1 + 0.9, 0.001), mat);
  for (let k = 0; k <= T.lanes; k++) { const z = T.R + k * T.lw; add(rect(-H - 32, -H, z - 0.025, z + 0.025, 0.004), lm); add(rect(H, H + 24, z - 0.025, z + 0.025, 0.004), lm); }
  add(rect(H - 0.025, H + 0.025, T.R, outer, 0.005), lm2);
  for (let k = 0; k < T.lanes; k++) for (let j = 0; j < 4; j++) add(rect(H - 0.3 * (j + 1) - 0.02, H - 0.3 * (j + 1) + 0.02, T.R + (k + 0.5) * T.lw - 0.02, T.R + (k + 0.5) * T.lw + 0.02, 0.005), lm2);
  for (const d of [100, 110]) add(rect(H - d - 0.05, H - d, T.R, outer, 0.005), lm2);
  for (let lane = 1; lane <= T.lanes; lane++) {
    const r = T.R + (lane - 0.5) * T.lw;
    for (const d of [200, 400]) { const a = ovalAt(T.L, r, lapLen(T.L, r) - d), m = add(new THREE.PlaneGeometry(T.lw * 0.98, 0.05), lm2); m.rotation.x = -Math.PI / 2; m.rotation.z = Math.PI / 2 - Math.atan2(a.tz, a.tx); m.position.set(a.x, 0.005, a.z); }
    const z = T.R + (lane - 0.5) * T.lw; laneNumber(group, lane, H + 1.7, z, 0.95); laneNumber(group, lane, H - 101.4, z, 0.7); laneNumber(group, lane, H - 111.4, z, 0.7);
  }
  // apron between the track and the stands
  const ap = groundMaterial('apron', { film: 1, s1: 1.2, s2: 0.21, bump: 0.3, roughness: 0.85, color: apron, relief: granules() }, 'diffuseColor.rgb *= (0.75 + 0.35 * rA.a) * (0.8 + 0.4 * fbm(gp * 0.22));');
  add(new THREE.PlaneGeometry(260, 190).rotateX(-Math.PI / 2).translate(0, -0.012, 0), ap);
}

function infieldGeo(L, R) { const shape = new THREE.Shape(), n = 200; for (let i = 0; i <= n; i++) { const a = ovalAt(L, R, (i / n) * lapLen(L, R)); if (!i) shape.moveTo(a.x, -a.z); else shape.lineTo(a.x, -a.z); } return new THREE.ShapeGeometry(shape, 1).rotateX(-Math.PI / 2); }
function buildInfield(group, T) {
  const grass = groundMaterial('grass', { s1: 1.35, s2: 0.31, bump: 1.0, roughness: 0.88, relief: blades() }, `
    float st = smoothstep(-0.06, 0.06, sin(gp.x * 1.1424 / 1.9)); vec3 vd = normalize(vW - cameraPosition); float lay = mix(-1.0, 1.0, st) * vd.x;
    float n = rA.a * 0.6 + rB.a * 0.4, mm = fbm(gp * 0.12); vec3 g1 = mix(vec3(0.026, 0.056, 0.012), vec3(0.120, 0.205, 0.045), n); g1 = mix(g1, g1 * vec3(1.35, 1.12, 0.75), mm * 0.55);
    diffuseColor.rgb = g1 * (1.0 + 0.34 * (st - 0.5) + 0.2 * lay);`);
  const m = new THREE.Mesh(infieldGeo(T.L, T.R - 0.3), grass); m.position.y = -0.004; m.receiveShadow = true; group.add(m);
  const sand = groundMaterial('sand', { s1: 2.4, s2: 0.6, bump: 1.0, roughness: 1, relief: granules(), color: '#c9b07c', offset: 1 }, 'diffuseColor.rgb *= 0.7 + 0.5 * rA.a * fbm(gp * 2.0) + 0.2;'), run = trackMat('#8e3f2e'), lm = lineMat(2);
  const add = (g, mt) => { const x = new THREE.Mesh(g, mt); x.receiveShadow = true; group.add(x); };
  for (const x of [-25, 18]) { const z = -T.R + 3.6; add(rect(x - 22, x + 18, z - 0.7, z + 0.7, 0.004), run); for (const s of [-0.61, 0.61]) add(rect(x - 22, x + 18, z + s - 0.025, z + s + 0.025, 0.007), lm); add(rect(x + 18, x + 27, z - 1.4, z + 1.4, 0.006), sand); }
  // high jump fan, mats and a throwing cage
  const white = new THREE.MeshStandardMaterial({ color: 0xf0f0ee, roughness: 0.4 }), blue = new THREE.MeshStandardMaterial({ color: 0x1b4d9b, roughness: 0.65 }), steel = new THREE.MeshStandardMaterial({ color: 0x8d949c, roughness: 0.35, metalness: 0.8 });
  const fan = new THREE.Mesh(new THREE.CircleGeometry(19, 48, Math.PI / 2, Math.PI), run); fan.rotation.x = -Math.PI / 2; fan.position.set(-T.L / 2 - 4, 0.002, 0); fan.scale.set(0.9, 1, 1); fan.receiveShadow = true; group.add(fan);
  box(group, 4, 0.75, 6, -T.L / 2 - 2, 0.375, 0, blue); box(group, 3.9, 0.05, 5.9, -T.L / 2 - 2, 0.77, 0, white); for (const z of [-2.1, 2.1]) box(group, 0.06, 2.4, 0.06, -T.L / 2 - 4.3, 1.2, z, steel); const bar = box(group, 0.03, 0.03, 4.1, -T.L / 2 - 4.3, 2.1, 0, white); bar.castShadow = false;
  const net = canvasTex(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.strokeStyle = 'rgba(20,24,28,.85)'; c.lineWidth = 3; c.strokeRect(0, 0, 64, 64); }); net.repeat.set(70, 30);
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 6, 14, 1, true, 0.7, 4.9), new THREE.MeshStandardMaterial({ map: net, transparent: true, side: THREE.DoubleSide, roughness: 1, depthWrite: false })); cage.position.set(T.L / 2 + 8, 3, -14); group.add(cage);
  for (let i = 0; i <= 7; i++) { const a = 0.7 + i * 0.7; box(group, 0.09, 6.2, 0.09, T.L / 2 + 8 + Math.sin(a) * 3.62, 3.1, -14 + Math.cos(a) * 3.62, steel); }
}

// ---------- stands ----------
const AISLES = 28;
function seatTexture() { // front view of two seats per 1.1 m, white so the block colour tints it
  return canvasTex(256, 128, (c, w, h) => { c.clearRect(0, 0, w, h); for (let i = 0; i < 2; i++) { const x = i * 128 + 10, g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#c9c9c9'); g.addColorStop(0.56, '#6a6a6a'); g.addColorStop(0.62, '#f2f2f2'); g.addColorStop(0.8, '#8a8a8a'); g.addColorStop(1, '#3a3a3a'); c.fillStyle = g; c.beginPath(); c.roundRect(x, 4, 108, 74, 14); c.fill(); c.beginPath(); c.roundRect(x - 2, 74, 112, 20, 6); c.fill(); c.fillStyle = '#4a4a4a'; c.fillRect(x + 48, 92, 12, 36); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x + 46, 20, 16, 5); } });
}
function buildBowl(group, T, o, quality) {
  const cols = o.seatColors.map((c) => new THREE.Color(c)), L = T.L + o.extraL, R0 = T.R + T.lanes * T.lw + o.gap, segs = 224, spots = [];
  const cp = [], ci = [], cc = [], cu = [], sp = [], si = [], sc = [], su = []; let b = 0, sb = 0;
  for (const tier of o.tiers) {
    const front = ovalWall(L, R0 + tier.start - 0.08, tier.h0 - (tier.front || 1.2), tier.h0 + 0.85, 300);
    const fm = new THREE.Mesh(front, o.fascia(tier)); fm.receiveShadow = true; group.add(fm);
    for (let row = 0; row < tier.rows; row++) {
      const rIn = R0 + tier.start + row * tier.depth, h = tier.h0 + row * tier.rise, lap = lapLen(L, rIn), back = tier.depth * 0.8;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs, a = ovalAt(L, rIn, u * lap), nx = -a.tz, nz = a.tx, sh = 0.2 + 0.03 * (row % 2);
        cp.push(a.x, h - tier.rise, a.z, a.x, h, a.z, a.x + nx * tier.depth, h, a.z + nz * tier.depth); cc.push(sh * 0.7, sh * 0.71, sh * 0.73, sh, sh, sh * 1.01, sh * 0.8, sh * 0.8, sh * 0.82); cu.push(0, 0, 0, 0, 0, 0);
        if (i < segs) { const k = b + i * 3; ci.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); }
      }
      b += (segs + 1) * 3;
      // seat blocks between the aisles
      for (let s = 0; s < AISLES; s++) {
        const c = cols[(s + (tier.colorShift || 0) + (row > tier.rows * 0.6 ? 1 : 0)) % cols.length], u0 = (s + 0.03) / AISLES, u1 = (s + 0.97) / AISLES, n = 8, len = (u1 - u0) * lap, seats = Math.floor(len / 0.55);
        for (let i = 0; i <= n; i++) { const a = ovalAt(L, rIn, mix(u0, u1, i / n) * lap), x = a.x - a.tz * back, z = a.z + a.tx * back; sp.push(x, h + 0.02, z, x, h + 0.86, z); su.push((i / n) * seats / 2, 0, (i / n) * seats / 2, 1); const k = 0.9 + 0.1 * Math.sin(s * 7 + row); sc.push(c.r * k, c.g * k, c.b * k, c.r * k, c.g * k, c.b * k); if (i < n) { const q = sb + i * 2; si.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
        sb += (n + 1) * 2;
        for (let j = 0; j < seats; j++) spots.push([rIn + tier.depth * 0.5, mix(u0, u1, (j + 0.5) / seats), h]);
      }
    }
  }
  const conc = new THREE.Mesh(geom(cp, ci, null, cc), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide })); conc.receiveShadow = true; group.add(conc);
  const seats = new THREE.Mesh(geom(sp, si, su, sc), new THREE.MeshStandardMaterial({ map: seatTexture(), vertexColors: true, roughness: 0.5, alphaTest: 0.4, side: THREE.DoubleSide })); seats.receiveShadow = true; group.add(seats);
  return { spots, L };
}
const mix = (a, b, t) => a + (b - a) * t;

function buildCrowd(group, bowl, quality, seed, count) {
  const crowdTex = texture('crowd'); if (!crowdTex) return { uTime: { value: 0 }, uExcite: { value: 0 }, uGain: { value: 1 } };
  const r = rand(seed), { spots, L } = bowl, want = Math.min(count, spots.length), fill = want / spots.length, pos = [], dat = [], face = [];
  for (const [rr, u, y] of spots) { if (r() > fill * 0.965) continue; const a = ovalAt(L, rr, u * lapLen(L, rr)); pos.push(a.x + (r() - 0.5) * 0.08, y, a.z + (r() - 0.5) * 0.08); dat.push(Math.floor(r() * 32), r(), r() < 0.5 ? -1 : 1, 0.9 + r() * 0.16); face.push(a.tz, -a.tx); }
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1.1, 2.2).translate(0, 1.1, 0);
  g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; g.attributes.normal = q.attributes.normal;
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3)); g.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(dat), 4)); g.setAttribute('iFace', new THREE.InstancedBufferAttribute(new Float32Array(face), 2)); g.instanceCount = pos.length / 3;
  const uni = { uTime: { value: 0 }, uExcite: { value: 0 }, uGain: { value: 1 } };
  const m = new THREE.MeshLambertMaterial({ map: crowdTex, alphaTest: 0.42, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = `attribute vec3 iPos; attribute vec4 iDat; attribute vec2 iFace; uniform float uTime, uExcite; varying vec3 vTint; varying vec2 vC;
      float h1(float x){ return fract(sin(x * 91.17) * 4375.85); }\n` + s.vertexShader
      .replace('#include <uv_vertex>', `float ph = iDat.y, up = step(h1(ph + 0.3), uExcite * 1.04 - 0.02 + 0.03 * step(0.97, h1(ph + floor(uTime * 0.2 + ph * 9.0))));
        float bt = uTime * (1.5 + 1.3 * h1(ph + 0.7)) + ph * 10.0, fr = mix(step(h1(ph + 0.9) * 0.9 + 0.12, 0.35 + uExcite * 0.6) * step(0.45, fract(bt * 1.7)), 2.0 + step(0.5, fract(bt)), up);
        float row = floor(iDat.x / 16.0) * 4.0 + fr, cx = mod(iDat.x, 16.0); float ux = iDat.z > 0.0 ? uv.x : 1.0 - uv.x; vMapUv = vec2((cx + ux) / 16.0, 1.0 - (row + 1.0 - uv.y) / 8.0);
        vTint = vec3(0.86 + 0.26 * h1(ph + 0.11), 0.86 + 0.26 * h1(ph + 0.22), 0.86 + 0.26 * h1(ph + 0.33)); vC = uv;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(iFace.x, 0.75, iFace.y));')
      .replace('#include <begin_vertex>', `vec3 wc = cameraPosition - iPos; vec2 f2 = normalize(wc.xz + iFace * 2.0); vec3 rt = vec3(f2.y, 0.0, -f2.x); float hop = up * abs(sin(bt * 3.1415)) * 0.10;
        vec3 transformed = iPos + rt * position.x * iDat.w + vec3(0.0, position.y * iDat.w + hop, 0.0);`);
    s.fragmentShader = 'varying vec3 vTint; varying vec2 vC; uniform float uGain;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vTint * uGain * (0.45 + 0.55 * smoothstep(0.05, 0.42, vC.y));')
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = false; group.add(mesh); return uni;
}

// Perimeter boards: a scrolling LED ribbon
function ledTexture(words, cols) {
  return canvasTex(2048, 64, (c, w, h) => { const n = 8, k = w / n; for (let i = 0; i < n; i++) { const col = new THREE.Color(cols[i % cols.length]), dark = col.getHSL({}).l < 0.62; if (!dark) col.multiplyScalar(0.42); c.fillStyle = '#' + col.getHexString(); c.fillRect(i * k, 0, k, h); const g = c.createLinearGradient(i * k, 0, i * k + k, 0); g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(0.5, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(0,0,0,.35)'); c.fillStyle = g; c.fillRect(i * k, 0, k, h); c.fillStyle = dark ? '#fff' : '#10131a'; let s = 40; do { c.font = `800 ${s}px "Barlow Condensed", "Arial Narrow", Arial`; s -= 2; } while (c.measureText(words[i % words.length]).width > k * 0.84); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(words[i % words.length], i * k + k / 2, h / 2 + 3); } });
}
function ledMaterial(tex, gain) {
  const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }); m.color.setScalar(gain);
  const grid = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n { vec2 px = vMapUv * vec2(2048.0, 64.0); vec2 e = fwidth(px); vec2 q = smoothstep(0.5, 0.25, abs(fract(px) - 0.5)); diffuseColor.rgb *= mix(1.0, 0.45 + 0.75 * q.x * q.y, clamp(1.0 - max(e.x, e.y) * 1.4, 0.0, 1.0)); }'); };
  m.onBeforeCompile = grid; m.customProgramCacheKey = () => 'led'; return m;
}

function buildRoof(group, T, o, night) {
  const R0 = T.R + T.lanes * T.lw + o.gap, last = o.tiers[o.tiers.length - 1], L = T.L + o.extraL, rIn = R0 + last.start - 7, rOut = R0 + last.start + last.rows * last.depth + 4, top = last.h0 + last.rows * last.rise, yIn = top + 11, yOut = top + 5, segs = 224;
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= segs; i++) { const u = i / segs, sag = 0.9 * Math.cos(u * Math.PI * 2 * 56); for (let j = 0; j <= 4; j++) { const t = j / 4, a = ovalAt(L, mix(rIn, rOut, t), u * lapLen(L, mix(rIn, rOut, t))); pos.push(a.x, mix(yIn, yOut, t) + Math.sin(t * Math.PI) * (1.6 + sag * 0.5), a.z); uv.push(u * 224, t); if (i < segs && j < 4) { const k = i * 5 + j; idx.push(k, k + 5, k + 1, k + 1, k + 5, k + 6); } } }
  const mem = new THREE.Mesh(geom(pos, idx, uv), new THREE.MeshStandardMaterial({ color: o.roofColor, roughness: 0.7, side: THREE.DoubleSide, emissive: o.roofColor, emissiveIntensity: night ? 0.05 : 0.16 })); group.add(mem);
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.6, roughness: 0.38 });
  // radial trusses, ring beams and outer masts
  const n = 56, span = rOut - rIn, tb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.22, 1), steel, n * 9), M = new THREE.Object3D(); let k = 0;
  const bar = (a, b) => { M.position.copy(a).lerp(b, 0.5); M.up.set(0, 1, 0); M.lookAt(b); M.scale.set(1, 1, a.distanceTo(b)); M.updateMatrix(); tb.setMatrixAt(k++, M.matrix); };
  for (let i = 0; i < n; i++) { const P = (t, dy) => { const rr = mix(rIn, rOut, t), a = ovalAt(L, rr, (i / n) * lapLen(L, rr)); return new THREE.Vector3(a.x, mix(yIn, yOut, t) + Math.sin(t * Math.PI) * 1.6 + dy, a.z); }; bar(P(0, -0.3), P(0.5, -0.4)); bar(P(0.5, -0.4), P(1, -0.3)); bar(P(0, -0.3), P(0.35, -2.4)); bar(P(0.35, -2.4), P(0.7, -2.4)); bar(P(0.7, -2.4), P(1, -0.6)); bar(P(0.2, -0.4), P(0.35, -2.4)); bar(P(0.5, -0.4), P(0.35, -2.4)); bar(P(0.5, -0.4), P(0.7, -2.4)); bar(P(0.85, -0.4), P(0.7, -2.4)); }
  tb.frustumCulled = false; group.add(tb); void span;
  const ring = new THREE.Mesh(ovalWall(L, rIn, yIn - 1.5, yIn + 0.3, 300), new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide })); group.add(ring);
  // floodlight banks hung from the roof edge
  const nb = 44, lamp = canvasTex(128, 64, (c, w, h) => { c.fillStyle = '#05060a'; c.fillRect(0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) { const g = c.createRadialGradient(x * 32 + 16, y * 32 + 16, 1, x * 32 + 16, y * 32 + 16, 15); g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#fff6e6'); g.addColorStop(1, '#20222a'); c.fillStyle = g; c.beginPath(); c.arc(x * 32 + 16, y * 32 + 16, 14, 0, 7); c.fill(); } });
  const lm = new THREE.MeshBasicMaterial({ map: lamp, side: THREE.DoubleSide, toneMapped: false }); lm.color.setScalar(o.lampGain); const banks = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 1.5), lm, nb);
  for (let i = 0; i < nb; i++) { const a = ovalAt(L, rIn - 0.4, ((i + 0.5) / nb) * lapLen(L, rIn - 0.4)); M.position.set(a.x, yIn - 1.1, a.z); M.scale.set(1, 1, 1); M.up.set(0, 1, 0); M.lookAt(a.x * 0.3, 0, a.z * 0.2); M.updateMatrix(); banks.setMatrixAt(i, M.matrix); }
  banks.frustumCulled = false; group.add(banks);
  const fac = canvasTex(512, 256, (c, w, h) => { c.fillStyle = '#' + o.facade.getHexString(); c.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.03)'; c.fillRect(i * 32, 0, 32, h); c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(i * 32, 0, 2, h); } const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }); fac.repeat.set(0.06, 1);
  const wall = new THREE.Mesh(ovalWall(L, rOut - 2, 0, yOut + 0.8, 300), new THREE.MeshStandardMaterial({ map: fac, roughness: 0.7, side: THREE.DoubleSide })); group.add(wall);
  return { yIn, rIn, L };
}

function makeBoard(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return { c, g: c.getContext('2d'), tex }; }
const screenMat = (b, gain) => { const m = new THREE.MeshBasicMaterial({ map: b.tex, toneMapped: false }); m.color.setScalar(gain); return m; };

// ---------- the scene ----------
export class Venue3D {
  constructor(canvas, opts) {
    this.canvas = canvas; const q = (this.quality = opts.quality || detectQuality());
    const r = (this.renderer = opts.renderer || new THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance' }));
    this.maxDpr = Math.min(window.devicePixelRatio || 1, q.dpr); this.dpr = this.maxDpr; r.setPixelRatio(this.dpr);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = q.shadows > 0; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 1, 0.15, 3200); this.clock = new THREE.Timer(); this.lights = []; this.focus = new THREE.Vector3(); this.pm = new THREE.PMREMGenerator(r);
    this.film = q.post ? new Film(r, q) : null; this.venueGroup = null; this.kind = null; this.onFrame = null; this.idleT = 0; this.excite = 0; this.exciteTo = 0; this.perf = { t: 0, n: 0 };
    this.resize(); window.addEventListener('resize', () => this.resize());
    if (!opts.noLoop) { const loop = () => { requestAnimationFrame(loop); this.frame(); }; requestAnimationFrame(loop); }
  }
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.film) this.film.setSize(w * this.dpr, h * this.dpr);
  }
  // Keep the frame rate up by trading resolution when a device cannot hold it.
  adapt(raw) {
    const p = this.perf; if (raw > 0.25) return; p.t += raw; p.n++; if (p.t < 1.5) return; const ms = (p.t / p.n) * 1000; p.t = p.n = 0;
    const d = ms > 24 ? Math.max(0.6, this.dpr * 0.85) : ms < 13 ? Math.min(this.maxDpr, this.dpr * 1.08) : this.dpr; if (Math.abs(d - this.dpr) > 0.02) { this.dpr = d; this.resize(); }
  }

  build(kind, look) {
    const wet = kind === 'outdoor' && look.weather === 'rain', key = kind + ':' + (look.city || '') + ':' + look.session + (wet ? ':rain' : ''); if (this.key === key) return; this.key = key;
    if (this.venueGroup) { this.scene.remove(this.venueGroup); disposeTree(this.venueGroup); }
    if (this.envRT) this.envRT.dispose();
    for (const l of this.lights) { this.scene.remove(l); if (l.target) this.scene.remove(l.target); if (l.shadow && l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } } this.lights = []; this.casters = [];
    const g = (this.venueGroup = new THREE.Group()); this.scene.add(g); this.kind = kind; this.flame = null; this.leds = [];
    const seed = hashStr(look.city || 'x'), flag = (look.flag || ['#ffffff']).slice(0, 3);
    this.wet = WET.uWet.value = wet ? 1 : 0; if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain.material.dispose(); this.rain = null; }
    if (kind === 'indoor') this.buildIndoor(g, look, seed, flag); else this.buildOutdoor(g, look, seed, flag);
    if (this.film) { this.film.bloom.strength = this.bloomK; this.film.bloom.threshold = 1.15; this.film.bloom.radius = 0.6; this.film.cut(); }
    if (wet) this.overcast(look.session || 'evening');
    g.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { o.updateMatrix(); o.matrixAutoUpdate = o === this.flame; } });
  }
  // A light whose tight shadow box follows the action.
  beam(color, power, dir, size, cast = true) {
    const l = new THREE.DirectionalLight(color, power), q = this.quality; l.userData.dir = new THREE.Vector3(...dir).normalize(); l.position.copy(l.userData.dir).multiplyScalar(90);
    if (q.shadows && cast) { l.castShadow = true; l.shadow.mapSize.setScalar(q.shadows); const c = l.shadow.camera; c.left = c.bottom = -size; c.right = c.top = size; c.near = 20; c.far = 170; l.shadow.bias = -0.00025; l.shadow.normalBias = 0.012; l.shadow.radius = 2.2; l.userData.size = size; this.casters.push(l); }
    this.scene.add(l, l.target); this.lights.push(l); return l;
  }
  ambient(sky, ground, power) { const h = new THREE.HemisphereLight(sky, ground, power); this.scene.add(h); this.lights.push(h); }
  aimShadows() { for (const l of this.casters) { const z = this.tight || l.userData.size, c = l.shadow.camera; if (c.right !== z) { c.left = c.bottom = -z; c.right = c.top = z; c.updateProjectionMatrix(); } const s = z * 2 / this.quality.shadows * 4, f = this.focus; l.target.position.set(Math.round(f.x / s) * s, 0, Math.round(f.z / s) * s); l.position.copy(l.target.position).addScaledVector(l.userData.dir, 90); l.target.updateMatrixWorld(); } }
  environment(build, intensity) { const s = new THREE.Scene(); build(s); this.envRT = this.pm.fromScene(s, 0.02, 0.1, 4000); this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = intensity; disposeTree(s); }

  buildOutdoor(g, look, seed, flag) {
    const T = OUT, r = rand(seed), sess = look.session || 'evening', day = sess === 'day', night = sess === 'night'; this.T = T; this.bank = null;
    const sets = [['#a8202a', '#7c1a3c', '#8f8f94', '#b8bcc4'], ['#14509a', '#1a6fb8', '#0e3c74', '#c4cad2'], ['#c25a16', '#c98a1c', '#8a3a1a', '#d2cdc2'], ['#3b4a58', '#56677a', '#2c3844', '#8a98a8'], flag.concat(['#c6cad0'])];
    const led = ledTexture([(look.city || 'OLYMPIC WORLD').toUpperCase(), 'OLYMPIC WORLD', 'SPRINT PROGRAM', (look.subtitle || 'ATHLETICS').toUpperCase().slice(0, 26)], [flag[0] || '#14509a', '#10131c', flag[1] || '#c62828', '#10131c']); led.repeat.set(-1 / 56, 1); this.leds.push(led);
    const led2 = led.clone(); led2.needsUpdate = true; led2.repeat.set(-1 / 48, 1); this.leds.push(led2);
    const o = { gap: 9, extraL: 6 + r() * 8, lampGain: day ? 1.1 : night ? 16 : 11, seatColors: sets[Math.floor(r() * sets.length)], roofColor: new THREE.Color().setHSL(r(), 0.04, 0.78), facade: new THREE.Color().setHSL(0.6, 0.12, 0.14),
      fascia: (t) => (t.front ? ledMaterial(led2, day ? 0.8 : 1.25) : new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.7, side: THREE.DoubleSide })),
      tiers: [{ start: 0, rows: 26, depth: 0.85, rise: 0.4, h0: 1.5 }, { start: 26 * 0.85 + 2.5, rows: 24, depth: 0.85, rise: 0.56, h0: 1.5 + 26 * 0.4 + 4.6, colorShift: 1, front: 0.35 }] };
    buildTrack(g, T, '#39424e'); buildInfield(g, T);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1400, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a4f50, roughness: 1 })); ground.position.y = -0.3; g.add(ground);
    const bowl = buildBowl(g, T, o, this.quality); this.crowdU = buildCrowd(g, bowl, this.quality, seed, this.quality.crowd); this.crowdU.uGain.value = day ? 1 : 0.92;
    const roof = buildRoof(g, T, o, !day);
    // LED perimeter boards
    const bd = T.R + T.lanes * T.lw + 7.4, boards = new THREE.Mesh(ovalWall(T.L + o.extraL * 0.5, bd, 0.04, 0.94, 300, 0.12), ledMaterial(led, day ? 0.9 : 1.35)); g.add(boards);
    const bb = new THREE.Mesh(ovalWall(T.L + o.extraL * 0.5, bd + 0.14, 0, 0.97, 300), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.6, side: THREE.DoubleSide })); g.add(bb);
    this.trackside(g, T);
    const sb = (this.board = makeBoard(1024, 512)), sx = T.L / 2 + T.R + 27, black = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.4, metalness: 0.4 });
    for (const s of [-1, 1]) { const y = o.tiers[1].h0 + 16, scr = new THREE.Mesh(new THREE.PlaneGeometry(27, 13.5), screenMat(sb, day ? 1 : 1.5)); scr.position.set(s * sx, y, 0); scr.rotation.y = -s * Math.PI / 2; g.add(scr); box(g, 1.2, 15, 28.5, s * (sx + 0.7), y, 0, black); }
    const bowlM = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.1, 1.8, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.95, roughness: 0.22, side: THREE.DoubleSide })); bowlM.position.set(T.L / 2 + T.R + 30, roof.yIn + 7, 0); g.add(bowlM);
    const flame = (this.flame = new THREE.Mesh(new THREE.ConeGeometry(1.9, 6, 24, 8, true).translate(0, 3, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; uniform float t; void main(){ u = uv; vec3 p = position; float k = uv.y * uv.y; p.x += sin(t * 7.0 + uv.y * 6.0) * k * 1.1; p.z += cos(t * 5.3 + uv.y * 5.0) * k * 0.9; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }', fragmentShader: 'varying vec2 u; uniform float t; void main(){ float n = sin(u.x * 44.0 + t * 9.0) * sin(u.y * 14.0 - t * 12.0); float a = smoothstep(1.0, 0.2, u.y + n * 0.12); gl_FragColor = vec4(mix(vec3(9.0, 4.2, 1.0), vec3(5.0, 0.9, 0.1), u.y) * a, a); }' }))); flame.position.set(bowlM.position.x, roof.yIn + 7.4, 0); g.add(flame);
    // sky
    const elev = day ? 42 : night ? -4 : 3.2, sunDir = new THREE.Vector3().setFromSphericalCoords(1, (90 - elev) * Math.PI / 180, (day ? 48 : 205) * Math.PI / 180), mkSky = () => { const s = new Sky(); s.scale.setScalar(2900); const u = s.material.uniforms; u.sunPosition.value.copy(sunDir); u.rayleigh.value = day ? 1.1 : night ? 0.4 : 2.4; u.mieCoefficient.value = day ? 0.00375 : 0.018; u.mieDirectionalG.value = 0.8; if (u.showSunDisc) u.showSunDisc.value = 0; return s; };
    const sky = mkSky(); sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', `gl_FragColor = vec4( texColor * ${day ? '0.16' : night ? '0.5' : '0.55'} + vec3(${night ? '0.006, 0.010, 0.024' : '0.0'}), 1.0 );`); sky.frustumCulled = false; g.add(sky);
    this.scene.background = null; this.scene.fog = new THREE.Fog(night ? 0x0b1020 : day ? 0xb9c8d8 : 0x59607a, 180, 1900);
    this.environment((s) => { const es = mkSky(); if (day) es.material.fragmentShader = es.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( min(texColor * 0.3, vec3(6.0)), 1.0 );'); s.add(es); const dark = new THREE.Mesh(new THREE.CylinderGeometry(95, 70, 34, 48, 1, true).translate(0, 15, 0), new THREE.MeshBasicMaterial({ color: day ? 0x59585c : 0x24252b, side: THREE.BackSide })); s.add(dark); s.add(new THREE.Mesh(new THREE.CircleGeometry(75, 32).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: day ? 0x4b3a2e : 0x2a1d17 }))); if (!day) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, b = new THREE.Mesh(new THREE.BoxGeometry(9, 2.5, 9), new THREE.MeshBasicMaterial()); b.material.color.setScalar(night ? 26 : 20); b.position.set(Math.cos(a) * 88, 33, Math.sin(a) * 88); s.add(b); } }, day ? 0.9 : night ? 0.62 : 0.75);
    if (day) { this.beam(0xfff1dc, 3.9, sunDir.toArray(), 17); this.ambient(0x9fc0ee, 0x6a4a38, 1.0); this.bloomK = 0.14; this.renderer.toneMappingExposure = 0.72; }
    else { // banks of floodlights on both sides give the crossed shadows of a night meet
      this.beam(0xfff3df, 2.9, [0.72, 0.85, 0.66], 15); this.beam(0xe8f0ff, 1.9, [-0.3, 0.8, -0.8], 15); this.beam(0xfff3df, 0.8, [-0.8, 0.7, 0.55], 15, false); this.ambient(night ? 0x3a4a72 : 0x8490b4, 0x4a3026, night ? 0.35 : 0.5); this.bloomK = 0.3; this.renderer.toneMappingExposure = night ? 0.98 : 0.96; }
    this.drawBoard(look.city ? look.city.toUpperCase() : 'OLYMPIC WORLD', look.subtitle || '', []);
  }
  // A wet evening: flat light, haze, falling rain and a mirror of the stadium in the track.
  overcast(sess) {
    const day = sess === 'day', fog = this.scene.fog; fog.color.set(day ? 0x8d979f : sess === 'night' ? 0x10151f : 0x4a505c); fog.near = 60; fog.far = day ? 700 : 900;
    for (const l of this.lights) { if (l.isHemisphereLight) { l.intensity *= day ? 2.0 : 1.35; if (day) l.color.set(0xc3ccd4); } else if (day) { l.intensity *= 0.30; l.color.set(0xdfe6ee); } else l.intensity *= 0.92; }
    if (day) { this.scene.environmentIntensity *= 0.8; this.renderer.toneMappingExposure *= 1.3; }
    this.venueGroup.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.rayleigh) { o.material.fragmentShader = o.material.fragmentShader.replace(/gl_FragColor = vec4\( (texColor[^;]*), 1\.0 \);/, (m, e) => `vec3 oc = ${e}; gl_FragColor = vec4(mix(oc, vec3(dot(oc, vec3(0.3, 0.6, 0.1))) * vec3(0.92, 0.97, 1.05) * ${day ? '0.55' : '0.8'}, 0.88), 1.0);`); o.material.needsUpdate = true; } });
    const n = this.quality.level === 'low' ? 1400 : this.quality.level === 'medium' ? 3000 : 6000, p = new Float32Array(n * 6), e = new Float32Array(n * 2), r = rand(99), gm = new THREE.BufferGeometry();
    for (let i = 0; i < n; i++) { const a = [r() * 26, r() * 12, r() * 26]; for (let k = 0; k < 2; k++) { p.set(a, (i * 2 + k) * 3); e[i * 2 + k] = k; } }
    gm.setAttribute('position', new THREE.BufferAttribute(p, 3)); gm.setAttribute('end', new THREE.BufferAttribute(e, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: WET.uRainT, uC: { value: new THREE.Color(0xc9d6e6).multiplyScalar(day ? 0.9 : 1.1) } }, vertexShader: 'attribute float end; uniform float uT; varying float vA; void main(){ vec3 b = vec3(26.0, 12.0, 26.0), v = vec3(1.1, -11.0, 0.5), p = position + v * uT; vec3 c = cameraPosition - b * 0.5; p = c + mod(p - c, b); p -= v * 0.020 * end; float d = length(p - cameraPosition); vA = (1.0 - end * 0.8) * smoothstep(0.6, 2.0, d) * smoothstep(14.0, 6.0, d) * step(0.0, p.y); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }', fragmentShader: 'uniform vec3 uC; varying float vA; void main(){ gl_FragColor = vec4(uC, vA * 0.20); }' });
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    this.rain = new THREE.LineSegments(gm, m); this.rain.frustumCulled = false; this.scene.add(this.rain);
  }
  // Draw the scene from under the track into a small texture the wet ground can look up.
  mirror() {
    const q = this.quality; WET.uMirOn.value = 0; if (!this.wet || q.level === 'low') return;
    const r = this.renderer, c = this.camera, k = q.level === 'medium' ? 0.3 : 0.5, s = r.getDrawingBufferSize(_s2), w = Math.max(64, Math.round(s.x * k)), h = Math.max(64, Math.round(s.y * k));
    if (!this.mirRT) { this.mirRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.mirCam = new THREE.PerspectiveCamera(); WET.tMir.value = this.mirRT.texture; } else if (this.mirRT.width !== w || this.mirRT.height !== h) this.mirRT.setSize(w, h);
    const m = this.mirCam; c.updateMatrixWorld(); m.position.setFromMatrixPosition(c.matrixWorld); m.position.y *= -1; const f = c.getWorldDirection(_f); m.up.set(0, 1, 0).transformDirection(c.matrixWorld); m.up.set(-m.up.x, m.up.y, -m.up.z); // a level camera stays level below the water
    m.lookAt(m.position.x + f.x, m.position.y - f.y, m.position.z + f.z); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse); m.near = c.near; m.far = c.far; m.updateMatrixWorld();
    WET.uMir.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const sh = r.shadowMap.autoUpdate, rt = r.getRenderTarget(), tone = r.toneMapping; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; if (this.rain) this.rain.visible = false;
    WET.tMir.value = null; r.setRenderTarget(this.mirRT); r.clear(); r.render(this.scene, m); r.setRenderTarget(rt); WET.tMir.value = this.mirRT.texture;
    r.shadowMap.autoUpdate = sh; r.toneMapping = tone; if (this.rain) this.rain.visible = true; WET.uMirOn.value = 1;
  }
  // Paper falling over the champion.
  confetti(at, colors) {
    this.sweep(); const n = this.quality.level === 'low' ? 400 : 1500, g = new THREE.InstancedBufferGeometry(), b = new THREE.PlaneGeometry(0.055, 0.032); g.index = b.index; g.attributes.position = b.attributes.position; g.attributes.normal = b.attributes.normal; g.instanceCount = n;
    const o = new Float32Array(n * 4), c = new Float32Array(n * 3), q = new THREE.Color(); for (let i = 0; i < n; i++) { o.set([(Math.random() - 0.5) * 12, Math.random() * 7 + 2.6, (Math.random() - 0.5) * 10, Math.random()], i * 4); q.set(colors[i % colors.length]).multiplyScalar(0.8); c.set([q.r, q.g, q.b], i * 3); }
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(o, 4)); g.setAttribute('tint', new THREE.InstancedBufferAttribute(c, 3));
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: { value: 0 } }, vertexShader: `attribute vec4 seed; attribute vec3 tint; uniform float uT; varying vec3 vC; void main(){ float s = seed.w, t = uT, y = seed.y - t * (0.75 + 0.5 * s), land = step(y, 0.012 + s * 0.004); y = max(y, 0.012 + s * 0.004); float fall = min(t, (seed.y - 0.01) / (0.75 + 0.5 * s));
      float a = fall * (3.0 + 5.0 * s) + s * 40.0, e = fall * (2.0 + 4.0 * fract(s * 7.0)); vec3 p = position; if (land < 0.5) { p.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.yz; } else p = vec3(p.x, 0.0, p.y); p.xz = mat2(cos(e), sin(e), -sin(e), cos(e)) * p.xz;
      float l = land < 0.5 ? 0.55 + 0.75 * abs(cos(a)) : 0.8; vC = tint * l; vec4 w = modelMatrix * vec4(p + vec3(seed.x + sin(fall * 1.3 + s * 20.0) * 0.5, y, seed.z + cos(fall * 1.1 + s * 31.0) * 0.4), 1.0); gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 0.5); }' });
    m.forceSinglePass = true; const mesh = (this.paper = new THREE.Mesh(g, m)); mesh.position.copy(at); mesh.frustumCulled = false; this.scene.add(mesh);
  }
  sweep() { if (this.paper) { this.scene.remove(this.paper); this.paper.geometry.dispose(); this.paper.material.dispose(); this.paper = null; } }
  // finish gantry, photo-finish tower, starter's stand, camera rail, benches
  trackside(g, T) {
    const o = T.R + T.lanes * T.lw, H = T.L / 2, dark = new THREE.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.5, metalness: 0.3 }), steel = new THREE.MeshStandardMaterial({ color: 0xaeb4bb, roughness: 0.3, metalness: 0.85 }), white = new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.45 }), cloth = new THREE.MeshStandardMaterial({ color: 0x1c3d73, roughness: 0.8 });
    const clock = (this.finishClock = makeBoard(512, 160)), cm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.81), screenMat(clock, 1.3)); cm.position.set(H + 3.4, 1.42, o + 2.3); cm.rotation.y = -Math.PI / 2 - 0.5; g.add(cm); const cb = box(g, 0.16, 0.95, 2.75, H + 3.49, 1.42, o + 2.35, dark, -0.5); box(g, 0.1, 0.95, 0.1, H + 3.55, 0.47, o + 2.38, steel); void cb;
    for (const z of [T.R - 1.6, o + 1.7]) { box(g, 0.14, 2.1, 0.14, H, 1.05, z, white); box(g, 0.3, 0.24, 0.3, H, 2.18, z, dark); }
    box(g, 2.2, 3.4, 2.2, H + 0.2, 1.7, o + 5.6, white); box(g, 2.5, 0.12, 2.5, H + 0.2, 3.46, o + 5.6, dark); const gl = box(g, 2.24, 0.8, 1.8, H + 0.2, 2.7, o + 5.6, new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.06, metalness: 0.5 })); gl.castShadow = false;
    for (const s of [0, 0.5]) box(g, 126, 0.05, 0.06, -8, 0.14, o + 4.1 + s, steel); // dolly rail
    for (let i = 0; i < 40; i++) box(g, 0.08, 0.1, 0.66, -70 + i * 3.18, 0.06, o + 4.35, dark);
    for (const x of [H - 100 - 3.5, H - 110 - 3.5]) { box(g, 0.9, 0.5, 0.9, x, 0.25, o + 2.2, cloth); }
    for (let i = 0; i < 6; i++) { box(g, 2, 0.07, 0.42, H - 24 - i * 9, 0.45, T.R - 3, white); for (const s of [-0.8, 0.8]) box(g, 0.07, 0.43, 0.4, H - 24 - i * 9 + s, 0.22, T.R - 3, steel); }
  }

  buildIndoor(g, look, seed, flag) {
    const T = IN; this.T = T; this.scene.background = new THREE.Color(0x07090e); this.scene.fog = new THREE.Fog(0x07090e, 90, 330);
    this.bank = (x, z) => { if (Math.abs(x) <= T.L / 2) return 0; const cx = Math.sign(x) * T.L / 2, e = clampS((Math.abs(x) - T.L / 2) / 6); return Math.max(0, Math.hypot(x - cx, z) - T.R) * 0.18 * e; };
    const bankGeo = (q, dy) => { const p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.bank(p.getX(i), p.getZ(i)) + dy); q.computeVertexNormals(); return q; };
    const mat = trackMat('#24539c'), lm = lineMat(1), lm2 = lineMat(2), add = (q, m) => { const x = new THREE.Mesh(q, m); x.receiveShadow = true; g.add(x); return x; }, sl = T.straightLanes, sw = 1.22, z0 = -sl * sw / 2;
    add(new THREE.PlaneGeometry(300, 200).rotateX(-Math.PI / 2).translate(0, -0.03, 0), new THREE.MeshStandardMaterial({ color: 0x1a1f29, roughness: 0.32, metalness: 0.1 }));
    add(bankGeo(ovalStrip(T.L, T.R - 0.3, T.R + T.lanes * T.lw + 0.6, 0, 400), 0), mat);
    const rim = ovalWall(T.L, T.R + T.lanes * T.lw + 0.6, 0, 1, 400), rp = rim.attributes.position; for (let i = 1; i < rp.count; i += 2) rp.setY(i, this.bank(rp.getX(i), rp.getZ(i))); add(rim, new THREE.MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.5, side: THREE.DoubleSide }));
    for (let k = 0; k <= T.lanes; k++) add(bankGeo(ovalStrip(T.L, T.R + k * T.lw - 0.025, T.R + k * T.lw + 0.025, 0, 400), 0.005), lm);
    add(infieldGeo(T.L, T.R - 0.3).translate(0, -0.004, 0), trackMat('#1b3a6e'));
    add(rect(-36, 38, z0 - 0.4, -z0 + 0.4, 0.002), mat); for (let k = 0; k <= sl; k++) add(rect(-36, 38, z0 + k * sw - 0.025, z0 + k * sw + 0.025, 0.006), lm);
    add(rect(29.975, 30.025, z0, -z0, 0.007), lm2); add(rect(-30.05, -30, z0, -z0, 0.007), lm2); for (let i = 1; i <= sl; i++) { laneNumber(g, i, 31.6, z0 + (i - 0.5) * sw, 0.95); laneNumber(g, i, -31.4, z0 + (i - 0.5) * sw, 0.7); }
    const led = ledTexture([(look.city || 'WORLD INDOOR').toUpperCase(), 'INDOOR ATHLETICS', 'OLYMPIC WORLD', (look.subtitle || 'SPRINT PROGRAM').toUpperCase().slice(0, 26)], [flag[0] || '#1565c0', '#0d1018', flag[1] || '#c62828', '#0d1018']); led.repeat.set(-1 / 40, 1); this.leds.push(led);
    const o = { gap: 5, extraL: 2, seatColors: [flag[0] || '#1565c0', '#39434f', flag[1] || '#a82020', '#39434f'], fascia: () => ledMaterial(led, 1.3), tiers: [{ start: 0, rows: 28, depth: 0.82, rise: 0.48, h0: 2.0, front: 1.0 }] };
    const bowl = buildBowl(g, T, o, this.quality); this.crowdU = buildCrowd(g, bowl, this.quality, seed, Math.round(this.quality.crowd * 0.6)); this.crowdU.uGain.value = 0.5;
    const dark = new THREE.MeshStandardMaterial({ color: 0x0d1016, roughness: 0.9, side: THREE.DoubleSide }), steel = new THREE.MeshStandardMaterial({ color: 0x59616c, roughness: 0.4, metalness: 0.7 }); box(g, 160, 1, 120, 0, 34, 0, dark).castShadow = false; for (const [w, d, x, z] of [[160, 1, 0, 58], [160, 1, 0, -58], [1, 120, 79, 0], [1, 120, -79, 0]]) box(g, w, 40, d, x, 15, z, dark).castShadow = false;
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); lamp.color.setScalar(9);
    for (const z of [-22, -8, 8, 22]) { for (const y of [27, 28.6]) box(g, 120, 0.18, 0.18, 0, y, z, steel).castShadow = false; for (let i = 0; i < 40; i++) { const b = box(g, 0.1, 2.2, 0.1, -58.5 + i * 3, 27.8, z, steel); b.rotation.z = i % 2 ? 0.72 : -0.72; b.castShadow = false; } for (let i = 0; i < 13; i++) { const b = box(g, 1.5, 0.12, 0.6, -54 + i * 9, 26.8, z, lamp); b.castShadow = false; } }
    const sb = (this.board = makeBoard(1024, 512)); for (const s of [-1, 1]) { const scr = new THREE.Mesh(new THREE.PlaneGeometry(15, 7.5), screenMat(sb, 1.4)); scr.position.set(s * 47, 19.5, 0); scr.rotation.y = -s * Math.PI / 2; g.add(scr); box(g, 0.8, 8.2, 15.8, s * 47.5, 19.5, 0, dark); }
    this.finishClock = makeBoard(512, 160); const cm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.75), screenMat(this.finishClock, 1.3)); cm.position.set(32.5, 1.3, -z0 + 2.2); cm.rotation.y = -Math.PI / 2 - 0.5; g.add(cm); box(g, 0.14, 0.86, 2.5, 32.6, 1.3, -z0 + 2.26, dark, -0.5); box(g, 0.1, 0.9, 0.1, 32.64, 0.44, -z0 + 2.28, steel);
    for (const z of [z0 - 0.9, -z0 + 0.9]) { box(g, 0.14, 1.9, 0.14, 30, 0.95, z, steel); } const pad = new THREE.MeshStandardMaterial({ color: 0xb01f2e, roughness: 0.7 }); box(g, 0.9, 2.2, sl * sw + 1.5, 39, 1.1, 0, pad);
    this.environment((s) => { s.background = new THREE.Color(0x0b0e15); for (let i = 0; i < 6; i++) for (const z of [-22, -8, 8, 22]) { const b = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, 2), new THREE.MeshBasicMaterial()); b.material.color.setScalar(30); b.position.set(-45 + i * 18, 27, z); s.add(b); } s.add(new THREE.Mesh(new THREE.CircleGeometry(60, 32).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: 0x14233d }))); }, 0.55);
    this.beam(0xf6f8ff, 3.0, [0.7, 0.9, 0.55], 14); this.beam(0xfff0dd, 1.6, [-0.4, 0.9, -0.65], 14); this.ambient(0x6d7ea6, 0x1c2a44, 0.45); this.bloomK = 0.34; this.renderer.toneMappingExposure = 0.96;
    this.drawBoard(look.city ? look.city.toUpperCase() : 'INDOOR', look.subtitle || '', []);
  }

  drawBoard(title, sub, rows) {
    const b = this.board; if (!b) return;
    const g = b.g, W = b.c.width, H = b.c.height;
    const grd = g.createLinearGradient(0, 0, W, H); grd.addColorStop(0, '#0b1d3a'); grd.addColorStop(1, '#122e5c');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffd34d'; g.fillRect(0, 0, W, 8);
    g.fillStyle = '#fff'; g.font = 'bold 64px Arial'; g.fillText(title.slice(0, 26), 36, 86);
    g.fillStyle = '#9fc3ff'; g.font = '36px Arial'; g.fillText(sub.slice(0, 46), 36, 138);
    g.font = 'bold 34px Arial';
    rows.slice(0, 8).forEach((r, i) => {
      const y = 196 + i * 40;
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)'; g.fillRect(30, y - 30, W - 60, 38);
      g.fillStyle = r.hi ? '#ffd34d' : '#fff';
      g.fillText(String(r.a || ''), 44, y); g.fillText(String(r.b || '').slice(0, 26), 110, y); g.fillText(String(r.c || ''), 640, y);
      g.textAlign = 'right'; g.fillText(String(r.d || ''), W - 50, y); g.textAlign = 'left';
    });
    b.tex.needsUpdate = true;
  }

  drawClock(text, color) {
    const b = this.finishClock; if (!b) return;
    const g = b.g; g.fillStyle = '#050505'; g.fillRect(0, 0, 512, 160);
    g.fillStyle = color || '#ff3b2f'; g.font = 'bold 120px "Courier New", monospace'; g.textAlign = 'center'; g.fillText(text, 256, 124); g.textAlign = 'left';
    b.tex.needsUpdate = true;
  }

  setExcite(v) { this.exciteTo = v; }

  frame() {
    this.clock.update(); const raw = this.clock.getDelta(), dt = Math.min(0.05, raw), t = this.clock.getElapsed(); this.adapt(raw);
    if (this.film) Object.assign(this.film.view, { dof: 0, blur: 0, focus: 30 });
    if (this.onFrame) this.onFrame(dt, t); else this.idle(dt);
    this.preRender(dt, t); this.draw(dt);
  }
  preRender(dt, t = this.clock.getElapsed()) {
    this.excite += (this.exciteTo - this.excite) * Math.min(1, dt * 2.6); if (this.crowdU) { this.crowdU.uTime.value = t; this.crowdU.uExcite.value = this.excite; }
    WET.uRainT.value = t % 3600; if (this.paper) this.paper.material.uniforms.uT.value += dt;
    if (this.flame) this.flame.material.uniforms.t.value = t; for (const l of this.leds || []) l.offset.x = Math.floor(t * 50) / 2048; this.aimShadows();
  }
  draw(dt) { this.mirror(); if (this.film) this.film.render(this.scene, this.camera, dt); else this.renderer.render(this.scene, this.camera); }

  // Slow orbit for menus.
  idle(dt) {
    this.idleT += dt * 0.03; const inn = this.kind === 'indoor', a = this.idleT + 0.6, R = inn ? 30 : 74; this.focus.set(0, 0, inn ? 0 : 40);
    this.camera.fov = 48; this.camera.updateProjectionMatrix(); this.camera.position.set(Math.cos(a) * R, inn ? 11 : 21, Math.sin(a) * R * 0.66); this.camera.lookAt(-Math.cos(a) * R * 0.25, inn ? 3 : 7, -Math.sin(a) * R * 0.25);
  }
}
const _s2 = new THREE.Vector2(), _f = new THREE.Vector3();
const clampS = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export function laneTag(g, n, x, y, z, ry = Math.PI / 2) { const t = canvasTex(64, 64, (c) => { c.fillStyle = '#e0b21c'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#111'; c.font = '800 56px "Barlow Condensed", Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 32, 35); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 })); m.rotation.y = ry; m.position.set(x, y, z); g.add(m); }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function disposeTree(o) {
  o.traverse((x) => {
    if (x.geometry) x.geometry.dispose(); if (x.isInstancedMesh) x.dispose();
    if (x.material) for (const m of Array.isArray(x.material) ? x.material : [x.material]) { for (const k of ['map', 'emissiveMap']) if (m[k] && !m[k].userData.shared) m[k].dispose(); m.dispose(); }
  });
}

export function detectQuality(pref) {
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 600, cores = navigator.hardwareConcurrency || 4, lvl = pref || (mobile ? 'medium' : cores >= 8 ? 'high' : 'medium');
  return { ultra: { level: 'ultra', dpr: 2, shadows: 4096, crowd: 40000, post: true, msaa: 4, ao: 20, dof: true, motion: true }, high: { level: 'high', dpr: 1.5, shadows: 2048, crowd: 26000, post: true, msaa: 4, ao: 12, dof: true, motion: true }, medium: { level: 'medium', dpr: 1.25, shadows: 1024, crowd: 14000, post: true, msaa: 2, ao: 0, dof: true, motion: false }, low: { level: 'low', dpr: 1, shadows: 0, crowd: 9000, post: false, msaa: 0, ao: 0 } }[lvl] || detectQuality('medium');
}
