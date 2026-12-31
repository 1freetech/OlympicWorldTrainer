/* Olympic World: Sprint Program - the science lab: clean research, and the doping route with testing, retests and bans.
   Everything here is a game abstraction: programme names are generic and no dosing is modelled. Sanctions follow the
   shape of the World Anti-Doping Code (a 4-year ban for a first serious offence, a lifetime ban for a second, samples
   kept and retested for up to 10 years, results annulled from the date of the offence). */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});

  OSS.RESEARCH = [
    { id: 'biomech', name: 'Force plates and biomechanics', year: 2027, cost: 60, weeks: 8, desc: 'Every athlete develops 6% faster.' },
    { id: 'wearables', name: 'Load-monitoring wearables', year: 2027, cost: 40, weeks: 6, desc: 'Injury risk down 10%, and exact risk shown for every athlete.' },
    { id: 'nutrition', name: 'Performance nutrition lab', year: 2028, cost: 50, weeks: 6, desc: 'Injury risk down 6%.' },
    { id: 'recovery', name: 'Cryotherapy and recovery suite', year: 2028, cost: 80, weeks: 10, desc: 'Fatigue clears faster between sessions.' },
    { id: 'altitude', name: 'Altitude house', year: 2029, cost: 70, weeks: 10, desc: 'Altitude camps cost $8k and work 40% better.' },
    { id: 'sleep', name: 'Sleep science', year: 2031, cost: 45, weeks: 6, desc: 'Athletes sharpen a little faster.' },
    { id: 'aicoach', name: 'AI training planner', year: 2035, cost: 150, weeks: 14, desc: 'Automatic plans get 6% more out of training and taper better.' },
    { id: 'genomic', name: 'Genomic talent identification', year: 2040, cost: 160, weeks: 16, desc: 'Scouting estimates become 40% more accurate.' },
    { id: 'overspeed', name: 'Robotic overspeed training', year: 2048, cost: 220, weeks: 18, desc: 'Every athlete develops a further 5% faster.' },
    { id: 'regen', name: 'Regenerative tissue therapy', year: 2062, cost: 300, weeks: 20, desc: 'Injuries heal 30% faster.' },
    { id: 'bioage', name: 'Biological age monitoring', year: 2074, cost: 350, weeks: 22, desc: 'Athletes decline 15% more slowly after their peak.' },
  ];
  OSS.RESEARCH_BY = Object.fromEntries(OSS.RESEARCH.map((r) => [r.id, r]));

  // Doping programmes. boost: rating points per attribute at full level. det: chance a test finds it, before the
  // detection technology of the era is applied. health: health lost per week at full level.
  OSS.PROGRAMS = {
    anabolic: { name: 'Anabolic programme', year: 2027, boost: { acc: 2.4, top: 1.8, start: 1.0, send: 1.2 }, det: 0.035, ic: 0.035, health: 0.07, desc: 'Strength and power. The classic route, and the most tested for.' },
    blood: { name: 'Blood boosting', year: 2027, boost: { send: 2.2, endu: 3.0, top: 0.4 }, det: 0.02, ic: 0.025, passport: 0.002, health: 0.05, desc: 'Endurance for the 400m events. The athlete passport catches long use.' },
    stim: { name: 'Race-day stimulant', year: 2027, raceDay: 1.0, det: 0, ic: 0.07, health: 0.02, desc: 'A little extra on race day only. Only tested at competitions.' },
    gene: { name: 'Gene editing (muscle growth)', year: 2045, perm: { acc: 3.2, top: 2.6, send: 1.8 }, det: 0, ic: 0, geneTest: 2055, health: 0.03, desc: 'Permanent gains. Undetectable until gene tests arrive, then the edit can be found for life.' },
  };

  function tech(year) { return 1 + (year - 2027) * 0.02; }

  function init(state) {
    if (state.lab) return;
    state.lab = { done: {}, current: null, integrity: 70, strikes: 0, tests: [], archive: [], scandals: [], fundingCut: 0, fundingCutYears: 0 };
  }

  function mods(state) {
    init(state);
    const d = state.lab.done;
    return {
      rateMul: 1 + (d.biomech ? 0.06 : 0) + (d.overspeed ? 0.05 : 0),
      autoMul: d.aicoach ? 1.06 : 1,
      injMul: (d.wearables ? 0.9 : 1) * (d.nutrition ? 0.94 : 1),
      injWeeks: d.regen ? 0.7 : 1,
      fatDecay: d.recovery ? 0.48 : 0.55,
      sharpAdd: d.sleep ? 0.008 : 0,
      scoutErr: d.genomic ? 0.6 : 1,
      campCost: d.altitude ? 8 : 15,
      campPower: d.altitude ? 1.4 : 1,
      taper: d.aicoach ? 0.3 : 0,
    };
  }

  function startResearch(state, id) {
    init(state);
    const r = OSS.RESEARCH_BY[id];
    if (!r || state.lab.done[id] || state.lab.current || state.year < r.year) return 'no';
    if (state.prog.budget < r.cost) return 'money';
    OSS.Game.earn(state, -r.cost, 'Research: ' + r.name);
    state.lab.current = { id, weeks: r.weeks };
    return 'ok';
  }

  // ---------- doping programmes ----------
  function canDope(state, a) {
    if (!state.science) return 'off';
    if (a.trait === 'Principled') return 'refuses';
    if (a.ban && state.year < a.ban.until) return 'banned';
    return 'ok';
  }
  function setProgram(state, a, pid, level) {
    if (canDope(state, a) !== 'ok' && level > 0) return canDope(state, a);
    const P = OSS.PROGRAMS[pid];
    if (level > 0 && state.year < P.year) return 'notyet';
    a.dope = a.dope || { progs: {}, weeks: {}, since: {} };
    if (level > 0) {
      if (!a.dope.progs[pid]) { a.dope.since[pid] = state.year; a.dope.weeks[pid] = 0; }
      a.dope.progs[pid] = level;
      if (pid === 'gene' && !a.geneEdited) {
        a.geneEdited = { year: state.year, level };
        for (const k in P.perm) a.pot[k] += P.perm[k] * (level === 2 ? 1 : 0.55);
        if (state.year < (P.geneTest || 0)) OSS.Game.news(state, a.name + ' has had a gene edit. No test can find it yet, but one is expected around ' + P.geneTest + '.', 'warn');
      }
    } else if (a.dope.progs[pid]) {
      delete a.dope.progs[pid];
    }
    return 'ok';
  }
  function onPrograms(a) { return a.dope ? Object.keys(a.dope.progs) : []; }

  // Chance that one test finds the athlete's current programmes.
  function detectChance(state, a, inComp, year) {
    year = year || state.year;
    let miss = 1;
    for (const pid of onPrograms(a)) {
      const P = OSS.PROGRAMS[pid], L = a.dope.progs[pid];
      let p = (inComp ? P.ic : P.det) * tech(year) * (L === 2 ? 1 : 0.45);
      if (P.passport) p += Math.min(0.15, P.passport * (a.dope.weeks[pid] || 0)) * (L === 2 ? 1 : 0.5);
      miss *= 1 - p;
    }
    if (a.geneEdited && year >= OSS.PROGRAMS.gene.geneTest) miss *= 1 - 0.035 * tech(year) * (a.geneEdited.level === 2 ? 1 : 0.6);
    return 1 - miss;
  }

  function raceDayBoost(a) { return a.dope && a.dope.progs.stim ? OSS.PROGRAMS.stim.raceDay * (a.dope.progs.stim === 2 ? 1 : 0.5) : 0; }

  // A doping test on a squad athlete. Stores the sample for later retests.
  function test(state, a, rng, inComp, where) {
    init(state);
    const dirty = onPrograms(a).length > 0 || (a.geneEdited && true);
    const p = detectChance(state, a, inComp);
    const pos = dirty && rng.chance(p);
    state.lab.tests.push({ year: state.year, wk: state.wk, id: a.id, name: a.name, kind: inComp ? 'In competition' : 'Out of competition', where: where || '', result: pos ? 'Positive' : 'Negative' });
    if (state.lab.tests.length > 120) state.lab.tests.shift();
    if (dirty) state.lab.archive.push({ id: a.id, name: a.name, year: state.year, progs: Object.assign({}, a.dope ? a.dope.progs : {}), weeks: Object.assign({}, a.dope ? a.dope.weeks : {}), gene: a.geneEdited ? a.geneEdited.level : 0, retested: 0 });
    if (state.lab.archive.length > 400) state.lab.archive.shift();
    if (pos) sanction(state, a, firstYear(a), 'a positive ' + (inComp ? 'in-competition' : 'out-of-competition') + ' test' + (where ? ' at ' + where : ''));
    return pos;
  }
  function firstYear(a) {
    let y = 9999;
    if (a.dope) for (const k in a.dope.since) y = Math.min(y, a.dope.since[k]);
    if (a.geneEdited) y = Math.min(y, a.geneEdited.year);
    return y === 9999 ? null : y;
  }

  // Annul results from fromYear, ban the athlete, and hit the coach.
  function sanction(state, a, fromYear, how) {
    init(state);
    fromYear = Math.max(fromYear || state.year, state.year - 10);
    a.banCount = (a.banCount || 0) + 1;
    a.ban = { until: a.banCount >= 2 ? 9999 : state.year + 4, from: state.year };
    const lost = (a.medals || []).filter((m) => m.year >= fromYear);
    a.medals = (a.medals || []).filter((m) => m.year < fromYear);
    for (const ev in a.pb) if (a.pb[ev].year >= fromYear) delete a.pb[ev];
    for (const ev in a.sb) delete a.sb[ev];
    stripHistory(state, a.id, a.name, fromYear);
    revertRecords(state, a.id);
    if (a.dope) { a.dope.progs = {}; }
    const L = state.legends.find((l) => l.id === a.id);
    if (L) { L.medals = (L.medals || []).filter((m) => m.year < fromYear); L.banned = true; }
    const coachHit = a.player || a.coached;
    const text = a.name + ' (' + a.country + ') is banned ' + (a.ban.until === 9999 ? 'for life' : 'until ' + a.ban.until) + ' after ' + how + '. Results since ' + fromYear + ' are annulled' + (lost.length ? ', including ' + lost.length + ' medal' + (lost.length > 1 ? 's' : '') : '') + '.';
    OSS.Game.news(state, text, 'wr');
    state.lab.scandals.push({ year: state.year, id: a.id, name: a.name, country: a.country, player: !!coachHit, how, lost: lost.length, life: a.ban.until === 9999 });
    if (coachHit) {
      state.lab.strikes++;
      state.lab.integrity = Math.max(0, state.lab.integrity - 35);
      state.prog.fame = Math.max(0, state.prog.fame - 80);
      state.lab.fundingCut = 0.35; state.lab.fundingCutYears = 2;
      if (state.lab.strikes >= 3) {
        state.over = true; state.coachBanned = true;
        OSS.Game.news(state, 'The anti-doping authority has banned you from coaching for life after a third doping case in your group. Your career ends here.', 'big');
      } else OSS.Game.news(state, 'Your federation opens an inquiry into your group. Funding is cut by 35% for two seasons. ' + (3 - state.lab.strikes) + ' more case' + (state.lab.strikes === 2 ? '' : 's') + ' and you will be banned from coaching.', 'big');
    }
  }

  function stripHistory(state, id, name, fromYear) {
    for (const list of [state.history.games, state.history.worlds, state.history.indoor]) {
      for (const h of list) {
        if (h.year < fromYear) continue;
        let changed = false;
        for (const ev in h.finals) {
          const top = h.finals[ev].top;
          const hit = top.find((x) => (x.id === id) || (x.runners && x.ids && x.ids.includes(id)) || (!x.id && x.name === name));
          if (!hit || hit.status) continue;
          hit.status = 'DQ (doping)'; hit.place = null; changed = true;
          let p = 1;
          for (const x of top.slice().sort((a, b) => (a.status ? 1 : 0) - (b.status ? 1 : 0) || a.t - b.t)) {
            if (x.status) continue;
            const old = x.place; x.place = p++;
            if (old > 3 && x.place <= 3) upgradeMedal(state, h, ev, x);
            else if (old && old !== x.place && x.place <= 3) upgradeMedal(state, h, ev, x, old);
          }
        }
        if (changed) retally(h);
      }
    }
  }
  function upgradeMedal(state, h, ev, x, oldPlace) {
    const ids = x.ids || (x.id ? [x.id] : []);
    for (const id of ids) {
      const a = state.athletes[id] || state.legends.find((l) => l.id === id);
      if (!a) continue;
      a.medals = a.medals || [];
      const m = a.medals.find((md) => md.year === h.year && md.ev === ev && md.meet === h.short);
      if (m) m.place = x.place;
      else a.medals.push({ year: h.year, meet: h.short, type: 'reallocated', tier: h.name.startsWith('Games') ? 6 : 5, ev, place: x.place, t: x.t, upgraded: true });
      if (a.player || a.coached) OSS.Game.news(state, '🏅 ' + a.name + ' is upgraded to ' + ['gold', 'silver', 'bronze'][x.place - 1] + ' in the ' + (OSS.EVENTS[ev] || OSS.RELAYS[ev]).name + ' from ' + h.short + ' after a doping disqualification.', 'medal');
    }
  }
  function retally(h) {
    h.medals = {};
    for (const ev in h.finals) for (const x of h.finals[ev].top) if (x.place && x.place <= 3) { const t = (h.medals[x.country] = h.medals[x.country] || [0, 0, 0]); t[x.place - 1]++; }
  }
  function revertRecords(state, id) {
    const R = state.records;
    for (const ev in R.world) {
      let r = R.world[ev];
      while (r && r.id === id) r = r.prev;
      if (r !== R.world[ev]) { R.world[ev] = r || Object.assign({ real: true }, (OSS.EVENTS[ev] || OSS.RELAYS[ev]).wr); OSS.Game.news(state, 'The world record in the ' + (OSS.EVENTS[ev] || OSS.RELAYS[ev]).name + ' goes back to ' + OSS.fmt(R.world[ev].t) + '.', 'info'); }
    }
    for (const c in R.nat) for (const ev in R.nat[c]) { let r = R.nat[c][ev]; while (r && r.id === id) r = r.prev; if (r !== R.nat[c][ev] && r) R.nat[c][ev] = r; }
  }

  // ---------- the weekly tick ----------
  function tickWeek(state, rng) {
    init(state);
    OSS._year = state.year;
    const L = state.lab;
    if (L.current) {
      L.current.weeks--;
      if (L.current.weeks <= 0) { L.done[L.current.id] = state.year; OSS.Game.news(state, 'Research finished: ' + OSS.RESEARCH_BY[L.current.id].name + '. ' + OSS.RESEARCH_BY[L.current.id].desc, 'medal'); L.current = null; }
    }
    if (L.done.bioage) for (const a of OSS.Game.squad(state)) a.ageSlow = true;
    for (const a of OSS.Game.squad(state)) {
      if (a.health === undefined) a.health = 100;
      const progs = onPrograms(a);
      // programme effects build over a few weeks and fade when stopped
      const target = {};
      for (const pid of progs) {
        const P = OSS.PROGRAMS[pid], lv = a.dope.progs[pid];
        a.dope.weeks[pid] = (a.dope.weeks[pid] || 0) + 1;
        const ramp = Math.min(1, a.dope.weeks[pid] / 6);
        for (const k in P.boost || {}) target[k] = (target[k] || 0) + P.boost[k] * (lv === 2 ? 1 : 0.5) * ramp;
        a.health -= P.health * (lv === 2 ? 1 : 0.5);
      }
      a.boost = a.boost || {};
      for (const k of OSS.ATTRS) { const t = target[k] || 0; const c = a.boost[k] || 0; a.boost[k] = t > c ? t : c * 0.9; }
      if (!progs.length) a.health = Math.min(100, a.health + 0.04);
      if (a.geneEdited) a.health -= OSS.PROGRAMS.gene.health * 0.5;
      a.health = Math.max(5, a.health);
      if (a.health < 35 && rng.chance(0.004)) {
        OSS.Game.news(state, a.name + ' collapsed with a heart problem in training. Doctors have ended their career.', 'big');
        state.squad = state.squad.filter((x) => x !== a.id);
        OSS.retireAthlete(state, a);
        continue;
      }
      if (a.ban && state.year < a.ban.until) continue;
      // out-of-competition testing: the elite registered pool is tested far more often
      const rep = OSS.World.reputation(a, OSS.Athlete.mainEvent(a, false), state.year);
      if (rng.chance(rep >= 84 ? 0.11 : 0.03)) test(state, a, rng, false);
    }
  }

  // In-competition tests after a meeting: medallists at championships always, others at random.
  function afterMeet(state, m, store, rng) {
    if (!store || m.tier < 3) return;
    const tested = new Set();
    for (const ev in store.events) for (const rd of store.events[ev].rounds) for (const h of rd.heats) for (const x of h.results) {
      if (!x.player || tested.has(x.id)) continue;
      const a = state.athletes[x.id]; if (!a) continue;
      const must = rd.name === 'Final' && x.place && x.place <= (m.champ ? 3 : 1);
      if (must || rng.chance(0.2)) { tested.add(x.id); test(state, a, rng, true, m.short || m.name); }
    }
  }

  // Season end: retests of stored samples, whistleblowers, rival scandals, integrity.
  function seasonEnd(state, rng) {
    init(state);
    const L = state.lab;
    const olyYear = OSS.isOlympic(state.year);
    // samples are re-analysed with newer methods, most of all after an Olympic Games, for up to 10 years
    for (const s of L.archive) {
      if (state.year - s.year > 10 || s.caught) continue;
      if (!olyYear && rng.chance(0.75)) continue;
      const fake = { dope: { progs: s.progs, weeks: s.weeks }, geneEdited: s.gene ? { level: s.gene } : null };
      const p = detectChance(state, fake, false, state.year) * 0.8;
      s.retested++;
      if (rng.chance(p)) {
        s.caught = true;
        const a = state.athletes[s.id];
        if (a) sanction(state, a, s.year, 'a retest of a ' + s.year + ' sample');
        else {
          const lg = state.legends.find((l) => l.id === s.id);
          stripHistory(state, s.id, s.name, s.year); revertRecords(state, s.id);
          if (lg) { lg.medals = (lg.medals || []).filter((m) => m.year < s.year); lg.banned = true; }
          OSS.Game.news(state, 'A retest of a ' + s.year + ' sample from your former athlete ' + s.name + ' is positive. Their results from that year are annulled.', 'wr');
          L.strikes++; L.integrity = Math.max(0, L.integrity - 25); state.prog.fame = Math.max(0, state.prog.fame - 40);
          if (L.strikes >= 3) { state.over = true; state.coachBanned = true; OSS.Game.news(state, 'With a third doping case linked to your group, you are banned from coaching for life.', 'big'); }
        }
        for (const x of L.archive) if (x.id === s.id) x.caught = true;
      }
    }
    // whistleblowers: the more athletes involved, the more likely someone talks
    const doped = OSS.Game.squad(state).filter((a) => onPrograms(a).length);
    if (doped.length && rng.chance(0.03 * doped.length * (1 + doped.length * 0.2))) {
      OSS.Game.news(state, 'A former staff member has gone to the press about a doping programme in your group.', 'big');
      for (const a of doped) if (!state.over) sanction(state, a, firstYear(a), 'evidence from a whistleblower');
    }
    // integrity: clean seasons rebuild trust
    if (!doped.length) L.integrity = Math.min(100, L.integrity + 4); else L.integrity = Math.max(0, L.integrity - 4 * doped.length);
    if (L.fundingCutYears > 0) { L.fundingCutYears--; if (!L.fundingCutYears) L.fundingCut = 0; }
    // rival scandals: some past medallists are caught by retests too
    for (const h of state.history.games.concat(state.history.worlds)) {
      if (state.year - h.year > 8) continue;
      for (const ev in h.finals) for (const x of h.finals[ev].top) {
        if (!x.place || x.place > 3 || x.player || x.runners) continue;
        if (rng.chance(0.006)) {
          OSS.Game.news(state, x.name + ' (' + x.country + ') loses ' + (OSS.EVENTS[ev] ? OSS.EVENTS[ev].name : ev) + ' ' + ['gold', 'silver', 'bronze'][x.place - 1] + ' from ' + h.short + ' after a sample retest.', 'info');
          const a = x.id && state.athletes[x.id];
          if (a) { a.ban = { until: state.year + 4 }; a.medals = (a.medals || []).filter((m) => !(m.year === h.year && m.ev === ev)); }
          stripHistory(state, x.id || -1, x.name, h.year);
        }
      }
    }
  }

  function sponsorValue(state, a) {
    const ev = OSS.Athlete.mainEvent(a, false);
    const rep = OSS.World.reputation(a, ev, state.year);
    const recent = (a.medals || []).filter((m) => m.year >= state.year - 2 && m.tier >= 5).length;
    let v = Math.max(0, rep - 83) * 2.2 + recent * 8;
    if (a.trait === 'Media star') v *= 1.5;
    if (a.ban && state.year < a.ban.until) v = 0;
    v *= 0.6 + (state.lab ? state.lab.integrity : 70) / 175;
    return Math.round(v);
  }

  OSS.Lab = { init, mods, startResearch, setProgram, canDope, onPrograms, detectChance, raceDayBoost, test, sanction, tickWeek, afterMeet, seasonEnd, sponsorValue, tech };
})(typeof window !== 'undefined' ? window : globalThis);
