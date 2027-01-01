// Checks the 100m model against published measurements, and the ratings the player can set.
// Run: node test/sprint.test.js
const assert = require('assert');
const O = require('./load.js');
const P = O.Sprint, A = O.Athlete, near = (x, y, tol, what) => assert(Math.abs(x - y) <= tol, `${what}: ${x.toFixed(3)} should be within ${tol} of ${y}`);

// every row of the published table comes back out (Haugen et al. 2019, Table 1)
for (const sex of ['M', 'W']) for (const row of P.LEVELS[sex]) {
  const s = row.slice(1), t = s.reduce((a, b) => a + b), sp = P.typical(sex, t, P.RT);
  s.forEach((x, i) => near(sp[i] + (i ? 0 : P.RT), x, 0.045, sex + ' ' + t.toFixed(2) + ' section ' + i));
  near(sp[0] + sp[1] + sp[2] + sp[3] + P.RT, t, 0.003, 'sections add up');
}
// 82 elite men, a separate study (Healy et al. 2022, Table 4); running times without reaction
const avg = P.report(P.typical('M', 10.17, P.RT, 180), 0);
[[2, 2.82], [4, 4.67], [6, 6.45], [8, 8.21]].forEach(([i, t]) => near(avg.marks[i - 1], t, 0.055, i * 10 + 'm'));
near(avg.top, 11.39, 0.15, 'top speed'); near(avg.fade, 0.033, 0.0123, 'speed lost in the last 20m, within one standard deviation');
// Usain Bolt, 9.58, Berlin 2009 (Mackala and Mero 2013, Table 3)
const bolt = P.report([3.78 - 0.146, 2.53, 1.61, 1.66, 68], 0.146);
[1.89, 2.88, 3.78, 4.64, 5.47, 6.29, 7.11, 7.92, 8.75, 9.58].forEach((t, i) => near(bolt.marks[i], t, 0.035, 'Bolt ' + (i + 1) * 10 + 'm'));
near(bolt.top, 12.3, 0.15, 'Bolt top speed');
for (const sex of ['M', 'W']) near(Object.values(O.EVENTS[sex + '100'].w).reduce((a, b) => a + b), 1, 1e-9, 'weights');
// height and pattern shape the race but never the finish time
const run = (h, style) => P.plan({ sex: 'M', h, style }, 9.85), sum = (s) => s[0] + s[1] + s[2] + s[3];
assert(run(168)[0] < run(195)[0] && run(168)[3] > run(195)[3] && run(168)[4] < run(195)[4], 'shorter: quicker out, earlier peak, slower last 20m');
assert(run(180, -1)[0] < run(180, 1)[0] && P.report(run(180, -1)).fade > P.report(run(180, 1)).fade);
for (let t = 9.4; t < 13; t += 0.1) for (const sex of ['M', 'W']) for (const h of [145, 168, 213]) for (const style of [-1, 0, 1]) {
  const sp = P.plan({ sex, h, style }, t), r = P.report(sp, 0);
  near(sum(sp), t, 0.003, 'total'); near(r.marks[9], t, 0.004, 'finish'); assert(sp[4] >= 50 && sp[4] <= 80 && r.fade >= 0 && r.fade < 0.12, 'believable ' + [sex, h, style, t.toFixed(1), r.fade]);
  r.marks.forEach((x, i) => assert(Number.isFinite(x) && (!i || x > r.marks[i - 1])));
}

// ratings
const S = O.Game.newGame({ country: 'USA', seed: 9 }), a = S.athletes[S.squad[0]], ev = a.events[0], y = S.year, orig = JSON.stringify(a), r0 = A.eventRating(a, ev, y);
for (const k of O.ATTRS) for (const v of [30, 62, 99]) { A.setRating(a, k, v, y); near(A.attr(a, k, y), v, 0.06, k); }
assert(A.eventRating(a, ev, y) > r0, 'better ratings, faster athlete');
A.setRating(a, 'top', 500, y); near(A.attr(a, 'top', y), 99, 0.06, 'capped');
A.setChar(a, 'consistency', 5); A.setChar(a, 'mentality', 98); A.setChar(a, 'trait', 'Showboat'); A.setChar(a, 'trait', 'nonsense'); a.style = -0.5;
assert.deepStrictEqual([a.consistency, a.mentality, a.trait], [20, 98, 'Showboat']);
const b = O.Game.deserialize(O.Game.serialize(S)).athletes[a.id]; assert.deepStrictEqual([b.tune, b.char0, b.style, b.mentality], [a.tune, a.char0, a.style, a.mentality], 'saved and loaded');
const bad = JSON.parse(O.Game.serialize(S)); Object.assign(bad.athletes[a.id], { tune: { top: 'x', acc: 1e9 }, style: 'y', char0: { trait: 1 } });
const f = O.Game.deserialize(JSON.stringify(bad)).athletes[a.id]; assert(Number.isFinite(A.eventRating(f, ev, y)) && f.tune.acc === 99 && !('style' in f) && !f.char0, 'broken ratings are repaired');
A.resetRatings(a); assert.strictEqual(JSON.stringify(a), orig, 'back to original');

// real races carry splits that add up to the result
for (const e of ['M100', 'W100']) {
  const field = Object.values(S.athletes).filter((x) => x.events.includes(e)).slice(0, 8), R = O.Race.runRace(field, e, { rng: new O.RNG(4), year: y, formOf: () => 0 });
  for (const r of R.results) if (!r.status) near(sum(r.sp) + r.rt, r.t, 0.003, 'splits'); else assert(!r.sp);
}
const rts = []; for (let i = 0; i < 400; i++) for (const r of O.Race.runRace([S.athletes[S.squad[0]]], 'M100', { rng: new O.RNG(i + 1), year: y, formOf: () => 0 }).results) rts.push(r.rt);
near(rts.reduce((p, q) => p + q) / rts.length, 0.15, 0.015, 'mean reaction');
console.log('sprint ok: model matches published splits; ratings save, load and reset');
