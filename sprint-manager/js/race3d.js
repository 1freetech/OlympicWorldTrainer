/* Olympic World: Sprint Program - race playback: results in, broadcast pictures out. */
import * as THREE from 'three';
import { OUT, IN, ovalAt, lapLen, laneTag, disposeTree } from './scene3d.js';
import { Runner, hashId, loadAthletes, athletesReady } from './human.js';
export { Runner, loadAthletes, athletesReady };

const OSS = window.OSS;
const V3 = THREE.Vector3;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

// ---------- kinematics: distance covered at time t, matched exactly to the result time ----------
function profileFor(dist, hurdles) {
  if (dist <= 60) return { tau: 1.05, tp: 99, k: 0, g: 1 };
  if (dist <= 110) return { tau: 1.12, tp: 6.2, k: 0.12, g: 1 };
  if (dist <= 200) return { tau: 1.2, tp: 7.5, k: 0.08, g: 1 };
  return { tau: 1.35, tp: 9.5, k: hurdles ? 0.07 : 0.058, g: 1 };
}
// flying start for relay legs 2 to 4: g is the share of top speed still missing when the baton changes hands
function flyProfile(dist) { return dist <= 110 ? { tau: 0.9, tp: 5, k: 0.1, g: 0.36 } : { tau: 1.1, tp: 9, k: 0.07, g: 0.5 }; }
function dAt(p, v, t) { if (t <= 0) return 0; let d = v * (t - p.g * p.tau * (1 - Math.exp(-t / p.tau))); if (t > p.tp) d -= 0.5 * p.k * (t - p.tp) * (t - p.tp); return d; }
function vAt(p, v, t) { if (t <= 0) return 0; let s = v * (1 - p.g * Math.exp(-t / p.tau)); if (t > p.tp) s -= p.k * (t - p.tp); return Math.max(0, s); }
function solveV(p, D, T) { let a = 3, b = 20; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (dAt(p, m, T) < D) a = m; else b = m; } return (a + b) / 2; }
// Blocks sit behind the line; the chest, not the hips, meets the finish.
const shown = (d) => d - 0.22 - 0.38 * Math.exp(-d / 3);
const leanAt = (d) => Math.exp(-Math.max(0, d) / 9.5);

const HURDLES = {
  M110H: { first: 13.72, gap: 9.14, n: 10, h: 1.067 }, W100H: { first: 13, gap: 8.5, n: 10, h: 0.838 },
  M400H: { first: 45, gap: 35, n: 10, h: 0.914 }, W400H: { first: 45, gap: 35, n: 10, h: 0.762 },
  M60H: { first: 13.72, gap: 9.14, n: 5, h: 1.067 }, W60H: { first: 13, gap: 8.5, n: 5, h: 0.838 },
};

const FLY = [2.0, 1.3]; // take-off before and landing after the bar, in metres

// Stride pattern over hurdles: the right foot always takes off and the left always lands.
function hurdleGait(rn, e, H, dist) {
  const step = (d) => { let a = 0, b = 90; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (dAt(e.p, e.v, m) < d) a = m; else b = m; } return rn.stepLen(vAt(e.p, e.v, a), e.v); };
  const nat = (a, b) => { let s = 0; const n = Math.max(4, Math.ceil((b - a) * 2)); for (let i = 0; i < n; i++) s += (b - a) / n / (2 * step(a + (b - a) * (i + 0.5) / n)); return s; };
  const segs = []; let d = 0, ph = 0.02;
  for (let i = 0; i < H.n; i++) {
    const to = H.first + i * H.gap - FLY[0], N = nat(d, to), fs = 0.25, want = Math.max(0, Math.round(N - 0.5 - fs + (ph % 1))) + 0.5 + fs - (ph % 1);
    segs.push({ a: d, b: to, p0: ph, n: want, k: N / want }); ph += want; segs.push({ a: to, b: to + FLY[0] + FLY[1], p0: ph, n: 0.5 - fs, fly: 1, k: 1 }); ph = Math.round(ph + 0.5 - fs); d = to + FLY[0] + FLY[1];
  }
  segs.push({ a: d, b: 1e9, p0: ph, k: 1, open: 1 });
  for (const s of segs) if (!s.open && !s.fly) { s.tab = []; let c = 0; const m = 24; for (let i = 0; i < m; i++) { s.tab.push(c); c += (s.b - s.a) / m / (2 * step(s.a + (s.b - s.a) * (i + 0.5) / m)); } s.tab.push(c); }
  void dist; return segs;
}

// Many boxes, one draw call per material.
class Boxes {
  constructor(mat) { this.mat = mat; this.m = []; }
  add(parent, w, h, d, x, y, z, rx = 0, ry = 0) { const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), new V3(w, h, d)); this.m.push(m.premultiply(parent)); }
  into(g) { if (!this.m.length) return; const i = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.mat, this.m.length); this.m.forEach((m, k) => i.setMatrixAt(k, m)); i.castShadow = i.receiveShadow = true; i.frustumCulled = false; g.add(i); }
}
const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

const meta0 = (S) => S.meta || {};

// ---------- the race player ----------
export class RacePlayer {
  constructor(venue, hud) { this.venue = venue; this.hud = hud; this.group = null; this.speed = 1; this.cam = { id: '', pos: new V3(), look: new V3() }; }

