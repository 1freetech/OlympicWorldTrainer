/* Olympic World: Sprint Program - the season calendar for any year from 2027 to 2120. */
(function (G) {
  const OSS = (G.OSS = G.OSS || {});

  const isOlympic = (y) => y >= OSS.FIRST_GAMES && y <= OSS.LAST_YEAR && (y - OSS.FIRST_GAMES) % 4 === 0;
  OSS.isOlympic = isOlympic;

  // Host city for any championship in any year. Real hosts where announced, then a seeded draw.
  function hostFor(kind, y, seed) {
    const real = kind === 'oly' ? OSS.OLYMPIC_HOSTS[y] : kind === 'worlds' ? OSS.WORLDS_HOSTS[y] : OSS.INDOOR_HOSTS[y];
    if (real) return real;
    const list = kind === 'oly' ? OSS.FUTURE_OLY_CITIES : kind === 'worlds' ? OSS.FUTURE_WORLDS_CITIES : OSS.FUTURE_INDOOR_CITIES;
    const rng = new OSS.RNG((seed ^ (y * 2654435761)) >>> 0);
    // avoid repeating the previous edition's city
    let city = list[Math.floor(rng.next() * list.length)];
    const prev = kind === 'oly' ? y - 4 : y - 2;
    if (prev >= 2027) {
      const p = hostFor(kind, prev, seed).city;
      if (p === city) city = list[(list.indexOf(city) + 7) % list.length];
    }
    return { city, real: false };
  }
  OSS.hostFor = hostFor;

  function weekDate(y, wk, day) {
    const d = new Date(Date.UTC(y, 0, 1 + (wk - 1) * 7 + (day || 0)));
    return d;
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  OSS.weekLabel = (y, wk) => { const d = weekDate(y, wk, 4); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
  OSS.monthOf = (y, wk) => MONTHS[weekDate(y, wk, 4).getUTCMonth()];

  function phaseOf(wk) {
    if (wk <= 2) return 'General preparation';
    if (wk <= 10) return 'Indoor season';
    if (wk <= 13) return 'Spring preparation';
    if (wk <= 22) return 'Early outdoor season';
    if (wk <= 38) return 'Championship season';
    if (wk <= 41) return 'Transition';
    return 'General preparation';
  }
  OSS.phaseOf = phaseOf;

  function pickEvents(rng, pool, n) { return rng.shuffle(pool.slice()).slice(0, n).sort((a, b) => pool.indexOf(a) - pool.indexOf(b)); }

  function build(y, seed) {
    const rng = new OSS.RNG((seed * 31 + y * 7919) >>> 0);
    const oly = isOlympic(y);
    const meets = [];
    let n = 0;
    const add = (m) => { m.id = y + '-' + (++n); m.year = y; meets.push(m); return m; };
    const IND = OSS.INDIV_OUTDOOR, INDI = OSS.INDIV_INDOOR;
    const allRelays = ['R4x100M', 'R4x100W', 'R4x400M', 'R4x400W', 'R4x400X'];

    // Indoor season
    for (const t of OSS.INDOOR_TOUR) add({ type: 'tour', tier: 2, name: t.name, city: t.city, wk: t.wk, indoor: true, events: pickEvents(rng, INDI, 4), invite: true });
    for (const c of OSS.COUNTRIES) if (c.ind) add({ type: 'natIndoor', tier: 3, name: c.ind, country: c.code, wk: 8, indoor: true, events: INDI.slice(), national: true });
    if (y % 2 === 0) {
      const h = hostFor('indoor', y, seed);
      add({ type: 'worldIndoor', tier: 5, name: 'World Athletics Indoor Championships', city: h.city, realHost: h.real, wk: 10, indoor: true, events: INDI.slice(), relays: ['R4x400M', 'R4x400W'], champ: true, major: true });
    } else {
      add({ type: 'contIndoor', tier: 4, region: 'EUR', name: 'European Athletics Indoor Championships', wk: 10, indoor: true, events: INDI.slice(), champ: true });
    }

    // Outdoor: southern hemisphere and early nationals happen in their real months
    for (const c of OSS.COUNTRIES) {
      const wk = oly && c.nat.olyWk ? c.nat.olyWk : c.nat.wk;
      const name = oly && c.nat.olyName ? c.nat.olyName : c.nat.name;
      add({ type: 'nat', tier: 3, name, country: c.code, wk, events: IND.slice(), national: true, trials: oly && c.policy === 'trials' });
    }
    if (oly || y % 2 === 1) add({ type: 'worldRelays', tier: 4, name: 'World Athletics Relays', city: oly ? 'Nassau' : 'Gaborone', wk: oly ? 17 : 18, events: [], relays: allRelays.concat(y >= 2028 ? ['R4x100X'] : []), champ: true });

    // Diamond League style circuit
    let worldsWk = null;
    if (!oly && y % 2 === 1) worldsWk = (OSS.WORLDS_HOSTS[y] && OSS.WORLDS_HOSTS[y].wk) || 33;
    const olyWk = oly ? ((OSS.OLYMPIC_HOSTS[y] && OSS.OLYMPIC_HOSTS[y].wk) || 31) : null;
    const busy = (wk) => (olyWk && wk >= olyWk - 1 && wk <= olyWk + 1) || (worldsWk && wk >= worldsWk - 1 && wk <= worldsWk);
    const finalWk = worldsWk && worldsWk >= 36 ? 35 : 36;
    for (const d of OSS.DL_MEETS) {
      if (busy(d.wk) || d.wk >= finalWk) continue;
      add({ type: 'dl', tier: 4, name: d.name, city: d.city, wk: d.wk, events: pickEvents(rng, IND, 7), invite: true, dl: true });
    }
    add({ type: 'dlfinal', tier: 4, name: 'Diamond League Final', city: y % 2 ? 'Zurich' : 'Brussels', wk: finalWk, events: IND.slice(), invite: true, dl: true });

    // Continental and multi-sport games
    if (y % 2 === 0) {
      add({ type: 'cont', tier: 4, region: 'EUR', name: 'European Athletics Championships', wk: oly ? 24 : 33, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
      add({ type: 'cont', tier: 4, region: 'AFR', name: 'African Championships', wk: 26, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
      add({ type: 'cont', tier: 4, region: 'OCE', name: 'Oceania Championships', wk: 23, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
      if (!oly) add({ type: 'cont', tier: 4, region: 'NAM', name: 'NACAC Championships', wk: 33, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
    } else {
      add({ type: 'cont', tier: 4, region: 'ASI', name: 'Asian Athletics Championships', wk: 22, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
      add({ type: 'cont', tier: 4, region: 'SAM', name: 'South American Championships', wk: 20, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
    }
    if (y % 4 === 2) {
      add({ type: 'cont', tier: 4, commonwealth: true, name: 'Commonwealth Games', wk: 30, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
      add({ type: 'cont', tier: 4, regions: ['ASI'], name: 'Asian Games', wk: 39, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
    }
    if (y % 4 === 3) add({ type: 'cont', tier: 4, regions: ['NAM', 'SAM'], name: 'Pan American Games', wk: 31, events: IND.slice(), relays: allRelays.slice(0, 4), champ: true });
    if (y % 4 === 1) add({ type: 'nationalGames', tier: 3, country: 'CHN', name: 'National Games of China', wk: 45, events: IND.slice(), national: true });

    // Global championships
    if (oly) {
      const h = hostFor('oly', y, seed);
      const ed = (y - 1892) / 4; // 2028 = Games of the XXXIV Olympiad
      add({ type: 'olympics', tier: 6, name: 'Games of the ' + roman(ed) + ' Olympiad', short: h.city + ' ' + y, city: h.city, realHost: h.real, wk: olyWk, events: IND.slice(), relays: allRelays.concat(['R4x100X']), champ: true, major: true, repechage: true });
    } else if (worldsWk) {
      const h = hostFor('worlds', y, seed);
      add({ type: 'worlds', tier: 5, name: 'World Athletics Championships', short: h.city + ' ' + y, city: h.city, realHost: h.real, wk: worldsWk, events: IND.slice(), relays: allRelays.slice(), champ: true, major: true });
    } else {
      add({ type: 'ultimate', tier: 5, name: 'World Athletics Ultimate Championship', city: y === 2026 ? 'Budapest' : rng.pick(['Budapest', 'Doha', 'Shanghai', 'Rome', 'Lausanne']), wk: 37, events: IND.slice(), champ: true, invite: true });
    }

    meets.sort((a, b) => a.wk - b.wk || a.tier - b.tier);
    return meets;
  }

  function roman(n) {
    const m = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let s = '';
    for (const [v, r] of m) while (n >= v) { s += r; n -= v; }
    return s;
  }
  OSS.roman = roman;

  OSS.Calendar = { build, isOlympic, weekDate, phaseOf };
})(typeof window !== 'undefined' ? window : globalThis);
