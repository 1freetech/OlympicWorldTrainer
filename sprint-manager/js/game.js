/* Olympic World: Sprint Program - game state, the weekly loop, meets, selection, money, scouting. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});
  const Ath = () => OSS.Athlete;
  const W = () => OSS.World;
  const fmt = (t) => OSS.fmt(t);

  let RNG = null; // live RNG; its state is saved in state.rngS
  function rng(state) { if (!RNG) RNG = new OSS.RNG(state.rngS); return RNG; }

  function news(state, text, kind) {
    state.news.unshift({ year: state.year, wk: state.wk, text, kind: kind || 'info' });
    if (state.news.length > 160) state.news.length = 160;
    if (state._weekNews) state._weekNews.push({ text, kind: kind || 'info' });
  }
  function earn(state, k, why) {
    state.prog.budget += k;
    state.prog.ledger.push({ year: state.year, wk: state.wk, k, why });
    if (state.prog.ledger.length > 80) state.prog.ledger.shift();
  }

  // ---------- new game ----------
  function newGame(opts) {
    const seed = (opts.seed >>> 0) || ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    RNG = new OSS.RNG(seed);
    OSS.setNextId(1);
    const c = OSS.COUNTRY[opts.country];
    const state = {
      v: 1, seed, rngS: seed, year: OSS.START_YEAR, wk: 1, country: c.code, coach: opts.coach || 'Head coach',
      prog: { budget: 0, staff: { coaching: 1, medical: 1, science: 0, scouting: 1, facilities: 1 }, fame: 0, cohesion: 0, ledger: [] },
      athletes: {}, squad: [], entries: {}, withdrawn: {}, results: {}, resultsOrder: [], news: [], dlPoints: {},
      champions: { worlds: {}, dl: {}, indoor: {} }, natResults: {}, worldRelays: {}, cohesion: {},
      history: { games: [], worlds: [], indoor: [] }, legends: [], prospects: [], seasons: [], over: false,
      lastRace: {}, autoManage: !!opts.autoManage, autoEntries: opts.autoEntries !== false, autoProgramme: !!opts.autoProgramme, quality: opts.quality || null, units: null,
    };
    state.science = opts.science !== false;
    OSS.Records.init(state);
    OSS.Lab.init(state);
    OSS.Wardrobe.init(state);
    W().init(state, RNG);
    // starting squad: a mix of a proven senior, two developing athletes and a junior
    const base = 66 + 14 * ((c.dM + c.dF) / 2);
    const mk = (sex, arch, ag, peakAdd, def) => {
      const a = Ath().create(RNG, { sex, arch, country: c.code, year: state.year, age: ag, peak: base + peakAdd + RNG.normal(0, 1.5), def, player: true });
      a.indoorSeason = !!c.ind && arch !== 'quarter' && arch !== 'lhurdler';
      a.signed = state.year; a.coached = true;
      state.athletes[a.id] = a; state.squad.push(a.id);
      return a;
    };
    mk('M', 'short', 24, 6, 1.2);
    mk('W', RNG.pick(['short', 'long']), 22, 9, 3);
    mk('M', RNG.pick(['quarter', 'hurdler']), 20, 10, 4.5);
    mk('W', RNG.pick(['quarter', 'lhurdler', 'hurdler']), 19, 12, 5.5);
    state.prog.budget = Math.round(funding(state) * 0.6);
    newSeason(state);
    news(state, 'You take charge of a sprint group in ' + c.name + '. The road runs through 24 Olympic Games, from Los Angeles 2028 to ' + OSS.LAST_YEAR + '.', 'big');
    state.rngS = RNG.s;
    return state;
  }

  function funding(state) {
    const c = OSS.COUNTRY[state.country];
    const lab = state.lab || { fundingCut: 0, integrity: 70 };
    return Math.round((90 + c.wealth * 420 + Math.min(320, state.prog.fame * 0.8)) * (1 - (lab.fundingCut || 0)) * (0.92 + lab.integrity / 900));
  }
  function costs(state) {
    let k = 0;
    for (const s in state.prog.staff) k += OSS.STAFF[s].cost[state.prog.staff[s]];
    for (const id of state.squad) k += stipend(state, state.athletes[id]);
    return Math.round(k);
  }
  function stipend(state, a) {
    const ev = Ath().mainEvent(a, false);
    return Math.round(8 + Math.max(0, W().reputation(a, ev, state.year) - 80) * 1.6);
  }
  function squadMax(state) { return 4 + 2 * state.prog.staff.facilities; }

  function newSeason(state) {
    const r = rng(state);
    state.cal = OSS.Calendar.build(state.year, state.seed);
    state.dlPoints = {};
    state.natResults = {};
    state.worldRelays = {};
    state.cohesion = {};
    for (const c of OSS.COUNTRIES) state.cohesion[c.code] = r.range(0.3, 0.75);
    W().newSeasonAI(state, r);
  }

  // ---------- form ----------
  function formOf(state) {
    return (a, ev) => {
      const indoorEv = OSS.EVENTS[ev] && OSS.EVENTS[ev].indoor;
      if (a.player) {
        let m = Ath().formMod(a) + (state.prog.staff.science >= 3 ? 0.4 : 0) + OSS.Lab.raceDayBoost(a) + ((state.prog.mods && state.prog.mods.taper) || 0) * (a.chronic > 2.8 && a.acute < 0.75 * a.chronic ? 1 : 0);
        if (indoorEv && state.prog.staff.facilities < 1 && !OSS.COUNTRY[state.country].ind) m -= 1.5;
        return m;
      }
      let m = Ath().aiFormMod(a, state.wk);
      if (indoorEv && !a.indoorSeason) m -= 2.5;
      return m;
    };
  }

  function squad(state) { return state.squad.map((id) => state.athletes[id]).filter(Boolean); }
  function domestic(state, country, sex) { return W().activeList(state).filter((a) => a.country === country && (!sex || a.sex === sex)); }

  function eventsOf(a, indoor) { return a.events.filter((e) => !!OSS.EVENTS[e].indoor === !!indoor); }
  function canRun(a, ev) {
    const E = OSS.EVENTS[ev];
    if (!E || E.sex !== a.sex) return false;
    if (a.events.includes(ev)) return true;
    // any athlete may try a related flat event
    return !E.hurdles || a.arch === 'hurdler' || a.arch === 'lhurdler';
  }

  // ---------- fields ----------
  function inRegion(m, c) {
    const C = OSS.COUNTRY[c];
    if (m.commonwealth) return C.cw;
    if (m.regions) return m.regions.includes(C.region);
    if (m.region) return C.region === m.region;
    return true;
  }

  function qualMark(a, ev) {
    const s = a.sb[ev];
    const p = a.qualPrev && a.qualPrev[ev];
    return Math.min(s === undefined ? 99 : s, p === undefined ? 99 : p, (a.qual && a.qual[ev]) || 99);
  }

  function available(state, a) {
    if (a.retired) return false;
    if (a.ban && state.year < a.ban.until) return false;
    if (a.player) return !a.injury;
    return W().aiAvailable(a, state.wk);
  }

  // Championship selection for one event. Returns athletes.
  function selectChamp(state, m, ev) {
    const E = OSS.EVENTS[ev];
    const major = m.type === 'olympics' || m.type === 'worlds';
    const indoorW = m.type === 'worldIndoor' || m.type === 'contIndoor';
    const all = W().activeList(state).filter((a) => a.sex === E.sex && available(state, a) && inRegion(m, a.country) && !state.withdrawn[m.id + ':' + a.id]);
    const markOf = (a) => indoorW ? (a.sb[ev] === undefined ? 99 : a.sb[ev]) : qualMark(a, ev);
    let cands = all.filter((a) => markOf(a) < 90 && (a.events.includes(ev) || (a.player && (state.entries[m.id] || {})[a.id] && state.entries[m.id][a.id].includes(ev))));
    cands.sort((x, y) => markOf(x) - markOf(y));
    const cap = indoorW ? 2 : 3;
    const quota = major ? E.quota : indoorW ? (m.type === 'worldIndoor' ? 32 : 30) : 36;
    const std = major ? E.std * (m.type === 'worlds' ? 1.002 : 1) : null;
    // which athletes hold a qualifying place before country caps
    const byCountry = {};
    for (const a of cands) (byCountry[a.country] = byCountry[a.country] || []).push(a);
    const rankOK = new Set();
    let cnt = 0;
    for (const a of cands) { const k = a.country; byCountry[k].__n = (byCountry[k].__n || 0) + 1; if (byCountry[k].__n <= cap) { cnt++; if (cnt <= quota) rankOK.add(a.id); } }
    const qualified = (a) => (std && markOf(a) <= std) || rankOK.has(a.id) || (!major && !indoorW);
    const picked = [];
    for (const k in byCountry) {
      const C = OSS.COUNTRY[k];
      let list = byCountry[k].filter(qualified);
      if (!major && !indoorW) {
        // continental fields: decent marks only
        list = list.filter((a) => Ath().scoreFor(ev, markOf(a)) > 64);
      }
      if (major && (C.policy === 'trials' || C.policy === 'champ')) {
        const order = (state.natResults[k] || {})[ev] || [];
        const pos = (a) => { const i = order.indexOf(a.id); return i < 0 ? 99 : i; };
        if (C.policy === 'trials') list.sort((x, y) => pos(x) - pos(y) || markOf(x) - markOf(y));
        else list.sort((x, y) => (pos(x) === 0 ? -1 : 0) - (pos(y) === 0 ? -1 : 0) || markOf(x) - markOf(y));
      }
      picked.push(...list.slice(0, cap));
    }
    // wildcards at the World Championships: defending champion and Diamond League winner
    if (m.type === 'worlds') {
      for (const id of [state.champions.worlds[ev], state.champions.dl[ev]]) {
        const a = id && state.athletes[id];
        if (a && available(state, a) && !picked.includes(a) && markOf(a) < 90) picked.push(a);
      }
    }
    picked.sort((x, y) => markOf(x) - markOf(y));
    return picked.slice(0, quota + 2);
  }

  function inviteField(state, m, ev, size) {
    const E = OSS.EVENTS[ev];
    const r = rng(state);
    const ent = state.entries[m.id] || {};
    const pool = W().activeList(state).filter((a) => a.sex === E.sex && available(state, a));
    const rep = (a) => W().reputation(a, ev, state.year);
    let ai = pool.filter((a) => !a.player && a.events.includes(ev));
    if (E.indoor) ai = ai.filter((a) => a.indoorSeason);
    if (m.type === 'dlfinal') {
      const pts = state.dlPoints[ev] || {};
      ai.sort((x, y) => (pts[y.id] || 0) - (pts[x.id] || 0) || rep(y) - rep(x));
    } else ai.sort((x, y) => rep(y) - rep(x) + r.normal(0, 2.2));
    const players = pool.filter((a) => a.player && ent[a.id] && ent[a.id].includes(ev));
    const field = [];
    const declined = [];
    const ranked = pool.filter((a) => a.events.includes(ev) || a.player).sort((x, y) => rep(y) - rep(x));
    for (const p of players) {
      const rank = ranked.indexOf(p) + 1;
      let ok;
      if (m.type === 'dlfinal') ok = ((state.dlPoints[ev] || {})[p.id] || 0) >= 1 && ai.slice(0, 8).filter((a) => ((state.dlPoints[ev] || {})[a.id] || 0) > ((state.dlPoints[ev] || {})[p.id] || 0)).length < 8;
      else if (m.type === 'ultimate') ok = rank <= 10;
      else ok = rank <= (m.type === 'tour' ? 30 : 22);
      if (ok) field.push(p); else declined.push(p);
    }
    for (const a of ai) { if (field.length >= size) break; if (r.chance(m.type === 'dlfinal' || m.type === 'ultimate' ? 0.92 : 0.62)) field.push(a); }
    for (const p of declined) news(state, p.name + ' did not get an invitation to the ' + E.name + ' at the ' + m.name + '. Meet organisers invite about the top 20 in the world.', 'warn');
    return field;
  }

  function nationalField(state, m, ev, size) {
    const E = OSS.EVENTS[ev];
    const ent = state.entries[m.id] || {};
    const rep = (a) => W().reputation(a, ev, state.year);
    let ai = domestic(state, m.country, E.sex).filter((a) => !a.player && available(state, a) && a.events.includes(ev));
    if (E.indoor) ai = ai.filter((a) => a.indoorSeason);
    ai.sort((x, y) => rep(y) - rep(x));
    const players = squad(state).filter((a) => available(state, a) && ent[a.id] && ent[a.id].includes(ev));
    return players.concat(ai.slice(0, Math.max(0, size - players.length)));
  }

  function openField(state, m, ev) {
    const E = OSS.EVENTS[ev];
    const r = rng(state);
    const ent = state.entries[m.id] || {};
    const players = squad(state).filter((a) => available(state, a) && ent[a.id] && ent[a.id].includes(ev));
    if (!players.length) return [];
    const lvl = players.reduce((s, a) => s + W().reputation(a, ev, state.year), 0) / players.length;
    const C = OSS.COUNTRY[state.country];
    let ai = W().activeList(state).filter((a) => !a.player && a.sex === E.sex && available(state, a) && a.events.includes(ev) && OSS.COUNTRY[a.country].region === C.region && Math.abs(W().reputation(a, ev, state.year) - lvl) < 6);
    if (E.indoor) ai = ai.filter((a) => a.indoorSeason);
    r.shuffle(ai);
    return players.concat(ai.slice(0, 8 - players.length));
  }

  // ---------- relays ----------
  function relayTeam(state, country, rid) {
    const pool = W().activeList(state).filter((a) => a.country === country && available(state, a));
    const legs = OSS.Race.pickRelay(pool, rid, state.year);
    if (!legs) return null;
    const f = formOf(state);
    const kind = rid.startsWith('R4x100') ? '100' : '400';
    const strength = -legs.reduce((s, a, i) => s + OSS.Race.legTime(a, kind, i, state.year, () => 0), 0);
    let coh = state.cohesion[country] || 0.5;
    if (country === state.country && legs.some((a) => a.player)) coh = Math.min(1, coh + state.prog.cohesion);
    coh = Math.min(1, coh + 0.04 * legs.filter((a) => a.trait === 'Team player').length);
    return { country, legs, strength, cohesion: coh };
  }

  function relayTeams(state, m, rid) {
    const countries = OSS.COUNTRIES.filter((c) => inRegion(m, c.code)).map((c) => c.code);
    let teams = countries.map((c) => relayTeam(state, c, rid)).filter(Boolean).sort((a, b) => b.strength - a.strength);
    if (m.type === 'olympics' || m.type === 'worlds') {
      const wr = state.worldRelays[rid] || [];
      const auto = teams.filter((t) => wr.slice(0, 14).includes(t.country));
      const rest = teams.filter((t) => !auto.includes(t));
      teams = auto.concat(rest).slice(0, 16);
    } else if (m.type === 'worldIndoor') teams = teams.slice(0, 6);
    else if (m.type === 'worldRelays') teams = teams.slice(0, 24);
    else teams = teams.slice(0, 12);
    return teams;
  }

  // ---------- meets ----------
  function quickNationals(state, m) {
    const r = rng(state);
    const f = formOf(state);
    const out = {};
    for (const ev of m.events) {
      const E = OSS.EVENTS[ev];
      const field = domestic(state, m.country, E.sex).filter((a) => !a.player && available(state, a) && a.events.includes(ev))
        .sort((x, y) => Ath().eventRating(y, ev, state.year) - Ath().eventRating(x, ev, state.year)).slice(0, 8);
      if (field.length < 2) continue;
      const race = OSS.Race.runRace(field, ev, { year: state.year, wk: state.wk, rng: r, formOf: f, level: 'champ', final: true });
      out[ev] = race.results.filter((x) => !x.status).map((x) => x.id);
      for (const x of race.results) if (!x.status) { const a = state.athletes[x.id]; OSS.recordMark(state, a, ev, x.t, race.wind, m.name, state.wk); }
    }
    state.natResults[m.country] = out;
  }

  const PRIZE = {
    olympics: [120, 75, 50, 15, 15, 15, 15, 15], worlds: [80, 50, 35, 10, 10, 10, 10, 10], worldIndoor: [40, 25, 15, 5, 5, 5, 5, 5],
    ultimate: [60, 30, 20, 10, 8, 6, 4, 2], dlfinal: [30, 12, 8, 6, 5, 4, 3, 2], dl: [10, 6, 4, 3, 2, 1.5, 1, 1], tour: [6, 4, 2, 1, 1, 0.5, 0.5, 0.5],
    cont: [15, 10, 6, 2, 1, 1, 1, 1], contIndoor: [10, 6, 4, 1, 1, 1, 1, 1], nat: [4, 2, 1], natIndoor: [2, 1, 0.5], nationalGames: [5, 3, 2], worldRelays: [12, 8, 5, 2, 2, 2, 2, 2],
  };
  const FAME = { olympics: [60, 35, 25, 6, 5, 4, 3, 2], worlds: [30, 18, 12, 3, 2, 2, 1, 1], worldIndoor: [10, 6, 4], ultimate: [12, 6, 4], dlfinal: [6, 3, 2], cont: [4, 2, 1], worldRelays: [3, 2, 1] };

  function medalLabel(p) { return p === 1 ? 'gold' : p === 2 ? 'silver' : 'bronze'; }

  function processMeet(state, m) {
    const r = rng(state);
    const f = formOf(state);
    if ((m.type === 'nat' || m.type === 'natIndoor' || m.type === 'nationalGames') && m.country !== state.country) {
      if (m.type === 'nat') quickNationals(state, m);
      return null;
    }
    if (m.type === 'nat' && m.country === state.country) state.natResults[m.country] = {};
    const level = m.major ? 'major' : m.champ || m.national ? 'champ' : 'meet';
    const store = { id: m.id, name: m.short || m.name, full: m.name, city: m.city, type: m.type, tier: m.tier, wk: m.wk, year: state.year, indoor: !!m.indoor, events: {}, relays: {} };
    let involved = false;
    for (const ev of m.events) {
      let field;
      if (m.champ && m.type !== 'ultimate') field = selectChamp(state, m, ev);
      else if (m.type === 'nat' || m.type === 'natIndoor' || m.type === 'nationalGames') field = nationalField(state, m, ev, m.trials || state.country === 'USA' ? 32 : 16);
      else if (m.type === 'open') field = openField(state, m, ev);
      else field = inviteField(state, m, ev, m.type === 'dlfinal' ? 8 : 9);
      if (!field || field.length < 2) continue;
      const hasPlayer = field.some((a) => a.player);
      const ctx = { year: state.year, wk: state.wk, rng: r, formOf: f, level, repechage: !!m.repechage, oneDay: m.type === 'olympics' && state.year === 2028 && ev === 'W100' };
      const res = (m.champ || m.national) ? OSS.Race.runRounds(field, ev, ctx) : (() => { const x = OSS.Race.runRace(field, ev, Object.assign({ final: true }, ctx)); return { ev, rounds: [{ name: 'Final', heats: [x] }], final: x }; })();
      // marks, records, medals
      for (const rd of res.rounds) for (const h of rd.heats) for (const x of h.results) {
        if (x.status) continue;
        const a = state.athletes[x.id];
        if (!a) continue;
        const mk = OSS.recordMark(state, a, ev, x.t, h.wind, m.name, state.wk);
        x.sb = mk.isSB; x.pb = mk.isPB;
        const rec = OSS.Records.check(state, a, ev, x.t, h.wind, (m.short || m.name), m.type === 'olympics');
        if (rec.length) x.rec = rec;
        if (a.player) {
          involved = true;
          a.raceLog.push({ year: state.year, wk: state.wk, meet: m.short || m.name, ev, round: rd.name, t: x.t, wind: h.wind, place: x.place, rec: rec.join(' ') || (mk.isPB ? 'PB' : mk.isSB ? 'SB' : '') });
          if (a.raceLog.length > 60) a.raceLog.shift();
          Ath().afterRace(a, r, state.prog, (b, name, w) => news(state, b.name + ' picked up a ' + name.toLowerCase() + ' racing at the ' + (m.short || m.name) + ' and is out for about ' + w + ' weeks.', 'injury'), m.name);
          state.lastRace[a.id] = state.wk;
        }
      }
      for (const rd of res.rounds) for (const h of rd.heats) for (const x of h.results) if (x.status) { const a = state.athletes[x.id]; if (a && a.player) { involved = true; news(state, a.name + ' was ' + (x.status === 'DQ' ? 'disqualified' : 'did not finish') + ' in the ' + OSS.EVENTS[ev].name + ' ' + rd.name.toLowerCase() + ' at the ' + (m.short || m.name) + '.', 'warn'); } }
      const fin = res.final.results;
      if (m.type === 'nat') state.natResults[state.country][ev] = fin.filter((x) => !x.status).map((x) => x.id).concat(res.rounds.length > 1 ? [] : []);
      if (m.dl) { const pts = (state.dlPoints[ev] = state.dlPoints[ev] || {}); fin.slice(0, 8).forEach((x, i) => { if (!x.status) pts[x.id] = (pts[x.id] || 0) + (8 - i); }); }
      if (m.type === 'dlfinal' && fin[0] && !fin[0].status) state.champions.dl[ev] = fin[0].id;
      if (m.type === 'worlds' && fin[0] && !fin[0].status) state.champions.worlds[ev] = fin[0].id;
      fin.forEach((x) => {
        if (x.status || !x.place) return;
        const a = state.athletes[x.id];
        if (!a) return;
        if (m.champ && x.place <= 3) a.medals.push({ year: state.year, meet: m.short || m.name, type: m.type, tier: m.tier, ev, place: x.place, t: x.t });
        if (m.major) a.champs = (a.champs || 0) + 1;
        if (a.player) {
          const pr = (PRIZE[m.type] || [])[x.place - 1];
          if (pr) earn(state, pr, (m.short || m.name) + ' ' + OSS.EVENTS[ev].name + ' place ' + x.place);
          const fm = (FAME[m.type] || [])[x.place - 1];
          if (fm) state.prog.fame += fm;
          if (m.champ && x.place <= 3 && m.tier >= 4) news(state, '🏅 ' + a.name + ' won ' + medalLabel(x.place) + ' in the ' + OSS.EVENTS[ev].name + ' at the ' + (m.short || m.name) + ' in ' + fmt(x.t) + '.', m.tier >= 5 ? 'big' : 'medal');
          else if (m.national && x.place === 1) news(state, a.name + ' is national champion in the ' + OSS.EVENTS[ev].name + ' (' + fmt(x.t) + ').', 'medal');
          else if (m.dl && x.place === 1) news(state, a.name + ' won the ' + OSS.EVENTS[ev].name + ' at the ' + m.name + ' in ' + fmt(x.t) + '.', 'medal');
        }
      });
      if (hasPlayer || m.major || m.type === 'ultimate' || m.type === 'dlfinal') {
        // keep only rounds that matter for display: the final always, earlier rounds when a player ran in them
        store.events[ev] = { rounds: res.rounds.filter((rd) => rd.name === 'Final' || rd.heats.some((h) => h.results.some((x) => x.player))).map((rd) => ({ name: rd.name, heats: rd.heats.filter((h) => rd.name === 'Final' || h.results.some((x) => x.player)) })) };
      }
    }
    // relays
    for (const rid of m.relays || []) {
      if (OSS.RELAYS[rid].fromYear && state.year < OSS.RELAYS[rid].fromYear) continue;
      const teams = relayTeams(state, m, rid);
      if (teams.length < 3) continue;
      const res = OSS.Race.runRelayRounds(teams, rid, { year: state.year, wk: state.wk, rng: r, formOf: f });
      const fin = res.final.results;
      if (m.type === 'worldRelays') state.worldRelays[rid] = fin.filter((x) => !x.status).map((x) => x.country);
      for (const rd of res.rounds) for (const h of rd.heats) for (const x of h.results) if (!x.status) { const rec = OSS.Records.checkRelay(state, x.country, rid, x.t, m.short || m.name, m.type === 'olympics', x.player); if (rec.length) x.rec = rec; }
      const hasPlayer = res.rounds.some((rd) => rd.heats.some((h) => h.results.some((x) => x.player)));
      fin.forEach((x) => {
        if (x.status || x.place > 3 || !m.champ) return;
        for (const rr of x.runners) { const a = state.athletes[rr.id]; if (a) a.medals.push({ year: state.year, meet: m.short || m.name, type: m.type, tier: m.tier, ev: rid, place: x.place, t: x.t, relay: true }); }
        if (x.player) {
          const pr = (PRIZE[m.type] || [])[x.place - 1]; if (pr) earn(state, pr, (m.short || m.name) + ' ' + OSS.RELAYS[rid].name);
          const fm = (FAME[m.type] || [])[x.place - 1]; if (fm) state.prog.fame += fm;
          news(state, '🏅 ' + OSS.COUNTRY[x.country].name + ' won ' + medalLabel(x.place) + ' in the ' + OSS.RELAYS[rid].name + ' at the ' + (m.short || m.name) + ' with ' + x.runners.filter((q) => q.player).map((q) => q.name).join(' and ') + ' running.', m.tier >= 5 ? 'big' : 'medal');
        }
      });
      if (hasPlayer) involved = true;
      if (hasPlayer || m.major) store.relays[rid] = { rounds: res.rounds.filter((rd) => rd.name === 'Final' || rd.heats.some((h) => h.results.some((x) => x.player))) };
    }
    if (m.major) recordHistory(state, m, store);
    if (involved) OSS.Lab.afterMeet(state, m, store, r);
    if (involved || m.major || Object.keys(store.events).length) {
      state.results[m.id] = store;
      state.resultsOrder.push(m.id);
      return store;
    }
    return null;
  }

  function recordHistory(state, m, store) {
    const h = { year: state.year, name: m.name, short: m.short || m.name, city: m.city, realHost: !!m.realHost, finals: {}, medals: {} };
    const tally = (c, p) => { const t = (h.medals[c] = h.medals[c] || [0, 0, 0]); t[p - 1]++; };
    for (const ev in store.events) {
      const fin = store.events[ev].rounds.find((r) => r.name === 'Final');
      if (!fin) continue;
      const res = fin.heats[0].results;
      h.finals[ev] = { wind: fin.heats[0].wind, top: res.map((x) => ({ id: x.id, name: x.name, country: x.country, t: x.t, place: x.place, status: x.status, player: x.player, rec: x.rec })) };
      res.forEach((x) => { if (x.place && x.place <= 3) tally(x.country, x.place); });
    }
    for (const rid in store.relays) {
      const fin = store.relays[rid].rounds.find((r) => r.name === 'Final');
      if (!fin) continue;
      const res = fin.heats[0].results;
      h.finals[rid] = { top: res.map((x) => ({ name: OSS.COUNTRY[x.country].name, country: x.country, t: x.t, place: x.place, status: x.status, player: x.player, runners: x.runners.map((q) => q.name), ids: x.runners.map((q) => q.id), rec: x.rec })) };
      res.forEach((x) => { if (x.place && x.place <= 3) tally(x.country, x.place); });
    }
    (m.type === 'olympics' ? state.history.games : m.type === 'worlds' ? state.history.worlds : state.history.indoor).push(h);
  }

  // ---------- entries and the auto manager ----------
  function setEntry(state, meetId, athId, evs) {
    const e = (state.entries[meetId] = state.entries[meetId] || {});
    if (evs === null || evs === undefined) delete e[athId]; else e[athId] = evs; // [] means "not racing"

  }

  function nextTarget(state, a) {
    // weeks until the next championship this athlete is likely to run
    let best = null;
    for (const m of state.cal) {
      if (m.wk < state.wk) continue;
      const ent = state.entries[m.id] && state.entries[m.id][a.id];
      const big = m.major || (m.type === 'nat' && m.country === state.country) || m.type === 'cont' || m.type === 'dlfinal';
      if (!big) continue;
      if (m.indoor && !a.indoorSeason) continue;
      if (m.type === 'cont' && !inRegion(m, state.country)) continue;
      if (!ent && !m.champ && !m.national && m.type !== 'dlfinal') continue;
      const d = m.wk - state.wk;
      if (best === null || d < best) best = d;
    }
    return best;
  }

  function autoEnter(state) {
    const wk = state.wk;
    for (const a of squad(state)) {
      if (a.injury) continue;
      for (const m of state.cal.filter((x) => x.wk === wk)) {
        if (state.entries[m.id] && state.entries[m.id][a.id]) continue;
        const indoor = !!m.indoor;
        if (indoor && !a.indoorSeason) continue;
        const evs = eventsOf(a, indoor);
        if (!evs.length) continue;
        const sinceLast = wk - (state.lastRace[a.id] || -9);
        const tgt = nextTarget(state, a);
        if ((m.type === 'nat' || m.type === 'natIndoor') && m.country === state.country) setEntry(state, m.id, a.id, evs.slice(0, indoor ? 1 : 2));
        else if ((m.type === 'dl' || m.type === 'tour') && sinceLast >= 2 && !(tgt !== null && tgt <= 1)) {
          const ev = evs.find((e) => m.events.includes(e));
          if (!ev) continue;
          const ranked = W().list(state, ev, 30).map((x) => x.a);
          const rep = W().reputation(a, ev, state.year);
          if (rep > 84 || ranked.includes(a)) setEntry(state, m.id, a.id, [ev]);
        } else if (m.type === 'dlfinal') setEntry(state, m.id, a.id, evs.filter((e) => m.events.includes(e)).slice(0, 1));
        else if (m.type === 'ultimate') setEntry(state, m.id, a.id, evs.slice(0, 1));
      }
    }
  }

  // An open meeting is available every week of the season for athletes who need races.
  function openMeetFor(state, week) {
    const wk = week || state.wk;
    const indoor = wk >= 3 && wk <= 10;
    const outdoor = wk >= 13 && wk <= 38;
    if (!indoor && !outdoor) return null;
    const id = state.year + '-open-' + wk;
    let m = state.cal.find((x) => x.id === id);
    if (!m) {
      const C = OSS.COUNTRY[state.country];
      m = { id, year: state.year, type: 'open', tier: 1, name: (indoor ? 'Indoor open meeting' : 'Open meeting') + ' (' + C.name + ')', wk, indoor, events: (indoor ? OSS.INDIV_INDOOR : OSS.INDIV_OUTDOOR).slice() };
      state.cal.push(m);
      state.cal.sort((a, b) => a.wk - b.wk || a.tier - b.tier);
    }
    return m;
  }

  function autoOpenMeets(state) {
    const m = openMeetFor(state);
    if (!m) return;
    for (const a of squad(state)) {
      if (a.injury) continue;
      if (m.indoor && !a.indoorSeason) continue;
      const already = state.cal.some((x) => x.wk === state.wk && x.id !== m.id && state.entries[x.id] && state.entries[x.id][a.id] && state.entries[x.id][a.id].length);
      if (already || (state.entries[m.id] && state.entries[m.id][a.id])) continue;
      const sinceLast = state.wk - (state.lastRace[a.id] || -9);
      const evs = eventsOf(a, m.indoor);
      if (!evs.length) continue;
      const early = state.wk >= 14 && state.wk <= 21;
      // races keep sharpness up and give qualifying marks
      if ((early && sinceLast >= 2) || sinceLast >= 4) setEntry(state, m.id, a.id, [evs[0]]);
    }
  }

  function autoProgramme(state) {
    const r = rng(state);
    // upgrades when the season budget allows
    if (state.wk === 42) {
      const order = ['coaching', 'medical', 'facilities', 'scouting', 'science'];
      for (const s of order) {
        const lv = state.prog.staff[s];
        if (lv >= 4) continue;
        const add = OSS.STAFF[s].cost[lv + 1] - OSS.STAFF[s].cost[lv];
        const gap = costs(state) + add - funding(state);
        if (state.prog.budget > OSS.STAFF[s].cost[lv + 1] * 0.5 + 60 + Math.max(0, gap) * 6) upgrade(state, s);
      }
    }
    if (state.wk === 43 && state.prospects.length) {
      const sorted = state.prospects.slice().sort((a, b) => b.est - a.est);
      for (const p of sorted) {
        if (state.squad.length >= squadMax(state)) {
          // release the weakest veteran to make room for a much better prospect
          const weakest = squad(state).filter((a) => Ath().age(a, state.year) >= 29).sort((x, y) => Ath().eventRating(x, Ath().mainEvent(x), state.year) - Ath().eventRating(y, Ath().mainEvent(y), state.year))[0];
          if (weakest && p.est > Ath().eventRating(weakest, Ath().mainEvent(weakest), state.year) + 3) release(state, weakest.id); else break;
        }
        if (state.prog.budget > p.fee + 40) sign(state, p.id);
      }
    }
  }

  // ---------- programme actions ----------
  function upgrade(state, s) {
    const lv = state.prog.staff[s];
    if (lv >= 4) return false;
    const fee = Math.round(OSS.STAFF[s].cost[lv + 1] * 0.5);
    if (state.prog.budget < fee) return false;
    earn(state, -fee, OSS.STAFF[s].name + ' upgrade to level ' + (lv + 1));
    state.prog.staff[s] = lv + 1;
    return true;
  }
  function downgrade(state, s) { if (state.prog.staff[s] > 0) state.prog.staff[s]--; }

  function release(state, id) {
    const a = state.athletes[id];
    if (!a) return;
    state.squad = state.squad.filter((x) => x !== id);
    a.player = false; a.aiDef = Math.max(0.5, Math.min(...Object.values(a.def))); a.peakSkill = 0; a.layoff = null;
    news(state, a.name + ' has left your group and will train elsewhere.', 'info');
  }

  function scout(state) {
    const r = rng(state);
    const c = OSS.COUNTRY[state.country];
    const lv = state.prog.staff.scouting;
    const n = 3 + lv * 2;
    state.prospects = [];
    for (let i = 0; i < n; i++) {
      const sex = r.chance(0.5) ? 'M' : 'W';
      const depth = sex === 'M' ? c.dM : c.dF;
      const ag = r.int(16, 19);
      const peak = OSS.drawPeak(r, depth, 0.5 * lv);
      const a = Ath().create(r, { sex, country: c.code, year: state.year + 1, age: ag, peak, def: 4 + r.range(0, 3), player: true });
      a.indoorSeason = !!c.ind && a.arch !== 'quarter' && a.arch !== 'lhurdler';
      const err = (5 - lv) * 1.3 * OSS.Lab.mods(state).scoutErr;
      const est = peak + r.normal(0, err);
      const fee = Math.round(Math.max(5, Math.min(140, 10 + (est - 78) * 4)));
      state.prospects.push({ id: a.id, a, est: Math.round(est * 10) / 10, err: Math.round(err * 10) / 10 + 1, fee, main: Ath().mainEvent(a) });
    }
    // a group that is nearly empty gets one prospect funded by the federation
    if (state.squad.length < 3 && state.prospects.length) { const p = state.prospects.slice().sort((x, y) => y.est - x.est)[0]; p.fee = 0; p.funded = true; }
    news(state, 'Your scouts have a list of ' + n + ' young prospects. You can sign them in the Programme tab until the end of December.', 'info');
  }

  function sign(state, pid) {
    const p = state.prospects.find((x) => x.id === pid);
    if (!p) return 'gone';
    if (state.squad.length >= squadMax(state)) return 'full';
    if (state.prog.budget < p.fee) return 'money';
    earn(state, -p.fee, 'Signed ' + p.a.name);
    p.a.signed = state.year; p.a.coached = true;
    state.athletes[p.a.id] = p.a;
    state.squad.push(p.a.id);
    state.prospects = state.prospects.filter((x) => x !== p);
    news(state, 'You signed ' + p.a.name + ' (' + (state.year + 1 - p.a.born) + ', ' + OSS.ARCH[p.a.arch].name.toLowerCase() + ').', 'info');
    return 'ok';
  }

  function altitudeCamp(state, id) {
    const a = state.athletes[id];
    const cost = OSS.Lab.mods(state).campCost;
    if (!a || state.prog.staff.facilities < 2 || state.prog.budget < cost || a.camp) return false;
    earn(state, -cost, 'Altitude camp for ' + a.name);
    a.camp = 5;
    return true;
  }
  function relayCamp(state) {
    if (state.prog.budget < 20 || state.prog.cohesion >= 0.3) return false;
    earn(state, -20, 'Relay camp');
    state.prog.cohesion = Math.min(0.35, state.prog.cohesion + 0.15);
    return true;
  }

  // ---------- season end ----------
  function seasonEnd(state) {
    OSS.Lab.seasonEnd(state, rng(state));
    const inc = funding(state), out = costs(state);
    earn(state, inc, 'Federation funding for ' + (state.year + 1));
    const spons = squad(state).reduce((s, a) => s + OSS.Lab.sponsorValue(state, a), 0);
    if (spons) earn(state, spons, 'Sponsorship for your athletes');
    earn(state, -out, 'Staff and athlete stipends');
    const sq = squad(state);
    const summary = { year: state.year, budget: state.prog.budget, medals: 0, golds: 0, athletes: sq.map((a) => ({ id: a.id, name: a.name, sb: Object.assign({}, a.sb) })) };
    for (const a of sq) for (const md of a.medals) if (md.year === state.year && md.tier >= 5) { summary.medals++; if (md.place === 1) summary.golds++; }
    state.seasons.push(summary);
    news(state, 'Season ' + state.year + ' closed. Funding of $' + inc + 'k came in and costs were $' + out + 'k, so your budget is now $' + Math.round(state.prog.budget) + 'k.', 'info');
    state.prog.fame *= 0.62;
    state.prog.cohesion *= 0.4;
    // the federation will not fund a programme that keeps losing money: staff cuts come first
    const order = ['science', 'scouting', 'facilities', 'medical', 'coaching'];
    let guard = 0;
    while ((state.prog.budget < 0 || (costs(state) > funding(state) * 1.05 && state.prog.budget < (costs(state) - funding(state)) * 3)) && guard++ < 20) {
      const s = order.slice().sort((x, y) => OSS.STAFF[y].cost[state.prog.staff[y]] - OSS.STAFF[x].cost[state.prog.staff[x]]).find((x) => state.prog.staff[x] > 0);
      if (!s) break;
      state.prog.staff[s]--;
      news(state, 'Budget pressure: ' + OSS.STAFF[s].name.toLowerCase() + ' was cut to level ' + state.prog.staff[s] + '.', 'warn');
    }
    if (state.prog.budget < 0) { news(state, 'The federation covered a $' + Math.round(-state.prog.budget) + 'k overspend this time.', 'warn'); state.prog.budget = 0; }
  }

  function rolloverPlayers(state) {
    const r = rng(state);
    for (const a of squad(state)) {
      const ag = state.year + 1 - a.born;
      let p = 0;
      if (ag >= 32) p = 0.12 + 0.12 * (ag - 32);
      if (a.injury && a.injury.weeks > 30 && ag >= 30) p += 0.4;
      if (ag >= 39) p = 1;
      if (r.chance(p)) {
        news(state, a.name + ' has retired at ' + (ag - 1) + ' with ' + a.medals.filter((m) => m.tier >= 5).length + ' global medals.', 'big');
        state.squad = state.squad.filter((x) => x !== a.id);
        OSS.retireAthlete(state, a);
      }
    }
    // the federation will not leave a group empty: it places its best unsigned prospects with you
    while (state.squad.length < 2 && state.prospects.length) {
      const p = state.prospects.slice().sort((x, y) => y.est - x.est)[0];
      p.fee = 0;
      sign(state, p.id);
      news(state, 'The federation placed ' + p.a.name + ' in your group so that it can carry on.', 'info');
    }
    // unsigned prospects go to other coaches and become domestic rivals
    for (const p of state.prospects) { p.a.player = false; p.a.aiDef = 2; state.athletes[p.a.id] = p.a; }
    state.prospects = [];
  }

  function pruneResults(state) {
    const keepYears = 2;
    for (const id of state.resultsOrder.slice()) {
      const r = state.results[id];
      if (!r) continue;
      if (r.year <= state.year - keepYears) { delete state.results[id]; }
    }
    state.resultsOrder = state.resultsOrder.filter((id) => state.results[id]);
    for (const k of Object.keys(state.entries)) if (+k.split('-')[0] < state.year) delete state.entries[k];
    for (const k of Object.keys(state.withdrawn)) if (+k.split('-')[0] < state.year) delete state.withdrawn[k];
  }

  // ---------- the weekly loop ----------
  function advance(state) {
    if (state.over) return { meets: [], news: [] };
    const r = rng(state);
    state._weekNews = [];
    const report = { year: state.year, wk: state.wk, meets: [] };
    OSS.Lab.tickWeek(state, r);
    state.prog.mods = OSS.Lab.mods(state);
    if (state.over) { state.rngS = r.s; return { year: state.year, wk: state.wk, meets: [], news: state._weekNews }; }
    if (state.autoManage || state.autoEntries) { autoEnter(state); autoOpenMeets(state); }
    if (state.autoManage || state.autoProgramme) autoProgramme(state);
    // national championships always get entries; big championships pick by selection
    for (const a of squad(state)) {
      if (a.plan && a.plan.auto) Object.assign(a.plan, Ath().autoPlan(a, state.wk, nextTarget(state, a)));
      const camp = a.camp > 0;
      Ath().trainWeek(a, state.year, state.wk, r, state.prog, (b, name, w, where) => {
        if (name) news(state, b.name + ' has a ' + name.toLowerCase() + ' from ' + where + ' and is out for about ' + w + ' weeks.', 'injury');
        else news(state, b.name + ' is back in full training.', 'info');
      });
      if (camp) { for (const k of OSS.ATTRS) a.def[k] = Math.max(-(0.15 * state.prog.staff.coaching), a.def[k] - 0.03 * state.prog.mods.campPower); a.camp--; }
    }
    state.prog.mods = OSS.Lab.mods(state);
    const thisWeek = state.cal.filter((m) => m.wk === state.wk);
    for (const m of thisWeek) {
      const s = processMeet(state, m);
      if (s) report.meets.push(s.id);
    }
    W().backgroundWeek(state, r, formOf(state));
    if (state.wk === 40) seasonEnd(state);
    if (state.wk === 41) scout(state);
    state.wk++;
    if (state.wk > 52) {
      if (state.year >= OSS.LAST_YEAR) {
        state.over = true;
        news(state, 'The ' + OSS.LAST_YEAR + ' season was the last. Your 96 years of Olympic sprinting are complete.', 'big');
      } else {
        rolloverPlayers(state);
        W().rollover(state, r);
        state.year++;
        state.wk = 1;
        pruneResults(state);
        newSeason(state);
        if (OSS.isOlympic(state.year)) news(state, 'Olympic year: ' + OSS.hostFor('oly', state.year, state.seed).city + ' ' + state.year + '. Qualifying marks count from late June last year.', 'big');
      }
    }
    report.news = state._weekNews;
    state._weekNews = null;
    state.rngS = r.s;
    return report;
  }

  // Advance until a meet with the player's athletes, a championship, or n weeks.
  function advanceUntil(state, stopFn, maxWeeks) {
    const reports = [];
    for (let i = 0; i < (maxWeeks || 60); i++) {
      const rep = advance(state);
      reports.push(rep);
      if (state.over || (stopFn && stopFn(rep))) break;
    }
    return reports;
  }

  // ---------- saving ----------
  function serialize(state) {
    const s = Object.assign({}, state, { _weekNews: undefined, nextId: OSS.getNextId() });
    return JSON.stringify(s, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v));
  }
  function deserialize(json) {
    const s = JSON.parse(json);
    OSS.setNextId(s.nextId || 100000);
    // older saves: add the science lab and athlete profiles
    if (s.science === undefined) s.science = true;
    OSS.Lab.init(s);
    const r0 = new OSS.RNG((s.seed ^ 0x9e3779b9) >>> 0);
    for (const id in s.athletes) { const a = s.athletes[id]; if (!a.heightCm) Object.assign(a, OSS.bio(r0, a.country, a.sex, a.arch, a.born)); }
    OSS.Wardrobe.init(s);
    RNG = new OSS.RNG(s.rngS);
    return s;
  }
  function resetRng(state) { RNG = new OSS.RNG(state.rngS); }

  OSS.Game = { newGame, advance, advanceUntil, news, earn, funding, costs, stipend, squadMax, squad, domestic, formOf, selectChamp, setEntry, nextTarget, upgrade, downgrade, release, sign, scout, altitudeCamp, relayCamp, serialize, deserialize, resetRng, openMeetFor, inRegion, qualMark, eventsOf, canRun, available, relayTeam, autoEnter, autoOpenMeets };
})(typeof window !== 'undefined' ? window : globalThis);
