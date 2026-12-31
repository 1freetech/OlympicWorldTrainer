/* Olympic World: Sprint Program - 3D runners, race playback and the broadcast camera. */
import * as THREE from 'three';
import { OUT, IN, ovalAt, lapLen } from './scene3d.js';

const OSS = window.OSS;
const SKIN = ['#3b2219', '#4a2c20', '#5c3826', '#6e4430', '#8a5a3c', '#a06b48', '#b98260', '#cf9a76', '#e0b393', '#f0c9a8'];
const HAIR = ['#0d0907', '#1d140f', '#2b1d14', '#4a3222', '#6b4a2b', '#a77a45', '#d8b36a'];

function hashId(n) { let x = (n * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; return x / 4294967296; }

// ---------- athlete model ----------
const GEO = {};
function geo() {
  if (GEO.ready) return GEO;
  GEO.torso = new THREE.CapsuleGeometry(0.145, 0.36, 6, 14); GEO.torso.scale(1.32, 1, 0.78);
  GEO.chest = new THREE.SphereGeometry(0.17, 14, 10); GEO.chest.scale(1.25, 0.8, 0.72);
  GEO.pelvis = new THREE.CapsuleGeometry(0.135, 0.1, 4, 12); GEO.pelvis.scale(1.3, 1, 0.9);
  GEO.head = new THREE.SphereGeometry(0.094, 20, 16); GEO.head.scale(0.88, 1.12, 1.0);
  GEO.jaw = new THREE.SphereGeometry(0.07, 12, 8); GEO.jaw.scale(0.95, 0.8, 1.05);
  GEO.hair = new THREE.SphereGeometry(0.099, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  GEO.neck = new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10);
  GEO.thigh = new THREE.CapsuleGeometry(0.07, 0.4, 6, 12); GEO.thigh.translate(0, -0.25, 0);
  GEO.quad = new THREE.SphereGeometry(0.075, 10, 8); GEO.quad.scale(1, 2.2, 1.05); GEO.quad.translate(0, -0.2, 0.015);
  GEO.shin = new THREE.CapsuleGeometry(0.045, 0.4, 6, 10); GEO.shin.translate(0, -0.24, 0);
  GEO.calf = new THREE.SphereGeometry(0.055, 10, 8); GEO.calf.scale(1, 2.0, 1.1); GEO.calf.translate(0, -0.14, -0.018);
  GEO.foot = new THREE.CapsuleGeometry(0.04, 0.17, 4, 8); GEO.foot.rotateX(Math.PI / 2); GEO.foot.scale(1.1, 0.85, 1); GEO.foot.translate(0, -0.03, 0.06);
  GEO.upper = new THREE.CapsuleGeometry(0.045, 0.24, 4, 10); GEO.upper.translate(0, -0.16, 0);
  GEO.delt = new THREE.SphereGeometry(0.065, 10, 8);
  GEO.fore = new THREE.CapsuleGeometry(0.036, 0.23, 4, 10); GEO.fore.translate(0, -0.14, 0);
  GEO.hand = new THREE.SphereGeometry(0.045, 8, 6);
  GEO.baton = new THREE.CylinderGeometry(0.018, 0.018, 0.3, 10); GEO.baton.rotateX(Math.PI / 2);
  GEO.shorts = new THREE.CapsuleGeometry(0.086, 0.14, 4, 10); GEO.shorts.translate(0, -0.1, 0);
  GEO.bib = new THREE.PlaneGeometry(0.2, 0.15);
  GEO.ready = true;
  return GEO;
}

export class Runner {
  constructor(info) {
    const G = geo();
    const kit = OSS.KIT[info.country] || ['#ffffff', '#222222', '#888888'];
    const h = hashId(info.id || info.seed || 1);
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[Math.floor(h * SKIN.length)], roughness: 0.55, metalness: 0.0 });
    const top = new THREE.MeshStandardMaterial({ color: kit[0], roughness: 0.55, metalness: 0.05 });
    const bottom = new THREE.MeshStandardMaterial({ color: kit[1], roughness: 0.6 });
    const trim = new THREE.MeshStandardMaterial({ color: kit[2], roughness: 0.5 });
    const shoe = new THREE.MeshStandardMaterial({ color: ['#ff3d71', '#00e5ff', '#c6ff00', '#ffffff', '#ff9100', '#111111'][Math.floor(hashId((info.id || 1) + 7) * 6)], roughness: 0.4, emissive: 0x000000 });
    const hairM = new THREE.MeshStandardMaterial({ color: HAIR[Math.floor(hashId((info.id || 1) + 3) * HAIR.length)], roughness: 0.8 });
    const root = (this.root = new THREE.Group());
    const body = (this.body = new THREE.Group()); root.add(body);
    const hCm = info.heightCm || (info.sex === 'W' ? 170 : 182) * (0.97 + hashId((info.id || 1) + 11) * 0.06);
    const bmi = info.massKg ? info.massKg / ((hCm / 100) * (hCm / 100)) : (info.sex === 'W' ? 21 : 23.4);
    const hs = hCm / 188, ws = Math.sqrt(bmi / (info.sex === 'W' ? 21 : 23.4)) * (info.sex === 'W' ? 0.9 : 1);
    body.scale.set(hs * ws, hs, hs * ws);
    const pelvis = (this.pelvis = new THREE.Group()); pelvis.position.y = 1.0; body.add(pelvis);
    const pm = new THREE.Mesh(G.pelvis, bottom); pelvis.add(pm);
    const spine = (this.spine = new THREE.Group()); spine.position.y = 0.06; pelvis.add(spine);
    const torso = new THREE.Mesh(G.torso, top); torso.position.y = 0.25; spine.add(torso);
    const chest = new THREE.Mesh(G.chest, top); chest.position.set(0, 0.4, 0.01); spine.add(chest);
    if (info.sex === 'W') { torso.scale.set(0.9, 0.95, 0.95); chest.scale.set(0.85, 0.95, 1.05); }
    const bibTex = bibTexture(info.bib || info.name || '');
    const bib = new THREE.Mesh(G.bib, new THREE.MeshStandardMaterial({ map: bibTex, roughness: 0.8 })); bib.position.set(0, 0.28, 0.128); spine.add(bib);
    const neck = new THREE.Mesh(G.neck, skin); neck.position.y = 0.55; spine.add(neck);
    const head = (this.head = new THREE.Group()); head.position.y = 0.68; spine.add(head);
    head.add(new THREE.Mesh(G.head, skin));
    const jaw = new THREE.Mesh(G.jaw, skin); jaw.position.set(0, -0.045, 0.02); head.add(jaw);
    const hair = new THREE.Mesh(G.hair, hairM); hair.position.y = 0.012; hair.rotation.x = -0.25; head.add(hair);
    if (info.sex === 'W' && hashId((info.id || 1) + 5) > 0.4) { const bun = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), hairM); bun.position.set(0, 0.06, -0.1); head.add(bun); }
    const mk = (side) => {
      const hip = new THREE.Group(); hip.position.set(side * 0.09, -0.02, 0); pelvis.add(hip);
      const sh = new THREE.Mesh(G.shorts, bottom); hip.add(sh);
      hip.add(new THREE.Mesh(G.thigh, skin)); hip.add(new THREE.Mesh(G.quad, skin));
      const knee = new THREE.Group(); knee.position.y = -0.5; hip.add(knee);
      knee.add(new THREE.Mesh(G.shin, skin)); knee.add(new THREE.Mesh(G.calf, skin));
      const ankle = new THREE.Group(); ankle.position.y = -0.48; knee.add(ankle);
      ankle.add(new THREE.Mesh(G.foot, shoe));
      const shoulder = new THREE.Group(); shoulder.position.set(side * 0.215, 0.46, 0); spine.add(shoulder);
      shoulder.add(new THREE.Mesh(G.delt, skin));
      shoulder.add(new THREE.Mesh(G.upper, skin));
      const elbow = new THREE.Group(); elbow.position.y = -0.31; shoulder.add(elbow);
      elbow.add(new THREE.Mesh(G.fore, skin));
      const hand = new THREE.Mesh(G.hand, skin); hand.position.y = -0.29; elbow.add(hand);
      return { hip, knee, ankle, shoulder, elbow, hand };
    };
    this.L = mk(1); this.R = mk(-1);
    const trimBand = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 20), trim); trimBand.rotation.x = Math.PI / 2; trimBand.position.y = 0.06; spine.add(trimBand);
    root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    this.phase = hashId(info.id || 1);
    this.info = info;
  }
  addBaton() {
    if (this.baton) return;
    this.baton = new THREE.Mesh(geo().baton, new THREE.MeshStandardMaterial({ color: 0xffd400, metalness: 0.6, roughness: 0.3, emissive: 0x332200 }));
    this.baton.castShadow = true;
    this.R.hand.add(this.baton);
  }
  removeBaton() { if (this.baton) { this.R.hand.remove(this.baton); this.baton = null; } }

  // pose: 'idle' | 'marks' | 'set' | 'run' | 'celebrate' | 'slump'
  pose(p, o) {
    const L = this.L, R = this.R;
    const set = (j, x, y, z) => { j.rotation.set(x || 0, y || 0, z || 0); };
    this.body.position.y = 0; this.body.rotation.set(0, 0, 0);
    if (p === 'marks' || p === 'set') {
      const s = p === 'set';
      this.pelvis.position.y = s ? 0.66 : 0.45; this.pelvis.position.z = s ? -0.2 : -0.32;
      set(this.pelvis, s ? 1.05 : 0.85);
      set(this.spine, s ? 0.25 : 0.3);
      set(this.head, -0.5);
      set(L.hip, -(s ? 1.85 : 2.1)); set(L.knee, s ? 1.65 : 2.2); set(L.ankle, -0.4);
      set(R.hip, -(s ? 1.2 : 1.6)); set(R.knee, s ? 0.75 : 1.5); set(R.ankle, -0.6);
      set(L.shoulder, -1.25 + (s ? 0 : 0.2), 0, 0.12); set(L.elbow, 0); set(R.shoulder, -1.25 + (s ? 0 : 0.2), 0, -0.12); set(R.elbow, 0);
      return;
    }
    this.pelvis.position.set(0, 1.0, 0);
    if (p === 'idle') {
      const t = o.t || 0;
      this.pelvis.position.y = 1.0 + Math.sin(t * 2 + this.phase * 6) * 0.01;
      set(this.pelvis, 0); set(this.spine, 0.02); set(this.head, 0);
      set(L.hip, -0.05); set(L.knee, 0.08); set(R.hip, 0.05); set(R.knee, 0.05); set(L.ankle, 0); set(R.ankle, 0);
      set(L.shoulder, 0.05, 0, 0.12); set(R.shoulder, 0.05, 0, -0.12); set(L.elbow, -0.3); set(R.elbow, -0.3);
      if (o.jog) { const ph = (t * 1.5 + this.phase) * Math.PI * 2; set(L.hip, -0.4 * Math.sin(ph)); set(R.hip, 0.4 * Math.sin(ph)); set(L.knee, 0.5 + 0.4 * Math.sin(ph)); set(R.knee, 0.5 - 0.4 * Math.sin(ph)); }
      return;
    }
    if (p === 'celebrate') {
      const t = o.t || 0;
      set(this.pelvis, 0); set(this.spine, -0.15); set(this.head, -0.35);
      set(L.hip, -0.1); set(R.hip, 0.1); set(L.knee, 0.1); set(R.knee, 0.1);
      const w = Math.sin(t * 6) * 0.25;
      set(L.shoulder, Math.PI - 0.3 + w, 0, 0.35); set(R.shoulder, Math.PI - 0.3 - w, 0, -0.35); set(L.elbow, -0.2); set(R.elbow, -0.2);
      this.pelvis.position.y = 1.0 + Math.abs(Math.sin(t * 5)) * 0.05;
      return;
    }
    if (p === 'slump') {
      set(this.pelvis, 0.35); set(this.spine, 0.45); set(this.head, 0.3);
      set(L.hip, -0.5); set(R.hip, -0.4); set(L.knee, 0.6); set(R.knee, 0.5);
      set(L.shoulder, -0.6, 0, 0.1); set(R.shoulder, -0.6, 0, -0.1); set(L.elbow, 0); set(R.elbow, 0);
      this.pelvis.position.y = 0.88;
      return;
    }
    // running: o = { v, vmax, lean (0..1), dp, hurdle (null | {u, side}) }
    const v = o.v, ph = this.phase * Math.PI * 2;
    const k = Math.min(1, v / Math.max(1, o.vmax));
    const amp = 0.55 + 0.45 * k;
    const lean = o.lean;
    const leg = (j, p) => {
      const s = Math.sin(p);
      const thigh = -(0.45 + 0.75 * s) * amp - lean * 0.35;
      const kneeF = (0.25 + 1.55 * Math.max(0, Math.sin(p - 0.9))) * (0.6 + 0.4 * k) + 0.15;
      set(j.hip, thigh); set(j.knee, kneeF); set(j.ankle, -0.25 + 0.5 * Math.max(0, -s));
    };
    leg(L, ph); leg(R, ph + Math.PI);
    const arm = (j, p, side) => { set(j.shoulder, (0.15 + 0.95 * Math.sin(p)) * amp, 0, side * 0.12); set(j.elbow, -1.45 - 0.25 * Math.sin(p)); };
    arm(L, ph + Math.PI, 1); arm(R, ph, -1);
    set(this.pelvis, 0.08 + lean * 0.65, 0, Math.sin(ph) * 0.04);
    set(this.spine, 0.06 + lean * 0.15, Math.sin(ph) * 0.06, 0);
    set(this.head, -0.1 - lean * 0.55);
    this.pelvis.position.y = 0.99 - lean * 0.14 + Math.abs(Math.cos(ph)) * 0.05 * k;
    if (o.hurdle) {
      // clearance: lead leg straight ahead, trail leg out to the side, body dips over the barrier
      const u = o.hurdle.u;
      const lift = Math.sin(Math.PI * u);
      this.body.position.y = lift * o.hurdle.h * 0.55;
      set(L.hip, -1.55 * lift - 0.2, 0, 0); set(L.knee, 0.25 * (1 - lift));
      set(R.hip, -0.35 * lift, 0, -0.95 * lift); set(R.knee, 1.7 * lift + 0.2);
      set(this.pelvis, 0.15 + 0.55 * lift);
      set(this.spine, 0.2 + 0.35 * lift);
      set(L.shoulder, -0.2 * lift, 0, 0.2); set(R.shoulder, 1.2 * lift, 0, -0.25);
    }
  }
}

