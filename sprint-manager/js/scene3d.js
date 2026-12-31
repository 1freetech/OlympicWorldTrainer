/* Olympic World: Sprint Program - 3D venues: outdoor Olympic stadium and indoor arena.
   Real track geometry: 84.39m straights, 36.5m inner bend radius, 1.22m lanes, chute for the 100m and 110m hurdles. */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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

// ---------- textures (drawn on canvas, no image files) ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function trackTexture(color) {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    const r = rand(7);
    for (let i = 0; i < 26000; i++) { const v = r(); g.fillStyle = v > 0.5 ? 'rgba(255,255,255,' + (0.03 + r() * 0.05) + ')' : 'rgba(0,0,0,' + (0.05 + r() * 0.09) + ')'; g.fillRect(r() * w, r() * h, 1 + r() * 1.6, 1 + r() * 1.6); }
  }, [1, 1]);
}
function grassTexture() {
  return canvasTex(1024, 1024, (g, w, h) => {
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#2f7d32' : '#3a8f3c'; g.fillRect(i * w / 16, 0, w / 16, h); }
    const r = rand(3);
    for (let i = 0; i < 60000; i++) { g.fillStyle = 'rgba(' + (20 + r() * 40 | 0) + ',' + (80 + r() * 70 | 0) + ',' + (20 + r() * 30 | 0) + ',0.35)'; g.fillRect(r() * w, r() * h, 1, 2 + r() * 3); }
  }, [3, 2]);
}
function concreteTexture(base) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = rand(11);
    for (let i = 0; i < 4000; i++) { g.fillStyle = 'rgba(0,0,0,' + r() * 0.08 + ')'; g.fillRect(r() * w, r() * h, 2, 2); }
  }, [20, 20]);
}

// ---------- track meshes ----------
// Flat ring strip between radius r0 and r1 along an oval, as one BufferGeometry with planar UVs.
function ovalStrip(L, r0, r1, y, segs, extendHome) {
  const pos = [], uv = [], idx = [];
  const lap0 = lapLen(L, r0);
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = ovalAt(L, r0, u * lap0);
    const nx = a.tz, nz = -a.tx; // left normal points inwards; outward is -normal
    const ox = -nx, oz = -nz;
    pos.push(a.x, y, a.z, a.x + ox * (r1 - r0), y, a.z + oz * (r1 - r0));
    uv.push(a.x / 8, a.z / 8, (a.x + ox * (r1 - r0)) / 8, (a.z + oz * (r1 - r0)) / 8);
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function rect(x0, x1, z0, z1, y) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8);
  return g;
}
function lineMat() { return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, emissive: 0x222222 }); }

