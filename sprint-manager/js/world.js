/* Olympic World: Sprint Program - the world of computer-controlled athletes. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});
  const Ath = () => OSS.Athlete;

  // Peak quality for a new athlete from a country of given depth.
  function drawPeak(rng, depth, boost) {
    const mu = 70 + 14 * depth + (boost || 0);
    let z = rng.normal(0, 1);
    if (rng.chance(0.015)) z += rng.range(0.3, 1.0); // rare outliers: the generational talents
    return mu + 5.2 * z;
  }
  OSS.drawPeak = drawPeak;

  function poolSize(depth) { return Math.round(6 + depth * 36); }

  function newAI(rng, country, sex, year, ag) {
    const c = OSS.COUNTRY[country];
    const depth = sex === 'M' ? c.dM : c.dF;
    const a = Ath().create(rng, { sex, country, year, age: ag, peak: drawPeak(rng, depth) });
    a.aiDef = Math.max(0, rng.normal(0.8, 0.9));
    for (const k of OSS.ATTRS) a.def[k] = a.aiDef;
    return a;
  }

  function init(state, rng) {
    const all = [];
    for (const c of OSS.COUNTRIES) for (const sex of ['M', 'W']) {
      const n = poolSize(sex === 'M' ? c.dM : c.dF);
      for (let i = 0; i < n; i++) all.push(newAI(rng, c.code, sex, state.year, rng.int(18, 33)));
    }
    for (const a of all) state.athletes[a.id] = a;
    newSeasonAI(state, rng);
  }

  function activeList(state) { return Object.values(state.athletes).filter((a) => !a.retired); }

  // Each new season: peaking skill, indoor plans, injury lay-offs.
  function newSeasonAI(state, rng) {
    for (const a of activeList(state)) {
      if (a.player) continue;
      a.peakSkill = rng.normal(-0.2, 0.7);
      a.aiDef = Math.max(-0.3, a.aiDef * 0.6 + rng.normal(0.35, 0.7));
      for (const k of OSS.ATTRS) a.def[k] = a.aiDef;
      const c = OSS.COUNTRY[a.country];
      a.indoorSeason = !!(c.ind || c.region === 'NAM') && rng.chance(a.arch === 'quarter' || a.arch === 'lhurdler' ? 0.3 : 0.55);
      a.injury = null;
      a.layoff = null;
      if (rng.chance(0.17)) { const s = rng.int(2, 46); a.layoff = [s, s + rng.int(2, 10)]; }
    }
  }

  function aiAvailable(a, wk) { return !a.retired && !(a.layoff && wk >= a.layoff[0] && wk <= a.layoff[1]); }

  function recordMark(state, a, evId, t, wind, meetName, wk) {
    const legal = wind === null || wind === undefined || wind <= 2.0;
    if (!legal) return { legal };
    const sb = a.sb[evId];
    let isSB = false, isPB = false;
    if (sb === undefined || t < sb) { a.sb[evId] = t; isSB = true; }
    const pb = a.pb[evId];
    if (!pb || t < pb.t) { a.pb[evId] = a.player ? { t, year: state.year, meet: meetName } : { t, year: state.year }; isPB = true; }
    if (!a.qual) a.qual = {};
    if (wk >= 25 || wk === undefined) a.qual[evId] = Math.min(a.qual[evId] || 99, t);
    return { legal, isSB, isPB };
  }
  OSS.recordMark = recordMark;

  // Races at the many meetings not shown in the calendar, so that world lists fill realistically.
  function backgroundWeek(state, rng, formOf) {
    const wk = state.wk;
    const indoor = wk >= 3 && wk <= 10;
    const outdoor = wk >= 13 && wk <= 39;
    if (!indoor && !outdoor) return;
    for (const a of activeList(state)) {
      if (a.player || !aiAvailable(a, wk)) continue;
      if (indoor && !a.indoorSeason) continue;
      if (!rng.chance(indoor ? 0.32 : 0.28)) continue;
      const evs = a.events.filter((e) => !!OSS.EVENTS[e].indoor === indoor);
      if (!evs.length) continue;
      const ev = rng.chance(0.75) ? evs[0] : rng.pick(evs);
      const E = OSS.EVENTS[ev];
      let r = Ath().eventRating(a, ev, state.year) + formOf(a, ev) + rng.normal(0, 2.5 - 1.3 * a.consistency / 100);
      let t = Ath().timeFor(ev, r);
      const wind = E.wind ? OSS.Race.drawWind(rng, E, false) : null;
      if (wind !== null) t -= wind > 0 ? E.wind * wind : E.wind * 1.2 * wind;
      t = Math.round(t * 100) / 100;
      recordMark(state, a, ev, t, wind, 'Meeting', wk);
      OSS.Records.check(state, a, ev, t, wind, 'a meeting in ' + OSS.COUNTRY[a.country].name);
    }
  }

  // World list for an event this season (legal marks), best first.
  function list(state, evId, n) {
    const out = [];
    for (const a of activeList(state)) {
      const t = a.sb[evId];
      if (t !== undefined && a.sex === OSS.EVENTS[evId].sex) out.push({ a, t });
    }
    out.sort((x, y) => x.t - y.t);
    return n ? out.slice(0, n) : out;
  }

  // Reputation for invitations: best of this season's and last season's form in the event.
  function reputation(a, evId, year) {
    const sb = a.sb[evId];
    const last = a.seasons.length ? a.seasons[a.seasons.length - 1].sb[evId] : undefined;
    const best = Math.min(sb || 99, last || 99);
    const fromMark = best < 99 ? Ath().scoreFor(evId, best) : 0;
    const fromAbility = Ath().eventRating(a, evId, year) - 2;
    return Math.max(fromMark, fromAbility - (a.player ? 3 : 0));
  }

  // Close the season: store summaries, age everyone, retire, and bring in new talent.
  function rollover(state, rng) {
    const year = state.year;
    for (const a of activeList(state)) {
      a.seasons.push({ year, sb: Object.assign({}, a.sb), age: year - a.born });
      if (a.seasons.length > 30) a.seasons.shift();
      a.sb = {};
      a.qualPrev = a.qual || {};
      a.qual = {};
      if (!a.player && a.seasons.length > 2) a.seasons = a.seasons.slice(-2);
    }
    const ny = year + 1;
    for (const a of activeList(state)) {
      const ag = ny - a.born;
      if (a.player) continue;
      const main = a.events.find((e) => !OSS.EVENTS[e].indoor);
      const r = Ath().eventRating(a, main, ny);
      let p = 0;
      if (ag >= 29) p = 0.06 + 0.07 * (ag - 29);
      if (ag >= 24 && r < 74) p += 0.2;
      if (ag >= 38) p = 1;
      if (rng.chance(p)) retire(state, a);
    }
    // replenish each country pool to its size with 18 to 20 year olds
    const counts = {};
    for (const a of activeList(state)) if (!a.player) { const k = a.country + a.sex; counts[k] = (counts[k] || 0) + 1; }
    for (const c of OSS.COUNTRIES) for (const sex of ['M', 'W']) {
      const target = poolSize(sex === 'M' ? c.dM : c.dF);
      let have = counts[c.code + sex] || 0;
      while (have < target) {
        const a = newAI(rng, c.code, sex, ny, rng.int(18, 20));
        state.athletes[a.id] = a;
        have++;
      }
    }
  }

  function retire(state, a) {
    a.retired = true;
    const medals = a.medals || [];
    if (a.player || a.coached || medals.some((m) => m.tier >= 5 && m.place <= 3)) {
      state.legends.push({ id: a.id, name: a.name, sex: a.sex, country: a.country, born: a.born, player: !!(a.player || a.coached), pb: a.pb, medals: medals.filter((m) => m.tier >= 5 || a.player), retiredYear: state.year + 1 });
      if (state.legends.length > 600) state.legends = state.legends.filter((l) => l.player || l.medals.some((m) => m.tier >= 6)).slice(-600);
    }
    delete state.athletes[a.id];
  }
  OSS.retireAthlete = retire;

  OSS.World = { init, newSeasonAI, backgroundWeek, list, reputation, rollover, aiAvailable, newAI, activeList, poolSize };
})(typeof window !== 'undefined' ? window : globalThis);