function bibTexture(text) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 96;
  const g = c.getContext('2d'); g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 128, 96);
  g.fillStyle = '#111'; g.font = 'bold 30px Arial'; g.textAlign = 'center';
  const parts = String(text).split(' ');
  g.fillText((parts[parts.length - 1] || '').toUpperCase().slice(0, 8), 64, 58);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- kinematics: distance covered at time t, matched exactly to the result time ----------
function profileFor(dist, hurdles) {
  if (dist <= 60) return { tau: 1.05, tp: 99, k: 0 };
  if (dist <= 110) return { tau: 1.12, tp: 6.2, k: 0.12 };
  if (dist <= 200) return { tau: 1.2, tp: 7.5, k: 0.08 };
  return { tau: 1.35, tp: 9.5, k: hurdles ? 0.07 : 0.058 };
}
function dAt(p, v, t) { if (t <= 0) return 0; let d = v * (t - p.tau * (1 - Math.exp(-t / p.tau))); if (t > p.tp) d -= 0.5 * p.k * (t - p.tp) * (t - p.tp); return d; }
function vAt(p, v, t) { if (t <= 0) return 0; let s = v * (1 - Math.exp(-t / p.tau)); if (t > p.tp) s -= p.k * (t - p.tp); return Math.max(0, s); }
function solveV(p, D, T) { let a = 3, b = 20; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (dAt(p, m, T) < D) a = m; else b = m; } return (a + b) / 2; }
// flying start for relay legs 2 to 4
function flyProfile(dist) { return dist <= 110 ? { tau: 0.55, tp: 5, k: 0.1 } : { tau: 0.8, tp: 9, k: 0.07 }; }