function buildTrack(group, T, opts) {
  const tex = trackTexture(opts.indoor ? '#3a5f9a' : '#b9412c');
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 });
  const outer = T.R + T.lanes * T.lw;
  const oval = new THREE.Mesh(ovalStrip(T.L, T.R - 0.4, outer + 1.2, 0, 400), mat);
  oval.receiveShadow = true; group.add(oval);
  const lm = lineMat();
  for (let k = 0; k <= T.lanes; k++) {
    const r = T.R + k * T.lw;
    const m = new THREE.Mesh(ovalStrip(T.L, r - 0.025, r + 0.025, 0.006, 400), lm);
    m.receiveShadow = true; group.add(m);
  }
  // kerb
  const kerb = new THREE.Mesh(ovalStrip(T.L, T.R - 0.08, T.R, 0.03, 400), new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.4, metalness: 0.4 }));
  group.add(kerb);
  if (!opts.indoor) {
    // chute for 100m and 110m hurdles starts, and the run-out past the finish
    const z0 = T.R, z1 = outer;
    const back = new THREE.Mesh(rect(-T.L / 2 - 30, -T.L / 2, z0, z1 + 1.2, 0.001), mat);
    const run = new THREE.Mesh(rect(T.L / 2, T.L / 2 + 20, z0, z1 + 1.2, 0.001), mat);
    back.receiveShadow = run.receiveShadow = true; group.add(back, run);
    for (let k = 0; k <= T.lanes; k++) {
      const z = T.R + k * T.lw;
      group.add(new THREE.Mesh(rect(-T.L / 2 - 30, -T.L / 2, z - 0.025, z + 0.025, 0.007), lm));
      group.add(new THREE.Mesh(rect(T.L / 2, T.L / 2 + 20, z - 0.025, z + 0.025, 0.007), lm));
    }
    // finish line and 100m/110m start lines
    group.add(new THREE.Mesh(rect(T.L / 2 - 0.025, T.L / 2 + 0.025, T.R, outer, 0.008), lm));
    for (const d of [100, 110]) group.add(new THREE.Mesh(rect(T.L / 2 - d - 0.025, T.L / 2 - d + 0.025, T.R, outer, 0.008), lm));
    // staggered 200m and 400m start lines
    for (let lane = 1; lane <= T.lanes; lane++) {
      const r = T.R + (lane - 0.5) * T.lw;
      for (const d of [200, 400]) {
        const a = ovalAt(T.L, r, lapLen(T.L, r) - d);
        const m = new THREE.Mesh(new THREE.PlaneGeometry(T.lw * 0.96, 0.05), lm);
        m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(a.tz, a.tx) * -1 + Math.PI / 2;
        m.position.set(a.x, 0.008, a.z);
        group.add(m);
      }
    }
    // lane numbers before the finish
    for (let lane = 1; lane <= T.lanes; lane++) {
      const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 110px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(lane), w / 2, h / 2 + 6); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7 }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.PI / 2;
      m.position.set(T.L / 2 - 2.2, 0.009, T.R + (lane - 0.5) * T.lw);
      group.add(m);
    }
  }
}

function buildInfield(group, T, indoor) {
  const shape = new THREE.Shape();
  const n = 160;
  for (let i = 0; i <= n; i++) { const a = ovalAt(T.L, T.R - 0.4, (i / n) * lapLen(T.L, T.R - 0.4)); if (i === 0) shape.moveTo(a.x, -a.z); else shape.lineTo(a.x, -a.z); }
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (T.L + 2 * T.R) + 0.5, p.getZ(i) / (2 * T.R) + 0.5);
  const mat = indoor ? new THREE.MeshStandardMaterial({ map: trackTexture('#26456f'), roughness: 0.9 }) : new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.95 });
  const m = new THREE.Mesh(g, mat);
  m.position.y = -0.002; m.receiveShadow = true;
  group.add(m);
  if (!indoor) {
    // long jump runways and sand pits along the back straight, throwing circles in the infield
    const sand = new THREE.MeshStandardMaterial({ color: 0xd9c38f, roughness: 1 });
    const runway = new THREE.MeshStandardMaterial({ map: trackTexture('#b9412c'), roughness: 0.9 });
    for (const x of [-25, 18]) {
      group.add(new THREE.Mesh(rect(x - 22, x + 18, -T.R + 3, -T.R + 4.22, 0.002), runway));
      const pit = new THREE.Mesh(rect(x + 18, x + 27, -T.R + 2.3, -T.R + 4.9, 0.004), sand); pit.receiveShadow = true; group.add(pit);
    }
    const circ = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.8 });
    for (const x of [-30, 30]) { const c = new THREE.Mesh(new THREE.CircleGeometry(1.25, 48), circ); c.rotation.x = -Math.PI / 2; c.position.set(x, 0.004, 0); group.add(c); }
  }
}