  clear() {
    if (this.group) {
      this.venue.scene.remove(this.group); for (const rn of this.cast || []) rn.dispose();
      disposeTree(this.group);
    }
    this.venue.sweep(); this.group = null; this.cast = []; this.state = null; this.venue.onFrame = null; this.venue.tight = 0; this.venue.setExcite(0);
  }

  // race: { ev, relay?, wind, results, lanes }, meta: { title, round, look, kind }
  play(race, meta) {
    this.clear();
    const relay = !!race.relay, E = relay ? OSS.RELAYS[race.ev] : OSS.EVENTS[race.ev], indoor = relay ? !!meta.indoor : !!E.indoor;
    this.venue.build(indoor ? 'indoor' : 'outdoor', meta.look);
    const T = indoor ? IN : OUT, g = (this.group = new THREE.Group()), q = this.venue.quality; this.venue.scene.add(g);
    const dist = relay ? (race.ev.startsWith('R4x100') ? 400 : 1600) : E.dist, legLen = relay ? dist / 4 : dist, straight = !relay && dist <= 110;
    // lanes
    const res = race.results.slice(), lanesById = race.lanes || {}, order = [4, 5, 3, 6, 7, 2, 8, 1, 9], keyOf = (r) => relay ? r.country : r.id;
    res.slice().sort((a, b) => (relay ? a.country.localeCompare(b.country) : a.id - b.id)).forEach((r, i) => { if (!lanesById[keyOf(r)]) lanesById[keyOf(r)] = order[i % 9]; });
    const maxLane = straight ? (indoor ? IN.straightLanes : OUT.lanes) : (indoor ? IN.lanes : OUT.lanes), used = {};
    const laneOf = (r) => { let l = Math.min(maxLane, lanesById[keyOf(r)]); if (used[l]) for (let k = 1; k <= maxLane; k++) if (!used[k]) { l = k; break; } while (used[l] && l < maxLane + 3) l++; used[l] = 1; return l; };
    const tMax = Math.max(...res.filter((r) => !r.status).map((r) => r.t), 1), S = (this.state = { race, meta, E, relay, indoor, T, dist, legLen, straight, tMax, t: -7.4, finished: [], slowmo: 0, done: false });
    // events that break for the inside: distance where runners may leave their lanes
    if (!straight && ((relay && dist === 1600) || (indoor && dist >= 400))) { const ri = T.R + 0.45, lap = lapLen(T.L, ri), aim = indoor ? 130 : 500; let best = 1e9; for (let n = 1; n < 12; n++) { const d = dist - n * lap + Math.PI * ri; if (Math.abs(d - aim) < Math.abs(best - aim)) best = d; } S.brk = best; S.ri = ri; }
    const opts = { low: q.level === 'low', mask: !!q.motion }, make = (info) => { if (meta.dress) Object.assign(info, meta.dress(info, relay)); const rn = new Runner(info, opts); this.cast.push(rn); g.add(rn.root); rn.r = null; return rn; };
    const entrants = (S.entrants = res.map((r) => {
      const lane = laneOf(r), o = { r, lane, runners: [], legs: [], d: 0, slot: 0 };
      if (relay) {
        const R = OSS.RELAYS[race.ev], total = r.splits.reduce((s, x) => s + x, 0), scale = r.status ? 1 : r.t / total; let t0 = 0.15;
        r.runners.forEach((ru, k) => {
          const sp = r.splits[k] * scale, p = k === 0 ? profileFor(legLen) : flyProfile(legLen), tl = k === 0 ? sp - 0.15 : sp, v = solveV(p, legLen, tl), v0 = v * (1 - p.g), pre = k ? v0 / (legLen > 100 ? 3.6 : 4.6) : 0;
          o.legs.push({ t0, t1: t0 + tl, p, v, k, v0, pre }); t0 += tl;
          o.runners.push(make({ id: ru.id || hashCountry(r.country) + k, country: r.country, sex: R.legs[k] === 'M' ? 'M' : 'W', name: ru.name, bib: ru.name, heightCm: ru.h, massKg: ru.m }));
        });
        o.runners[0].addBaton(); o.finish = r.status ? null : t0;
      } else {
        const rn = make({ id: r.id, country: r.country, sex: E.sex, name: r.name, bib: r.name, heightCm: r.h, massKg: r.m }), rt = r.rt || 0.15, c = dist === 100 && !E.hurdles && !r.status ? OSS.Sprint.curve(r.sp || OSS.Sprint.typical(E.sex, r.t, rt, r.h)) : null, p = c || profileFor(dist, E.hurdles); o.runners.push(rn);
        o.p = p; o.v = solveV(p, dist, r.status ? (tMax + 0.5) - rt : r.t - rt); o.rt = rt; o.dnfAt = r.status === 'DNF' ? dist * (0.35 + hashId(r.id) * 0.45) : null;
        o.fs = r.status === 'DQ' && r.rt && r.rt <= 0.1; o.finish = r.status ? null : r.t;
      }
      return o;
    }));
    const frameAt = (lane, d) => { const p = this.place(S, lane, d); return new THREE.Matrix4().compose(new V3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.atan2(p.tx, p.tz)), new V3(1, 1, 1)); };
    // hurdles on the track
    const H = (S.H = !relay && HURDLES[race.ev]);
    if (H) {
      const white = new Boxes(std(0xf4f4f2, 0.45)), black = new Boxes(std(0x15161a, 0.5)), steel = new Boxes(std(0xb9bec4, 0.28, 0.85));
      for (const e of entrants) {
        e.gait = hurdleGait(e.runners[0], e, H, dist);
        if (e.dnfAt !== null) { const i = clamp(Math.round((e.dnfAt - H.first) / H.gap), 0, H.n - 1); e.dnfAt = H.first + i * H.gap + 1.6; }
        for (let i = 0; i < H.n; i++) {
          const M = frameAt(e.lane, H.first + i * H.gap), y = H.h;
          for (let k = 0; k < 5; k++) (k % 2 ? white : black).add(M, 0.236, 0.07, 0.022, (k - 2) * 0.236, y - 0.035, 0);
          for (const x of [-0.5, 0.5]) { steel.add(M, 0.028, y - 0.06, 0.028, x, (y - 0.06) / 2 + 0.02, 0.016); steel.add(M, 0.04, 0.03, 0.68, x, 0.02, -0.31); black.add(M, 0.05, 0.045, 0.1, x, 0.03, -0.6); }
          steel.add(M, 1.0, 0.025, 0.025, 0, 0.04, 0.0);
        }
      }
      white.into(g); black.into(g); steel.into(g);
    }
    // starting blocks: a rail and two angled pedals
    const gear = (S.gear = new THREE.Group()); g.add(gear);
    const rail = new Boxes(std(0x9aa1a9, 0.3, 0.85)), pad = new Boxes(std(0x17191d, 0.85)), red = new Boxes(std(0xc22030, 0.5));
    for (const e of entrants) {
      const M = frameAt(e.lane, 0), s = e.runners[0].scale; rail.add(M, 0.06, 0.03, 0.78, 0, 0.018, -0.62); rail.add(M, 0.34, 0.02, 0.05, 0, 0.012, -0.26); rail.add(M, 0.34, 0.02, 0.05, 0, 0.012, -0.98);
      for (const [x, z, p] of [[0.085, -0.47, 0.85], [-0.085, -0.79, 1.0]]) { const zz = z * s - 0.055, a = p - Math.PI / 2; pad.add(M, 0.115, 0.15, 0.014, x, 0.085, zz, a); red.add(M, 0.1, 0.13, 0.03, x, 0.07, zz - 0.022, a); rail.add(M, 0.03, 0.02, 0.15, x, 0.045, zz - 0.08, 0.5); }
    }
    if (!relay || legLen < 200) { const dark = new Boxes(std(0x15171b, 0.55)); for (const e of entrants) { const h = new THREE.Group(); h.applyMatrix4(frameAt(e.lane, 0)); dark.add(h.matrix, 0.34, 0.34, 0.3, -0.36, 0.17, -2.1); laneTag(h, e.lane, -0.36, 0.18, -1.945, 0); gear.add(h); } dark.into(gear); }
    rail.into(gear); pad.into(gear); red.into(gear);
    this.venue.drawBoard(meta.title.toUpperCase(), meta.round + (race.wind !== null && race.wind !== undefined ? '   WIND ' + (race.wind > 0 ? '+' : '') + race.wind.toFixed(1) : ''), entrants.slice().sort((a, b) => a.lane - b.lane).slice(0, 8).map((e) => ({ a: e.lane, b: relay ? OSS.COUNTRY[e.r.country].name : e.r.name, c: e.r.country, d: '', hi: e.r.player }))); this.venue.drawClock('0.00'); this.cam.id = '';
    return new Promise((resolve) => { this.resolve = resolve; this.venue.onFrame = (dt) => this.tick(dt); });
  }

  // Position for a lane at distance d from the start; r overrides the running line once lanes are free.
  place(S, lane, d, r) {
    const T = S.T;
    if (S.straight) return S.indoor ? { x: 30 - S.dist + d, y: 0, z: (lane - 0.5 - IN.straightLanes / 2) * 1.22, tx: 1, tz: 0 } : { x: OUT.L / 2 - S.dist + d, y: 0, z: OUT.R + (lane - 0.5) * OUT.lw, tx: 1, tz: 0 };
    const rl = T.R + (lane - 0.5) * T.lw; let a;
    if (S.brk === undefined) a = ovalAt(T.L, rl, d - S.dist);
    else if (d <= S.brk) a = ovalAt(T.L, rl, Math.PI * rl - (S.brk - d));
    else a = ovalAt(T.L, S.ri, d - S.dist);
    if (S.brk !== undefined && r !== undefined) { const k = r - (d <= S.brk ? rl : S.ri); a = { x: a.x - a.tz * k, z: a.z + a.tx * k, tx: a.tx, tz: a.tz }; }
    return { x: a.x, y: S.indoor && this.venue.bank ? this.venue.bank(a.x, a.z) : 0, z: a.z, tx: a.tx, tz: a.tz };
  }
  put(rn, p, side = 0) { rn.root.position.set(p.x - p.tz * side, p.y, p.z + p.tx * side); rn.root.rotation.y = Math.atan2(p.tx, p.tz); }

  skip() { const S = this.state; if (S && !S.done) { S.t = Math.max(S.t, S.tMax + 3); S.skip = true; this.cam.id = ''; } }
  setSpeed(s) { this.speed = s; }

  tick(dt) {
    const S = this.state; if (!S || S.done) return;
    S.dt = S.skip ? 1 : dt * this.speed * (S.slowmo > 0 ? 0.22 : 1); S.t += S.skip ? 0 : S.dt; if (S.slowmo > 0) S.slowmo -= dt;
    const t = S.t, pose = t < -2.6 ? 'idle' : t < -1.3 ? 'marks' : t < 0 ? 'set' : 'run';
    S.gear.visible = S.straight || t < 14; if (S.brk !== undefined) this.slots(S);
    let leader = S.entrants[0], leadD = -1;
    for (const e of S.entrants) { if (S.relay) this.updateRelay(e, t, pose, S); else this.updateIndiv(e, t, pose, S); const d = e.finish !== null && t >= e.finish ? 1e6 - e.finish : e.d; if (d > leadD) { leadD = d; leader = e; } }
    for (const e of S.entrants.slice().sort((a, b) => (a.finish || 0) - (b.finish || 0))) if (e.finish !== null && e.finish <= t && !S.finished.includes(e)) { S.finished.push(e); if (S.finished.length === 1) S.slowmo = S.skip ? 0 : 2.2; }
    const prog = clamp(leader.d / S.dist); this.venue.setExcite(S.finished.length ? 1 : t < -2.6 ? 0.22 : t < 0 ? 0.03 : 0.25 + 0.6 * prog * prog);
    const clockT = Math.max(0, S.finished.length ? S.finished[0].finish : t);
    this.venue.drawClock(OSS.fmt(S.finished.length ? S.finished[0].r.t : clockT), S.finished.length ? '#ffd34d' : '#ff3b2f');
    if (meta0(S).party && S.finished.length && t > S.finished[0].finish + 1.6 && !S.party) { S.party = true; const w = S.finished[0], rn = w.runners[w.runners.length - 1], own = rn.info.kit, k = own ? own.colors : OSS.KIT[w.r.country] || ['#ffffff']; const p = rn.root.position; this.venue.confetti(new V3(p.x + (S.straight ? 5 : 3), p.y, p.z), ['#ffd34d', '#ffffff', ...k]); }
    this.director(S, leader, t, dt);
    if (this.hud) this.hud({ t: clockT, phase: t < 0 ? (t < -2.6 ? 'intro' : t < -1.3 ? 'marks' : 'set') : S.finished.length >= S.entrants.filter((e) => e.finish !== null).length ? 'done' : 'race', finished: S.finished.map((e) => e.r), entrants: S.entrants, state: S });
    if (S.entrants.every((e) => e.finish === null || e.finish <= t) && t > S.tMax + 2.5) {
      const rows = S.race.results.slice(0, 8).map((r) => ({ a: r.place || r.status || '', b: S.relay ? OSS.COUNTRY[r.country].name : r.name, c: r.country, d: r.status ? '' : OSS.fmt(r.t) + (r.rec ? ' ' + r.rec.join(' ') : ''), hi: r.player }));
      this.venue.drawBoard(S.meta.title.toUpperCase(), S.meta.round + ' RESULT', rows);
      S.done = true; S.skip = false; const res = this.resolve, t0 = S.t; let run = 0; this.resolve = null;
      // stay with the winner until the next race
      this.venue.onFrame = (d2) => {
        run += d2; S.dt = d2; S.t = t0 + run; this.venue.setExcite(Math.max(0.35, 1 - run * 0.08));
        for (const e of S.entrants) if (S.relay) this.updateRelay(e, S.t, 'run', S); else this.updateIndiv(e, S.t, 'run', S);
        this.director(S, S.finished[0] || leader, S.t, d2);
      };
      if (res) res();
    }
  }

  // After the break everyone wants the kerb; runners side by side take the next line out.
  slots(S) {
    const a = S.entrants.slice().sort((x, y) => y.d - x.d);
    a.forEach((e, i) => { const near = a.slice(0, i).filter((o) => o.d - e.d < 2.2).map((o) => o.slot); let k = 0; while (near.includes(k)) k++; e.slot = k; });
  }
  line(S, e, rn, d) { // smoothed running radius in events with a break
    if (S.brk === undefined) return undefined;
    const lane = S.T.R + (e.lane - 0.5) * S.T.lw, want = d < S.brk ? lane : S.ri + e.slot * 0.62; if (rn.r === null || S.skip) rn.r = want; const m = S.dt * 1.7; rn.r += clamp(want - rn.r, -m, m); return rn.r;
  }

  // What happens after the line: ease down, then react to the result.
  after(S, e, rn, d, v, t) {
    if (v > 0.9) { rn.pose('run', { v, vmax: e.v || 10, lean: 0, dt: S.dt }); return; }
    const pl = e.r.place, tt = t + hashId(rn.info.id) * 5; rn.pose(pl === 1 ? 'celebrate' : pl && pl <= 3 ? 'idle' : hashId(rn.info.id + 3) < 0.6 ? 'slump' : 'idle', { t: tt, variant: pl === 2 || pl === 3 ? (hashId(rn.info.id + 9) < 0.5 ? 2 : 1) : 1, tired: pl && pl <= 3 ? 2 : 1, dt: S.dt });
  }
  advance(rn, d, v, vmax) { const x = rn.seen === undefined ? d : rn.seen; rn.seen = d; rn.phase += clamp(d - x, 0, 3) / (2 * rn.stepLen(v, vmax)); }

  updateIndiv(e, t, pose, S) {
    const rn = e.runners[0], run = t - e.rt;
    if (pose !== 'run' || run <= 0 || e.fs) {
      const back = pose === 'idle' ? 0.55 : e.fs && t > 0.8 ? 0.55 * smooth((t - 0.8) / 0.7) : pose === 'marks' ? 0.55 * (1 - smooth((t + 2.6) / 0.9)) : 0; this.put(rn, this.place(S, e.lane, -0.6 - back)); rn.phase = 0.02; rn.seen = undefined; e.d = 0;
      if (e.fs && t > 0.8) rn.pose('idle', { t, variant: 1, dt: S.dt }); else rn.pose(pose === 'run' ? 'set' : pose, { t, dt: S.dt, shake: 1 }); return;
    }
    let d = dAt(e.p, e.v, run), v = vAt(e.p, e.v, run), stopped = false; const end = e.dnfAt !== null ? e.dnfAt : S.dist;
    if (d > end) {
      if (e.stopT === undefined) { e.stopT = e.finish && e.dnfAt === null ? e.finish : S.skip ? 0 : t; e.v1 = e.finish && e.dnfAt === null ? vAt(e.p, e.v, e.stopT - e.rt) : v; }
      const room = e.dnfAt !== null ? 5 : S.straight && S.indoor ? (e.r.place === 1 ? 8 : 5 + hashId(e.r.id) * 1.6) : e.r.place === 1 ? 21 : 11 + hashId(e.r.id + 1) * 6, dec = e.v1 * e.v1 / (2 * room), o = Math.min(t - e.stopT, e.v1 / dec);
      d = end + e.v1 * o - 0.5 * dec * o * o; v = e.v1 - dec * o; stopped = true;
    }
    e.d = d; const ds = shown(d); this.put(rn, this.place(S, e.lane, ds, this.line(S, e, rn, d)));
    let hurdle = null, step;
    if (e.gait && d < S.dist) { // deterministic stride pattern
      const s = e.gait.find((x) => d < x.b); if (s.open) { if (!e.opened) { e.opened = 1; rn.phase = s.p0; rn.seen = d; } this.advance(rn, d, v, e.v); }
      else { const u = clamp((d - s.a) / (s.b - s.a)); if (s.fly) { rn.phase = s.p0 + u * s.n; hurdle = { u, h: S.H.h }; } else { const x = u * 24, i = Math.min(23, Math.floor(x)); rn.phase = s.p0 + mix(s.tab[i], s.tab[i + 1], x - i) / s.k; step = rn.stepLen(v, e.v) * s.k; } rn.seen = d; }
    } else this.advance(rn, ds, v, e.v);
    if (stopped) { if (e.dnfAt !== null && v < 0.9) rn.pose('slump', { t, dt: S.dt }); else this.after(S, e, rn, d, v, t); return; }
    rn.pose('run', { v, vmax: e.v, lean: leanAt(d), hurdle, step, dip: smooth((d - S.dist + 2.4) / 2.2), dt: S.dt });
  }

  updateRelay(e, t, pose, S) {
    const last = e.legs.length - 1, dnf = e.r.status === 'DNF', lost = dnf ? e.legs[3].t0 - e.legs[3].pre - 0.05 : 1e9; e.d = 0;
    e.runners.forEach((rn, k) => {
      const L = e.legs[k], d0 = k * S.legLen, d1 = d0 + S.legLen, wait = k ? d0 - 0.5 * L.v0 * L.pre : 0, outR = S.brk !== undefined && k * S.legLen > S.brk;
      if (k === 0 && (pose !== 'run' || t <= L.t0)) { const back = pose === 'idle' ? 0.55 : pose === 'marks' ? 0.55 * (1 - smooth((t + 2.6) / 0.9)) : 0; this.put(rn, this.place(S, e.lane, -0.6 - back)); rn.phase = 0.02; rn.pose(pose === 'run' ? 'set' : pose, { t, dt: S.dt }); return; }
      let d, v, give = 0, take = 0, side = 0;
      if (t < L.t0 - L.pre || (k > 2 && t > lost)) { // waiting in the zone, lined up in the order the teams arrive
        const rank = S.entrants.filter((o) => o.legs[k] && (o.legs[k].t0 < L.t0 || (o.legs[k].t0 === L.t0 && o.lane < e.lane))).length; if (outR) rn.r = S.ri + 0.3 + rank * 0.72;
        const p = this.place(S, e.lane, wait, outR ? rn.r : undefined); this.put(rn, p); rn.pose('idle', { t, variant: 0, dt: S.dt }); if (L.t0 - t < 3) rn.root.rotation.y += 0.9 * smooth((3 - L.t0 + t) * 2); return;
      }
      if (t < L.t0) { const o = t - (L.t0 - L.pre); v = L.v0 * o / L.pre; d = wait + 0.5 * v * o; take = smooth((t - L.t0 + 0.55) / 0.3); side = 0.28; }
      else if (t <= L.t1 || (k === last && t < e.legs[last].t1)) { d = d0 + dAt(L.p, L.v, t - L.t0); v = vAt(L.p, L.v, t - L.t0); e.d = Math.max(e.d, d); take = k ? 1 - smooth((t - L.t0) / 0.25) : 0; side = k ? 0.28 * (1 - smooth((t - L.t0) / 1.5)) : 0; }
      else { const v1 = vAt(L.p, L.v, L.t1 - L.t0), room = k === last ? (e.r.place === 1 ? 21 : 13) : 11, dec = v1 * v1 / (2 * room), o = Math.min(t - L.t1, v1 / dec); d = d1 + v1 * o - 0.5 * dec * o * o; v = v1 - dec * o; if (k === last) e.d = d; }
      if (k === 2 && t > lost) { const o = Math.min(1.2, t - lost); d = d0 + dAt(L.p, L.v, lost - L.t0) + 5 * o - 2.1 * o * o; v = Math.max(0, 5 - 4.2 * o); rn.removeBaton(); }
      if (k < last) { const near = smooth((t - L.t1 + 0.9) / 0.8); d -= 0.95 * near; side -= 0.28 * near * (1 - smooth((t - L.t1 - 1) / 1)); if (rn.baton) give = smooth((t - L.t1 + 0.4) / 0.28); }
      const ds = k ? d : shown(d); this.put(rn, this.place(S, e.lane, ds, this.line(S, e, rn, d)), side);
      if (k < last && t >= L.t1 && t < lost && rn.baton) { rn.removeBaton(); e.runners[k + 1].addBaton(); }
      if (k && t < L.t0 && rn.seen === undefined) { rn.phase = 0.02; }
      this.advance(rn, ds, v, L.v);
      if (v > 0.9) rn.pose('run', { v, vmax: L.v, lean: k ? 0.55 * leanAt((t - L.t0 + L.pre) * 6) : leanAt(d), give, take, dip: k === last ? smooth((d - S.dist + 2.4) / 2.2) * (t < L.t1 ? 1 : 0) : 0, dt: S.dt });
      else if (k === last && !dnf) this.after(S, e, rn, d, 0, t); else rn.pose(dnf && k === 2 ? 'slump' : 'idle', { t, variant: 1, dt: S.dt });
    });
  }

  // ---------- broadcast direction ----------
  // Each shot says where the camera is, what it frames, its lens and how shallow the focus is.
  shot(S, leader, t) {
    const T = S.T, sIn = S.straight && S.indoor, outer = sIn ? IN.straightLanes * 0.61 : T.R + T.lanes * (S.indoor ? IN.lw : OUT.lw), fx = sIn ? 30 : T.L / 2, mid = sIn ? 0 : S.indoor ? IN.R + 2.8 : OUT.R + 5.5;
    const act = (e) => { if (!S.relay) return e.runners[0]; let k = e.legs.findIndex((l) => t < l.t1); return e.runners[k < 0 ? e.runners.length - 1 : k]; }, P = act(leader).root.position, v = (x, y, z) => new V3(x, y, z);
    const at = (lane, d, out, y) => { const p = this.place(S, lane, d); return v(p.x - p.tz * out, p.y + y, p.z + p.tx * out); }, lanes = S.entrants.map((e) => e.lane), lo = Math.min(...lanes), hi = Math.max(...lanes), ctr = (lo + hi) / 2;
    const left = S.dist - leader.d;
    if (S.relay) { // the baton changing hands
      const k = leader.legs.findIndex((l, i) => i < leader.legs.length - 1 && t > l.t1 - 1.3 && t < l.t1 + 0.9);
      if (k >= 0) { const A = leader.runners[k].root, B = leader.runners[k + 1].root, m = t < leader.legs[k].t1 ? A.position : B.position, r = A.rotation.y, tx = Math.sin(r), tz = Math.cos(r); return { id: 'zone' + k, pos: v(m.x + tx * 3.4 + tz * 4.6, m.y + 1.35, m.z + tz * 3.4 - tx * 4.6), look: v(m.x + tx * 0.5, m.y + 1.0, m.z + tz * 0.5), fov: 40, dof: 0.5, f: m, k: 9 }; }
    }
    if (S.finished.length) {
      const w = S.finished[0], wp = act(w).root.position;
      if (S.slowmo > 0) return { id: 'line', pos: v(fx + 3.4, 1.25, outer + (sIn ? 1.8 : 2.6)), look: v(Math.max(fx - 1.2, wp.x - 0.4), 1.02, mix(wp.z, mid, 0.35)), fov: 38, dof: 0.25, f: wp };
      if (t < S.tMax + 2) { const r = act(w).root.rotation.y, dx = Math.sin(r), dz = Math.cos(r); return { id: 'ease', pos: v(wp.x + dx * 5.2 + dz * 1.8, wp.y + 1.5, wp.z + dz * 5.2 - dx * 1.8), look: v(wp.x, wp.y + 1.12, wp.z), fov: 32, dof: 0.75, f: wp, k: 5 }; }
      const a = act(w).root.rotation.y + Math.sin((S.t - S.tMax) * 0.22) * 0.75; return { id: 'winner', pos: v(wp.x + Math.sin(a) * 3.7, wp.y + 1.3, wp.z + Math.cos(a) * 3.7), look: v(wp.x, wp.y + 1.25, wp.z), fov: 36, dof: 0.9, f: wp, k: 8 };
    }
    if (t < -2.6) { // along the line, face by face
      const u = clamp((t + 7.4) / 4.8), l = mix(hi + 0.3, lo - 0.1, u); return { id: 'intro', pos: at(l, 1.9, 0, 1.62), look: at(l + 0.25, -1.15, 0, 1.45), fov: 33, dof: 0.95, f: at(l, -1.15, 0, 1.5), k: 12 };
    }
    if (t < -1.3) { const p = at(ctr, 7.5, S.straight ? 1.4 : -3.4, S.indoor ? 0.9 : 0.7); return { id: 'marks', pos: p, look: at(ctr, -0.6, 0, 0.6), fov: S.straight ? 44 : 50, dof: 0.35, f: at(ctr, -0.6, 0, 0.6) }; }
    if (t < 1.25) {
      const e = S.entrants.find((x) => x.r.player) || S.entrants.find((x) => x.lane === hi) || leader, l = S.straight ? hi : e.lane, x = S.straight ? Math.max(1.5, leader.d + 1.9) : leader.d + 2.6, c = at(l, x, S.straight ? 2.5 : 2.2, 0.62), f = at(l, leader.d * 0.9 - 0.3, 0, 0.72);
      return { id: 'gun', pos: c, look: S.straight ? at(l - 0.8, leader.d * 0.9 - 0.1, 0, 0.72) : f, fov: 42, dof: 0.55, f, k: 14 };
    }
    if (left < (S.straight ? 15 : 24)) return { id: 'home', pos: v(fx + 8.5, 1.7, mid + (sIn ? 2.4 : 2.2)), look: v(mix(P.x, fx, 0.4), 1.05, mix(P.z, mid, 0.6)), fov: 33, dof: 0.3, f: P };
    if (S.straight) {
      const q = leader.d / S.dist;
      if (q < 0.42 || q > 0.68) return { id: q < 0.42 ? 'rail' : 'rail2', pos: v(P.x + (q < 0.42 ? 1.6 : 2.6), S.indoor ? 1.5 : 1.35, outer + (sIn ? 3.2 : 4.35)), look: v(P.x - 0.9, 0.98, mix(P.z, mid, 0.5)), fov: 34, dof: 0.2, f: P, k: 14 };
      return { id: 'car', pos: v(P.x + 7.2, S.H ? 2.5 : 1.25, mid + (sIn ? 1.4 : 1.8)), look: v(P.x - 1, 1.05, mid), fov: 50, dof: 0.35, f: P, k: 14 };
    }
    const r = act(leader).root.rotation.y, tx = Math.sin(r), tz = Math.cos(r), bend = Math.abs(P.x) > T.L / 2 + 1, sc = S.indoor ? 0.55 : 1;
    if (!bend && P.z > 0 && left < 110) return { id: 'car', pos: v(P.x + 8, 1.5, mix(P.z, mid, 0.6)), look: v(P.x - 2, 1.0, mix(P.z, mid, 0.5)), fov: 46, dof: 0.35, f: P, k: 12 };
    const spread = S.brk !== undefined && leader.d > S.brk ? 0 : 1;
    if (bend) return { id: 'crane', pos: v(P.x - tx * 8 * sc + tz * 10 * sc, P.y + (spread ? 4.6 : 3.4) * sc + 0.5, P.z - tz * 8 * sc - tx * 10 * sc), look: v(P.x + tx * 2.5, P.y + 0.8, P.z + tz * 2.5), fov: 42, dof: 0.2, f: P, k: 5 };
    return { id: 'infield', pos: v(P.x + tx * 3.5 + tz * 8.5 * sc, P.y + 1.5, P.z + tz * 3.5 - tx * 8.5 * sc), look: v(P.x - tx * 0.5, P.y + 0.95, P.z - tz * 0.5), fov: 36, dof: 0.4, f: P, k: 9 };
  }
  director(S, leader, t, dt) {
    const s = this.shot(S, leader, t), c = this.cam, cam = this.venue.camera, film = this.venue.film, cut = s.id !== c.id;
    // lead the target by its own motion so a smoothed camera does not trail a 12 m/s sprinter
    if (cut) { c.pos.copy(s.pos); c.look.copy(s.look); c.vp = new V3(); c.vl = new V3(); c.id = s.id; if (film) film.cut(); }
    else { const k = 1 - Math.exp(-(s.k || 7) * dt), vp = s.pos.clone().sub(c.tp), vl = s.look.clone().sub(c.tl); c.pos.add(vp).lerp(s.pos, k); c.look.add(vl).lerp(s.look, k); }
    c.tp = s.pos.clone(); c.tl = s.look.clone();
    const now = (c.time = (c.time || 0) + dt), sh = 0.006 * c.pos.distanceTo(c.look) * 0.35; // operator's hands
    cam.position.copy(c.pos); cam.lookAt(c.look.x + Math.sin(now * 1.7) * sh, c.look.y + Math.sin(now * 2.3 + 1) * sh, c.look.z + Math.cos(now * 1.3) * sh);
    const ar = cam.aspect < 1.2 ? 1.25 : 1; cam.fov = Math.min(70, s.fov * ar); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const near = s.id === 'winner' || s.id === 'ease' || s.id === 'intro'; this.venue.tight = near ? 6 : 0; this.venue.focus.set(s.f.x, 0, s.f.z); if (!near && S.straight) this.venue.focus.z = S.indoor ? 0 : OUT.R + 5.5;
    const M = (this.pv = this.pv || new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), F = (this.fr = this.fr || new THREE.Frustum()).setFromProjectionMatrix(M), b = new THREE.Sphere(new V3(), 2.6);
    for (const rn of this.cast) { b.center.copy(rn.root.position).y += 1; rn.root.visible = F.intersectsSphere(b); rn.detail(b.center.distanceTo(cam.position) * cam.fov / 40); }
    if (film) Object.assign(film.view, { dof: s.dof * 0.9, focus: Math.max(0.5, new V3(s.f.x, c.look.y, s.f.z).sub(cam.position).dot(cam.getWorldDirection(new V3()))), blur: S.slowmo > 0 ? 0.25 : 0.55 });
  }
}