const HURDLES = {
  M110H: { first: 13.72, gap: 9.14, n: 10, h: 1.067 }, W100H: { first: 13, gap: 8.5, n: 10, h: 0.838 },
  M400H: { first: 45, gap: 35, n: 10, h: 0.914 }, W400H: { first: 45, gap: 35, n: 10, h: 0.762 },
  M60H: { first: 13.72, gap: 9.14, n: 5, h: 1.067 }, W60H: { first: 13, gap: 8.5, n: 5, h: 0.838 },
};

function hurdleMesh(h) {
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.18), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.3), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  bar.position.y = h - 0.035; stripe.position.y = h - 0.035; g.add(bar, stripe);
  for (const z of [-0.55, 0.55]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, h, 0.03), new THREE.MeshStandardMaterial({ color: 0xbbbbbb, metalness: 0.7, roughness: 0.3 }));
    post.position.set(0, h / 2, z); g.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.03, 0.04), post.material); foot.position.set(-0.3, 0.015, z); g.add(foot);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------- the race player ----------
export class RacePlayer {
  constructor(venue, hud) {
    this.venue = venue;
    this.hud = hud;
    this.group = null;
    this.speed = 1;
    this.camPos = new THREE.Vector3(); this.camLook = new THREE.Vector3();
  }

