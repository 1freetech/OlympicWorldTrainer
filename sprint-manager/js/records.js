/* Olympic World: Sprint Program - world, Olympic and national records. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});

  // Olympic records as of the end of 2026 (Paris 2024 was the last Games).
  const OLY = {
    M100: { t: 9.63, who: 'Usain Bolt (JAM)', year: 2012 }, M200: { t: 19.30, who: 'Usain Bolt (JAM)', year: 2008 },
    M400: { t: 43.03, who: 'Wayde van Niekerk (RSA)', year: 2016 }, M110H: { t: 12.91, who: 'Liu Xiang (CHN)', year: 2004 },
    M400H: { t: 45.94, who: 'Karsten Warholm (NOR)', year: 2021 }, W100: { t: 10.61, who: 'Elaine Thompson-Herah (JAM)', year: 2021 },
    W200: { t: 21.34, who: 'Florence Griffith Joyner (USA)', year: 1988 }, W400: { t: 48.17, who: 'Marileidy Paulino (DOM)', year: 2024 },
    W100H: { t: 12.26, who: 'Jasmine Camacho-Quinn (PUR)', year: 2021 }, W400H: { t: 50.37, who: 'Sydney McLaughlin-Levrone (USA)', year: 2024 },
    R4x100M: { t: 36.84, who: 'Jamaica', year: 2012 }, R4x100W: { t: 40.82, who: 'USA', year: 2012 },
    R4x400M: { t: 174.43, who: 'USA', year: 2024 }, R4x400W: { t: 195.17, who: 'Soviet Union', year: 1988 },
    R4x400X: { t: 187.41, who: 'USA', year: 2024 },
  };

  function init(state) {
    const r = { world: {}, oly: {}, nat: {} };
    for (const k in OSS.EVENTS) r.world[k] = Object.assign({ real: true }, OSS.EVENTS[k].wr);
    for (const k in OSS.RELAYS) if (OSS.RELAYS[k].wr) r.world[k] = Object.assign({ real: true }, OSS.RELAYS[k].wr);
    for (const k in OLY) r.oly[k] = Object.assign({ real: true }, OLY[k]);
    // National records before 2027 are estimated from each country's sprint depth: the game cannot
    // hold 45 countries' real record lists, so it labels these as pre-2027 estimates.
    for (const c of OSS.COUNTRIES) {
      r.nat[c.code] = {};
      for (const k in OSS.EVENTS) {
        const ev = OSS.EVENTS[k];
        const d = ev.sex === 'M' ? c.dM : c.dF;
        let t = OSS.Athlete.timeFor(k, 70 + 14 * d + 5.2 * 2.7) * 0.993;
        t = Math.max(t, ev.wr.t + 0.01 * (ev.dist / 100));
        r.nat[c.code][k] = { t: Math.round(t * 100) / 100, who: 'Pre-2027 record (estimated)', year: 2026, est: true };
      }
    }
    state.records = r;
    state.wrHistory = [];
  }

  function fmt(t) {
    if (t >= 60) { const m = Math.floor(t / 60); const s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); }
    return t.toFixed(2);
  }
  OSS.fmt = fmt;

  // Returns a list of record labels the mark set ('WR', 'OR', 'NR').
  function check(state, a, ev, t, wind, where, olympic) {
    if (wind !== null && wind !== undefined && wind > 2.0) return [];
    const out = [];
    const R = state.records;
    const who = a.name + ' (' + a.country + ')';
    if (R.world[ev] && t < R.world[ev].t) {
      const prev = R.world[ev];
      R.world[ev] = { t, who, id: a.id, year: state.year, where, player: !!a.player, prev };
      state.wrHistory.push({ ev, t, who, year: state.year, wk: state.wk, prev: prev.t, player: !!a.player });
      OSS.Game.news(state, (a.player ? '★ ' : '') + 'World record! ' + who + ' ran ' + fmt(t) + ' in the ' + OSS.EVENTS[ev].name + (OSS.EVENTS[ev].sex === 'W' ? ' (women)' : ' (men)') + ' at ' + where + '. The old mark was ' + fmt(prev.t) + '.', 'wr');
      out.push('WR');
      if (a.player) OSS.Game.earn(state, 150, 'World record bonus');
    }
    if (olympic && R.oly[ev] && t < R.oly[ev].t) { R.oly[ev] = { t, who, year: state.year, player: !!a.player }; out.push('OR'); }
    const nat = R.nat[a.country];
    if (nat && nat[ev] && t < nat[ev].t) {
      nat[ev] = { t, who: a.name, id: a.id, year: state.year, player: !!a.player, prev: nat[ev].prev ? { t: nat[ev].t, who: nat[ev].who, id: nat[ev].id, year: nat[ev].year } : nat[ev] };
      out.push('NR');
      if (a.country === state.country && a.player) { OSS.Game.earn(state, 10, 'National record bonus'); OSS.Game.news(state, 'National record for ' + a.name + ': ' + fmt(t) + ' in the ' + OSS.EVENTS[ev].name + '.', 'nr'); }
    }
    return out;
  }

  function checkRelay(state, country, rid, t, where, olympic, player) {
    const out = [];
    const R = state.records;
    if (R.world[rid] ? t < R.world[rid].t : true) {
      const prev = R.world[rid];
      R.world[rid] = { t, who: OSS.COUNTRY[country].name, year: state.year, player };
      if (prev) { state.wrHistory.push({ ev: rid, t, who: OSS.COUNTRY[country].name, year: state.year, prev: prev.t, player }); OSS.Game.news(state, 'World record in the ' + OSS.RELAYS[rid].name + ': ' + OSS.COUNTRY[country].name + ' ran ' + fmt(t) + ' at ' + where + '.', 'wr'); }
      out.push(prev ? 'WR' : 'WB');
    }
    if (olympic && (!R.oly[rid] || t < R.oly[rid].t)) { R.oly[rid] = { t, who: OSS.COUNTRY[country].name, year: state.year, player }; out.push('OR'); }
    return out;
  }

  OSS.Records = { init, check, checkRelay, OLY };
})(typeof window !== 'undefined' ? window : globalThis);