// ---------- stands and crowd ----------
function buildBowl(group, T, o, quality) {
  // stepped terraces following the oval, with a concourse between the tiers
  const tiers = o.tiers;
  const seatCols = o.seatColors.map((c) => new THREE.Color(c));
  const pos = [], col = [], idx = [];
  const segs = 220;
  const crowd = [];
  let base = 0;
  const R0 = T.R + T.lanes * T.lw + o.gap;
  for (const tier of tiers) {
    for (let row = 0; row < tier.rows; row++) {
      const d = tier.start + row * tier.depth;
      const h = tier.h0 + row * tier.rise;
      const dIn = R0 + d, dOut = R0 + d + tier.depth;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = ovalAt(T.L + o.extraL, dIn, u * lapLen(T.L + o.extraL, dIn));
        const nx = -a.tz, nz = a.tx; // outward
        const px = a.x, pz = a.z;
        const ix = px, iz = pz, ox = px + nx * tier.depth, oz = pz + nz * tier.depth;
        // riser (vertical) then tread (horizontal)
        pos.push(ix, h - tier.rise, iz, ix, h, iz, ox, h, oz);
        const sec = Math.floor(u * 24) % seatCols.length;
        const c = seatCols[(sec + (tier.colorShift || 0)) % seatCols.length];
        const shade = 0.75 + 0.25 * ((row % 2) ? 1 : 0.9);
        col.push(c.r * 0.5, c.g * 0.5, c.b * 0.5, c.r * shade, c.g * shade, c.b * shade, c.r * shade, c.g * shade, c.b * shade);
        if (i < segs) {
          const k = base + i * 3;
          idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 1, k + 2, k + 4, k + 2, k + 5, k + 4);
        }
        if (i < segs && quality.crowd && (row + i) % 1 === 0) {
          const per = Math.max(1, Math.round((lapLen(T.L + o.extraL, dIn) / segs) / 0.55));
          for (let j = 0; j < per; j++) crowd.push({ L: T.L + o.extraL, r: dIn + tier.depth * 0.55, u: (i + (j + 0.5) / per) / segs, y: h });
        }
      }
      base += (segs + 1) * 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  m.receiveShadow = true; m.castShadow = false;
  group.add(m);
  return crowd;
}