  clear() {
    if (this.group) { this.venue.scene.remove(this.group); this.group.traverse((o) => { if (o.material && o.material.map && o.material.map.isCanvasTexture) o.material.map.dispose(); }); }
    this.group = null;
    this.venue.onFrame = null;
    this.venue.setExcite(0);
  }

  // race: { ev, relay?, wind, results, lanes }, meta: { title, round, look, kind }
  play(race, meta) {
    this.clear();
    const relay = !!race.relay;
    const E = relay ? OSS.RELAYS[race.ev] : OSS.EVENTS[race.ev];
    const indoor = relay ? !!meta.indoor : !!E.indoor;
    this.venue.build(indoor ? 'indoor' : 'outdoor', meta.look);
    const T = indoor ? IN : OUT;
    const g = (this.group = new THREE.Group());
    this.venue.scene.add(g);
    const dist = relay ? (race.ev.startsWith('R4x100') ? 400 : 1600) : E.dist;
    const legLen = relay ? dist / 4 : dist;
    const straight = !relay && dist <= 110;
    const ovalLanes = indoor ? IN.lanes : OUT.lanes;
    // lanes
    const res = race.results.slice();
    const lanesById = race.lanes || {};
    const order = [4, 5, 3, 6, 7, 2, 8, 1, 9];
    const keyOf = (r) => relay ? r.country : r.id;
    res.slice().sort((a, b) => (relay ? a.country.localeCompare(b.country) : a.id - b.id)).forEach((r, i) => { if (!lanesById[keyOf(r)]) lanesById[keyOf(r)] = order[i % 9]; });
    const maxLane = straight ? (indoor ? IN.straightLanes : OUT.lanes) : ovalLanes;
    const lanesUsed = {};
    const laneOf = (r) => { let l = Math.min(maxLane, lanesById[keyOf(r)]); while (lanesUsed[l] && l < maxLane + 3) l++; lanesUsed[l] = 1; return l; };
    const tMax = Math.max(...res.filter((r) => !r.status).map((r) => r.t), 1);
    const entrants = res.map((r) => {
      const lane = laneOf(r);
      const o = { r, lane, runners: [], legs: [] };
      if (relay) {
        const R = OSS.RELAYS[race.ev];
        const total = r.splits.reduce((s, x) => s + x, 0);
        const scale = r.status ? 1 : r.t / total;
        let t0 = 0.15;
        r.runners.forEach((ru, k) => {
          const sex = R.legs[k] === 'M' ? 'M' : 'W';
          const sp = r.splits[k] * scale;
          const p = k === 0 ? profileFor(legLen) : flyProfile(legLen);
          const tl = k === 0 ? sp - 0.15 : sp;
          const v = solveV(p, legLen, tl);
          o.legs.push({ t0, t1: t0 + tl, p, v, k });
          t0 += tl;
          const rn = new Runner({ id: ru.id || hashCountry(r.country) + k, country: r.country, sex, name: ru.name, bib: ru.name, heightCm: ru.h, massKg: ru.m });
          o.runners.push(rn); g.add(rn.root);
        });
        o.runners[0].addBaton();
        o.finish = r.status === 'DNF' ? null : t0;
      } else {
        const rn = new Runner({ id: r.id, country: r.country, sex: E.sex, name: r.name, bib: r.name, heightCm: r.h, massKg: r.m });
        o.runners.push(rn); g.add(rn.root);
        const rt = r.rt || 0.15;
        const p = profileFor(dist, E.hurdles);
        const runT = r.status ? (tMax + 0.5) - rt : r.t - rt;
        o.p = p; o.v = solveV(p, dist, runT); o.rt = rt;
        o.dnfAt = r.status === 'DNF' ? dist * (0.35 + hashId(r.id) * 0.45) : null;
        o.fs = r.status === 'DQ' && r.rt && r.rt <= 0.1;
        o.finish = r.status ? null : r.t;
      }
      return o;
    });
    // hurdles on the track
    const H = !relay && HURDLES[race.ev];
    if (H) {
      for (const e of entrants) {
        for (let i = 0; i < H.n; i++) {
          const d = H.first + i * H.gap;
          const pos = this.posAt(T, indoor, e.lane, dist, d, straight, false);
          const m = hurdleMesh(H.h);
          m.position.set(pos.x, pos.y, pos.z); m.rotation.y = Math.atan2(pos.tx, pos.tz) + Math.PI / 2;
          g.add(m);
        }
      }
    }
    // starting blocks
    if (!relay || true) {
      const bm = new THREE.MeshStandardMaterial({ color: 0x444b55, metalness: 0.6, roughness: 0.4 });
      for (const e of entrants) {
        const pos = this.posAt(T, indoor, e.lane, dist, -0.55, straight, false);
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.32), bm);
        b.position.set(pos.x, pos.y + 0.04, pos.z); b.rotation.y = Math.atan2(pos.tx, pos.tz);
        b.castShadow = true; g.add(b);
      }
    }
    this.state = { race, meta, E, relay, indoor, T, dist, legLen, straight, entrants, tMax, H, t: -4.6, phase: 'intro', finished: [], slowmo: 0, done: false, replayed: false };
    this.venue.drawBoard(meta.title.toUpperCase(), meta.round + (race.wind !== null && race.wind !== undefined ? '   WIND ' + (race.wind > 0 ? '+' : '') + race.wind.toFixed(1) : ''), []);
    this.venue.drawClock('0.00');
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.venue.onFrame = (dt) => this.tick(dt);
    });
  }

  // Position on the track for a lane at distance d from the start.
  posAt(T, indoor, lane, dist, d, straight, cutIn, legStart) {
    if (straight) {
      if (indoor) { const z0 = -IN.straightLanes * 1.22 / 2; return { x: 30 - dist + d, y: 0, z: z0 + (lane - 0.5) * 1.22, tx: 1, tz: 0 }; }
      return { x: OUT.L / 2 - dist + d, y: 0, z: OUT.R + (lane - 0.5) * OUT.lw, tx: 1, tz: 0 };
    }
    const lw = T.lw;
    let r = T.R + (lane - 0.5) * lw;
    const lap = lapLen(T.L, r);
    const sStart = ((Math.ceil(dist / lap - 1e-9)) * lap - dist);
    let s = sStart + d;
    if (cutIn) {
      // after the break line runners move towards the inside lanes
      const breakAt = cutIn;
      const u = Math.min(1, Math.max(0, (d - breakAt) / 40));
      const target = T.R + 0.45 + ((lane - 1) % 3) * 0.55;
      r = r + (target - r) * u * u * (3 - 2 * u);
      s = sStart + d;
    }
    const a = ovalAt(T.L, r, s);
    const y = indoor && this.venue.bank ? this.venue.bank(a.x, a.z) : 0;
    return { x: a.x, y, z: a.z, tx: a.tx, tz: a.tz };
  }

  skip() { if (this.state) { this.state.t = this.state.tMax + 3; this.state.replayed = true; this.state.skip = true; } }
  setSpeed(s) { this.speed = s; }

  tick(dt) {
    const S = this.state; if (!S || S.done) return;
    const slow = S.slowmo > 0 ? 0.28 : 1;
    S.dt = dt * this.speed * slow;
    S.t += S.dt;
    if (S.slowmo > 0) S.slowmo -= dt;
    const t = S.t;
    const cam = this.venue.camera;
    // intro: walk to blocks, on your marks, set
    let pose = 'run';
    if (t < -2.6) pose = 'idle'; else if (t < -1.1) pose = 'marks'; else if (t < 0) pose = 'set';
    let leader = null, leadD = -1;
    const live = [];
    for (const e of S.entrants) {
      if (S.relay) this.updateRelay(e, t, pose, S); else this.updateIndiv(e, t, pose, S);
      if (e.d > leadD) { leadD = e.d; leader = e; }
      live.push(e);
    }
    // finishers in order for the HUD
    for (const e of S.entrants) if (e.finish !== null && e.finish <= t && !S.finished.includes(e)) {
      S.finished.push(e);
      if (S.finished.length === 1) { S.slowmo = S.skip ? 0 : 1.6; this.venue.setExcite(1); }
    }
    // clock
    const clockT = Math.max(0, Math.min(t, S.finished.length ? S.finished[0].finish : t));
    this.venue.drawClock(OSS.fmt(S.finished.length ? S.finished[0].r.t : clockT), S.finished.length ? '#ffd34d' : '#ff3b2f');
    this.director(cam, S, leader, t, dt);
    if (this.hud) this.hud({ t: clockT, phase: t < 0 ? (t < -2.6 ? 'intro' : t < -1.1 ? 'marks' : 'set') : S.finished.length >= S.entrants.filter((e) => e.finish !== null).length ? 'done' : 'race', finished: S.finished.map((e) => e.r), entrants: S.entrants, state: S });
    const allIn = S.entrants.every((e) => e.finish === null || e.finish <= t);
    if (allIn && t > S.tMax + 2.5) {
      // board with the result
      const rows = S.race.results.slice(0, 8).map((r) => ({ a: r.place || r.status || '', b: S.relay ? OSS.COUNTRY[r.country].name : r.name, c: r.country, d: r.status ? '' : OSS.fmt(r.t) + (r.rec ? ' ' + r.rec.join(' ') : ''), hi: r.player }));
      this.venue.drawBoard(S.meta.title.toUpperCase(), S.meta.round + ' RESULT', rows);
      S.done = true;
      this.venue.setExcite(0.35);
      const res = this.resolve; this.resolve = null;
      // keep an orbit of the finish area until the next race
      this.venue.onFrame = (d2, tt) => {
        const c = this.venue.camera;
        const fx = S.straight ? (S.indoor ? 30 : OUT.L / 2) : (S.indoor ? IN.L / 2 : OUT.L / 2);
        const fz = S.straight && S.indoor ? 0 : (S.indoor ? IN.R + 3 : OUT.R + 5);
        const a = tt * 0.15;
        c.position.lerp(new THREE.Vector3(fx + 14 + Math.cos(a) * 6, 4.5, fz + 10 + Math.sin(a) * 4), 0.03);
        c.lookAt(fx - 4, 1.0, fz);
        for (const e of S.entrants) { const top3 = e.r.place && e.r.place <= 3; e.runners.forEach((rn, i) => { if (!S.relay || i === e.runners.length - 1) rn.pose(e.r.place === 1 ? 'celebrate' : top3 ? 'idle' : 'slump', { t: tt, jog: !top3 && e.r.place }); }); }
      };
      if (res) res();
    }
  }

  updateIndiv(e, t, pose, S) {
    const rn = e.runners[0];
    let d = 0, v = 0;
    const run = t - e.rt;
    if (e.fs) { d = 0; v = 0; }
    else if (pose === 'run' && run > 0) {
      d = dAt(e.p, e.v, run); v = vAt(e.p, e.v, run);
      if (e.dnfAt !== null && d > e.dnfAt) { d = e.dnfAt + Math.min(3, (d - e.dnfAt) * 0.15); v = 0.5; }
      if (d > S.dist) { const over = run - (e.finish ? e.finish - e.rt : run); d = S.dist + Math.min(18, Math.max(0, over) * 4.5 * Math.exp(-Math.max(0, over) * 0.3)); v = Math.max(0, 7 - over * 2); }
    }
    e.d = d;
    const pos = this.posAt(S.T, S.indoor, e.lane, S.dist, d, S.straight, S.indoor && S.dist >= 400 ? 160 : null);
    rn.root.position.set(pos.x, pos.y, pos.z);
    rn.root.rotation.y = Math.atan2(pos.tx, pos.tz);
    if (pose !== 'run' || run <= 0) { rn.pose(pose === 'run' ? 'set' : pose, { t }); return; }
    if (e.dnfAt !== null && d >= e.dnfAt) { rn.pose('slump', {}); return; }
    rn.phase += (v * S.dt) / 4.6;
    const lean = Math.max(0, 1 - run / 2.2);
    let hurdle = null;
    if (S.H && d < S.dist) {
      for (let i = 0; i < S.H.n; i++) {
        const hd = S.H.first + i * S.H.gap;
        const rel = d - (hd - 2.0);
        if (rel > 0 && rel < 3.3) { hurdle = { u: rel / 3.3, h: S.H.h }; break; }
      }
    }
    if (d >= S.dist && v < 6) rn.pose('idle', { t, jog: true });
    else rn.pose('run', { v, vmax: e.v, lean, hurdle });
  }

  updateRelay(e, t, pose, S) {
    const leg = e.legs.find((l) => t >= l.t0 && t < l.t1) || (t >= e.legs[e.legs.length - 1].t1 ? e.legs[e.legs.length - 1] : null);
    const dnf = e.r.status === 'DNF' || e.r.status === 'DQ';
    e.d = 0;
    e.runners.forEach((rn, k) => {
      const L = e.legs[k];
      const legStartD = k * S.legLen;
      const cut = S.legLen >= 400 ? (k === 0 ? null : 100 - legStartD + legStartD) : null;
      let d;
      let moving = false, v = 0;
      if (t < L.t0) { d = legStartD - (k === 0 ? 0 : 1.5); }
      else if (t < L.t1 || k === e.legs.length - 1) {
        const lt = t - L.t0;
        d = legStartD + Math.min(S.legLen + 15, dAt(L.p, L.v, lt));
        v = vAt(L.p, L.v, lt); moving = true;
        if (dnf && k === 2 && lt > L.t1 - L.t0 - 1.2) { d = legStartD + S.legLen - 1.5; moving = false; }
      } else { const lt = t - L.t1; d = legStartD + S.legLen + Math.min(12, lt * 5 * Math.exp(-lt * 0.25)); v = Math.max(0, 5 - lt); moving = v > 1; }
      if (moving) e.d = Math.max(e.d, d);
      const pos = this.posAt(S.T, S.indoor, e.lane, S.dist, d, false, S.legLen >= 400 ? (k === 0 ? 1e9 : legStartD + 100) : null);
      rn.root.position.set(pos.x, pos.y, pos.z);
      rn.root.rotation.y = Math.atan2(pos.tx, pos.tz);
      if (k === 0 && pose !== 'run') { rn.pose(pose === 'run' ? 'set' : pose, { t }); return; }
      if (t < L.t0) { rn.pose('idle', { t, jog: t > L.t0 - 1.2 }); return; }
      if (moving && v > 1.5) {
        rn.phase += (v * S.dt) / 4.6;
        rn.pose('run', { v, vmax: L.v, lean: k === 0 ? Math.max(0, 1 - (t - L.t0) / 2.2) : 0.1 });
        if (k < e.runners.length - 1 && t >= L.t1 - 0.05) { rn.removeBaton(); e.runners[k + 1].addBaton(); }
      } else rn.pose(dnf && k === 2 ? 'slump' : 'idle', { t, jog: v > 0.5 });
    });
  }

  // Broadcast-style camera work.
  director(cam, S, leader, t, dt) {
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    const T = S.T;
    const outer = S.indoor ? (S.straight ? IN.straightLanes * 1.22 / 2 : IN.R + IN.lanes * IN.lw) : OUT.R + OUT.lanes * OUT.lw;
    const lead = leader ? leader.runners[0].root.position : new THREE.Vector3();
    let lp = lead;
    if (S.relay && leader) { const act = leader.runners.find((rn, k) => t >= leader.legs[k].t0 && t < leader.legs[k].t1) || leader.runners[leader.runners.length - 1]; lp = act.root.position; }
    const startPos = this.posAt(T, S.indoor, 5, S.dist, 0, S.straight, null);
    let snap = false;
    if (t < -2.6) {
      // lane introductions: slow dolly across the line
      const u = (t + 4.6) / 2.0;
      if (S.straight) { want.set(startPos.x + 9, 1.5, (S.indoor ? -4 : OUT.R) + u * 11); look.set(startPos.x, 1.0, S.indoor ? 0 : OUT.R + 5.5); }
      else { want.set(startPos.x + startPos.tx * 10 - startPos.tz * 8, 3 + u, startPos.z + startPos.tz * 10 + startPos.tx * 8); look.set(startPos.x, 0.8, startPos.z); }
      snap = u < 0.03;
    } else if (t < 0.4) {
      // low angle from in front of the blocks
      const fx = S.straight ? startPos.x + 6 : startPos.x + startPos.tx * 6;
      const fz = S.straight ? (S.indoor ? 6 : outer + 2.5) : startPos.z + startPos.tz * 6 + startPos.tx * 4;
      want.set(fx, 0.75, fz); look.set(startPos.x, 0.55, S.straight ? (S.indoor ? 0 : OUT.R + 5.5) : startPos.z);
    } else if (S.finished.length && S.slowmo > 0) {
      // head-on at the line in slow motion
      const fx = S.straight ? (S.indoor ? 30 : OUT.L / 2) : (S.indoor ? IN.L / 2 : OUT.L / 2);
      const midZ = S.straight ? (S.indoor ? 0 : OUT.R + 5.5) : (S.indoor ? IN.R + 3 : OUT.R + 5.5);
      want.set(fx + 1.2, 1.3, outer + 4.5); look.set(fx - 1, 1.0, midZ);
    } else if (S.finished.length) {
      const fx = S.straight ? (S.indoor ? 30 : OUT.L / 2) : (S.indoor ? IN.L / 2 : OUT.L / 2);
      const midZ = S.straight ? (S.indoor ? 0 : OUT.R + 5.5) : (S.indoor ? IN.R + 3 : OUT.R + 5.5);
      want.set(fx + 16, 3.2, midZ + 2); look.set(fx + 2, 1.0, midZ);
    } else {
      // tracking: rail camera outside the track, helicopter over the bends on long races
      const a = this.trackTangent(S, lp);
      const outX = a.tz, outZ = -a.tx;
      const nearFinish = this.distToFinish(S, leader) < 18;
      if (nearFinish) {
        const fx = S.straight ? (S.indoor ? 30 : OUT.L / 2) : (S.indoor ? IN.L / 2 : OUT.L / 2);
        const midZ = S.straight ? (S.indoor ? 0 : OUT.R + 5.5) : (S.indoor ? IN.R + 3 : OUT.R + 5.5);
        want.set(fx + 0.6, 6.5, outer + 13); look.set(fx - 6, 0.9, midZ);
      } else if (!S.straight && Math.abs(lp.x) > T.L / 2 + 1) {
        want.set(lp.x * 0.55, S.indoor ? 14 : 22, lp.z * 0.55); look.set(lp.x, 0.8, lp.z);
      } else {
        want.set(lp.x - a.tx * 2.5 + outX * (-1) * (S.indoor ? 7 : 11), S.indoor ? 2.6 : 3.2, lp.z - a.tz * 2.5 + outZ * (-1) * (S.indoor ? 7 : 11));
        if (S.straight && !S.indoor) want.z = outer + 6.5;
        look.set(lp.x + a.tx * 5, 1.0, lp.z + a.tz * 5);
      }
    }
    const k = snap ? 1 : 1 - Math.pow(0.0015, dt);
    this.camPos.lerp(want, k); this.camLook.lerp(look, k);
    if (snap || !this.inited) { this.camPos.copy(want); this.camLook.copy(look); this.inited = true; }
    cam.position.copy(this.camPos); cam.lookAt(this.camLook);
    cam.fov = t < 0.4 && t > -2.6 ? 36 : 42; cam.updateProjectionMatrix();
  }
  trackTangent(S, p) {
    if (S.straight) return { tx: 1, tz: 0 };
    const T = S.T;
    if (Math.abs(p.x) <= T.L / 2) return { tx: p.z > 0 ? 1 : -1, tz: 0 };
    const cx = Math.sign(p.x) * T.L / 2; const dx = p.x - cx, dz = p.z; const L = Math.hypot(dx, dz) || 1;
    return { tx: dz / L, tz: -dx / L };
  }
  distToFinish(S, e) { return e ? (S.relay ? S.dist - e.d : S.dist - e.d) : 999; }
}

