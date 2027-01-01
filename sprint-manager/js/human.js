/* Olympic World: Sprint Program - athletes: a morphable, skinned human with a sprint kit and a biomechanics-driven pose solver.
   Mesh, skins and hair come from MakeHuman (CC0), packed by tools/build_athletes.py. Character space: +z forward, +y up, +x the athlete's left. */
import * as THREE from 'three';

const OSS = window.OSS;
const DIR = new URL('../assets/', import.meta.url).href;
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, PI = Math.PI, RAD = PI / 180;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export function hashId(n) { let x = (Math.floor(n) * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x = (x ^ (x >>> 13)) >>> 0; return x / 4294967296; }

// ---------- data ----------
let H = null, loading = null;
const TEX = {};
export function athletesReady() { return !!H; }
export const texture = (n) => TEX[n];
export function loadAthletes(level) {
  if (loading) return loading;
  loading = (async () => {
    const get = async (f) => { const r = await fetch(DIR + f); if (!r.ok) throw new Error('Could not load ' + f); return r; };
    const [man, buf] = await Promise.all([get('human.json').then((r) => r.json()), get('human.bin').then((r) => r.arrayBuffer())]);
    const T = { i16: Int16Array, u16: Uint16Array, u8: Uint8Array, f32: Float32Array, u32: Uint32Array };
    const d = {};
    for (const k in man.data) { const [o, n, t] = man.data[k]; let a = new T[t](buf, o, n); if (t === 'i16') { const s = man.scales[k], f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = a[i] * s; a = f; } d[k] = a; }
    const size = level === 'low' ? 512 : level === 'medium' ? 1024 : 2048;
    const tl = new THREE.ImageBitmapLoader(); tl.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    const tex = async (name, file, srgb = true, max = size) => {
      let img = await tl.loadAsync(DIR + file);
      if (img.width > max) img = await createImageBitmap(img, { resizeWidth: max, resizeHeight: max, resizeQuality: 'high' });
      const t = new THREE.Texture(img); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; t.userData.shared = true; TEX[name] = t;
    };
    const list = ['skin_m_dark', 'skin_m_mid', 'skin_m_light', 'skin_w_dark', 'skin_w_mid', 'skin_w_light', 'eye_brown', 'eye_brownlight', 'eye_blue', 'eye_green'].map((n) => tex(n, n + '.jpg'));
    for (const n of ['hair_short01', 'hair_short02', 'hair_short04', 'hair_afro', 'hair_pony', 'brow', 'browW', 'lash']) list.push(tex(n, n + '.webp', true, 1024));
    list.push(tex('teeth', 'teeth.jpg', true, 256), tex('crowd', 'crowd.webp', true, level === 'low' ? 1024 : 2048).catch(() => {}), tex('shoe', 'shoe.jpg', true, 1024), tex('skin_n', 'skin_n.jpg', false, 1024));
    await Promise.all(list);
    H = Object.assign(man, { d, B: Object.fromEntries(man.bones.map((b, i) => [b, i])) });
  })();
  return loading;
}

// ---------- shared shader code: where the kit sits on the body (rest-pose coordinates, metres) ----------
const KIT_GLSL = `
varying vec3 vRest; varying vec3 vBind; uniform int uCut;
// How far down the arm a point sits: 0 shoulder, 1 elbow, 2 wrist; -1 away from the arm.
float armT(vec3 p){ vec3 a = vec3(abs(p.x), p.yz), S = vec3(0.175, 0.525, 0.015), E = vec3(0.322, 0.350, 0.013), W = vec3(0.441, 0.245, 0.177);
  float u = dot(a - S, E - S) / dot(E - S, E - S), f = dot(a - E, W - E) / dot(W - E, W - E); vec3 q = f > 0.0 ? E + (W - E) * f : S + (E - S) * u;
  return a.x < 0.16 || length(a - q) > 0.115 ? -1.0 : f > 0.0 ? 1.0 + f : u; }
// > 0 inside the garment. Cuts: 0 singlet and half tights, 1 short-sleeve speedsuit, 2 crop top and briefs, 3 crop top and short tights, 4 long-sleeve speedsuit, 5 singlet and full tights
float kitMask(vec3 p){
  float ax = abs(p.x);
  float front = smoothstep(-0.01, 0.05, p.z);
  float neckY = mix(0.520 + ax * ax * 9.0, 0.455 + ax * ax * 15.0, front);
  float neck = neckY - p.y;
  float hole = mix(0.176, 0.128, smoothstep(0.38, 0.52, p.y)) - ax;
  float along = dot(vec2(ax, p.y) - vec2(0.181, 0.525), vec2(0.648, -0.762));
  float sleeve = 0.085 - along;
  float top = min(neck, p.y < 0.36 ? 1.0 : hole);
  if (p.y < 0.36) top = min(top, 0.235 - ax);
  float legs = vBind.y + 0.205;
  if (uCut == 5) return min(top, p.y + 0.690);
  if (uCut == 4) { float t = armT(p); return min(t > 0.3 ? (1.93 - t) * 0.22 : mix(0.578, 0.505 + ax * ax * 16.0, front) + max(0.0, ax - 0.085) * 2.0 - p.y, p.y + 0.690); }
  if (uCut == 1) { top = min(mix(0.578, 0.505 + ax * ax * 16.0, front) + max(0.0, ax - 0.085) * 2.0 - p.y, max(sleeve, p.y < 0.36 ? 0.235 - ax : -1.0)); return min(top, legs); }
  if (uCut == 0) return min(top, legs);
  if (uCut == 9) return -1.0;
  float crop = min(top, p.y - 0.292);
  float waist = 0.100 - p.y - 0.10 * front * (0.14 - ax);
  float brief = uCut == 2 ? p.y + 0.082 - max(0.0, ax - 0.03) * 0.52 : p.y + 0.095;
  return max(crop, min(waist, brief));
}`;
// Where hair grows, > 0 inside (rest-pose metres): a lined-up front, temples, over the ear and down to the nape.
const SCALP_GLSL = `
float scalpLine(float z){
  float y = mix(0.690, 0.706, smoothstep(-0.03, 0.0, z)); y = mix(y, 0.768, smoothstep(0.0, 0.016, z)); y = mix(y, 0.742, smoothstep(0.048, 0.058, z));
  y = mix(y, 0.768, smoothstep(0.072, 0.080, z)); return mix(y, 0.798, smoothstep(0.080, 0.112, z)); }
float scalpMask(vec3 p){ return p.y - scalpLine(p.z) - 0.005 * smoothstep(0.05, 0.02, abs(p.x)) * smoothstep(0.10, 0.12, p.z) * uPeak; }`;
const NOISE_GLSL = `
float h31(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
vec3 bumpN(vec3 n, vec3 vp, float h, float face){ vec3 sx = dFdx(vp), sy = dFdy(vp); vec3 r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1) * face;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * n - g); }`;
function withRest(mat, key, uniforms, frag, vPars = '', vMain = '') {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uLift: { value: mat.userData.lift || new V3(0, 1, 0) } }, uniforms);
    sh.vertexShader = 'attribute vec3 rest; varying vec3 vRest; varying vec3 vBind; uniform vec3 uLift;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRest = rest; vBind = vec3(position.x, (position.y - uLift.x) * uLift.y + uLift.z, position.z);' + vMain).replace('#include <common>', '#include <common>\n' + vPars);
    sh.fragmentShader = frag(sh.fragmentShader);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
// Sleeves, wristbands, socks and ink sit on the body itself. x = fabric height in metres, y = which: 1 sleeve, 2 wristband, 3 sock
const GEAR_GLSL = `
uniform ivec4 uGear; uniform ivec2 uInk; // sides are 1 left, 2 right, 3 both
bool onSide(float x, int s){ return s == 3 || (s == 1 && x > 0.0) || (s == 2 && x < 0.0); }
vec2 gearAt(vec3 p){
  float t = armT(p);
  if (t > 0.0) { if (onSide(p.x, uGear.y)) { float e = min(t - 1.74, 1.93 - t) * 0.22; if (e > 0.0) return vec2(0.0034 * smoothstep(0.0, 0.004, e), 2.0); }
    if (onSide(p.x, uGear.x) && t > 0.50 && t < 1.93) return vec2(0.0011 * smoothstep(0.0, 0.01, min(t - 0.50, 1.93 - t)), 1.0); return vec2(0.0); }
  float e = uGear.z == 1 ? -0.545 - p.y : uGear.z == 2 ? -0.425 - p.y : uGear.z == 3 ? min(-0.425 - p.y, p.y + 0.665) : -1.0;
  return e > 0.0 ? vec2(0.0013 * smoothstep(0.0, 0.004, e), 3.0) : vec2(0.0); }`;
// Skin: light wraps past the terminator and reddens there, and grazing angles pick up a sweat sheen.
const SKIN_LIGHT = `
  { vec3 nv = normalize(vViewPosition); float fr = pow(1.0 - clamp(dot(normal, nv), 0.0, 1.0), 3.0);
    float lum = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.333));
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.30, 0.075, 0.035) * lum * 0.9;
    reflectedLight.indirectSpecular += vec3(0.9, 0.95, 1.0) * fr * lum * 0.35; }`;
