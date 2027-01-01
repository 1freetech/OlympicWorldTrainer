/* Olympic World: Sprint Program - the 100m, built on measured race splits. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // Published mean split times by performance level, from biomechanics reports at international championships:
  // Haugen et al. 2019, Sports Medicine - Open 5:44, Table 1. Columns: sprinters, 0-30m (with reaction), 30-60m, 60-80m, 80-100m.
  const LEVELS = {
    M: [[5, 3.82, 2.55, 1.68, 1.72], [7, 3.83, 2.60, 1.70, 1.75], [12, 3.85, 2.61, 1.73, 1.77], [21, 3.89, 2.62, 1.74, 1.79], [24, 3.95, 2.64, 1.75, 1.81]],
    W: [[4, 4.07, 2.82, 1.87, 1.90], [12, 4.10, 2.84, 1.88, 1.93], [5, 4.17, 2.85, 1.90, 1.95], [6, 4.17, 2.87, 1.92, 1.99], [6, 4.18, 2.89, 1.94, 2.01], [9, 4.20, 2.95, 1.98, 2.04]],
  };
  const RT = 0.146; // mean reaction of 82 elite men: Healy et al. 2022, J Sport Health Sci 11:75, Table 4
  // Straight-line fit: how long each section takes at a given 100m time, and its share of any time gained.
  const FIT = {};
  for (const sex in LEVELS) {
    const rows = LEVELS[sex].map(([n, ...s]) => ({ n, s, t: s.reduce((a, b) => a + b) })), N = rows.reduce((a, r) => a + r.n, 0), mean = (f) => rows.reduce((a, r) => a + r.n * f(r), 0) / N;
    const t = mean((r) => r.t), v = mean((r) => (r.t - t) ** 2);
    FIT[sex] = { t, at: [0, 1, 2, 3].map((i) => mean((r) => r.s[i])), share: [0, 1, 2, 3].map((i) => mean((r) => (r.t - t) * r.s[i]) / v) };
  }
  // Which abilities decide each section. Together with the shares above this gives the 100m ability weights.
  const USES = [{ start: 0.3, acc: 0.6, top: 0.1 }, { acc: 0.35, top: 0.65 }, { top: 0.95, send: 0.05 }, { top: 0.6, send: 0.4 }];
  for (const sex in FIT) { const w = {}; USES.forEach((u, i) => { for (const k in u) w[k] = (w[k] || 0) + u[k] * FIT[sex].share[i]; }); OSS.EVENTS[sex + '100'].w = w; }

  // Seconds per section for taller (+10 cm) runners at the same 100m time: slower out, faster late. Half of what separated
  // Usain Bolt (1.96 m) from the trend in Berlin 2009, because across the 82 men height barely differed between fast and slow.
  const TALL = [0.021, 0, -0.014, -0.007], FINISHER = [0.03, 0.01, -0.01, -0.03], HEIGHT = { M: 180, W: 168 };

  // Running time (reaction excluded) split into sections, plus the point of top speed: [0-30, 30-60, 60-80, 80-100, peak metres].
  // who: { sex, h: height in cm, style: -1 fast starter to 1 strong finisher, attr: ability lookup, slope: seconds per rating point }
  function plan(who, run) {
    // Beyond the measured range (much slower times, heights over 20 cm from average) the last known shape is kept.
    const F = FIT[who.sex], T = clamp(run + RT, F.t - 0.7, F.t + 0.8), tall = clamp(((who.h || HEIGHT[who.sex]) - HEIGHT[who.sex]) / 10, -2, 2), style = who.style || 0, w = OSS.EVENTS[who.sex + '100'].w;
    let R = 0; if (who.attr) for (const k in w) R += w[k] * who.attr(k);
    const s = F.at.map((m, i) => {
      let x = m + F.share[i] * (T - F.t) + TALL[i] * tall + FINISHER[i] * style;
      if (who.attr) { let r = 0; for (const k in USES[i]) r += USES[i][k] * who.attr(k); x -= F.share[i] * who.slope * clamp(r - R, -25, 25); }
      return x;
    });
    s[0] -= RT; const fix = run / s.reduce((a, b) => a + b);
    // Elite sprinters reach top speed between 50 and 80 m, the fastest at about 65 to 70 m.
    const peak = clamp(65 + (F.t - T) * 8 + tall * 2.5 + style * 7, 50, 80);
    return s.map((x) => Math.round(x * fix * 1000) / 1000).concat(Math.round(peak));
  }

  // Speed curve through those sections: speed builds towards v with time constant tau, then fades by k (m/s each second) after tp.
  function dist(c, t) { if (t <= 0) return 0; let d = c.v * (t - c.tau * (1 - Math.exp(-t / c.tau))); if (t > c.tp) d -= 0.5 * c.k * (t - c.tp) * (t - c.tp); return d; }
  function speed(c, t) { return Math.max(0, c.v * (1 - Math.exp(-t / c.tau)) - (t > c.tp ? c.k * (t - c.tp) : 0)); }
  function timeAt(c, d) { let t = d / 10 + 0.8; for (let i = 0; i < 12; i++) { const e = dist(c, t) - d; if (Math.abs(e) < 1e-6) break; t = Math.max(0.05, t - e / Math.max(1, speed(c, t))); } return t; }
  function curve(sp) {
    const run = sp[0] + sp[1] + sp[2] + sp[3], want = [sp[0], sp[0] + sp[1], sp[0] + sp[1] + sp[2]];
    const make = (tau, k) => {
      const c = { tau, k, v: 11, tp: 6, g: 1 };
      for (let i = 0; i < 6; i++) { c.tp = (sp[4] + c.v * tau) / c.v; const late = Math.max(0, run - c.tp); c.v = (100 + 0.5 * k * late * late) / (run - tau * (1 - Math.exp(-run / tau))); }
      return c;
    };
    const miss = (c) => want.map((t, i) => timeAt(c, [30, 60, 80][i]) - t);
    let tau = 1.17, k = 0.15;
    for (let n = 0; n < 5; n++) {
      const e = miss(make(tau, k)), a = miss(make(tau + 0.01, k)).map((x, i) => (x - e[i]) / 0.01), b = miss(make(tau, k + 0.01)).map((x, i) => (x - e[i]) / 0.01);
      const dot = (p, q) => p.reduce((s, x, i) => s + x * q[i], 0), A = dot(a, a) + 1e-5, B = dot(a, b), D = dot(b, b) + 1e-5, P = -dot(a, e), Q = -dot(b, e), det = A * D - B * B;
      tau = clamp(tau + (P * D - Q * B) / det, 0.8, 1.7); k = clamp(k + (A * Q - B * P) / det, 0.01, 0.6);
    }
    return make(tau, k);
  }
  // Cumulative times every 10 m (reaction rt added), top speed in m/s, and the fade: speed over the last 20 m against the
  // fastest 20 m before it, the way the studies measure it (3.3% on average for elite men).
  function report(sp, rt) {
    const c = curve(sp), marks = []; for (let d = 10; d <= 100; d += 10) marks.push(timeAt(c, d) + (rt || 0));
    const best = Math.min(marks[5] - marks[3], marks[6] - marks[4], marks[7] - marks[5]), top = Math.max(speed(c, c.tp), speed(c, timeAt(c, 100))); // the most extreme finishers never slow down
    return { curve: c, marks, top, peak: sp[4], fade: Math.max(0, 1 - best / (marks[9] - marks[7])) };
  }
  const typical = (sex, t, rt, h) => plan({ sex, h }, t - (rt || RT));

  OSS.Sprint = { LEVELS, FIT, RT, plan, curve, dist, speed, timeAt, report, typical };
})(typeof window !== 'undefined' ? window : globalThis);
