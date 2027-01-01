/* Olympic World: Sprint Program - athletes: generation, ability, ageing, training, injuries. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // Age effect in rating points (about 4.3 points = 1% of race time).
  // Rises steeply through the late teens, plateaus around the athlete's peak (25 to 27 in research on
  // elite sprinters), then declines and speeds up after 30.
  function ageCurve(age, peakAge) {
    const d = age - peakAge;
    if (d < 0) { const x = -d; return -(0.18 * x * x + 0.45 * x); }
    if (d <= 1.5) return 0;
    const x = d - 1.5;
    return -(0.18 * x * x + 0.35 * x);
  }
  const AGE_SENS = { acc: 1.0, top: 1.0, start: 0.9, send: 0.9, endu: 0.8, hurd: 0.65 };

  const ARCH = {
    short:   { name: 'Short sprinter', off: { acc: 1, top: 1, start: 0, send: -6, endu: -20, hurd: -30 }, M: ['M100', 'M200', 'M60'], W: ['W100', 'W200', 'W60'] },
    long:    { name: '200m specialist', off: { acc: -3, top: 1, start: -3, send: 2, endu: -9, hurd: -30 }, M: ['M200', 'M100'], W: ['W200', 'W100'] },
    quarter: { name: '400m runner', off: { acc: -8, top: -3, start: -8, send: 1, endu: 1, hurd: -30 }, M: ['M400', 'M400i', 'M200'], W: ['W400', 'W400i', 'W200'] },
    hurdler: { name: 'Sprint hurdler', off: { acc: 0, top: -2, start: 0, send: -6, endu: -20, hurd: 2 }, M: ['M110H', 'M60H'], W: ['W100H', 'W60H'] },
    lhurdler:{ name: '400m hurdler', off: { acc: -9, top: -4, start: -9, send: 0, endu: 1, hurd: 0 }, M: ['M400H', 'M400'], W: ['W400H', 'W400'] },
  };
  OSS.ARCH = ARCH;

  // Body, background and character. Heights and masses follow typical elite values by event group.
  const BODY = {
    M: { short: [179, 6, 24.4], long: [185, 5, 23.3], quarter: [186, 5, 22.6], hurdler: [188, 4, 23.2], lhurdler: [187, 5, 22.4] },
    W: { short: [166, 6, 21.6], long: [172, 5, 20.9], quarter: [174, 5, 20.4], hurdler: [171, 5, 21.0], lhurdler: [174, 5, 20.3] },
  };
  const TRAITS = [
    ['Workhorse', 'Trains harder than anyone: develops 8% faster.'],
    ['Lazy talent', 'Gifted but coasts in training: develops 10% slower.'],
    ['Principled', 'Will never take part in a doping programme.'],
    ['Win at all costs', 'Will take any edge offered, legal or not.'],
    ['Media star', 'Sponsors love them: worth half as much again.'],
    ['Team player', 'Lifts the relay squad: better baton exchanges.'],
    ['Quiet professional', 'Low-key and reliable.'],
    ['Showboat', 'Thrives on attention; a big crowd adds a little speed.'],
  ];
  OSS.TRAITS = Object.fromEntries(TRAITS);
  function bio(rng, country, sex, arch, birthYear) {
    const b = BODY[sex][arch];
    const h = Math.round(rng.normal(b[0], b[1]));
    const bmi = rng.normal(b[2], 0.9);
    const towns = (OSS.CITIES && OSS.CITIES[country]) || ['the capital'];
    const r = rng.next();
    const trait = r < 0.12 ? 'Workhorse' : r < 0.2 ? 'Lazy talent' : r < 0.34 ? 'Principled' : r < 0.44 ? 'Win at all costs' : r < 0.52 ? 'Media star' : r < 0.6 ? 'Team player' : r < 0.68 ? 'Showboat' : 'Quiet professional';
    return { heightCm: h, massKg: Math.round(bmi * (h / 100) * (h / 100)), hometown: rng.pick(towns), dob: { y: birthYear, m: rng.int(1, 12), d: rng.int(1, 28) }, leadLeg: rng.chance(0.6) ? 'Left' : 'Right', trait, health: 100, injHist: [] };
  }
  OSS.bio = bio;

  let NEXT_ID = 1;
  OSS.setNextId = (n) => { NEXT_ID = n; };
  OSS.getNextId = () => NEXT_ID;

  function makeName(rng, country, sex) {
    const pool = OSS.NAMES[OSS.COUNTRY[country].names] || OSS.NAMES.anglo;
    const first = rng.pick(sex === 'M' ? pool.m : pool.f);
    return first + ' ' + rng.pick(pool.s);
  }

  function age(a, year) { return year - a.born; }

  // How body size changes ability. Each ability has a best height (cm) and build (BMI) for men; women's sit lower.
  // Short and powerful suits the start, tall suits top speed, lean suits endurance, so the best size differs by event.
  // An athlete's talent already fits the body they came with (body0), so only changes from it count.
  const FIT = { start: [176, 24.5], acc: [177, 25], top: [186, 24.2], send: [187, 23], endu: [186, 21.8], hurd: [188, 23.4] };
  const FIT_W = [-13, -2.6];
  function misfit(sex, k, cm, kg) {
    const w = sex === 'W' ? FIT_W : [0, 0], x = (cm - FIT[k][0] - w[0]) / 10, y = (kg / ((cm / 100) * (cm / 100)) - FIT[k][1] - w[1]) / 2;
    return x * x + y * y;
  }
  // Size is one factor among many: the effect levels off at 4 rating points (about 1% of race time), however unusual the body.
  const toll = (m) => 4 * m / (m + 8);
  function bodyEffect(a, k) { return a.body0 ? toll(misfit(a.sex, k, a.body0[0], a.body0[1])) - toll(misfit(a.sex, k, a.heightCm, a.massKg)) : 0; }
  // The height and weight that suit an event best.
  const BEST = {};
  function bestBody(evId) {
    if (BEST[evId]) return BEST[evId];
    const ev = OSS.EVENTS[evId], w = ev.sex === 'W' ? FIT_W : [0, 0], cost = (h, b) => { let c = 0; for (const k in ev.w) c += ev.w[k] * toll(misfit(ev.sex, k, h, b * (h / 100) * (h / 100))); return c; };
    let h = 182 + w[0], b = 24 + w[1];
    for (let st = 4; st > 0.02; st /= 2) for (let i = 0; i < 8; i++) for (const [x, y] of [[st, 0], [-st, 0], [0, st / 4], [0, -st / 4]]) if (cost(h + x, b + y) < cost(h, b)) { h += x; b += y; }
    return (BEST[evId] = [h, b * (h / 100) * (h / 100)]);
  }
  // Seconds gained (negative) or lost in an event compared with the athlete's original size.
  function bodySeconds(a, evId, year) {
    if (!a.body0) return 0;
    return timeFor(evId, eventRating(a, evId, year)) - timeFor(evId, eventRating(Object.assign({}, a, { body0: null }), evId, year));
  }

  // ---------- ratings the player sets ----------
  // Abilities are stored as a change (tune) on top of natural talent, so training, ageing and injuries still work.
  // Character is stored directly, with the originals kept in char0.
  const CHAR = { consistency: [20, 98], mentality: [20, 98], durability: [15, 98], peakAge: [21, 32] };
  const talent = (a, k) => a.pot[k] + ((a.tune && a.tune[k]) || 0);
  function setRating(a, k, v, year) {
    a.tune = a.tune || {}; const old = a.tune[k] || 0; a.tune[k] = 0;
    const t = Math.round((clamp(v, 30, 99) - attr(a, k, year)) * 10) / 10; a.tune[k] = Number.isFinite(t) ? t : old;
    if (!a.tune[k]) delete a.tune[k]; if (!Object.keys(a.tune).length) delete a.tune;
  }
  function setChar(a, k, v) {
    if (!a.char0) a.char0 = { consistency: a.consistency, mentality: a.mentality, durability: a.durability, peakAge: a.peakAge, trait: a.trait };
    if (k === 'trait') { if (OSS.TRAITS[v]) a.trait = v; } else if (CHAR[k] && Number.isFinite(v)) a[k] = clamp(v, CHAR[k][0], CHAR[k][1]);
  }
  function resetRatings(a) { delete a.tune; delete a.style; if (a.char0) { Object.assign(a, a.char0); delete a.char0; } }
  function cleanRatings(a) {
    if (a.tune) { const t = {}; for (const k of OSS.ATTRS) if (Number.isFinite(a.tune[k]) && a.tune[k]) t[k] = clamp(a.tune[k], -99, 99); if (Object.keys(t).length) a.tune = t; else delete a.tune; }
    if (a.style !== undefined) { if (Number.isFinite(a.style) && a.style) a.style = clamp(a.style, -1, 1); else delete a.style; }
    if (a.char0) { const c = a.char0; if (!OSS.TRAITS[c.trait] || Object.keys(CHAR).some((k) => !Number.isFinite(c[k]))) delete a.char0; else for (const k in CHAR) setChar(a, k, Number.isFinite(a[k]) ? a[k] : c[k]); }
  }
  // How this athlete runs a 100m of a given running time (reaction excluded).
  function planOf(a, evId, run, year) { const ev = OSS.EVENTS[evId]; return OSS.Sprint.plan({ sex: a.sex, h: a.heightCm, style: a.style, slope: ev.t95 * ev.pct, attr: (k) => attr(a, k, year) }, run); }

  function attr(a, k, year) {
    let ac = ageCurve(age(a, year), a.peakAge) * AGE_SENS[k];
    if (ac < 0 && age(a, year) > a.peakAge && a.ageSlow) ac *= 0.85;
    if (ac < 0 && age(a, year) > a.peakAge && a.health !== undefined && a.health < 60) ac *= 1 + (60 - a.health) / 60;
    let v = a.pot[k] + ac - a.def[k] + ((a.boost && a.boost[k]) || 0);
    if (a.tune && a.tune[k]) v = a.tune[k] > 0 ? Math.max(v, Math.min(99, v + a.tune[k])) : v + a.tune[k];
    return v + bodyEffect(a, k);
  }

  // Human limits: gains above 92 come harder, so the best athletes cluster just under the world records
  // instead of running away from them, while depth below that level stays realistic.
  function soften(r) { return r <= 92 ? r : 92 + (r - 92) * 0.6; }
  function rawRating(a, evId, year) {
    const ev = OSS.EVENTS[evId];
    let r = 0;
    for (const k in ev.w) r += ev.w[k] * attr(a, k, year);
    return r;
  }
  function eventRating(a, evId, year) { return soften(rawRating(a, evId, year)); }

  function timeFor(evId, rating) {
    const ev = OSS.EVENTS[evId];
    return ev.t95 * (1 + ev.pct * (95 - rating));
  }
  function scoreFor(evId, t) {
    const ev = OSS.EVENTS[evId];
    return 95 - (t / ev.t95 - 1) / ev.pct;
  }

  // Build an athlete whose main event reaches `peak` rating at their peak age.
  function create(rng, o) {
    const sex = o.sex, arch = o.arch || rng.weighted(Object.keys(ARCH), (k) => ({ short: 34, long: 18, quarter: 22, hurdler: 15, lhurdler: 11 })[k]);
    const A = ARCH[arch];
    const main = A[sex][0];
    let peakAge = (sex === 'W' && (arch === 'quarter' || arch === 'long' || arch === 'lhurdler')) ? 26.8 : 25.6;
    if (arch === 'quarter' || arch === 'lhurdler') peakAge += 0.4;
    peakAge += rng.normal(0, 1.3);
    const pot = {};
    for (const k of OSS.ATTRS) pot[k] = o.peak + A.off[k] + rng.normal(0, 2.4);
    // shift so the main event rating hits the target exactly
    const tmp = { pot, def: { acc: 0, top: 0, send: 0, endu: 0, hurd: 0, start: 0 }, born: 0, peakAge: 0 };
    const shift = o.peak - rawRating(tmp, main, 0);
    for (const k of OSS.ATTRS) pot[k] += shift;
    const a = {
      id: NEXT_ID++,
      name: o.name || makeName(rng, o.country, sex),
      sex, country: o.country, arch, born: o.year - o.age, peakAge: +peakAge.toFixed(2),
      pot, def: {},
      ...bio(rng, o.country, sex, arch, o.year - o.age),
      consistency: clamp(Math.round(rng.normal(60, 15)), 20, 98),
      mentality: clamp(Math.round(rng.normal(60, 15)), 20, 98),
      durability: clamp(Math.round(rng.normal(58, 16)), 15, 98),
      events: A[sex].slice(),
      pb: {}, sb: {}, seasons: [], medals: [],
      injury: null, injCount: 0, wkSinceInj: 99,
      player: !!o.player, retired: false, champs: 0,
    };
    for (const k of OSS.ATTRS) a.def[k] = o.def !== undefined ? Math.max(0, o.def + rng.normal(0, o.def * 0.25)) : 0;
    if (o.player) initTrainingState(a);
    return a;
  }

  function initTrainingState(a) {
    a.plan = a.plan || { focus: 'general', load: 3, auto: true };
    a.acute = a.acute || 3; a.chronic = a.chronic || 3; a.fatigue = a.fatigue || 2;
    a.sharp = a.sharp === undefined ? 0.3 : a.sharp; a.robust = a.robust || 0.2;
    a.raceLog = a.raceLog || [];
  }

  function mainEvent(a, indoor) {
    if (!indoor) return a.events.find((e) => !OSS.EVENTS[e].indoor) || a.events[0];
    return a.events.find((e) => OSS.EVENTS[e].indoor) || null;
  }

  // ---------- training (player squad, weekly) ----------
  const LOAD_F = [0, 0.35, 0.65, 1, 1.25, 1.42];
  function trainability(ag) {
    if (ag < 20) return 1.25; if (ag < 23) return 1.0; if (ag < 26) return 0.75; if (ag < 29) return 0.5; return 0.35;
  }

  function injuryHazard(a, year, prog, weekLoad) {
    const ag = age(a, year);
    const acwr = a.acute / Math.max(0.5, a.chronic);
    let acwrF = 1;
    if (acwr < 0.8) acwrF = 1.15; else if (acwr > 1.5) acwrF = 2.6; else if (acwr > 1.3) acwrF = 1.6;
    let h = 0.0036;
    h *= 1.8 - 1.4 * a.durability / 100;
    h *= acwrF;
    h *= Math.pow(Math.max(0.2, weekLoad) / 3, 1.2);
    h *= 1 + Math.max(0, a.fatigue - 6) * 0.15;
    h *= 1 + Math.max(0, ag - 27) * 0.06;
    h *= 1 - 0.09 * (prog.staff.medical || 0);
    h *= 1 - 0.35 * (a.robust || 0);
    if (prog.mods) h *= prog.mods.injMul;
    if (a.health !== undefined && a.health < 75) h *= 1 + (75 - a.health) / 35;
    if (a.wkSinceInj < 10) h *= 1.8;
    return h;
  }

  function injure(a, rng, prog, log, where) {
    const t = rng.weighted(OSS.INJURIES, (x) => x.w);
    let weeks = rng.int(t.weeks[0], t.weeks[1]);
    weeks = Math.max(1, Math.round(weeks * (1 - 0.06 * (prog ? prog.staff.medical : 0)) * (prog && prog.mods ? prog.mods.injWeeks : 1)));
    a.injury = { name: t.name, weeks, total: weeks };
    (a.injHist = a.injHist || []).push({ name: t.name, weeks, where: where || '', year: OSS._year || 0 });
    if (a.injHist.length > 25) a.injHist.shift();
    a.injCount++;
    if (t.potLoss) for (const k of ['acc', 'top', 'send']) a.pot[k] -= t.potLoss * rng.range(0.5, 1);
    if (log) log(a, t.name, weeks, where);
    return a.injury;
  }

  function trainWeek(a, year, wk, rng, prog, log) {
    initTrainingState(a);
    const coach = prog.staff.coaching || 0;
    a.wkSinceInj++;
    if (a.injury) {
      a.injury.weeks -= (a.plan.focus === 'recovery' ? 1.25 : 1);
      for (const k of OSS.ATTRS) a.def[k] = Math.min(12, a.def[k] + 0.1);
      a.fatigue *= 0.5; a.sharp = Math.max(0, a.sharp - 0.04);
      a.acute = 0.6; a.chronic = a.chronic * 0.8 + 0.6 * 0.2;
      if (a.injury.weeks <= 0) { a.injury = null; a.wkSinceInj = 0; if (log) log(a, null, 0, 'recovered'); }
      return;
    }
    const f = OSS.FOCUS[a.plan.focus] || OSS.FOCUS.general;
    const load = clamp(a.plan.load | 0, 0, 5);
    const lf = LOAD_F[load];
    const ag = age(a, year);
    const L = load * f.fat;
    const eff = a.fatigue > 6 ? Math.max(0.3, 1 - (a.fatigue - 6) * 0.08) : 1;
    const traitMul = a.trait === 'Workhorse' ? 1.08 : a.trait === 'Lazy talent' ? 0.9 : 1;
    const rate = lf * trainability(ag) * (0.10 + 0.035 * coach) * eff * traitMul * (prog.mods ? prog.mods.rateMul * (a.plan.auto ? prog.mods.autoMul : 1) : 1);
    const floor = -(0.15 * coach);
    for (const k of OSS.ATTRS) {
      const w = f.dev[k] || 0;
      if (w > 0) a.def[k] = Math.max(floor, a.def[k] - w * rate);
      else if (a.plan.focus !== 'general' && a.plan.focus !== 'recovery') a.def[k] = Math.min(12, a.def[k] + 0.018);
      else if (a.plan.focus === 'recovery') a.def[k] = Math.min(12, a.def[k] + 0.03);
    }
    a.acute = L;
    a.chronic = a.chronic * 0.75 + L * 0.25;
    a.fatigue = a.fatigue * (prog.mods ? prog.mods.fatDecay : 0.55) + L * 0.6;
    a.sharp = clamp(a.sharp + f.sharp * (0.5 + lf * 0.5) - 0.01 + (prog.mods ? prog.mods.sharpAdd : 0), 0, 1);
    a.robust = clamp((a.robust || 0) + f.robust - 0.004, 0, 1);
    const h = injuryHazard(a, year, prog, L);
    if (rng.chance(h)) injure(a, rng, prog, log, 'training');
  }

  // Rating change from current form on race day (player squad).
  function formMod(a) {
    let m = -(1 - a.sharp) * 5 - Math.max(0, a.fatigue - 4.5) * 0.9;
    if (a.chronic > 2.8 && a.acute < 0.75 * a.chronic) m += Math.min(1.2, (a.chronic - 2.8) * 0.8); // taper bounce
    return m;
  }

  // Seasonal form for computer-controlled athletes: build in spring, peak July to early September.
  function aiFormMod(a, wk, rng) {
    let m;
    if (wk <= 3) m = -4; else if (wk <= 10) m = OSS.EVENTS[a.events[0]].indoor || a.events.some((e) => OSS.EVENTS[e].indoor && e === a.events[2]) ? -1.6 : -2.4;
    else if (wk <= 13) m = -3; else if (wk <= 18) m = -2.6; else if (wk <= 22) m = -1.6; else if (wk <= 26) m = -0.8;
    else if (wk <= 37) m = -0.25; else if (wk <= 40) m = -1.4; else m = -4;
    return m + (a.peakSkill || 0);
  }

  function afterRace(a, rng, prog, log, where) {
    if (!a.player) return;
    a.sharp = clamp(a.sharp + 0.04, 0, 1);
    a.fatigue += 0.8;
    let h = 0.007 * (1.8 - 1.4 * a.durability / 100) * (1 + Math.max(0, a.fatigue - 6) * 0.15) * (1 - 0.09 * prog.staff.medical);
    if (a.wkSinceInj < 10) h *= 1.8;
    if (rng.chance(h)) injure(a, rng, prog, log, where);
  }

  // Suggested plan for the auto coach, by week of season and athlete type.
  function autoPlan(a, wk, nextBig) {
    const four = a.arch === 'quarter' || a.arch === 'lhurdler';
    const hurd = a.arch === 'hurdler' || a.arch === 'lhurdler';
    const doesIndoor = !!a.indoorSeason;
    if (a.injury) return { focus: 'recovery', load: 1 };
    if (a.fatigue > 7.5) return { focus: 'recovery', load: 1 };
    if (nextBig !== null && nextBig <= 1) return { focus: 'race', load: 2 };
    if (nextBig !== null && nextBig <= 3) return { focus: 'race', load: 3 };
    if (wk >= 40 && wk <= 41) return { focus: 'recovery', load: 1 };
    if (wk >= 42 || wk <= 1) return { focus: 'general', load: 4 };
    if (wk <= 3) return { focus: 'power', load: 4 };
    if (wk <= 10) return doesIndoor ? { focus: hurd ? 'hurdles' : 'speed', load: 3 } : { focus: four ? 'lactic' : 'power', load: 4 };
    if (wk <= 12) return { focus: 'general', load: 3 };
    if (wk <= 17) return { focus: four ? 'speedEnd' : (hurd ? 'hurdles' : 'speed'), load: 4 };
    if (wk <= 22) return { focus: four ? (wk % 2 ? 'lactic' : 'speedEnd') : (hurd ? (wk % 2 ? 'hurdles' : 'speed') : (wk % 2 ? 'speed' : 'speedEnd')), load: 4 };
    return { focus: four ? 'speedEnd' : (hurd ? 'hurdles' : 'speed'), load: 3 };
  }

  OSS.Athlete = { CHAR, talent, setRating, setChar, resetRatings, cleanRatings, planOf, bodyEffect, bestBody, bodySeconds, soften, rawRating, ageCurve, age, attr, eventRating, timeFor, scoreFor, create, initTrainingState, mainEvent, trainWeek, formMod, aiFormMod, afterRace, injure, injuryHazard, autoPlan, makeName, LOAD_F, trainability };
})(typeof window !== 'undefined' ? window : globalThis);