function skinMaterial(map, tint, cut, lo, L) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap: lo ? null : TEX.skin_n, normalScale: new THREE.Vector2(1, 1).multiplyScalar(L.face.african ? 0.16 : 0.07), roughness: 0.5, metalness: 0 });
  m.color.copy(tint);
  return withRest(m, 'skin' + (lo ? 1 : 0), { uCut: { value: cut }, uPeak: { value: L.peak }, uHairC: { value: new THREE.Color(L.hairC) }, uCap: { value: L.cap }, uBeard: { value: L.beard }, uBeardC: { value: new THREE.Color(L.beardC) }, uGear: { value: L.gear }, uInk: { value: L.ink }, uSleeveC: { value: new THREE.Color(L.sleeveC) }, uWristC: { value: new THREE.Color(L.wristC) }, uSockC: { value: new THREE.Color(L.sockC) } }, (f) => ('uniform float uPeak, uCap, uBeard; uniform vec3 uHairC, uBeardC, uSleeveC, uWristC, uSockC;\n' + KIT_GLSL + GEAR_GLSL + NOISE_GLSL + SCALP_GLSL + "\n" + f)
    .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (kitMask(vRest) > 0.010) discard;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gearK > 0.5 ? 0.72 : mix(0.60, 0.40, smoothstep(0.05, 0.6, diffuseColor.g * 1.4));')
    .replace('#include <map_fragment>', `#include <map_fragment>\n vec2 gr = gearAt(vRest); float gearK = gr.y;
      if (uInk.x > 0 && gearK < 0.5 && onSide(vRest.x, uInk.y)) { float t = armT(vRest); vec3 ax = vec3(0.643 * sign(vRest.x), -0.766, 0.0), pr = vRest - vec3(0.175 * sign(vRest.x), 0.525, 0.015); vec3 u1 = normalize(cross(ax, vec3(0.0, 0.0, 1.0)));
        float an = atan(dot(pr, vec3(0.0, 0.0, 1.0)), dot(pr, u1)) / 6.2832 + 0.5, ink = 0.0; // around the arm
        if (t > 0.28 && t < 1.72) {
          if (uInk.x == 1 && t < 0.80) { float b = t * 24.0; ink = step(abs(t - 0.70), 0.045); ink = max(ink, step(abs(t - 0.61), 0.012)); float z = abs(fract(an * 11.0) * 2.0 - 1.0); ink = max(ink, step(abs(t - 0.52 - (z - 0.5) * 0.07), 0.014)); ink = max(ink, step(abs(t - 0.44), 0.009)); }
          if (uInk.x == 2 && t < 0.92) { vec2 g = vec2(an * 9.0, t * 9.5); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 c = abs(fract(g) - 0.5); float d = c.x + c.y; ink = max(step(abs(d - 0.42), 0.045), step(d, 0.13)); ink = max(ink, step(abs(t - 0.91), 0.012)); }
          if (uInk.x == 3) { vec3 q = vRest * 46.0; float n = vnoise(q) + 0.5 * vnoise(q * 2.1 + 9.0), w = abs(fract(n * 2.6 + t * 1.5) - 0.5); ink = step(w, 0.13) + step(0.96, n) * step(h31(floor(vRest * 700.0)), 0.55); ink = min(ink, 1.0) * smoothstep(0.28, 0.34, t) * smoothstep(1.72, 1.66, t); } }
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.10, 0.12, 0.15) + vec3(0.002, 0.003, 0.005), ink * 0.86); }
      if (gearK > 0.5) { float rib = gearK > 1.5 ? 0.86 + 0.14 * sin(vRest.x * (gearK > 2.5 ? 1500.0 : 900.0)) : 0.95 + 0.05 * sin(vRest.y * 2200.0); vec3 gc = gearK < 1.5 ? uSleeveC : gearK < 2.5 ? uWristC : uSockC; diffuseColor.rgb = gc * rib * (0.72 + 0.28 * smoothstep(0.0, 0.0009, gr.x)); }
      { float e = kitMask(vRest); diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(-0.014, 0.0, e);
      if (vRest.y > 0.61) { float k = uCap * smoothstep(-0.0015, 0.004, scalpMask(vRest)); // shaved scalp and the skin under the hair
        float bx = abs(vRest.x), cheek = mix(0.716, 0.673, smoothstep(0.045, 0.10, vRest.z)) + 0.004 * vnoise(vRest * 300.0), jaw = smoothstep(cheek + 0.003, cheek - 0.009, vRest.y) * smoothstep(0.617, 0.631, vRest.y) * smoothstep(0.036, 0.050, vRest.z);
        jaw *= 1.0 - smoothstep(0.034, 0.028, bx) * smoothstep(0.646, 0.652, vRest.y) * smoothstep(0.11, 0.12, vRest.z); // clear of the lips
        jaw = max(jaw, smoothstep(0.037, 0.030, bx) * smoothstep(mix(0.675, 0.640, smoothstep(0.021, 0.028, bx)), mix(0.679, 0.648, smoothstep(0.021, 0.028, bx)), vRest.y) * smoothstep(0.692 - bx * 0.32, 0.684 - bx * 0.32, vRest.y) * smoothstep(0.125, 0.135, vRest.z)); float bd = uBeard * jaw;
        diffuseColor.rgb = mix(diffuseColor.rgb, uHairC * 1.6, k); { float hs = vnoise(vec3(vRest.x * 1500.0, vRest.y * 420.0, vRest.z * 900.0)), far = clamp(length(fwidth(vRest)) * 900.0, 0.0, 1.0); bd *= mix(smoothstep(0.75 - uBeard * 0.85, 0.95 - uBeard * 0.55, hs), 0.45 + 0.5 * uBeard, far); diffuseColor.rgb = mix(diffuseColor.rgb, uBeardC, clamp(bd, 0.0, 0.92)); }
        float deep = 0.148 - vRest.x * vRest.x * 20.0 - vRest.z; // inside of the mouth
        if (abs(vRest.x) < 0.028 && vRest.y > 0.65 && vRest.y < 0.70) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.008, 0.007), 0.95 * smoothstep(0.0, 0.006, deep)); } }`)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n if (gearK < 0.5)' + SKIN_LIGHT), KIT_GLSL.replace('varying vec3 vRest; varying vec3 vBind;', '') + GEAR_GLSL, '\n transformed += objectNormal * gearAt(rest).x;');
}
function kitMaterial(kit, cut, design, decal) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.52, metalness: 0, side: THREE.DoubleSide });
  const c = (h) => ({ value: new THREE.Color(h) });
  return withRest(m, 'kit', { uCut: { value: cut }, uDesign: { value: design }, uA: c(kit[0]), uB: c(kit[1]), uC: c(kit[2]), uDecal: { value: decal } }, (f) =>
    ('uniform vec3 uA, uB, uC; uniform int uDesign; uniform sampler2D uDecal;\n' + KIT_GLSL + NOISE_GLSL + "\n" + f)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n float km = kitMask(vRest); if (km < 0.0) discard;')
      .replace('#include <map_fragment>', `
        vec3 p = vRest; float ax = abs(p.x);
        float waist = 0.095 + 0.02 * smoothstep(0.0, 0.1, p.z);
        bool low = vBind.y < waist;
        vec3 col = low ? uB : uA;
        if ((uCut == 1 || uCut == 4) && uDesign != 1) col = uA;
        float side = 1.0 - smoothstep(0.016, 0.018, abs(p.z - 0.012 + (p.y - 0.25) * 0.03));
        if (uDesign == 0) { if (ax > 0.085 && side > 0.5) col = low ? uA : uB; if (ax > 0.085 && abs(abs(p.z - 0.012 + (p.y - 0.25) * 0.03) - 0.021) < 0.003) col = uC; }
        if (uDesign == 1) { float dg = vBind.y - 0.255 - abs(vBind.x) * 0.55; if (!low && dg < 0.0) col = mix(uA, uB, 1.0); if (!low && abs(dg) < 0.006) col = uC; }
        if (uDesign == 2 && (uCut == 1 || uCut == 4 || !low)) { // diagonal speed stripes that thin out up the chest
          float k = (vBind.y + abs(vBind.x) * 0.45 - 0.11) / 0.235, b = fract(k * 7.0), w = clamp(1.0 - k, 0.0, 1.0); float aa = fwidth(k * 7.0); col = k < 0.0 ? uB : mix(uA, uB, smoothstep(w + aa, w - aa, b) * step(0.02, w)); }
        bool whole = uCut == 1 || uCut == 4; // one-piece suits carry the pattern all the way down
        if (uDesign == 3 && !low) { float b = fract((vBind.y - 0.115) / 0.105), aa = fwidth(vBind.y / 0.105); col = mix(uA, uB, smoothstep(0.5 - aa, 0.5 + aa, b) * (1.0 - smoothstep(1.0 - aa, 1.0, b))); if (abs(b - 0.5) < 0.05) col = uC; }
        if (uDesign == 4) { float k = whole ? smoothstep(0.46, -0.20, p.y) : low ? 1.0 : smoothstep(0.44, 0.13, vBind.y); vec2 g = vec2(p.x + p.z * sign(p.x) * 0.9, p.y) * mat2(0.707, 0.707, -0.707, 0.707) * 115.0; float d = length(fract(g) - 0.5), aa = clamp(fwidth(g.x) * 1.2, 0.02, 0.7); col = mix(uA, uB, mix(smoothstep(k * 0.78 + aa, k * 0.78 - aa, d), k, smoothstep(0.35, 0.7, aa))); }
        if (uDesign == 5 && (whole || !low)) { float x = vBind.x * 1.0 + (vBind.y - 0.30) * 0.75, y = vBind.y * 11.0, z = x + (abs(fract(y * 0.5) * 2.0 - 1.0) - 0.5) * 0.085; col = abs(z) < 0.032 ? uC : z < 0.0 ? uA : uB; }
        if (uDesign == 6 && (whole || !low)) { float w = 0.050 + 0.035 * smoothstep(0.30, 0.46, vBind.y); col = ax < w ? uB : uA; if (abs(ax - w) < 0.004) col = uC; }
        if (uDesign == 7) { vec3 q = vec3(p.x, p.y * 0.8, p.z) * 17.0; float n = vnoise(q + 3.0) * 0.65 + vnoise(q * 2.3) * 0.35, n2 = vnoise(q * 0.9 + 40.0) * 0.65 + vnoise(q * 2.1 + 11.0) * 0.35; col = low && !whole ? uB : n > 0.56 ? uB : n2 > 0.60 ? uC : uA; }
        if (uDesign == 8 && (whole || !low)) { float d = (p.z > 0.0 ? vBind.x : -vBind.x) * 0.9 - (vBind.y - 0.31); col = abs(d) < 0.050 ? uB : uA; if (abs(abs(d) - 0.056) < 0.006) col = uC; }
        if (uDesign == 10 && (whole || !low)) { vec2 g = vec2(p.x + p.z * 0.35 * sign(p.x), p.y) * 15.0; g = vec2(g.x + g.y * 0.45, g.y); vec2 i = floor(g), f = fract(g); float tri = step(f.x + f.y, 1.0), h = h31(vec3(i, tri)), k = whole ? smoothstep(0.45, -0.25, p.y) : smoothstep(0.46, 0.14, vBind.y); col = h < k ? (h31(vec3(i.yx, tri + 4.0)) < 0.28 ? uC : uB) : uA; col *= 0.90 + 0.2 * h; }
        if (uDesign == 11 && (whole || !low)) { float x = (p.z > 0.02 || p.z < -0.02 ? p.x : p.z) / 0.022, aa = fwidth(x); col = mix(uA, uC, smoothstep(0.10 + aa, 0.10 - aa * 0.5, abs(fract(x) - 0.5)) * (1.0 - clamp(aa, 0.0, 0.8))); }
        // hem binding
        if (km < 0.0065) col = uC;
        // stitched seams
        float seam = smoothstep(0.0012, 0.0004, abs(vBind.y - waist)) + smoothstep(0.0011, 0.0004, abs(km - 0.0085));
        col *= 1.0 - 0.35 * clamp(seam, 0.0, 1.0);
        if (ax < 0.17 && p.y > 0.10) { vec2 q = vec2(p.z > 0.01 ? vBind.x : -vBind.x, vBind.y); vec2 uvd = vec2((0.17 - (-q.x)) / 0.34, (q.y - 0.10) / 0.44); uvd.y = uvd.y * 0.5 + (p.z > 0.01 ? 0.5 : 0.0);
          vec4 dc = texture2D(uDecal, uvd); col = mix(col, dc.rgb / max(dc.a, 0.001), dc.a); }
        float weave = 0.5 + 0.5 * sin(p.y * 2600.0) * sin((p.x + p.z) * 2600.0);
        diffuseColor.rgb = col * (0.93 + 0.07 * weave);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float ten = exp(-pow((p.y - 0.13) / 0.075, 2.0)) + 0.8 * exp(-pow((p.y - 0.40) / 0.06, 2.0)) * smoothstep(0.05, 0.12, ax) + 0.15; // stretch fabric only gathers at the waist and under the arm
          float w = vnoise(vec3(p.x * 9.0, p.y * 46.0 + ax * 30.0, p.z * 9.0)) * 0.0021 * ten;
          float edge = smoothstep(0.007, 0.0, km) * 0.0012; normal = bumpN(normal, -vViewPosition, w + edge, faceDirection); }`));
}
// Close-cropped hair, coils and cornrows: strands drawn on stacked shells over the scalp.
const SHELLS = 14;
function shellMaterial(L) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide }), st = L.style;
  return withRest(m, 'shell', { uPeak: { value: L.peak }, uHairC: { value: new THREE.Color(L.hairC) }, uStyle: { value: st.kind }, uLen: { value: st.len }, uSide: { value: st.side }, uHawk: { value: st.hawk ? 1 : 0 }, uBand: { value: L.band ? 1 : 0 } }, (f) =>
    ('varying float vLayer; uniform float uPeak, uLen, uSide; uniform int uStyle; uniform vec3 uHairC; varying vec3 vRest;\n' + SCALP_GLSL + NOISE_GLSL + SHAPE_GLSL + '\n' + f)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float sm = scalpMask(vRest); if (sm < 0.0) discard;
        float sh = 1.0, tone = 1.0;
        if (uStyle == 1) { vec3 r = rows(vRest); sh = r.x; tone = 0.55 + 0.45 * r.x; tone *= 0.75 + 0.25 * r.y; if (vLayer > max(sh, 0.06)) discard; }
        else {
          float dens = uStyle == 0 ? 720.0 : uStyle == 2 ? 300.0 : 560.0; vec3 q = vRest * dens;
          if (uStyle == 2) q += (vec3(vnoise(vRest * 260.0 + vLayer * 2.0), vnoise(vRest * 260.0 + 31.0 + vLayer * 2.0), vnoise(vRest * 260.0 + 67.0)) - 0.5) * 2.6; // coils twist as they rise
          if (uStyle == 3) q.xz += vec2(vnoise(vRest * 90.0) - 0.5, -1.0) * vLayer * 7.0; // combed
          vec3 c = floor(q), g = fract(q) - 0.5; float h = mix(0.55, 1.0, h31(c)), rad = 0.66 * (1.0 - 0.55 * vLayer);
          float foot = clamp(length(fwidth(q)) * 0.55, 0.0, 1.0); // blend to solid once strands are smaller than a pixel
          float keep = mix(step(length(g), rad) * step(vLayer, h), step(vLayer, 0.55 + 0.3 * h31(floor(vRest * 220.0))), foot);
          keep *= step(h31(c + 9.0), smoothstep(0.0, 0.004, sm) + 0.15);
          if (vLayer > 0.01 && keep < 0.5) discard; tone = 0.42 + 0.58 * vLayer + (h - 0.8) * 0.5; }`)
      .replace('#include <map_fragment>', 'diffuseColor.rgb = uHairC * 1.5 * tone;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular *= 0.35 * tone; reflectedLight.indirectSpecular *= 0.5 * tone;'), 
  'attribute float layer; varying float vLayer; uniform float uPeak, uLen, uSide, uHawk, uBand; uniform int uStyle;\n' + SCALP_GLSL + SHAPE_GLSL, `
    vLayer = layer; { float k = smoothstep(0.0, 0.012, scalpMask(rest)), top = smoothstep(0.735, 0.815, rest.y); k *= mix(1.0, mix(0.14, 1.0, smoothstep(0.040, 0.018, abs(rest.x))), uHawk) * mix(1.0, smoothstep(0.012, 0.030, abs(rest.y - bandY(rest.z))), uBand); transformed += objectNormal * layer * uLen * k * mix(uSide, 1.0, top); }`);
}
const SHAPE_GLSL = `
float bandY(float z){ return mix(0.738, 0.786, smoothstep(-0.07, 0.125, z)); } // headband height round the head
// cornrows: x = height across the row, y = the plait's over-and-under along it
vec3 rows(vec3 p){ float a = atan(p.x, p.y - 0.715) * 4.6, f = fract(a) * 2.0 - 1.0, l = (p.z + p.y * 0.35) * 190.0; float w = abs(fract(l + abs(f) * 0.7) * 2.0 - 1.0);
  return vec3(sqrt(max(0.0, 1.0 - f * f * 1.15)) * (0.82 + 0.18 * w), w, f); }`;
function shoeMaterial(hex, second, sock, cuff) {
  const m = new THREE.MeshStandardMaterial({ map: TEX.shoe, roughness: 0.42 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShoe = { value: new THREE.Color(hex) }; sh.uniforms.uSock = { value: new THREE.Color(sock) }; sh.uniforms.uCuff = { value: cuff }; sh.vertexShader = 'varying vec3 vSh;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSh = position;'); sh.uniforms.uShoe2 = { value: new THREE.Color(second || '#ffffff') };
    sh.fragmentShader = ('uniform vec3 uShoe, uShoe2, uSock; uniform float uCuff; varying vec3 vSh;\n' + sh.fragmentShader).replace('#include <map_fragment>', `#include <map_fragment>
      { float b = diffuseColor.b - diffuseColor.r; float l = dot(diffuseColor.rgb, vec3(0.2, 0.4, 0.4)); diffuseColor.rgb = mix(diffuseColor.rgb * 1.15 * uShoe2, uShoe * clamp(0.25 + l * 7.5, 0.0, 1.35), smoothstep(0.01, 0.05, b)); if (vSh.y > uCuff) diffuseColor.rgb = uSock * (0.86 + 0.14 * sin(vSh.y * 1900.0)) * (0.55 + 0.45 * smoothstep(uCuff, uCuff + 0.004, vSh.y)); }`);
  };
  m.customProgramCacheKey = () => 'shoe';
  return m;
}

function eyeMaterial(name, y) { // the lid shades the top of the eyeball; the cornea keeps a crisp highlight
  const m = new THREE.MeshStandardMaterial({ map: TEX[name], roughness: 0.1, color: 0xcfc8c4 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vLid;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLid = normal.y;');
    sh.fragmentShader = ('varying float vLid;\n' + sh.fragmentShader).replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.36, 0.35), smoothstep(-0.05, 0.42, vLid));');
  };
  m.customProgramCacheKey = () => 'eye'; return m;
}
function bite(a) { // bring the upper row just clear of the inner lip
  let lo = 9, hi = -9; for (let i = 1; i < a.length; i += 3) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
  for (let i = 1; i < a.length; i += 3) if (a[i] > lo + (hi - lo) * 0.45) { const k = smooth((a[i + 1] - 0.10) / 0.03); a[i + 1] += 0.0028 * k; a[i] -= 0.0022 * k; } return a; }
let bunG = null;
function bunGeo() { // a coiled plait pinned at the back of the head
  if (bunG) return bunG.clone(); const pts = []; for (let i = 0; i <= 90; i++) { const u = i / 90, a = u * PI * 5.2, rr = mix(0.027, 0.004, u); pts.push(new V3(Math.cos(a) * rr, Math.sin(a) * rr, -u * 0.019)); }
  const c = new THREE.CatmullRomCurve3(pts); bunG = new THREE.TubeGeometry(c, 260, 0.0088, 9); const p = bunG.getAttribute('position'), n = bunG.getAttribute('normal');
  for (let i = 0; i < p.count; i++) { const ring = Math.floor(i / 10), k = Math.sin(ring * 0.55 + (i % 10) / 9 * PI * 2) * 0.0016; p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k); } bunG.computeVertexNormals(); return bunG.clone();
}

// ---------- looks ----------
// Share of [African or Caribbean heritage, East Asian heritage] in each national sprint squad; the rest is European, South Asian or mixed.
const SQUAD = { USA: [0.85, 0.02], JAM: [1, 0], BAH: [0.95, 0], TTO: [0.95, 0], BAR: [0.95, 0], GRN: [1, 0], GBR: [0.7, 0], FRA: [0.7, 0], CAN: [0.75, 0], NED: [0.5, 0], GER: [0.3, 0], ITA: [0.3, 0], BEL: [0.35, 0], SUI: [0.3, 0], ESP: [0.25, 0], POR: [0.5, 0], IRL: [0.3, 0], SWE: [0.25, 0], NOR: [0.15, 0], POL: [0, 0], CZE: [0, 0], UKR: [0, 0], GRE: [0, 0], TUR: [0.15, 0], BRA: [0.65, 0], COL: [0.7, 0], CUB: [0.8, 0], DOM: [0.85, 0], MEX: [0.05, 0], ARG: [0, 0], AUS: [0.25, 0.03], NZL: [0.15, 0.03], RSA: [0.8, 0], JPN: [0.12, 0.88], CHN: [0, 1], KOR: [0, 1], TPE: [0, 1], HKG: [0, 0.95], THA: [0, 0.8], IND: [0.1, 0], SRI: [0.3, 0], QAT: [0.8, 0], BRN: [0.9, 0], KSA: [0.7, 0], UAE: [0.6, 0] };
const AFRICA = new Set(['NGR', 'KEN', 'GHA', 'CIV', 'BOT', 'ZAM', 'ZIM', 'NAM', 'LBR', 'GAM', 'SEN', 'CMR', 'UGA', 'ETH', 'BUR']);
const SHOES = ['#ff2f6a', '#19d3ff', '#c8ff1a', '#f4f4f4', '#ff7a12', '#ffe14a'];
const CUTS = { // hair styles the player can choose: shells, a hair mesh, or a shaved head
  shaved: { cap: 0.25 }, buzz: { s: [0, 0.0035, 0.5] }, crew: { s: [3, 0.012, 0.3] }, coils: { s: [2, 0.014, 0.16] }, hightop: { s: [2, 0.046, 0.06] }, hawk: { s: [2, 0.042, 0.10], hawk: 1 }, bigcoils: { s: [2, 0.034, 0.8] },
  rows: { s: [1, 0.0085, 1] }, rowsbun: { s: [1, 0.0085, 1], bun: 1 }, afro: { m: 'hair_afro' }, short01: { m: 'hair_short01' }, short02: { m: 'hair_short02' }, short04: { m: 'hair_short04' }, pony: { m: 'hair_pony' },
};
function tintFor(t, tex, k, sex) { if (tex === 'dark') t.setRGB(sex === 'W' ? k * 0.84 : k, k, k * (sex === 'W' ? 1 : 0.98)); else if (tex === 'mid') t.setRGB(k, k * 0.95, k * 0.86); else t.setRGB(k, k * 0.93, k * 0.86); return t; }
// The player's choices on top of the look an athlete was born with.
function wear(L, o) {
  const W = OSS.Wardrobe, side = { L: 1, R: 2, B: 3 };
  if (o.face) L.face = { [o.face]: 1 };
  const sk = o.skin && W.SKIN.find((x) => x[0] === o.skin); if (sk) { L.skin = `skin_${L.sex.toLowerCase()}_${sk[2]}`; tintFor(L.tint, sk[2], sk[3], L.sex); }
  if (o.eye) L.eye = o.eye; if (o.hairC) { L.hairC = o.hairC; L.dyed = true; } if (o.beard !== undefined) L.beard = o.beard;
  const c = CUTS[o.hair]; if (c) { L.hair = c.m || null; L.style = c.s ? { kind: c.s[0], len: c.s[1], side: c.s[2], hawk: c.hawk } : null; L.bun = c.bun || 0; L.cap = c.cap || 0.9; }
  L.beardC = L.dyed && L.hairC !== '#8f8d8a' && W.HAIRC.slice(0, 5).indexOf(L.hairC) < 0 ? '#3a2616' : L.hairC; // dye stops at the hairline
  L.shoe = o.shoe || L.shoe; L.shoe2 = o.shoe2; L.morph = o.m || {}; L.shades = o.shades || ''; L.band = o.band ? o.bandC || '#f4f4f4' : '';
  const any = side[o.sleeve] || side[o.wrist] || o.socks ? 1 : 0;
  L.gear = new THREE.Vector4(side[o.sleeve] || 0, side[o.wrist] || 0, o.socks || 0, any); L.ink = new THREE.Vector2(o.ink || 0, o.ink ? side[o.inkSide] || 3 : 0);
  L.sleeveC = o.sleeveC || '#14161c'; L.wristC = o.wristC || '#f4f4f4'; L.sockC = o.sockC || (hashId(Math.round(L.r(70) * 1e6)) < 0.7 ? '#f4f4f4' : '#15171c');
  return L;
}
// Where each face slider starts for this athlete, from -1 to 1.
export function faceOf(info) { const L = lookOf(info), o = {}; for (const [k] of OSS.Wardrobe.SLIDE) o[k] = L.morph[k] !== undefined ? L.morph[k] : morphOf(L, k) / (k === 'headFat' ? 0.6 : 1); return o; }
const MORPH = { noseW: [30, 0.6], noseL: [31, 0.6], chinW: [32, 0.6], chinH: [33, 0.6], headFat: [34, 0.25], headH: [35, 0.6], hump: [36, 0.6], lips: [50, 0.55], mouthW: [51, 0.4], jaw: [52, 0.4], browY: [53, 0.4], cheek: [54, 0.55] };
const morphOf = (L, k) => (L.morph[k] !== undefined ? L.morph[k] * (k === 'headFat' ? 0.6 : 1) : (L.r(MORPH[k][0]) * 2 - 1) * MORPH[k][1]);
function lookOf(info) {
  const id = info.id || info.seed || 1, r = (k) => hashId(id * 31 + k * 977);
  const [af, as] = AFRICA.has(info.country) ? [1, 0] : SQUAD[info.country] || [0.4, 0.05];
  const u = r(1), sex = info.sex === 'W' ? 'W' : 'M', s = sex.toLowerCase(), t = r(2);
  const L = { sex, r };
  const tint = new THREE.Color(1, 1, 1);
  if (u < af) { L.face = { african: 1 }; L.skin = `skin_${s}_dark`; const k = mix(0.85, 1.9, Math.pow(t, 1.3)); tint.setRGB(sex === 'W' ? k * 0.84 : k, k, k * (sex === 'W' ? 1.0 : 0.98)); L.hairC = '#0b0908'; L.eye = 'eye_brown'; }
  else if (u < af + as) { L.face = { asian: 1 }; L.skin = `skin_${s}_mid`; const k = mix(0.72, 0.92, t); tint.setRGB(k, k * 0.95, k * 0.86); L.hairC = '#0d0b0a'; L.eye = 'eye_brown'; }
  else { L.face = { caucasian: 1 }; L.skin = `skin_${s}_light`; const k = ['IND', 'SRI', 'QAT', 'KSA', 'UAE', 'BRN'].includes(info.country) ? mix(0.4, 0.6, t) : mix(0.66, 0.95, t); tint.setRGB(k, k * 0.93, k * 0.86); L.hairC = k < 0.62 ? '#120d0a' : ['#1a120c', '#2c1d12', '#4a3018', '#7a5429', '#1a120c'][Math.floor(r(3) * 5)]; L.eye = k < 0.62 ? 'eye_brown' : ['eye_brown', 'eye_brownlight', 'eye_blue', 'eye_green'][Math.floor(r(4) * 4)]; }
  const h = r(5);
  if (sex === 'W') L.hair = L.face.african ? (h < 0.8 ? 'hair_pony' : 'hair_afro') : 'hair_pony';
  else if (L.face.african) L.hair = h < 0.62 ? null : h < 0.82 ? 'hair_afro' : 'hair_short01';
  else L.hair = h < 0.4 ? 'hair_short02' : h < 0.75 ? 'hair_short01' : 'hair_short04';
  // hair on shells: 0 buzz cut, 1 cornrows, 2 coils, 3 crew cut
  L.cap = 0.9; L.peak = r(6) * 2 - 0.6; L.style = null; L.bun = 0; L.beard = sex === 'M' && r(7) < (L.face.asian ? 0.12 : 0.45) ? mix(0.25, 0.7, r(8)) : 0;
  const shell = (kind, len, side) => { L.hair = null; L.style = { kind, len, side }; };
  if (sex === 'W') { if (L.face.african) { if (h < 0.5) { shell(1, 0.0085, 1); L.bun = 1; } else if (h < 0.62) shell(2, 0.02, 0.75); } }
  else if (L.face.african) { if (h < 0.1) L.cap = 0.25; else if (h < 0.38) shell(0, 0.0035, 0.5); else if (h < 0.74) shell(2, mix(0.009, 0.02, r(9)), 0.16); else if (h < 0.86) shell(1, 0.0085, 1); else shell(2, 0.034, 0.8); }
  else if (h < 0.4) shell(3, mix(0.008, 0.014, r(9)), 0.3); else if (h < 0.5) shell(0, 0.0045, 0.6);
  L.tint = tint; L.shoe = SHOES[Math.floor(hashId(id + 7) * 6)];
  return wear(L, info.look || {});
}
const EMBLEMS = { // drawn in a 100 x 100 box
  bolt: 'M58 2 L18 58 L46 58 L38 98 L82 38 L54 38 Z', star: 'M50 4 L62 37 L97 38 L69 59 L79 93 L50 73 L21 93 L31 59 L3 38 L38 37 Z', crown: 'M8 84 L4 26 L30 50 L50 14 L70 50 L96 26 L92 84 Z', flame: 'M52 2 C60 26 84 36 82 64 C80 86 64 98 50 98 C34 98 18 86 18 64 C18 50 28 44 30 30 C38 36 40 42 41 50 C50 38 54 22 52 2 Z',
  wings: 'M50 40 L58 30 L98 14 L90 34 L82 48 L68 62 L56 68 L50 86 L44 68 L32 62 L18 48 L10 34 L2 14 L42 30 Z', shield: 'M50 4 L90 18 L86 58 C82 78 66 90 50 98 C34 90 18 78 14 58 L10 18 Z',
};
function decalTexture(info, kit, own) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 1024;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const bright = (h) => { const q = new THREE.Color(h); return 0.2126 * q.r + 0.7152 * q.g + 0.0722 * q.b; }, lum = bright(kit[0]) > 0.34 ? 1 : 0;
  const sur = String(info.bib || info.name || '').trim().split(' ').pop().toUpperCase().slice(0, 12);
  const fit = (t, x, y, w, px, f) => { let s = px; do { g.font = f.replace('$', s); s -= 2; } while (g.measureText(t).width > w && s > 10); g.fillText(t, x, y); };
  const W = info.sex === 'W';
  // front panel: y 0 is the collar side
  g.fillStyle = lum > 0.6 ? '#14161c' : '#ffffff'; const word = own ? own.text.toUpperCase() : info.country || '', mark = own && own.emblem;
  if (mark) { const z = W ? 44 : 60, y = W ? 99 : 118; g.save(); g.translate(256 - z / 2, y); g.scale(z / 100, z / 100); g.fillStyle = Math.abs(bright(kit[2]) - bright(kit[0])) > 0.12 ? kit[2] : lum ? '#14161c' : '#ffffff'; g.strokeStyle = lum > 0.6 ? '#14161c' : '#ffffff'; g.lineWidth = 5; const e = new Path2D(EMBLEMS[mark]); g.fill(e); g.stroke(e); g.restore(); }
  if (word) fit(word, 256, mark ? (W ? 160 : 208) : W ? 146 : 176, own ? 230 : 190, mark ? (W ? 32 : 46) : W ? 54 : 66, '800 $px "Barlow Condensed", "Arial Narrow", Arial');
  const bib = (y, h, w) => { g.fillStyle = own ? own.bib : '#fbfbf8'; g.fillRect(256 - w / 2, y, w, h); g.fillStyle = '#c9a227'; g.fillRect(256 - w / 2, y, w, h * 0.16); g.fillStyle = own && bright(own.bib) < 0.3 ? '#ffffff' : '#16181d'; fit(sur, 256, y + h * 0.6, w * 0.9, h * 0.6, '800 $px "Barlow Condensed", "Arial Narrow", Arial'); g.fillStyle = '#9a9a98'; for (const sx of [-1, 1]) for (const sy of [0.1, 0.92]) { g.beginPath(); g.arc(256 + sx * (w / 2 - 8), y + h * sy, 3, 0, 7); g.fill(); } };
  if (W) { bib(180, 72, 220); bib(512 + 150, 84, 220); } else { bib(240, 118, 270); bib(512 + 170, 118, 270); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = false; return t;
}

// ---------- worn on the head ----------
const bandAt = (z) => mix(0.738, 0.786, smooth((z + 0.07) / 0.195));
function bandGeo(base, PL, hj, L) { // a knitted ring fitted to this athlete's skull
  const N = 72, ROW = 7, H0 = 0.0145, cz = 0.03, rad = Array.from({ length: ROW }, () => new Float32Array(N)), map = H.d.body_src, ix = H.d.body_idx, hit = [];
  for (let i = 0; i < ix.length; i += 3) { const t = [map[ix[i]] * 3, map[ix[i + 1]] * 3, map[ix[i + 2]] * 3]; if (t.some((v) => Math.abs(base[v + 1] - 0.762) > 0.07 || Math.hypot(base[v], base[v + 2] - cz) < 0.05 || (Math.abs(base[v]) > 0.07 && base[v + 1] < 0.755))) continue; hit.push(t); }
  let lift = 0; for (const t of hit) for (const v of t) lift += (PL[v + 1] - base[v + 1]) / (hit.length * 3);
  for (const t of hit) for (let a = 0; a <= 8; a++) for (let b = 0; a + b <= 8; b++) { const w = [a / 8, b / 8, (8 - a - b) / 8], at = (A, c) => A[t[0] + c] * w[0] + A[t[1] + c] * w[1] + A[t[2] + c] * w[2]; // walk every scalp triangle
    const x = at(PL, 0), y = at(PL, 1) - lift, z = at(PL, 2), q = Math.round(((y - bandAt(z) + H0) / (2 * H0)) * (ROW - 1)); if (q < 0 || q >= ROW) continue; const k = Math.floor((Math.atan2(x, z - cz) / (2 * PI) + 0.5) * N) % N; rad[q][k] = Math.max(rad[q][k], Math.hypot(x, z - cz)); }
  for (const a of rad) { for (let p = 0; p < N && a.some((v) => !v); p++) for (let k = 0; k < N; k++) if (!a[k]) a[k] = a[(k + 1) % N] || a[(k + N - 1) % N]; for (let p = 0; p < 3; p++) { const o = a.slice(); for (let k = 0; k < N; k++) a[k] = Math.max(o[k], (o[(k + N - 1) % N] + o[k] * 2 + o[(k + 1) % N]) / 4); } }
  const pos = [], idx = [], hair = L.style && L.style.kind !== 0 ? 0.0045 : L.hair ? 0.005 : 0.003;
  for (let k = 0; k <= N; k++) { const q = k % N, a = ((k + 0.5) / N - 0.5) * 2 * PI; for (let j = 0; j < ROW; j++) { const v = (j / (ROW - 1)) * 2 - 1, R = rad[j][q] + hair * (1 - Math.pow(v, 4) * 0.5), x = Math.sin(a) * R, z = Math.cos(a) * R + cz; pos.push(x - hj.x, bandAt(z) + v * H0 + lift - hj.y, z - hj.z); if (k < N && j < ROW - 1) { const i = k * ROW + j; idx.push(i, i + ROW, i + 1, i + 1, i + ROW, i + ROW + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function shadeGeo(eyes, PL, base, hj) { // wraparound sports glasses: one curved lens, a brow bar and two arms
  let ex = 0, ey = 0, ez = -9, n = 0; for (let i = 0; i < eyes.length; i += 3) { if (eyes[i] > 0) { ex += eyes[i]; ey += eyes[i + 1]; n++; } ez = Math.max(ez, eyes[i + 2]); } ex /= n; ey /= n;
  let bz = -9, hw = 0; for (let i = 0; i < 13380 * 3; i += 3) { if (Math.abs(PL[i]) < 0.012 && Math.abs(PL[i + 1] - ey - 0.004) < 0.008) bz = Math.max(bz, PL[i + 2]); if (Math.abs(PL[i + 1] - ey) < 0.012 && Math.abs(PL[i + 2] - (ez - 0.075)) < 0.012) hw = Math.max(hw, Math.min(0.09, Math.abs(PL[i]))); }
  const front = Math.max(bz + 0.004, ez + 0.014), W = ex + 0.031, zAt = (x) => front - (x * x) / W * 0.42 - Math.pow(Math.abs(x) / W, 6) * 0.010, P = [], I = [], U = 40, V = 8;
  for (let i = 0; i <= U; i++) { const u = (i / U) * 2 - 1, x = u * W, au = Math.abs(u), hi = ey + 0.0175 - au * au * 0.003, notch = 0.021 * Math.exp(-Math.pow(x / 0.0125, 2)), lo = ey - 0.0195 + notch + Math.pow(au, 4) * 0.013; for (let j = 0; j <= V; j++) { const v = j / V; P.push(x - hj.x, mix(lo, hi, v) - hj.y, zAt(x) + Math.sin(v * PI) * 0.0022 - hj.z); if (i < U && j < V) { const k = i * (V + 1) + j; I.push(k, k + V + 1, k + 1, k + 1, k + V + 1, k + V + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const ear = ez - 0.095, pts = []; for (const s of [-1, 1]) { const arm = [new V3(s * (hw + 0.003), ey + 0.004, ear), new V3(s * (hw + 0.004), ey + 0.009, mix(ear, zAt(W), 0.5)), new V3(s * W, ey + 0.012, zAt(W))]; if (s < 0) pts.push(...arm); else pts.push(...arm.reverse()); if (s < 0) for (let i = 1; i < 12; i++) { const x = mix(-W, W, i / 12); pts.push(new V3(x, ey + 0.0175 - Math.pow(x / W, 2) * 0.004, zAt(x))); } }
  const f = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => p.sub(hj))), 120, 0.0021, 6); return [g, f];
}

// ---------- mesh building ----------
function buildBody(L, info) {
  const d = H.d, n = H.nv, base = d['base_' + L.sex], P = new Float32Array(base);
  const add = (k, w) => { const ix = d['di_' + k], dv = d['dv_' + k]; for (let i = 0; i < ix.length; i++) { const o = ix[i] * 3; P[o] += dv[i * 3] * w; P[o + 1] += dv[i * 3 + 1] * w; P[o + 2] += dv[i * 3 + 2] * w; } };
  const r = L.r;
  for (const f in L.face) add(L.sex + '_' + f, L.face[f] * mix(0.75, 1, r(20)));
  const other = ['african', 'asian', 'caucasian'][Math.floor(r(21) * 3)]; if (!L.face[other]) add(L.sex + '_' + other, 0.18 * r(22));
  for (const k in MORPH) { const w = morphOf(L, k); add(k + (w < 0 ? '-' : '+'), Math.abs(w)); }
  add('x_blink', mix(0.14, 0.24, r(60)) * (L.face.asian ? 0.4 : 1)); // rest the upper lids on the iris; the neutral mesh stares
  add(r(40) < 0.5 ? 'headSquare' : 'headOval', r(41) * 0.5);
  const bmi = info.massKg && info.heightCm ? info.massKg / Math.pow(info.heightCm / 100, 2) : L.sex === 'W' ? 20.5 : 23;
  const ws = clamp(Math.sqrt(bmi / (L.sex === 'W' ? 20.5 : 23)), 0.94, 1.07);
  for (let i = 0; i < n; i++) { const o = i * 3; if (P[o + 1] < 0.56) { const k = mix(ws, 1, smooth((P[o + 1] - 0.46) / 0.1)); P[o] *= k; P[o + 2] *= k; } }
  const fit = (name) => {
    const ref = d[name + '_ref'], w = d[name + '_w'], off = d[name + '_off'], m = ref.length / 3, out = new Float32Array(m * 3), sc = [1, 1, 1];
    const ps = H.proxScale[name]; 'xyz'.split('').forEach((ax, i) => { if (ps[ax]) sc[i] = Math.abs(P[ps[ax][0] * 3 + i] - P[ps[ax][1] * 3 + i]) / ps[ax][2]; });
    for (let i = 0; i < m; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = P[ref[i * 3] * 3 + c] * w[i * 3] + P[ref[i * 3 + 1] * 3 + c] * w[i * 3 + 1] + P[ref[i * 3 + 2] * 3 + c] * w[i * 3 + 2] + off[i * 3 + c] * sc[c];
    return out;
  };
  return { P, base, fit };
}
function makeGeo(name, src, skinI, skinW, rest, grow) {
  const d = H.d, map = d[name + '_src'], idx = d[name + '_idx'], m = map.length, N = new Float32Array(src.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = map[idx[i]] * 3, b = map[idx[i + 1]] * 3, c = map[idx[i + 2]] * 3;
    const ux = src[b] - src[a], uy = src[b + 1] - src[a + 1], uz = src[b + 2] - src[a + 2], vx = src[c] - src[a], vy = src[c + 1] - src[a + 1], vz = src[c + 2] - src[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const o of [a, b, c]) { N[o] += x; N[o + 1] += y; N[o + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  const pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), si = new Uint8Array(m * 4), sw = new Uint8Array(m * 4), re = rest && new Float32Array(m * 3);
  for (let i = 0; i < m; i++) {
    const s = map[i];
    for (let c = 0; c < 3; c++) { nor[i * 3 + c] = N[s * 3 + c]; pos[i * 3 + c] = src[s * 3 + c] + N[s * 3 + c] * grow; if (re) re[i * 3 + c] = rest[s * 3 + c]; }
    for (let c = 0; c < 4; c++) { si[i * 4 + c] = skinI[s * 4 + c]; sw[i * 4 + c] = skinW[s * 4 + c]; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(d[name + '_uv'], 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  if (re) g.setAttribute('rest', new THREE.BufferAttribute(re, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// The part of the body mesh that carries hair, repeated as shells. Even layers come first so a distant head can draw half of them.
function shellGeo(body) {
  const rest = body.getAttribute('rest').array, idx = body.index.array, map = new Map(), src = [], tri = [];
  const inside = (i) => { const y = rest[i * 3 + 1], z = rest[i * 3 + 2]; return y > 0.675 && y > 0.675 + clamp((z - 0.075) / 0.04) * 0.1 && Math.hypot(rest[i * 3], y - 0.765, (z - 0.06) * 0.8) > 0.05; };
  for (let i = 0; i < idx.length; i += 3) if (inside(idx[i]) && inside(idx[i + 1]) && inside(idx[i + 2])) for (let k = 0; k < 3; k++) { const v = idx[i + k]; if (!map.has(v)) { map.set(v, src.length); src.push(v); } tri.push(map.get(v)); }
  const n = src.length, g = new THREE.BufferGeometry(), order = []; for (let l = 0; l < SHELLS; l += 2) order.push(l); for (let l = 1; l < SHELLS; l += 2) order.push(l);
  for (const k of ['position', 'normal', 'rest', 'skinIndex', 'skinWeight']) { const a = body.getAttribute(k), s = a.itemSize, o = new a.array.constructor(n * s * SHELLS); for (let l = 0; l < SHELLS; l++) for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) o[(l * n + i) * s + c] = a.array[src[i] * s + c]; g.setAttribute(k, new THREE.BufferAttribute(o, s, a.normalized)); }
  const layer = new Float32Array(n * SHELLS), ix = new Uint32Array(tri.length * SHELLS);
  order.forEach((l, j) => { layer.fill(l / (SHELLS - 1), j * n, (j + 1) * n); for (let i = 0; i < tri.length; i++) ix[j * tri.length + i] = tri[i] + j * n; });
  g.setAttribute('layer', new THREE.BufferAttribute(layer, 1)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.userData.full = ix.length; return g;
}

// ---------- faces: expression offsets blended on the CPU for athletes near the camera ----------
export const EXPR = ['blink', 'squint', 'frown', 'lift', 'jaw', 'smile', 'teeth', 'strain', 'press'];
const faceCache = {}; let scratch = new Float32Array(0);
function faceRig(sex, name) { // for each mesh: which vertices move, and how far for each expression
  const key = sex + name; if (faceCache[key]) return faceCache[key];
  const d = H.d, n = H.nv, map = d[name + '_src'], dense = {};
  for (const e of EXPR) { const a = new Float32Array(n * 3), ix = d['di_x_' + e], dv = d['dv_x_' + e]; for (let i = 0; i < ix.length; i++) for (let c = 0; c < 3; c++) a[ix[i] * 3 + c] = dv[i * 3 + c]; dense[e] = a; }
  let per = dense, cnt = n;
  if (name !== 'body') { const ref = d[name + '_ref'], w = d[name + '_w']; cnt = ref.length / 3; per = {}; for (const e of EXPR) { const o = (per[e] = new Float32Array(cnt * 3)), a = dense[e]; for (let i = 0; i < cnt; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = a[ref[i * 3] * 3 + c] * w[i * 3] + a[ref[i * 3 + 1] * 3 + c] * w[i * 3 + 1] + a[ref[i * 3 + 2] * 3 + c] * w[i * 3 + 2]; } }
  const nors = {};
  if (name === 'body') {
    const idx = d.body_idx, base = d['base_' + sex], head = []; for (let i = 0; i < idx.length; i += 3) if (base[map[idx[i]] * 3 + 1] > 0.56) head.push(map[idx[i]] * 3, map[idx[i + 1]] * 3, map[idx[i + 2]] * 3);
    const normals = (P) => { const N = new Float32Array(n * 3); for (let i = 0; i < head.length; i += 3) { const a = head[i], b = head[i + 1], c = head[i + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const o of [a, b, c]) { N[o] += x; N[o + 1] += y; N[o + 2] += z; } } for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N; };
    const N0 = normals(base); for (const e of EXPR) { const P = new Float32Array(base); for (let i = 0; i < P.length; i++) P[i] += dense[e][i]; const N = normals(P); for (let i = 0; i < N.length; i++) N[i] -= N0[i]; nors[e] = N; }
  }
  const at = []; for (let i = 0; i < map.length; i++) { const s = map[i] * 3; if (EXPR.some((e) => Math.abs(per[e][s]) + Math.abs(per[e][s + 1]) + Math.abs(per[e][s + 2]) > 2e-5)) at.push(i); }
  const pick = (a) => { const o = new Float32Array(at.length * 3); at.forEach((v, j) => { for (let c = 0; c < 3; c++) o[j * 3 + c] = a[map[v] * 3 + c]; }); return o; };
  return (faceCache[key] = { at, pos: EXPR.map((e) => pick(per[e])), nor: name === 'body' ? EXPR.map((e) => pick(nors[e])) : null, lo: at[0] || 0, hi: at[at.length - 1] || 0 });
}

// ---------- rotation helpers ----------
const _m = new THREE.Matrix4(), _x = new V3(), _y = new V3(), _z = new V3();
// orientation whose first axis is d and second axis is h made perpendicular to d
function frame(d, h, out) { _x.copy(d).normalize(); _y.copy(h).addScaledVector(_x, -h.dot(_x)).normalize(); _z.crossVectors(_x, _y); _m.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_m); }
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);
const euler = (() => { const e = new THREE.Euler(); return (q, pitch, yaw, roll) => q.setFromEuler(e.set(pitch, yaw, roll, 'YXZ')); })();
// swing curves as [swing fraction, value] with values filled in at the ends
function spline(keys, s) {
  let i = 0; while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
  const k = (j) => keys[clamp(j, 0, keys.length - 1)], [x0, a] = k(i), [x1, b] = k(i + 1), u = (s - x0) / (x1 - x0);
  const sl = (j) => { const p = k(j - 1), q = k(j + 1); return q[0] === p[0] ? 0 : (q[1] - p[1]) / (q[0] - p[0]); };
  const m0 = sl(i) * (x1 - x0), m1 = sl(i + 1) * (x1 - x0), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b + (u3 - u2) * m1;
}

const FINGERS = []; for (let f = 1; f <= 5; f++) for (let j = 1; j <= 3; j++) FINGERS.push([f, j]);

// ---------- the athlete ----------
export class Runner {
  constructor(info, opts = {}) {
    this.info = info;
    const L = (this.look = lookOf(info)), d = H.d, own = info.kit || null, kit = own ? own.colors : OSS.KIT[info.country] || ['#ffffff', '#222222', '#888888'];
    const { P, base, fit } = buildBody(L, info);
    const shoes = fit('shoes');
    let lo = 1e9, hi = -1e9; for (let i = 1; i < shoes.length; i += 3) lo = Math.min(lo, shoes[i]); for (let i = 1; i < 13380 * 3; i += 3) hi = Math.max(hi, P[i]);
    const lift = (a) => { const o = new Float32Array(a); for (let i = 1; i < o.length; i += 3) o[i] -= lo; return o; };
    const PL = lift(P);
    const joint = (ids) => { const v = new V3(); for (const i of ids) v.add(_x.set(PL[i * 3], PL[i * 3 + 1], PL[i * 3 + 2])); return v.multiplyScalar(1 / ids.length); };
    const J = (this.J = H.bones.map((b) => joint(H.joints[b]))); this.tail = Object.fromEntries(Object.entries(H.tails).map(([k, v]) => [k, joint(v)]));
    const hCm = info.heightCm || (L.sex === 'W' ? 168 : 181) + (hashId((info.id || 1) + 11) - 0.5) * 12;
    this.scale = hCm / 100 / (hi - lo - 0.018);
    this.root = new THREE.Group();
    this.rig = new THREE.Group(); this.rig.scale.setScalar(this.scale); this.root.add(this.rig);
    this.bones = H.bones.map((n) => { const b = new THREE.Bone(); b.name = n; this.rig.add(b); return b; });
    const skel = (this.skeleton = new THREE.Skeleton(this.bones, J.map((j) => new THREE.Matrix4().makeTranslation(-j.x, -j.y, -j.z))));
    const cuts = L.sex === 'W' ? [2, 3, 2, 1] : [0, 1, 0, 0];
    let ch = 0; for (const c of info.country || '') ch = ch * 31 + c.charCodeAt(0);
    const cut = opts.outfit ? 9 : opts.cut !== undefined ? opts.cut : own ? own.cut : cuts[Math.abs(ch) % 4], design = opts.design !== undefined ? opts.design : own ? own.design : Math.abs(ch >> 2) % 3;
    this.decal = decalTexture(info, kit, own);
    this.mats = [];
    const addMesh = (name, geo, mat, cast = true) => {
      const m = new THREE.SkinnedMesh(geo, mat); m.bind(skel, new THREE.Matrix4()); m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.name = name;
      this.rig.add(m); this.mats.push(mat); return m;
    };
    // measures this body against the pattern the kit was cut from, hip to neck
    const by = (b) => H.joints[b].reduce((t, i) => t + base[i * 3 + 1], 0) / H.joints[b].length, hj = J[H.B.thighL].y, nj = J[H.B.neck].y, lifted = new V3(hj, (by('neck') - by('thighL')) / (nj - hj), by('thighL'));
    const skinM = skinMaterial(TEX[L.skin], L.tint, cut, opts.low, L); skinM.userData.lift = lifted;
    const body = addMesh('body', makeGeo('body', PL, d.skinI, d.skinW, base, 0), skinM);
    if (opts.outfit) { opts.outfit(this, { makeGeo, fit, lift, addMesh, body, d, man: (m) => Object.assign(H.proxScale, m.proxScale) }); } else {
    const kitM = kitMaterial(kit, cut, design, this.decal); kitM.userData.lift = lifted;
    addMesh('suit', makeGeo('suit', PL, d.skinI, d.skinW, base, 0.0016), kitM, false); // the body underneath casts the shadow; this mesh reaches past the hems
    addMesh('shoes', makeGeo('shoes', lift(shoes), d.shoes_skinI, d.shoes_skinW, null, 0), shoeMaterial(L.shoe, L.shoe2, L.sockC, -0.712 - lo)); }
    addMesh('eyes', makeGeo('eyes', lift(fit('eyes')), d.eyes_skinI, d.eyes_skinW, null, 0), eyeMaterial(L.eye, J[H.B.head].y), false);
    const card = (t, c) => new THREE.MeshStandardMaterial({ map: TEX[t], color: new THREE.Color(c), roughness: 0.62, alphaTest: 0.32, alphaToCoverage: true, side: THREE.DoubleSide });
    const br = L.sex === 'W' ? 'browW' : 'brow';
    const soft = (t, c) => { const m = new THREE.MeshStandardMaterial({ map: TEX[t], color: new THREE.Color(c), roughness: 0.9, envMapIntensity: 0.3, transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; };
    addMesh('brow', makeGeo(br, lift(fit(br)), d[br + '_skinI'], d[br + '_skinW'], null, 0), soft(br, new THREE.Color(L.hairC).lerp(new THREE.Color(0x3a2a20), 0.35)), false);
    if (!opts.low) addMesh('lash', makeGeo('lash', lift(fit('lash')), d.lash_skinI, d.lash_skinW, null, 0), soft('lash', '#0a0808'), false);
    if (L.hair) { const hm = card(L.hair, new THREE.Color(L.hairC).multiplyScalar(1.9)); hm.roughness = 0.82; hm.envMapIntensity = 0.5; this.hair = addMesh('hair', makeGeo(L.hair, lift(fit(L.hair)), d[L.hair + '_skinI'], d[L.hair + '_skinW'], null, 0.001), hm); }
    if (L.style && !opts.outfit) {
      const geo = shellGeo(body.geometry); this.shells = addMesh('shells', geo, shellMaterial(L), false);
      if (L.bun) { const c = new V3(0, 0, 0); let k = 0, back = 1e9; for (let i = 0; i < 13380 * 3; i += 3) if (base[i + 1] > 0.735 && base[i + 1] < 0.765 && Math.abs(base[i]) < 0.02 && base[i + 2] < 0) { c.y += PL[i + 1]; back = Math.min(back, PL[i + 2]); k++; } c.y /= k; c.z = back - 0.014;
        this.bun = new THREE.Mesh(bunGeo(), new THREE.MeshStandardMaterial({ color: new THREE.Color(L.hairC).multiplyScalar(1.5), roughness: 0.7, envMapIntensity: 0.5 })); this.bun.position.copy(c).sub(J[H.B.head]); this.bun.castShadow = true; this.mats.push(this.bun.material); this.bones[H.B.head].add(this.bun); }
    }
    if (L.band && !opts.outfit) this.pin(bandGeo(base, PL, J[H.B.head], L), new THREE.MeshStandardMaterial({ color: L.band, roughness: 0.8, side: THREE.DoubleSide }));
    if (L.shades && !opts.outfit) { const [lens, frame] = shadeGeo(lift(fit('eyes')), PL, base, J[H.B.head]); this.pin(lens, new THREE.MeshStandardMaterial({ color: L.shades, roughness: 0.06, metalness: 0.85, envMapIntensity: 1.6, side: THREE.DoubleSide })); this.pin(frame, new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.35 })); }
    if (!opts.low && !opts.outfit) addMesh('teeth', makeGeo('teeth', bite(lift(fit('teeth'))), d.teeth_skinI, d.teeth_skinW, null, 0), new THREE.MeshStandardMaterial({ map: TEX.teeth, color: new THREE.Color(1.4, 1.31, 1.17), roughness: 0.3, envMapIntensity: 0.35 }), false).visible = false;
    this.faceW = EXPR.map(() => 0); this.faceSet = null; this.face = [];
    if (!opts.low && !opts.outfit) for (const m of this.rig.children) if (['body', 'brow', 'lash', 'teeth'].includes(m.name)) { const p = m.geometry.getAttribute('position'), no = m.geometry.getAttribute('normal'); const rig = faceRig(L.sex, m.name === 'brow' ? br : m.name), take = (a) => { const o = new Float32Array(rig.at.length * 3); rig.at.forEach((v, j) => { for (let c = 0; c < 3; c++) o[j * 3 + c] = a[v * 3 + c]; }); return o; }; this.face.push({ m, rig, p, no, p0: take(p.array), n0: take(no.array) }); }
    if (opts.mask) for (const m of this.mats) if (!m.transparent) { // tag athlete pixels so the camera's motion blur leaves them sharp
      const ob = m.onBeforeCompile, key = m.customProgramCacheKey(); m.alphaToCoverage = false;
      m.onBeforeCompile = (sh, r) => { ob.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = 0.5;'); }; m.customProgramCacheKey = () => key + '|mask';
    }
    this.setupRest();
    this.phase = hashId(info.id || 1);
    this.variant = Math.floor(hashId((info.id || 1) + 91) * 3);
    this.q = this.bones.map(() => new Q4()); this.hip = new V3(); this.qPrev = null; this.blend = 1;
    this.last = ''; this.pose('idle', { t: 0 });
  }

  pin(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; this.mats.push(mat); this.bones[H.B.head].add(m); (this.worn || (this.worn = [])).push(m); return m; } // something worn on the head

  setupRest() {
    const B = H.B, J = this.J, R = (this.rest = {});
    const dir = (a, b) => new V3().subVectors(b, a);
    for (const s of ['L', 'R']) {
      const g = (n) => J[B[n + s]], o = (R[s] = {});
      o.up = dir(g('arm'), g('fore')); o.fo = dir(g('fore'), g('hand')); o.la = o.up.length(); o.lf = o.fo.length();
      o.hinge = new V3().crossVectors(o.up, o.fo).normalize();
      o.hand = dir(g('hand'), J[B['f3-1' + s]]); o.across = dir(J[B['f5-1' + s]], J[B['f2-1' + s]]);
      o.qUp = frame(o.up, o.hinge, new Q4()).invert(); o.qFo = frame(o.fo, o.hinge, new Q4()).invert(); o.qFo2 = frame(o.fo, o.across, new Q4()).invert(); o.qHand = frame(o.hand, o.across, new Q4()).invert();
      o.axis = o.across.clone().addScaledVector(o.hand, -o.across.dot(o.hand) / o.hand.lengthSq()).normalize();
      o.th = dir(g('thigh'), g('shin')); o.sh = dir(g('shin'), g('foot')); o.lt = o.th.length(); o.ls = o.sh.length();
      o.qTh = frame(o.th, X, new Q4()).invert(); o.qSh = frame(o.sh, X, new Q4()).invert();
      o.ft = dir(g('foot'), g('toe')); o.ankleH = g('foot').y; o.ballH = g('toe').y;
      o.fwd = new V3(o.ft.x, 0, o.ft.z).normalize(); o.qFt = frame(o.fwd, Y, new Q4()).invert();
      o.ballLocal = new V3(0, -(o.ankleH - o.ballH), Math.hypot(o.ft.x, o.ft.z));
    }
    this.hipH = J[B.thighL].y;
    this.legLen = R.L.lt + R.L.ls;
  }

  addBaton() {
    if (this.baton) return;
    const g = new THREE.CylinderGeometry(0.018, 0.018, 0.29, 16); g.rotateX(PI / 2);
    this.baton = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffc400, metalness: 0.7, roughness: 0.25 })); this.baton.castShadow = true;
    const o = this.rest.R; this.baton.position.copy(o.hand).multiplyScalar(0.95); this.baton.position.z += 0.02; this.baton.quaternion.setFromUnitVectors(Z, o.axis);
    this.bones[H.B.handR].add(this.baton);
  }
  removeBaton() { if (this.baton) { this.bones[H.B.handR].remove(this.baton); this.baton.geometry.dispose(); this.baton.material.dispose(); this.baton = null; } }

  // Two-bone leg IK. hipQ/hip give the hip joint, ankle is the target in character space.
  leg(s, hipP, ankle, pole, footPitch, footYaw, toeBend) {
    const o = this.rest[s], B = H.B, q = this.q, d = new V3().subVectors(ankle, hipP);
    const L = clamp(d.length(), Math.abs(o.lt - o.ls) + 0.02, (o.lt + o.ls) * 0.9985); d.normalize();
    const a = Math.acos(clamp((o.lt * o.lt + L * L - o.ls * o.ls) / (2 * o.lt * L), -1, 1));
    const pf = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const th = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(pf, Math.sin(a));
    const sh = d.clone().multiplyScalar(L).addScaledVector(th, -o.lt).normalize();
    const lat = new V3().crossVectors(pf, d).normalize().negate(); if (lat.x < 0) lat.negate();
    frame(th, lat, q[B['thigh' + s]]).multiply(o.qTh); frame(sh, lat, q[B['shin' + s]]).multiply(o.qSh);
    this.foot(s, footPitch, footYaw, toeBend);
    return { th, sh };
  }
  foot(s, pitch, yaw, toe) { // pitch > 0 points the toes down
    const o = this.rest[s], B = H.B, f = new V3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), u = new V3(Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch));
    frame(f, u, this.q[B['foot' + s]]).multiply(o.qFt);
    this.q[B['toe' + s]].setFromAxisAngle(_z.set(Math.cos(yaw), 0, -Math.sin(yaw)), -toe).multiply(this.q[B['foot' + s]]);
  }
  ankleFor(s, ball, pitch) { const b = this.rest[s].ballLocal, c = Math.cos(pitch), n = Math.sin(pitch); return new V3(ball.x, ball.y - (b.y * c - b.z * n), ball.z - (b.z * c + b.y * n)); }
  // Arm from directions: upper arm and forearm unit vectors, and which way the thumb side of the hand faces.
  arm(s, up, fo, thumb, curl, handDir) {
    const o = this.rest[s], B = H.B, q = this.q, hinge = new V3().crossVectors(up, fo);
    if (hinge.lengthSq() < 0.01) hinge.copy(s === 'L' ? X : X).negate(); hinge.normalize();
    frame(up, hinge, q[B['arm' + s]]).multiply(o.qUp); frame(fo, hinge, q[B['fore' + s]]).multiply(o.qFo);
    const q2 = frame(fo, thumb, new Q4()).multiply(o.qFo2); q[B['fore2' + s]].copy(q[B['fore' + s]]).slerp(q2, 0.7);
    const hq = frame(handDir || fo, thumb, q[B['hand' + s]]).multiply(o.qHand);
    const sg = s === 'L' ? -1 : 1, tq = new Q4();
    for (const [f, j] of FINGERS) {
      const c = f === 1 ? curl * 0.35 * (j === 1 ? 0.4 : 1) : curl * (1 + (f - 2) * 0.07);
      q[B[`f${f}-${j}${s}`]].copy(hq).multiply(tq.setFromAxisAngle(o.axis, sg * c * (f === 1 ? j : j)));
    }
  }
  spine(qHip, qChest, qHead) {
    const B = H.B, q = this.q;
    q[B.hips].copy(qHip); q[B.spine1].copy(qHip).slerp(qChest, 0.35); q[B.spine2].copy(qHip).slerp(qChest, 0.7); q[B.spine3].copy(qChest);
    q[B.neck].copy(qChest).slerp(qHead, 0.45); q[B.head].copy(qHead); q[B.clavL].copy(qChest); q[B.clavR].copy(qChest);
  }
  hipJoint(s) { return new V3().subVectors(this.J[H.B['thigh' + s]], this.J[H.B.hips]).applyQuaternion(this.q[H.B.hips]).add(this.hip); }
  shoulder(s) { const B = H.B, J = this.J, p = this.hip.clone(), st = (a, b) => p.add(_x.subVectors(J[B[b]], J[B[a]]).applyQuaternion(this.q[B[a]])); st('spine1', 'spine2'); st('spine2', 'spine3'); st('spine3', 'clav' + s); st('clav' + s, 'arm' + s); return p; }
  // Arm IK to a hand position, used when the hands are on the track, hips or knees.
  reach(s, wrist, pole, thumb, curl, handDir) {
    const o = this.rest[s], S = this.shoulder(s), d = new V3().subVectors(wrist, S), L = clamp(d.length(), 0.08, (o.la + o.lf) * 0.998); d.normalize();
    const a = Math.acos(clamp((o.la * o.la + L * L - o.lf * o.lf) / (2 * o.la * L), -1, 1)), pf = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const up = d.clone().multiplyScalar(Math.cos(a)).addScaledVector(pf, Math.sin(a)), fo = d.clone().multiplyScalar(L).addScaledVector(up, -o.la).normalize();
    this.arm(s, up, fo, thumb, curl, handDir);
  }

  // pose: 'idle' | 'marks' | 'set' | 'run' | 'celebrate' | 'slump'
  pose(p, o = {}) {
    const mode = p === 'run' && o.hurdle ? 'run' : p;
    if (this.last && mode !== this.last) { this.from = { q: this.q.map((x) => x.clone()), hip: this.hip.clone() }; this.blend = 0; this.blendT = { set: 0.45, marks: 0.9, run: this.last === 'set' ? 0.2 : 0.3 }[mode] || 0.55; }
    this.last = mode;
    this[mode](o);
    if (this.blend < 1 && this.from) {
      this.blend = Math.min(1, this.blend + (o.dt === undefined ? 1 / 60 : o.dt) / this.blendT); const k = smooth(this.blend);
      for (let i = 0; i < this.q.length; i++) this.q[i].copy(this.from.q[i].clone().slerp(this.q[i], k));
      this.hip.copy(this.from.hip.clone().lerp(this.hip, k));
    }
    this.apply(); this.setFace(mode, o);
  }

  // What the face is doing for each pose. Values follow EXPR.
  mood(mode, o) {
    const r = this.look.r, t = (o.t || 0) + this.phase * 3, E = { frown: 0, squint: 0, jaw: 0, smile: 0, teeth: 0, strain: 0, press: 0, lift: 0, blink: 0 };
    if (mode === 'run') {
      const eff = clamp((o.v || 9) / (o.vmax || 10)) , st = r(70), bob = 0.5 + 0.5 * Math.sin(this.phase * PI * 4), dip = o.dip || 0;
      E.frown = 0.45 + 0.35 * st; E.squint = 0.35 + 0.4 * r(71); E.jaw = eff * (st < 0.4 ? 0.13 : 0.22) + bob * 0.06 + dip * 0.1; E.teeth = eff * (st < 0.4 ? 0.4 : 0.12) + dip * 0.2; E.strain = eff * (0.15 + 0.35 * r(72)) + dip * 0.3; E.smile = eff * 0.25; if (o.hurdle) E.press = 0.3;
    } else if (mode === 'celebrate') { const k = 0.5 + 0.5 * Math.sin(t * 1.7); E.smile = 0.85; E.jaw = 0.14 + 0.2 * k; E.teeth = 0.3; E.lift = 0.3 + 0.4 * k; E.squint = 0.35; }
    else if (mode === 'slump') { const k = 0.5 + 0.5 * Math.sin(t * 3.6); E.jaw = 0.25 + 0.25 * k; E.frown = 0.5; E.blink = 0.45; E.strain = 0.2; }
    else if (mode === 'set' || mode === 'marks') { E.frown = 0.55; E.squint = 0.4; E.press = 0.35; }
    else if (o.tired) { const k = 0.5 + 0.5 * Math.sin(t * 3.3); E.jaw = 0.16 + 0.16 * k; E.frown = 0.2; E.smile = o.tired > 1 ? 0.7 : 0; E.teeth = o.tired > 1 ? 0.35 : 0; }
    else { E.frown = 0.15 + 0.35 * r(73); E.squint = 0.25 * r(74); E.press = 0.25 * r(75); E.smile = r(76) < 0.2 ? 0.45 : 0; }
    return E;
  }
  setFace(mode, o) {
    if (!this.face.length || this._n === false) return;
    const E = this.mood(mode, o), dt = o.dt === undefined ? 1 : o.dt, k = 1 - Math.exp(-dt * 9), now = (this.clock = (this.clock || this.phase * 4) + dt), cyc = (now * (0.24 + this.phase * 0.1)) % 1; if (cyc < 0.035) E.blink = Math.sin(cyc / 0.035 * PI) * 0.95;
    let moved = !this.faceSet; EXPR.forEach((e, i) => { const q = this.faceW[i], n = q + (E[e] * (e === 'squint' ? (this.look.face.asian ? 0.3 : 0.6) : 1) - q) * (e === 'blink' ? Math.min(1, dt * 40) : k); if (Math.abs(n - (this.faceSet ? this.faceSet[i] : 9)) > 0.004) moved = true; this.faceW[i] = n; });
    this.tick = (this.tick || 0) + 1; if (!moved || (this.faceSet && (this.tick + Math.floor(this.phase * 97)) % 2)) return; // faces take turns, every other frame
    this.faceSet = this.faceW.slice(); const w = this.faceSet, on = EXPR.map((_, i) => i).filter((i) => w[i] > 0.003);
    for (const f of this.face) {
      const { at, pos, nor, lo, hi } = f.rig, P = f.p.array, N = f.no.array; if (f.m.name === 'teeth') { f.m.visible = w[4] + w[6] + w[5] > 0.05; if (!f.m.visible) continue; }
      const blend = (base, sets, out) => {
        const n = base.length, t = scratch.length < n ? (scratch = new Float32Array(n)) : scratch; t.set(base);
        for (const i of on) { const d = sets[i], k = w[i]; for (let q = 0; q < n; q++) t[q] += d[q] * k; }
        for (let j = 0, q = 0; j < at.length; j++, q += 3) { const o = at[j] * 3; out[o] = t[q]; out[o + 1] = t[q + 1]; out[o + 2] = t[q + 2]; }
      };
      blend(f.p0, pos, P); if (nor) blend(f.n0, nor, N);
      for (const a of nor ? [f.p, f.no] : [f.p]) { a.clearUpdateRanges(); a.addUpdateRange(lo * 3, (hi - lo + 1) * 3); a.needsUpdate = true; }
    }
  }

  apply() {
    const B = H.B, J = this.J, b = this.bones, q = this.q;
    const put = (n, parent) => { const i = B[n], pi = B[parent]; b[i].quaternion.copy(q[i]); b[i].position.subVectors(J[i], J[pi]).applyQuaternion(q[pi]).add(b[pi].position); };
    b[B.hips].position.copy(this.hip); b[B.hips].quaternion.copy(q[B.hips]);
    put('spine1', 'hips'); put('spine2', 'spine1'); put('spine3', 'spine2'); put('neck', 'spine3'); put('head', 'neck');
    for (const s of ['L', 'R']) {
      put('clav' + s, 'spine3'); put('arm' + s, 'clav' + s); put('fore' + s, 'arm' + s); put('fore2' + s, 'fore' + s); put('hand' + s, 'fore2' + s);
      for (let f = 1; f <= 5; f++) { put(`f${f}-1${s}`, 'hand' + s); put(`f${f}-2${s}`, `f${f}-1${s}`); put(`f${f}-3${s}`, `f${f}-2${s}`); }
      put('thigh' + s, 'hips'); put('shin' + s, 'thigh' + s); put('foot' + s, 'shin' + s); put('toe' + s, 'foot' + s);
    }
  }

  // ---- standing ----
  idle(o) {
    const t = (o.t || 0) + this.variant * 3.1 + hashId((this.info.id || 1) + 5) * 9, sw = Math.sin(t * 0.55), br = Math.sin(t * 1.9);
    const qh = new Q4(), qc = new Q4(), qd = new Q4();
    euler(qh, 0.03, sw * 0.05, sw * 0.035); euler(qc, 0.0 + br * 0.012, -sw * 0.03, -sw * 0.03); euler(qd, 0.02 + Math.sin(t * 0.31) * 0.05, Math.sin(t * 0.43) * 0.28, 0);
    this.hip.set(sw * 0.022, this.J[H.B.hips].y - 0.012, 0); this.spine(qh, qc, qd);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, r = this.rest[s], pit = 0, sh = o.shake ? Math.max(0, Math.sin(t * 1.3 + sg)) * 0.1 : 0;
      this.leg(s, this.hipJoint(s), this.ankleFor(s, new V3(sg * 0.105, r.ballH + sh, 0.1 - (sg > 0 ? 0 : 0.05)), pit + sh * 3), new V3(sg * 0.22, 0, 1), pit + sh * 3, sg * 0.2, 0);
    }
    const v = o.variant === undefined ? this.variant : o.variant;
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      if (v === 1) this.reach(s, new V3(sg * 0.2 + this.hip.x, this.hip.y + 0.06, -0.035), new V3(sg, 0, -0.35), new V3(0, 0.6, -1), 0.3, new V3(-sg * 0.12, -0.45, 0.9));
      else if (v === 2 && s === 'R' && o.wave !== 0) { const w = Math.sin(t * 5.5) * 0.28; this.arm(s, new V3(-0.62, 0.55, 0.2).normalize(), new V3(-0.1 - w, 1, 0.12).normalize(), new V3(1, 0.1, 0.1), 0.08); this.q[H.B.clavR].multiply(new Q4().setFromAxisAngle(Z, -0.3)); }
      else this.arm(s, new V3(sg * 0.2, -1, -0.03 + br * 0.01).normalize(), new V3(sg * 0.06, -1, 0.26).normalize(), new V3(sg * 0.25, 0, 1), 0.33);
    }
  }

  // ---- in the blocks: the start line is at LINE in front of the root ----
  blocks(u) {
    const LINE = 0.6 / this.scale, k = u, R = this.rest;
    this.hip.set(0, mix(0.50, 0.765, k), mix(-0.10, 0.045, k));
    const pit = mix(1.22, 1.68, k), qh = new Q4(), qc = new Q4(), qd = new Q4();
    euler(qh, pit - 0.12, 0, 0); euler(qc, pit + 0.13, 0, 0); euler(qd, mix(1.25, 1.35, k), 0, 0); this.spine(qh, qc, qd);
    // front foot L, rear foot R on the angled pedals
    const pf = 0.85, pr = 1.0;
    this.leg('L', this.hipJoint('L'), this.ankleFor('L', new V3(0.085, 0.075, LINE - 0.47), pf), new V3(0.16, 0.1, 1), pf, 0.02, 0.35);
    this.leg('R', this.hipJoint('R'), this.ankleFor('R', new V3(-0.085, 0.085, LINE - 0.79), pr), new V3(-0.1, mix(-1.2, 0, k), 1), pr, -0.02, 0.35);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      this.reach(s, new V3(sg * 0.235, 0.145, LINE - 0.075), new V3(sg * 0.35, 0, -1), new V3(-sg, 0.1, 0.35), 0.05, new V3(sg * 0.18, -1, 0.42));
    }
    void R;
  }
  marks() { this.blocks(0); }
  set() { this.blocks(1); }

  // ---- sprinting ----
  // Step length in metres for a speed; cadence follows from it.
  stepLen(v, vmax) { const k = clamp(v / Math.max(6, vmax)), h = this.scale * 1.67; return h * (0.42 + 0.92 * Math.pow(k, 0.85)); }
  run(o) {
    const sc = this.scale, v = o.v, k = clamp(v / Math.max(6, o.vmax)), lean = clamp(o.lean || 0), R = this.rest;
    const step = (o.step || this.stepLen(v, o.vmax)) / sc;
    const zTD = mix(mix(0.16, 0.27, k), 0.0, lean), zTO = -mix(mix(0.24, 0.43, k), 0.52, lean);
    const fs = clamp((zTD - zTO) / (2 * step), 0.12, 0.42), ph = this.phase;
    const wave = Math.cos(4 * PI * (ph - fs / 2)); // +1 mid stance of either foot
    const top = this.hipH;
    const hipY = top - mix(mix(0.055, 0.045, k), 0.13, lean) - wave * mix(0.014, 0.026, k);
    const dip = o.dip || 0, pitch = mix(0.10 + 0.05 * k, 0.80, lean), tw = Math.cos(2 * PI * (ph - 0.25 - fs / 2));
    const qh = new Q4(), qc = new Q4(), qd = new Q4(), yawA = mix(0.08, 0.15, k);
    // pelvis turns with the swinging leg, shoulders turn against it
    euler(qh, pitch * 0.8 + 0.08, tw * yawA * 0.9, Math.sin(2 * PI * (ph - fs / 2)) * 0.05);
    euler(qc, pitch + 0.03 + dip * 0.75, -tw * yawA * 1.15, 0); euler(qd, mix(0.02, 0.5, lean) + dip * 0.15, tw * 0.02, 0);
    this.hip.set(0, hipY + (this.J[H.B.hips].y - top), 0); this.spine(qh, qc, qd);
    const kMax = mix(mix(62, 128, k), 104, lean) * RAD, tMax = mix(mix(34, 76, k), 80, lean) * RAD;
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, r = R[s], f = (((s === 'L' ? ph : ph + 0.5) % 1) + 1) % 1, hj = this.hipJoint(s), xf = sg * mix(0.085, 0.042, k);
      const stance = (u) => { // ball of the foot locked to the track
        const z = mix(zTD, zTO, u), heel = mix(mix(0.16, 0.34, lean), 0.1, smooth(u * 2.6)), pit = u < 0.4 ? heel : mix(0.1, mix(0.72, 1.12, k), smooth((u - 0.4) / 0.6) * (0.35 + 0.65 * smooth((u - 0.4) / 0.6)));
        return { ankle: this.ankleFor(s, new V3(xf, r.ballH + 0.002, z), pit), pit };
      };
      const pole = new V3(sg * 0.05, 0, 1);
      if (f < fs) { const u = f / fs, st = stance(u); this.leg(s, hj, st.ankle, pole, st.pit, sg * 0.06, clamp(st.pit - 0.12, 0, 0.75)); continue; }
      const ang = (st) => { const d = new V3().subVectors(st.ankle, hj), Ld = Math.min(d.length(), (r.lt + r.ls) * 0.9985), a = Math.acos(clamp((r.lt * r.lt + Ld * Ld - r.ls * r.ls) / (2 * r.lt * Ld), -1, 1)), b = PI - Math.acos(clamp((r.lt * r.lt + r.ls * r.ls - Ld * Ld) / (2 * r.lt * r.ls), -1, 1)); return { th: Math.atan2(d.z, -d.y) + a, kn: b, x: d.x / Ld }; };
      const A = ang(stance(1)), E = ang(stance(0)), u = (f - fs) / (1 - fs), pTO = stance(1).pit, pTD = stance(0).pit;
      const th = spline([[0, A.th], [0.08, A.th - 0.04 * k], [0.24, mix(A.th, tMax, 0.34)], [0.4, mix(A.th, tMax, 0.77)], [0.55, tMax * 0.99], [0.66, tMax], [0.84, mix(tMax, E.th, 0.45)], [1, E.th]], u);
      const kn = spline([[0, A.kn], [0.1, mix(A.kn, kMax, 0.42)], [0.23, mix(A.kn, kMax, 0.92)], [0.34, kMax], [0.5, kMax * 0.84], [0.66, kMax * 0.58], [0.84, mix(kMax * 0.24, E.kn, 0.3)], [1, E.kn]], u);
      const lx = mix(A.x, E.x, u) * 0.9, td = new V3(lx, -Math.cos(th), Math.sin(th)).normalize(), sd = new V3(lx, -Math.cos(th - kn), Math.sin(th - kn)).normalize();
      frame(td, X, this.q[H.B['thigh' + s]]).multiply(r.qTh); frame(sd, X, this.q[H.B['shin' + s]]).multiply(r.qSh);
      // foot: plantar flexed at toe off, cocked through the swing
      const neutral = kn - th, pit = u < 0.3 ? mix(pTO, neutral + 0.28, smooth(u / 0.3)) : u > 0.86 ? mix(neutral + 0.05, pTD, smooth((u - 0.86) / 0.14)) : neutral + mix(0.28, 0.05, smooth((u - 0.3) / 0.3));
      this.foot(s, pit, sg * 0.04, mix(0.5, 0, smooth(u / 0.2)) * k);
    }
    const aA = mix(mix(0.42, 0.98, k), 1.12, lean);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, w = Math.cos(2 * PI * (ph - fs / 2 - 0.19 + (s === 'L' ? 0 : 0.5))); // +1 arm fully forward
      const a = -0.16 + aA * w * (w > 0 ? 0.92 : 1), fl = mix(1.55, 1.3, k) + (w > 0 ? 0.62 * w : 0.12 * w) - 0.28 * Math.exp(-Math.pow((w + 0.15) / 0.35, 2)) * k;
      const out = 0.17 + 0.1 * Math.max(0, -w), inn = 0.2 * Math.max(0, w) + 0.05;
      const up = new V3(sg * out, -Math.cos(a), Math.sin(a)).normalize(), fo = new V3(sg * (0.06 - inn), -Math.cos(a + fl), Math.sin(a + fl)).normalize();
      up.applyQuaternion(qc); fo.applyQuaternion(qc);
      this.arm(s, up, fo, new V3().copy(up).negate().addScaledVector(X, -sg * 0.25), s === 'R' && this.baton ? 0.75 : 0.42);
      this.q[H.B['clav' + s]].multiply(new Q4().setFromAxisAngle(Y, -sg * w * 0.1));
    }
    // relay exchange: the incoming runner reaches forward with the baton, the outgoing one holds a hand back for it
    if (o.give) { const q = [this.q[H.B.armR], this.q[H.B.foreR], this.q[H.B.fore2R], this.q[H.B.handR]].map((x) => x.clone()); this.arm('R', new V3(-0.12, -0.28, 1).normalize(), new V3(0.02, 0.05, 1).normalize(), new V3(0.3, 1, 0), 0.75); ['armR', 'foreR', 'fore2R', 'handR'].forEach((n, i) => this.q[H.B[n]].copy(q[i].slerp(this.q[H.B[n]], o.give))); }
    if (o.take) { const q = [this.q[H.B.armL], this.q[H.B.foreL], this.q[H.B.fore2L], this.q[H.B.handL]].map((x) => x.clone()); this.arm('L', new V3(0.2, -0.42, -1).normalize(), new V3(0.1, -0.12, -1).normalize(), new V3(1, 0.2, 0), 0.1); ['armL', 'foreL', 'fore2L', 'handL'].forEach((n, i) => this.q[H.B[n]].copy(q[i].slerp(this.q[H.B[n]], o.take))); }
    if (o.hurdle) this.clear(o.hurdle);
  }
  // Hurdle clearance: left leg leads straight over the bar, right leg trails flat and wide.
  clear(h) {
    const u = h.u, B = H.B, e = smooth(u / 0.16) * smooth((1 - u) / 0.14), arc = 4 * u * (1 - u), q0 = this.q.map((x) => x.clone()), hip0 = this.hip.clone();
    const bar = h.h / this.scale, top = Math.max(this.hip.y, bar + 0.2);
    this.hip.y = mix(this.hip.y, top, arc);
    const qh = new Q4(), qc = new Q4(), qd = new Q4(), dv = smooth(u / 0.35) * smooth((1 - u) / 0.45);
    euler(qh, 0.25 + 0.4 * dv, 0.1, -0.1 * dv); euler(qc, 0.3 + 0.62 * dv, -0.12, 0); euler(qd, 0.15 + 0.1 * dv, 0, 0); this.spine(qh, qc, qd);
    const R = this.rest, set = (s, td, sd, hx, pit, yaw) => { frame(td, hx, this.q[B['thigh' + s]]).multiply(R[s].qTh); frame(sd, hx, this.q[B['shin' + s]]).multiply(R[s].qSh); this.foot(s, pit, yaw, 0); };
    const th = spline([[0, 1.35], [0.25, 1.75], [0.5, 1.5], [0.8, 0.85], [1, 0.42]], u), kn = spline([[0, 1.5], [0.25, 0.55], [0.45, 0.14], [0.8, 0.1], [1, 0.2]], u);
    set('L', new V3(0.05, -Math.cos(th), Math.sin(th)).normalize(), new V3(0, -Math.cos(th - kn), Math.sin(th - kn)).normalize(), X, kn - th + 0.15, 0);
    const ab = smooth(u / 0.45) * smooth((1 - u) / 0.25), tz = spline([[0, -0.75], [0.35, -0.55], [0.6, 0.15], [0.85, 0.85], [1, 0.95]], u), flx = spline([[0, 0.4], [0.35, 1.75], [0.65, 1.95], [1, 1.5]], u);
    const td = new V3(-Math.sin(ab * 1.35) * 0.95, -Math.cos(ab * 1.35), tz).normalize(), hx = new V3().crossVectors(td, new V3(0, ab * 0.3, 1)).cross(td).cross(td).normalize(); if (hx.x < 0 && ab < 0.5) hx.negate();
    const back = new V3(-0.1 * ab, 0.25 - 0.3 * ab, -1); back.addScaledVector(td, -back.dot(td)).normalize();
    const sd = td.clone().multiplyScalar(Math.cos(flx)).addScaledVector(back, Math.sin(flx)).normalize(), ax = new V3().crossVectors(back, td).normalize();
    frame(td, ax, this.q[B.thighR]).multiply(R.R.qTh); frame(sd, ax, this.q[B.shinR]).multiply(R.R.qSh); this.q[B.footR].copy(this.q[B.shinR]); this.q[B.toeR].copy(this.q[B.shinR]);
    // opposite arm reaches with the lead leg
    this.arm('R', new V3(-0.25, -0.35, 1).normalize(), new V3(0.15, 0.1, 1).normalize(), new V3(0.6, 1, 0), 0.25);
    this.arm('L', new V3(0.55, -0.75, -0.6).normalize(), new V3(0.25, -0.6, 0.75).normalize(), new V3(0, 1, 0.4), 0.4);
    for (let i = 0; i < this.q.length; i++) this.q[i].copy(q0[i].slerp(this.q[i], e));
    this.hip.lerpVectors(hip0, this.hip, smooth(Math.min(u, 1 - u) / 0.1));
  }

  // ---- after the line ----
  celebrate(o) {
    const t = o.t || 0, hop = Math.abs(Math.sin(t * 4.2)) * 0.05, qh = new Q4(), qc = new Q4(), qd = new Q4(), a = Math.sin(t * 4.2) * 0.1;
    euler(qh, 0, a * 0.5, 0); euler(qc, -0.16, a, 0); euler(qd, -0.28, -a, 0);
    this.hip.set(0, this.J[H.B.hips].y - 0.02 + hop, 0); this.spine(qh, qc, qd);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, w = Math.sin(t * 4.2 + sg * 0.6) * 0.16;
      this.leg(s, this.hipJoint(s), this.ankleFor(s, new V3(sg * 0.14, this.rest[s].ballH + hop * 0.7, 0.08), hop * 6), new V3(sg * 0.2, 0, 1), hop * 6, sg * 0.25, hop * 5);
      this.arm(s, new V3(sg * 0.55, 0.9, 0.12).normalize(), new V3(sg * (0.3 + w), 1, 0.1).normalize(), new V3(-sg, 0.1, -0.2), this.variant === 1 ? 1.35 : 0.12);
      this.q[H.B['clav' + s]].multiply(new Q4().setFromAxisAngle(Z, sg * 0.35));
    }
  }
  // spectators
  sit(o) { this.fan(o, true); }
  stand(o) { this.fan(o, false); }
  fan(o, seated) {
    const qh = new Q4(), qc = new Q4(), qd = new Q4(), a = o.a || 0;
    euler(qh, seated ? -0.12 : 0, 0, 0); euler(qc, seated ? 0.1 + a * 0.05 : -0.04, a * 0.06, 0); euler(qd, o.up ? -0.1 : 0.1, a * 0.1, 0);
    this.hip.set(0, seated ? 0.5 : this.J[H.B.hips].y - 0.02, 0); this.spine(qh, qc, qd);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, r = this.rest[s];
      this.leg(s, this.hipJoint(s), this.ankleFor(s, new V3(sg * 0.13, r.ballH, seated ? 0.5 : 0.08), 0), new V3(sg * 0.2, 0.3, 1), 0, sg * 0.2, 0);
      if (o.up === 2 || (o.up === 1 && s === 'R')) this.arm(s, new V3(sg * (0.45 + a * 0.12), 0.95, 0.25).normalize(), new V3(sg * (0.1 - a * 0.3), 1, 0.15).normalize(), new V3(-sg, 0.1, -0.1), o.up === 1 ? 1.3 : 0.15);
      else if (o.clap) this.reach(s, new V3(sg * (0.05 + 0.09 * Math.abs(a)), this.hip.y + 0.36, 0.36), new V3(sg, -0.6, -0.2), new V3(0, 0.3, -1), 0.1, new V3(-sg * 0.25, 0.8, 0.5));
      else if (seated) this.reach(s, new V3(sg * 0.14, this.hip.y + 0.12, 0.34), new V3(sg, 0, -0.6), new V3(-sg, 0.2, 0), 0.4, new V3(-sg * 0.1, -0.15, 1));
      else this.arm(s, new V3(sg * 0.2, -1, -0.03).normalize(), new V3(sg * 0.02, -1, 0.3).normalize(), new V3(sg * 0.2, 0, 1), 0.4);
    }
  }
  slump(o) {
    const t = (o.t || 0) * 1.0 + this.phase, br = Math.sin(t * 3.6) * 0.02, qh = new Q4(), qc = new Q4(), qd = new Q4();
    euler(qh, 0.85, 0, 0); euler(qc, 1.12 + br, 0, 0); euler(qd, 0.75 + br, 0, 0);
    this.hip.set(0, this.J[H.B.hips].y - 0.1, -0.14); this.spine(qh, qc, qd);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      const g = this.leg(s, this.hipJoint(s), this.ankleFor(s, new V3(sg * 0.15, this.rest[s].ballH, 0.08), 0), new V3(sg * 0.15, 0, 1), 0, sg * 0.18, 0);
      const knee = this.hipJoint(s).addScaledVector(g.th, this.rest[s].lt);
      this.reach(s, knee.add(new V3(sg * 0.005, 0.1, 0.05)), new V3(sg, 0.2, -0.1), new V3(-sg, 0, 0.5), 0.45, new V3(-sg * 0.1, -1, 0.25));
    }
  }

  // Drop what a distant camera cannot see.
  detail(dist) { const near = dist < 9, mid = dist < 26; if (near === this._n && mid === this._m) return; this._n = near; this._m = mid; for (const m of this.rig.children) if (m.isMesh) { if (m.name === 'lash' || m.name === 'brow') m.visible = near; if (m.name === 'eyes') m.visible = mid; if (m.name === 'teeth' && !near) m.visible = false; if (m.name === 'shells') m.geometry.setDrawRange(0, near ? Infinity : m.geometry.userData.full / 2); if (m.name === 'hair' || m.name === 'shoes') m.castShadow = mid; } }

  dispose() {
    this.removeBaton(); this.decal.dispose(); this.skeleton.dispose();
    this.rig.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
  }
}
