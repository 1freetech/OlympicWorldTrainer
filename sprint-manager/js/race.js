/* Olympic World: Sprint Program - race simulation: single races, rounds, relays. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});
  const A = () => OSS.Athlete;

  function drawWind(rng, ev, indoor) {
    if (indoor || !ev.wind) return null;
    const w = rng.normal(0.5, 1.05);
    return Math.round(Math.max(-2.8, Math.min(3.6, w)) * 10) / 10;
  }

  // ctx: { year, wk, rng, formOf(a), level: 'meet'|'champ'|'major', final: bool, round: 0.., sameDay: n }
  function runRace(entrants, evId, ctx) {
    const ev = OSS.EVENTS[evId];
    const rng = ctx.rng;
    const wind = ctx.windOverride !== undefined ? ctx.windOverride : drawWind(rng, ev, ev.indoor);
    const out = [];
    // expected ratings decide who eases off in early rounds
    const base = entrants.map((a) => ({ a, r: A().eventRating(a, evId, ctx.year) + ctx.formOf(a, evId) }));
    const sorted = base.slice().sort((x, y) => y.r - x.r);
    const qualify = ctx.qualify || 0;
    for (const b of base) {
      const a = b.a;
      let r = b.r;
      const sd = 2.5 - 1.3 * a.consistency / 100;
      r += rng.normal(0, sd);
      if (ctx.level === 'major' && ctx.final) r += (a.mentality - 60) / 16 + Math.min(1, (a.champs || 0) * 0.15) - 0.6;
      else if (ctx.level === 'major') r += (a.mentality - 60) / 30;
      if (ctx.sameDay) r -= 0.35 * ctx.sameDay * (ev.dist >= 400 ? 2 : 1);
      if (ctx.level === 'major' && a.trait === 'Showboat') r += 0.5;
      // easing off when a qualifying place looks safe
      const rank = sorted.indexOf(b);
      if (qualify && rank < qualify - 1 && !ctx.final) r -= rng.range(0.6, 2.4) * (ctx.round === 0 ? 1.4 : 0.7);
      let t = A().timeFor(evId, r);
      // reaction time: part of the race time
      let rt = null, fs = false;
      if (ev.dist <= 400) {
        // measured reactions of elite men: 0.146 s on average, 0.136 for the faster third (Healy et al. 2022)
        rt = 0.1355 + (100 - A().talent(a, 'start')) * 0.0007 + rng.normal(0, 0.014);
        if (ev.dist >= 400) rt += 0.02;
        if (rt < 0.1 || rng.chance(0.006)) { fs = true; }
        rt = Math.max(0.1, rt);
        t += rt - (0.1525 + (ev.dist >= 400 ? 0.02 : 0));
      }
      if (wind !== null) {
        const k = ev.wind;
        t -= wind > 0 ? k * wind : k * 1.2 * wind;
      }
      let status = null;
      if (fs) status = 'DQ';
      else if (ev.hurdles && rng.chance(0.006 + (100 - A().talent(a, 'hurd')) * 0.0002)) status = rng.chance(0.5) ? 'DNF' : 'DQ';
      const row = { id: a.id, name: a.name, country: a.country, t: Math.round(t * 100) / 100, rt: rt ? Math.round(rt * 1000) / 1000 : null, status, player: !!a.player, h: a.heightCm, m: a.massKg };
      if (ev.dist === 100 && !ev.hurdles && !status) row.sp = A().planOf(a, evId, row.t - row.rt, ctx.year);
      out.push(row);
    }
    out.sort((x, y) => (x.status ? 1 : 0) - (y.status ? 1 : 0) || x.t - y.t);
    out.forEach((r, i) => { r.place = r.status ? null : i + 1; });
    // break exact ties in hundredths by thousandths, like photo finish
    return { ev: evId, wind, results: out };
  }

  function lanes(n, rng) {
    const order = [4, 5, 3, 6, 7, 2, 8, 1, 9];
    return order.slice(0, n);
  }

  // Split a field into heats, seeded serpentine by expected strength.
  function seedHeats(field, nHeats, evId, year, rng) {
    const s = field.slice().sort((x, y) => A().eventRating(y, evId, year) - A().eventRating(x, evId, year) + rng.normal(0, 1.5));
    const heats = Array.from({ length: nHeats }, () => []);
    s.forEach((a, i) => {
      const row = Math.floor(i / nHeats);
      const col = row % 2 === 0 ? i % nHeats : nHeats - 1 - (i % nHeats);
      heats[col].push(a);
    });
    return heats;
  }

  // Take Q by place in each heat, then q fastest losers, to fill `need` places.
  function qualifyFrom(heatResults, perHeat, need) {
    const Q = [], rest = [];
    for (const h of heatResults) {
      h.results.forEach((r) => {
        if (r.status) return;
        if (r.place <= perHeat) { Q.push(r); r.q = 'Q'; } else rest.push(r);
      });
    }
    rest.sort((a, b) => a.t - b.t);
    for (const r of rest) { if (Q.length >= need) break; r.q = 'q'; Q.push(r); }
    return Q.map((r) => r.id);
  }

  // Rounds format by field size and meet. Returns { rounds:[{name, heats:[race]}], final: race }.
  function runRounds(field, evId, ctx) {
    const byId = new Map(field.map((a) => [a.id, a]));
    const ev = OSS.EVENTS[evId];
    const rng = ctx.rng;
    const rounds = [];
    let cur = field.slice();
    const sameDay = ctx.oneDay ? 1 : 0;
    const run = (name, group, extra) => runRace(group, evId, Object.assign({}, ctx, extra));
    if (cur.length > 24) {
      // Round 1
      const nH = Math.ceil(cur.length / 8);
      const heats = seedHeats(cur, nH, evId, ctx.year, rng).map((g) => run('Round 1', g, { round: 0, qualify: 3 }));
      let semiIds;
      if (ctx.repechage && ev.dist >= 200) {
        rounds.push({ name: 'Round 1', heats });
        const auto = [];
        const repIds = [];
        heats.forEach((h) => h.results.forEach((r) => { if (!r.status && r.place <= 3) { auto.push(r.id); r.q = 'Q'; } else if (r.status !== 'DQ') repIds.push(r.id); }));
        const repField = repIds.map((id) => byId.get(id));
        const nR = Math.max(1, Math.ceil(repField.length / 8));
        const rep = seedHeats(repField, nR, evId, ctx.year, rng).map((g) => run('Repechage', g, { round: 1, qualify: 1 }));
        const repQ = qualifyFrom(rep, 1, Math.max(0, 24 - auto.length));
        rounds.push({ name: 'Repechage', heats: rep });
        semiIds = auto.concat(repQ).slice(0, 24);
      } else {
        const per = nH >= 6 ? 3 : 4;
        semiIds = qualifyFrom(heats, per, 24);
        rounds.push({ name: 'Round 1', heats });
      }
      cur = semiIds.map((id) => byId.get(id));
      const semis = seedHeats(cur, 3, evId, ctx.year, rng).map((g) => run('Semi-final', g, { round: 2, qualify: 2, sameDay }));
      rounds.push({ name: 'Semi-finals', heats: semis });
      cur = qualifyFrom(semis, 2, 8).map((id) => byId.get(id));
    } else if (cur.length > 9) {
      const nH = cur.length > 16 ? 3 : 2;
      const heats = seedHeats(cur, nH, evId, ctx.year, rng).map((g) => run('Heats', g, { round: 0, qualify: nH === 3 ? 2 : 3 }));
      rounds.push({ name: 'Heats', heats });
      cur = qualifyFrom(heats, nH === 3 ? 2 : 3, 8).map((id) => byId.get(id));
    }
    const fin = run('Final', cur, { round: 9, final: true, sameDay: sameDay * 2 });
    rounds.push({ name: 'Final', heats: [fin] });
    // assign lanes for display
    for (const rd of rounds) for (const h of rd.heats) { const L = lanes(h.results.length, rng); h.lanes = {}; h.results.slice().sort((a, b) => a.id - b.id).forEach((r, i) => { h.lanes[r.id] = L[i]; }); }
    return { ev: evId, rounds, final: fin };
  }

  // ---------- relays ----------
  function legTime(a, kind, leg, year, formOf) {
    if (kind === '100') {
      const ev = a.sex === 'M' ? 'M100' : 'W100';
      const t = A().timeFor(ev, A().eventRating(a, ev, year) + formOf(a, ev));
      return leg === 0 ? t + 0.05 : t * 0.9185;
    }
    const ev = a.sex === 'M' ? 'M400' : 'W400';
    const t = A().timeFor(ev, A().eventRating(a, ev, year) + formOf(a, ev));
    return leg === 0 ? t : t - (a.sex === 'M' ? 0.85 : 0.8);
  }

  // Pick the best runners from a country pool for a relay. Returns runners in leg order.
  function pickRelay(pool, relayId, year) {
    const R = OSS.RELAYS[relayId];
    const kind = relayId.startsWith('R4x100') ? '100' : '400';
    const scoreEv = (a) => kind === '100' ? (a.sex === 'M' ? 'M100' : 'W100') : (a.sex === 'M' ? 'M400' : 'W400');
    const usable = pool.filter((a) => !a.injury && !a.retired);
    const bySex = (s) => usable.filter((a) => a.sex === s).sort((x, y) => A().eventRating(y, scoreEv(y), year) - A().eventRating(x, scoreEv(x), year));
    const legs = [];
    if (R.sex === 'X') {
      const m = bySex('M').slice(0, 2), w = bySex('W').slice(0, 2);
      if (m.length < 2 || w.length < 2) return null;
      for (const s of R.legs) legs.push(s === 'M' ? m.shift() : w.shift());
    } else {
      const s = bySex(R.sex).slice(0, 4);
      if (s.length < 4) return null;
      if (kind === '100') {
        // best starter on leg 1, strongest bend runner on 3, fastest on anchor
        const byAcc = s.slice().sort((x, y) => A().talent(y, 'acc') + A().talent(y, 'start') - A().talent(x, 'acc') - A().talent(x, 'start'));
        const first = byAcc[0];
        const rest = s.filter((a) => a !== first).sort((x, y) => A().eventRating(y, scoreEv(y), year) - A().eventRating(x, scoreEv(x), year));
        legs.push(first, rest[2], rest[1], rest[0]);
      } else {
        const r = s.slice();
        legs.push(r[1], r[2], r[3], r[0]);
      }
    }
    return legs;
  }

  function runRelayRace(teams, relayId, ctx) {
    const kind = relayId.startsWith('R4x100') ? '100' : '400';
    const rng = ctx.rng;
    const out = [];
    for (const tm of teams) {
      let t = 0;
      const splits = [];
      tm.legs.forEach((a, i) => { const s = legTime(a, kind, i, ctx.year, ctx.formOf) + rng.normal(0, kind === '100' ? 0.06 : 0.22); splits.push(Math.round(s * 100) / 100); t += s; });
      const coh = tm.cohesion === undefined ? 0.5 : tm.cohesion;
      let status = null;
      if (kind === '100') {
        t += -(coh - 0.5) * 0.55 + rng.normal(0, 0.12) + 0.45 + (relayId === 'R4x100X' ? 0.5 : 0);
        if (rng.chance(0.03 * (1.6 - coh))) status = rng.chance(0.5) ? 'DNF' : 'DQ';
      } else {
        t += rng.normal(0, 0.3) + (relayId === 'R4x400X' ? 3.9 : relayId === 'R4x400W' ? 1.3 : 0.8);
        if (rng.chance(0.008)) status = 'DQ';
      }
      out.push({ country: tm.country, t: Math.round(t * 100) / 100, splits, runners: tm.legs.map((a) => ({ id: a.id, name: a.name, player: !!a.player, h: a.heightCm, m: a.massKg })), status, player: tm.legs.some((a) => a.player) });
    }
    out.sort((x, y) => (x.status ? 1 : 0) - (y.status ? 1 : 0) || x.t - y.t);
    out.forEach((r, i) => { r.place = r.status ? null : i + 1; });
    return { ev: relayId, relay: true, results: out };
  }

  function runRelayRounds(teams, relayId, ctx) {
    const rounds = [];
    let cur = teams.slice();
    if (cur.length > 8) {
      const rng = ctx.rng;
      const s = cur.slice().sort((a, b) => b.strength - a.strength);
      const h = [[], []];
      s.forEach((t, i) => h[(Math.floor(i / 2) % 2 === 0) ? i % 2 : 1 - (i % 2)].push(t));
      const heats = h.map((g) => runRelayRace(g, relayId, ctx));
      rounds.push({ name: 'Round 1', heats });
      const Q = [], rest = [];
      heats.forEach((ht) => ht.results.forEach((r) => { if (r.status) return; if (r.place <= 3) { r.q = 'Q'; Q.push(r); } else rest.push(r); }));
      rest.sort((a, b) => a.t - b.t);
      for (const r of rest) { if (Q.length >= 8) break; r.q = 'q'; Q.push(r); }
      const keep = new Set(Q.map((r) => r.country));
      cur = cur.filter((t) => keep.has(t.country));
    }
    const fin = runRelayRace(cur, relayId, ctx);
    rounds.push({ name: 'Final', heats: [fin] });
    return { ev: relayId, relay: true, rounds, final: fin };
  }

  OSS.Race = { runRace, runRounds, pickRelay, runRelayRace, runRelayRounds, drawWind, legTime };
})(typeof window !== 'undefined' ? window : globalThis);