function hashCountry(c) { let h = 0; for (const ch of c) h = h * 31 + ch.charCodeAt(0); return Math.abs(h) * 10; }

// ---------- a studio view of one athlete for the profile page ----------
const _e = new V3();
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
    const pm = new THREE.PMREMGenerator(r), es = new THREE.Scene(); es.background = new THREE.Color(0x0e1420);
    for (const [x, y, z, w, h, c, k] of [[3, 3, 3, 3, 3, 0xfff1e0, 14], [-4, 2, 2, 2, 4, 0xcfe0ff, 5], [0, 5, -3, 5, 1, 0xffffff, 10]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.material.color.multiplyScalar(k); m.position.set(x, y, z); m.lookAt(0, 1, 0); es.add(m); }
    this.env = pm.fromScene(es, 0.03); sc.environment = this.env.texture; sc.environmentIntensity = 0.7; disposeTree(es); pm.dispose();
    sc.add(new THREE.HemisphereLight(0xbcd4ff, 0x302a2a, 0.5));
    // the lights travel with the camera, so the model is always shown from its lit side
    this.rigL = new THREE.Group(); sc.add(this.rigL); const light = (c, p, x, y, z) => { const l = new THREE.DirectionalLight(c, p); l.position.set(x, y, z); l.target.position.set(0, 1, 0); this.rigL.add(l, l.target); return l; };
    const key = light(0xfff2e0, 2.8, 2.2, 3.4, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.01; Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.6, bottom: -1.6, near: 1, far: 9 });
    light(0x6fb6ff, 2.4, -2.5, 2.5, -3); light(0xffb36f, 1.5, 3, 1.5, -2.4);
    this.mode = 'idle'; this.t = 0; this.spin = 0.6; this.alive = true;
    this.timer = new THREE.Timer();
    const loop = () => { if (!this.alive) return; requestAnimationFrame(loop); this.frame(); };
    requestAnimationFrame(loop);
    // drag to turn the athlete, tap to change what they are doing
    this.turn = 0.35; this.drag = null; this.auto = true; this.zoom = 0; this.look = 'body';
    canvas.style.touchAction = 'pan-y'; canvas.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, turn: this.turn, moved: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch (x) {} });
    canvas.addEventListener('pointermove', (e) => { if (!this.drag) return; const d = e.clientX - this.drag.x; this.drag.moved = Math.max(this.drag.moved, Math.abs(d)); if (this.drag.moved > 5) { this.auto = false; this.turn = this.drag.turn - d * 0.011; } });
    const up = (e) => { const d = this.drag; this.drag = null; if (d && d.moved <= 5 && e.type === 'pointerup') this.mode = { idle: 'run', run: 'set', set: 'celebrate' }[this.mode] || 'idle'; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    this.eye = new V3(0, 1.35, 4.6); this.aim = new V3(0, 0.95, 0);
  }
  async show(info) {
    await loadAthletes(); if (!this.alive) return;
    const old = this.runner, rn = new Runner(info); if (old) { rn.phase = old.phase; this.scene.remove(old.root); old.dispose(); }
    this.runner = rn; this.scene.add(rn.root);
  }
  frame() {
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    this.t += dt;
    const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 380;
    if (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio())) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    if (this.auto && !this.drag && this.mode !== 'set') this.turn += dt * (this.look === 'body' ? 0.3 : 0.12);
    const a = this.turn, top = this.runner ? this.runner.scale * 1.66 : 1.66, still = this.mode === 'idle', wide = w / h > 0.75 ? 1 : 0.75 * h / w; // frame the head, the feet or the whole athlete
    const [dist, y, aim] = this.look === 'head' && still ? [1.25, top + 0.02, top - 0.03] : this.look === 'feet' && still ? [2.0, 0.75, 0.34] : this.look === 'kit' && still ? [3.9, 1.3, 0.95] : [4.6, 1.35, 0.95], k = 1 - Math.exp(-dt * 6);
    this.eye.lerp(_e.set(0, y, dist * wide), k); this.aim.lerp(_e.set(0, aim, 0), k);
    this.camera.position.set(Math.sin(a) * this.eye.z, this.eye.y, Math.cos(a) * this.eye.z); this.camera.lookAt(this.aim); this.rigL.rotation.y = a;
    if (this.runner) {
      const rn = this.runner;
      if (this.mode === 'run') { rn.phase += dt * 2.3; rn.pose('run', { v: 10, vmax: 10, lean: 0, dt }); }
      else rn.pose(this.mode, { t: this.t, dt });
    }
    this.renderer.render(this.scene, this.camera);
  }
  dispose() { this.alive = false; if (this.runner) this.runner.dispose(); disposeTree(this.scene); if (this.env) this.env.dispose(); this.renderer.dispose(); }
}