function hashCountry(c) { let h = 0; for (const ch of c) h = h * 31 + ch.charCodeAt(0); return Math.abs(h) * 10; }

// ---------- a studio view of one athlete for the profile page ----------
export class ProfileViewer {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    const sc = (this.scene = new THREE.Scene());
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 64), new THREE.MeshStandardMaterial({ color: 0x1b2a48, roughness: 0.35, metalness: 0.5 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.6, 64), new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; sc.add(ring);
    sc.add(new THREE.HemisphereLight(0xbcd4ff, 0x202030, 0.9));
    const key = new THREE.DirectionalLight(0xfff2e0, 2.6); key.position.set(2, 4, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const sh = key.shadow.camera; sh.left = -2; sh.right = 2; sh.top = 3; sh.bottom = -1;
    sc.add(key);
    const rim = new THREE.DirectionalLight(0x6fb6ff, 2.2); rim.position.set(-3, 2.5, -3); sc.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffb36f, 1.2); rim2.position.set(3, 1.5, -2); sc.add(rim2);
    this.mode = 'idle'; this.t = 0; this.spin = 0.6; this.alive = true;
    this.timer = new THREE.Timer();
    const loop = () => { if (!this.alive) return; requestAnimationFrame(loop); this.frame(); };
    requestAnimationFrame(loop);
    canvas.addEventListener('pointerdown', () => { this.mode = this.mode === 'idle' ? 'run' : this.mode === 'run' ? 'set' : this.mode === 'set' ? 'celebrate' : 'idle'; });
  }
  show(info) {
    if (this.runner) this.scene.remove(this.runner.root);
    this.runner = new Runner(info);
    this.scene.add(this.runner.root);
  }
  frame() {
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    this.t += dt;
    const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 380;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    const a = this.t * this.spin * 0.5;
    this.camera.position.set(Math.sin(a) * 4.6, 1.35, Math.cos(a) * 4.6);
    this.camera.lookAt(0, 0.95, 0);
    if (this.runner) {
      const rn = this.runner;
      if (this.mode === 'run') { rn.phase += dt * 1.6; rn.pose('run', { v: 10, vmax: 10, lean: 0.05 }); }
      else rn.pose(this.mode, { t: this.t });
    }
    this.renderer.render(this.scene, this.camera);
  }
  dispose() { this.alive = false; this.renderer.dispose(); }
}