function buildCrowd(group, spots, quality, seed, flagColors) {
  const r = rand(seed);
  const n = Math.min(spots.length, quality.crowd);
  // pick a spread-out subset
  const step = spots.length / n;
  const body = new THREE.CylinderGeometry(0.15, 0.2, 0.72, 6, 1);
  body.translate(0, 0.4, 0);
  const head = new THREE.IcosahedronGeometry(0.12, 0); head.translate(0, 0.88, 0);
  const merged = mergeGeoms([body, head]);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  // a gentle crowd sway done in the vertex shader, plus a wave on demand
  const uni = { uTime: { value: 0 }, uExcite: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uni.uTime; sh.uniforms.uExcite = uni.uExcite;
    sh.vertexShader = 'uniform float uTime; uniform float uExcite;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float ph = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.53;
      float jump = uExcite * max(0.0, sin(uTime * 9.0 + ph * 3.1)) * 0.22;
      transformed.y += sin(uTime * 1.7 + ph) * 0.02 + jump * step(0.5, transformed.y);
      transformed.x += sin(uTime * 1.3 + ph) * 0.015 * transformed.y;`);
  };
  const mesh = new THREE.InstancedMesh(merged, mat, n);
  const dummy = new THREE.Object3D();
  const palette = ['#f2f2f2', '#1d1d1d', '#c0392b', '#2c3e50', '#e67e22', '#16a085', '#8e44ad', '#f1c40f', '#2980b9', '#7f8c8d', '#d35400', '#27ae60'].concat(flagColors);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = spots[Math.floor(i * step)];
    const a = ovalAt(s.L, s.r, s.u * lapLen(s.L, s.r));
    dummy.position.set(a.x + (r() - 0.5) * 0.15, s.y, a.z + (r() - 0.5) * 0.15);
    dummy.rotation.set(0, Math.atan2(-(a.tz), a.tx) + Math.PI / 2 + Math.PI, 0);
    const sc = 0.88 + r() * 0.25; dummy.scale.set(sc, sc, sc);
    // face the track: towards the oval centre line
    dummy.lookAt(a.x - (-a.tz) * 5, s.y, a.z - a.tx * 5);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    c.set(palette[Math.floor(r() * palette.length)]);
    if (r() < 0.25) c.multiplyScalar(0.6);
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
  return uni;
}

function mergeGeoms(list) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of list) {
    const gi = g;
    if (!gi.index) { const n = gi.attributes.position.count; gi.setIndex(Array.from({ length: n }, (_, i) => i)); }
    const p = gi.attributes.position, n = gi.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
    const ix = gi.index.array;
    for (let i = 0; i < ix.length; i++) idx.push(ix[i] + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function buildRoof(group, T, o, lights) {
  const R0 = T.R + T.lanes * T.lw + o.gap;
  const last = o.tiers[o.tiers.length - 1];
  const rIn = R0 + last.start - 6, rOut = R0 + last.start + last.rows * last.depth + 3;
  const yIn = last.h0 + last.rows * last.rise + 9, yOut = last.h0 + last.rows * last.rise + 4;
  const segs = 160;
  const pos = [], idx = [];
  const L = T.L + o.extraL;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const a = ovalAt(L, rIn, u * lapLen(L, rIn));
    const b = ovalAt(L, rOut, u * lapLen(L, rOut));
    pos.push(a.x, yIn, a.z, b.x, yOut, b.z);
    if (i < segs) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const roof = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: o.roofColor, roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
  roof.castShadow = true;
  group.add(roof);
  // light strip along the inner edge of the roof (picked up by bloom at night)
  const strip = new THREE.Mesh(ovalStrip(L, rIn - 0.6, rIn + 0.6, yIn - 0.3, segs), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0, side: THREE.DoubleSide }));
  group.add(strip);
  lights.strip = strip;
  // supporting masts
  const mastMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.7, roughness: 0.3 });
  for (let i = 0; i < 24; i++) {
    const a = ovalAt(L, rOut, (i / 24) * lapLen(L, rOut));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, yOut + 8, 8), mastMat);
    mast.position.set(a.x, (yOut + 8) / 2, a.z); mast.castShadow = true; group.add(mast);
  }
  // outer facade
  const fac = [], fidx = [];
  for (let i = 0; i <= segs; i++) {
    const a = ovalAt(L, rOut - 1, (i / segs) * lapLen(L, rOut - 1));
    fac.push(a.x, 0, a.z, a.x, yOut, a.z);
    if (i < segs) { const k = i * 2; fidx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fac, 3)); fg.setIndex(fidx); fg.computeVertexNormals();
  group.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: o.facade, roughness: 0.7, side: THREE.DoubleSide })));
  return { yIn, rIn };
}

// Scoreboard and finish clock drawn on canvases.
function makeBoard(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return { c, g: c.getContext('2d'), tex };
}

// ---------- the scene ----------
export class Venue3D {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.quality = opts.quality || detectQuality();
    const r = (this.renderer = opts.renderer || new THREE.WebGLRenderer({ canvas, antialias: this.quality.level !== 'high', powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dpr));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = this.quality.shadows > 0;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 3000);
    this.clock = new THREE.Timer();
    this.lights = {};
    if (!opts.renderer) {
      const pm = new THREE.PMREMGenerator(r);
      this.envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
    }
    this.scene.environmentIntensity = 0.45;
    this.composer = null;
    if (this.quality.post) {
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.quality.level === 'high' ? 4 : 2 });
      this.composer = new EffectComposer(r, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.6, 0.86);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.venueGroup = null;
    this.kind = null;
    this.onFrame = null;
    this.idleT = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    if (!opts.noLoop) { const loop = () => { requestAnimationFrame(loop); this.frame(); }; requestAnimationFrame(loop); }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(w, h);
  }

  // kind: 'outdoor' | 'indoor'. look: { city, seats:[colors], session:'day'|'evening'|'night', flag:[...] }
  build(kind, look) {
    const key = kind + ':' + (look.city || '') + ':' + look.session;
    if (this.key === key) return;
    this.key = key;
    if (this.venueGroup) { this.scene.remove(this.venueGroup); disposeTree(this.venueGroup); }
    if (this.sky) { this.scene.remove(this.sky); this.sky = null; }
    for (const k of ['sun', 'hemi', 'amb']) if (this.lights[k]) { this.scene.remove(this.lights[k]); if (this.lights[k].target) this.scene.remove(this.lights[k].target); }
    (this.lights.spots || []).forEach((s) => { this.scene.remove(s); this.scene.remove(s.target); });
    this.lights = { spots: [] };
    const g = (this.venueGroup = new THREE.Group());
    this.scene.add(g);
    this.kind = kind;
    const seed = hashStr(look.city || 'x');
    const flag = (look.flag || ['#ffffff']).slice(0, 3);
    if (kind === 'indoor') this.buildIndoor(g, look, seed, flag);
    else this.buildOutdoor(g, look, seed, flag);
  }

  buildOutdoor(g, look, seed, flag) {
    const T = OUT;
    this.scene.background = null;
    this.bank = null;
    const r = rand(seed);
    const seatSets = [['#c62828', '#ad1457', '#6a1b9a', '#283593'], ['#1565c0', '#0277bd', '#00838f', '#2e7d32'], ['#ef6c00', '#f9a825', '#c62828', '#4e342e'], ['#37474f', '#455a64', '#546e7a', '#263238'], flag.concat(['#eeeeee'])];
    const o = {
      gap: 4, extraL: 6 + r() * 10,
      tiers: [{ start: 0, rows: 24, depth: 0.85, rise: 0.42, h0: 1.2 }, { start: 24 * 0.85 + 5, rows: 22, depth: 0.85, rise: 0.55, h0: 1.2 + 24 * 0.42 + 4, colorShift: 1 }],
      seatColors: seatSets[Math.floor(r() * seatSets.length)], roofColor: new THREE.Color().setHSL(r(), 0.05, 0.85), facade: new THREE.Color().setHSL(r(), 0.1, 0.35),
    };
    // ground outside the stadium
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48), new THREE.MeshStandardMaterial({ map: concreteTexture('#6b6f72'), roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; g.add(ground);
    buildTrack(g, T, {});
    buildInfield(g, T, false);
    const spots = buildBowl(g, T, o, this.quality);
    this.crowdU = this.quality.crowd ? buildCrowd(g, spots, this.quality, seed, flag) : null;
    const roof = buildRoof(g, T, o, this.lights);
    // finish line gantry with a big clock
    const clock = (this.finishClock = makeBoard(512, 160));
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshStandardMaterial({ map: clock.tex, emissive: 0xffffff, emissiveMap: clock.tex, emissiveIntensity: 1.2 }));
    cm.position.set(T.L / 2 + 3.5, 1.6, T.R + T.lanes * T.lw + 2.6); cm.rotation.y = -Math.PI / 2 + 0.5;
    g.add(cm);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.2, 0.15), new THREE.MeshStandardMaterial({ color: 0x222222 }));
    post.position.set(T.L / 2 + 3.5, 0.6, T.R + T.lanes * T.lw + 2.6); g.add(post);
    // giant screen at the far bend
    const sb = (this.board = makeBoard(1024, 512));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), new THREE.MeshStandardMaterial({ map: sb.tex, emissive: 0xffffff, emissiveMap: sb.tex, emissiveIntensity: 1.0 }));
    screen.position.set(-T.L / 2 - T.R - 27, 24, 0); screen.rotation.y = Math.PI / 2;
    g.add(screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1, 14.5, 27.5), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.5 }));
    frame.position.set(-T.L / 2 - T.R - 27.6, 24, 0); g.add(frame);
    // Olympic-style flame bowl on the roof line at the north bend
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 1.2, 1.6, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xb08d57, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
    bowl.position.set(T.L / 2 + T.R + 30, roof.yIn + 6, 0); g.add(bowl);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(1.8, 5, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.position.set(bowl.position.x, roof.yIn + 9, 0); g.add(flame);
    this.flame = flame;
    // sky and light for the session
    const sky = (this.sky = new Sky());
    sky.scale.setScalar(2800);
    this.scene.add(sky);
    const sess = look.session || 'evening';
    const elev = sess === 'day' ? 38 : sess === 'evening' ? 5 : -6;
    const azim = 205;
    const phi = THREE.MathUtils.degToRad(90 - elev), theta = THREE.MathUtils.degToRad(azim);
    const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    const u = sky.material.uniforms;
    u.sunPosition.value.copy(sunDir);
    u.rayleigh.value = sess === 'night' ? 0.35 : sess === 'evening' ? 2.6 : 1.6;
    u.mieCoefficient.value = 0.005 * (sess === 'day' ? 4 : 8) / 2; u.mieDirectionalG.value = 0.85;
    this.renderer.toneMappingExposure = sess === 'day' ? 0.75 : sess === 'evening' ? 0.95 : 1.2;
    const sun = (this.lights.sun = new THREE.DirectionalLight(sess === 'day' ? 0xfff6e8 : 0xffb070, sess === 'night' ? 0.0 : sess === 'evening' ? 1.6 : 3.0));
    sun.position.copy(sunDir).multiplyScalar(220);
    sun.castShadow = this.quality.shadows > 0;
    sun.shadow.mapSize.set(this.quality.shadows, this.quality.shadows);
    const sc = sun.shadow.camera; sc.left = -120; sc.right = 120; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 600;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.scene.add(sun); this.scene.add(sun.target);
    const hemi = (this.lights.hemi = new THREE.HemisphereLight(sess === 'night' ? 0x223355 : 0xbcd4ff, 0x3a3020, sess === 'night' ? 0.25 : 0.7));
    this.scene.add(hemi);
    this.scene.fog = new THREE.Fog(sess === 'night' ? 0x0a1020 : 0xc9d6e6, 400, 2400);
    if (sess !== 'day') {
      // floodlights from the roof edge
      const n = this.quality.level === 'low' ? 4 : 8;
      for (let i = 0; i < n; i++) {
        const a = ovalAt(T.L + o.extraL, roof.rIn, ((i + 0.5) / n) * lapLen(T.L + o.extraL, roof.rIn));
        const sp = new THREE.SpotLight(0xfff1dc, sess === 'night' ? 5200 : 2600, 280, 0.62, 0.55, 2);
        sp.position.set(a.x, roof.yIn - 1, a.z);
        sp.target.position.set(a.x * 0.2, 0, a.z * 0.2);
        sp.castShadow = this.quality.shadows > 0 && i < 2;
        if (sp.castShadow) sp.shadow.mapSize.set(1024, 1024);
        this.scene.add(sp); this.scene.add(sp.target);
        this.lights.spots.push(sp);
      }
      this.lights.strip.material.emissiveIntensity = sess === 'night' ? 3.2 : 1.6;
    }
    this.scene.environmentIntensity = sess === 'night' ? 0.18 : 0.45;
    if (this.bloom) { this.bloom.strength = sess === 'night' ? 0.55 : sess === 'evening' ? 0.4 : 0.22; this.bloom.threshold = sess === 'day' ? 0.95 : 0.82; }
    this.T = T;
    this.drawBoard(look.city ? look.city.toUpperCase() : 'OLYMPIC WORLD', look.subtitle || '', []);
  }

  buildIndoor(g, look, seed, flag) {
    const T = IN;
    const r = rand(seed);
    this.scene.background = new THREE.Color(0x05070c);
    this.scene.fog = new THREE.Fog(0x05070c, 120, 320);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 200), new THREE.MeshStandardMaterial({ color: 0x141820, roughness: 0.6, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.02; floor.receiveShadow = true; g.add(floor);
    // 200m oval, gently banked in the bends
    const tex = trackTexture('#2f5aa8');
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    const strip = ovalStrip(T.L, T.R - 0.3, T.R + T.lanes * T.lw + 0.6, 0, 300);
    const p = strip.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      if (Math.abs(x) > T.L / 2) { const cx = Math.sign(x) * T.L / 2; const d = Math.hypot(x - cx, z) - T.R; p.setY(i, Math.max(0, d) * 0.18); }
    }
    strip.computeVertexNormals();
    const oval = new THREE.Mesh(strip, mat); oval.receiveShadow = true; g.add(oval);
    this.bank = (x, z) => { if (Math.abs(x) <= T.L / 2) return 0; const cx = Math.sign(x) * T.L / 2; return Math.max(0, Math.hypot(x - cx, z) - T.R) * 0.18; };
    const lm = lineMat();
    for (let k = 0; k <= T.lanes; k++) {
      const gg = ovalStrip(T.L, T.R + k * T.lw - 0.025, T.R + k * T.lw + 0.025, 0.008, 300);
      const pp = gg.attributes.position;
      for (let i = 0; i < pp.count; i++) pp.setY(i, this.bank(pp.getX(i), pp.getZ(i)) + 0.008);
      g.add(new THREE.Mesh(gg, lm));
    }
    // straight for the 60m and 60m hurdles in the infield
    const sl = T.straightLanes, sw = 1.22, z0 = -sl * sw / 2;
    const st = new THREE.Mesh(rect(-34, 34, z0 - 0.4, -z0 + 0.4, 0.004), mat); st.receiveShadow = true; g.add(st);
    for (let k = 0; k <= sl; k++) g.add(new THREE.Mesh(rect(-34, 34, z0 + k * sw - 0.025, z0 + k * sw + 0.025, 0.009), lm));
    g.add(new THREE.Mesh(rect(29.975, 30.025, z0, -z0, 0.01), lm));
    g.add(new THREE.Mesh(rect(-30.025, -29.975, z0, -z0, 0.01), lm));
    buildInfield(g, { L: T.L, R: T.R }, true);
    // steep stands
    const o = { gap: 3, extraL: 2, tiers: [{ start: 0, rows: 26, depth: 0.8, rise: 0.5, h0: 1.6 }], seatColors: [flag[0] || '#1565c0', '#263238', flag[1] || '#c62828', '#37474f'] };
    const spots = buildBowl(g, T, o, this.quality);
    this.crowdU = this.quality.crowd ? buildCrowd(g, spots, Object.assign({}, this.quality, { crowd: Math.round(this.quality.crowd * 0.6) }), seed, flag) : null;
    // roof with light rigs and an LED ribbon
    const ribbon = makeBoard(2048, 64);
    const rib = ribbon.g; rib.fillStyle = '#000'; rib.fillRect(0, 0, 2048, 64);
    for (let i = 0; i < 8; i++) { rib.fillStyle = flag[i % flag.length] || '#00bcd4'; rib.fillRect(i * 256, 0, 256, 64); rib.fillStyle = '#fff'; rib.font = 'bold 38px Arial'; rib.fillText((look.city || 'WORLD INDOOR').toUpperCase(), i * 256 + 16, 46); }
    ribbon.tex.needsUpdate = true;
    const rg = ovalStrip(T.L + 2, T.R + T.lanes * T.lw + 3, T.R + T.lanes * T.lw + 3.02, 1.3, 200);
    const rr = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true), new THREE.MeshBasicMaterial({ map: ribbon.tex, side: THREE.DoubleSide }));
    rr.scale.set(T.L / 2 + T.R + 6.5, 1.1, T.R + T.lanes * T.lw + 3.2); rr.position.y = 1.0; g.add(rr);
    rg.dispose();
    const roof = new THREE.Mesh(new THREE.BoxGeometry(150, 1, 100), new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.9 }));
    roof.position.y = 34; g.add(roof);
    const hemi = (this.lights.hemi = new THREE.HemisphereLight(0x8899bb, 0x111111, 0.35)); this.scene.add(hemi);
    for (let i = 0; i < 6; i++) {
      const x = -45 + i * 18;
      for (const z of [-14, 14]) {
        const sp = new THREE.SpotLight(0xf4f8ff, 950, 120, 0.7, 0.5, 2);
        sp.position.set(x, 30, z); sp.target.position.set(x * 0.6, 0, z * 0.3);
        sp.castShadow = this.quality.shadows > 0 && i % 3 === 0 && z < 0;
        if (sp.castShadow) sp.shadow.mapSize.set(1024, 1024);
        this.scene.add(sp); this.scene.add(sp.target); this.lights.spots.push(sp);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.3, 1.2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.4 }));
        lamp.position.set(x, 31, z); g.add(lamp);
      }
    }
    const sb = (this.board = makeBoard(1024, 512));
    for (const sx of [-1, 1]) {
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshStandardMaterial({ map: sb.tex, emissive: 0xffffff, emissiveMap: sb.tex, emissiveIntensity: 1.0 }));
      screen.position.set(sx * (T.L / 2 + T.R + 16), 18, 0); screen.rotation.y = -sx * Math.PI / 2; g.add(screen);
    }
    this.finishClock = makeBoard(512, 160);
    const cm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshStandardMaterial({ map: this.finishClock.tex, emissive: 0xffffff, emissiveMap: this.finishClock.tex, emissiveIntensity: 1.2 }));
    cm.position.set(32.5, 1.3, -z0 + 2.2); cm.rotation.y = -Math.PI / 2 + 0.6; g.add(cm);
    this.renderer.toneMappingExposure = 1.0;
    this.scene.environmentIntensity = 0.25;
    if (this.bloom) { this.bloom.strength = 0.5; this.bloom.threshold = 0.8; }
    this.T = T;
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

  setExcite(v) { if (this.crowdU) this.crowdU.uExcite.value = v; }

  frame() {
    this.clock.update();
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.getElapsed();
    if (this.crowdU) this.crowdU.uTime.value = t;
    if (this.flame) { this.flame.scale.set(1 + Math.sin(t * 9) * 0.06, 1 + Math.sin(t * 7.3) * 0.12, 1 + Math.cos(t * 8) * 0.06); this.flame.rotation.y += dt * 0.8; }
    if (this.onFrame) this.onFrame(dt, t);
    else this.idle(dt);
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }

  // Slow orbit for menus.
  idle(dt) {
    this.idleT += dt * 0.035;
    const T = this.T || OUT;
    const R = this.kind === 'indoor' ? 62 : 150;
    const a = this.idleT;
    this.camera.position.set(Math.cos(a) * R, this.kind === 'indoor' ? 22 : 46, Math.sin(a) * R * 0.75);
    this.camera.lookAt(0, 2, 0);
  }
}

function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

function disposeTree(o) {
  o.traverse((x) => {
    if (x.geometry) x.geometry.dispose();
    if (x.material) { const ms = Array.isArray(x.material) ? x.material : [x.material]; for (const m of ms) { for (const k of ['map', 'emissiveMap']) if (m[k]) m[k].dispose(); m.dispose(); } }
  });
}

export function detectQuality(pref) {
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 600;
  const cores = navigator.hardwareConcurrency || 4;
  const lvl = pref || (mobile ? 'medium' : cores >= 8 ? 'high' : 'medium');
  if (lvl === 'high') return { level: 'high', dpr: 2, shadows: 4096, crowd: 26000, post: true };
  if (lvl === 'medium') return { level: 'medium', dpr: 1.5, shadows: 2048, crowd: 9000, post: true };
  return { level: 'low', dpr: 1, shadows: 0, crowd: 2500, post: false };
}
