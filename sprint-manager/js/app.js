/* Olympic World: Sprint Program - the game screens, saving, and the bridge to the 3D venue. */
import { Venue3D, detectQuality } from './scene3d.js';
import { RacePlayer, ProfileViewer, loadAthletes } from './race3d.js';
import { faceOf } from './human.js';

const OSS = window.OSS;
const G = OSS.Game, A = OSS.Athlete;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (t) => OSS.fmt(t);
const flag = (c) => (OSS.COUNTRY[c] ? OSS.COUNTRY[c].flag : '');
const cname = (c) => (OSS.COUNTRY[c] ? OSS.COUNTRY[c].name : c);
const evName = (ev) => { const E = OSS.EVENTS[ev] || OSS.RELAYS[ev]; if (!E) return ev; if (OSS.RELAYS[ev]) return E.name; return (E.sex === 'M' ? "Men's " : "Women's ") + E.name; };
const money = (k) => '$' + Math.round(k).toLocaleString('en-US') + 'k';
const SAVE_KEY = 'olympic-world-sprint-save-v1';

let S = null; // game state
let venue = null, player = null;
let tab = 'home';
let busy = false;
let watchQueue = null;
let pv = null; // the 3D profile viewer
const ui = { athlete: null, listEv: 'M100', meetOpen: {}, histOpen: null, resultOpen: null, locker: { id: null, part: 'kit', own: false, games: false } };

// ---------- storage: IndexedDB with a localStorage fallback ----------
const store = {
  db: null,
  open() {
    return new Promise((res) => {
      try {
        const r = indexedDB.open('olympic-world', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('saves');
        r.onsuccess = () => { this.db = r.result; res(true); };
        r.onerror = () => res(false);
      } catch (e) { res(false); }
    });
  },
  async get() {
    if (this.db) return new Promise((res) => { try { const q = this.db.transaction('saves').objectStore('saves').get(SAVE_KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); } });
    try { return localStorage.getItem(SAVE_KEY); } catch (e) { return null; }
  },
  async set(v) {
    if (this.db) return new Promise((res) => { try { const tx = this.db.transaction('saves', 'readwrite'); tx.objectStore('saves').put(v, SAVE_KEY); tx.oncomplete = () => res(true); tx.onerror = () => res(false); } catch (e) { res(false); } });
    try { localStorage.setItem(SAVE_KEY, v); return true; } catch (e) { return false; }
  },
  async del() {
    if (this.db) return new Promise((res) => { try { const tx = this.db.transaction('saves', 'readwrite'); tx.objectStore('saves').delete(SAVE_KEY); tx.oncomplete = () => res(true); } catch (e) { res(false); } });
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  },
};
let saveTimer = null;
function save(now) {
  clearTimeout(saveTimer);
  const go = async () => { if (!S) return; const ok = await store.set(G.serialize(S)); if (!ok) toast('Saving failed in this browser. Your progress lasts until you close the page.'); };
  if (now) return go();
  saveTimer = setTimeout(go, 800);
}

function toast(msg, ms) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), ms || 3800);
}

// ---------- helpers on athletes ----------
function curTime(a, ev) {
  const f = G.formOf(S)(a, ev);
  return A.timeFor(ev, A.eventRating(a, ev, S.year) + f);
}
function peakTime(a, ev) {
  // ability at peak age if they close the gap to their ceiling
  const fake = Object.assign({}, a, { def: { acc: 0, top: 0, send: 0, endu: 0, hurd: 0, start: 0 } });
  const age = Math.max(Math.round(a.peakAge), A.age(a, S.year));
  return A.timeFor(ev, A.eventRating(fake, ev, a.born + age));
}
function potBand(a) { return Math.max(0.6, (5 - S.prog.staff.science - S.prog.staff.coaching * 0.4) * 0.55); }
function riskLevel(a) {
  if (a.injury) return { txt: 'Injured', cls: 'inj', p: 1 };
  const L = (a.plan ? a.plan.load : 3) * (OSS.FOCUS[a.plan ? a.plan.focus : 'general'].fat);
  const h = A.injuryHazard(a, S.year, S.prog, L);
  const txt = h < 0.004 ? 'Low' : h < 0.008 ? 'Moderate' : h < 0.014 ? 'High' : 'Very high';
  return { txt, p: h };
}
function acwr(a) { return a.acute / Math.max(0.5, a.chronic); }
function sq() { return G.squad(S); }
function meetLabel(m) { return m.short || m.name; }
function relevantMeet(m) {
  if (m.type === 'nat' || m.type === 'natIndoor' || m.type === 'nationalGames') return m.country === S.country;
  if (m.type === 'cont' || m.type === 'contIndoor') return G.inRegion(m, S.country);
  return true;
}
function typeName(m) {
  return ({ olympics: 'Olympic Games', worlds: 'World Championships', worldIndoor: 'World Indoors', ultimate: 'Ultimate Championship', dl: 'Diamond League', dlfinal: 'Diamond League Final', tour: 'Indoor Tour', nat: 'Nationals', natIndoor: 'Indoor nationals', cont: 'Championships', contIndoor: 'Indoor championships', worldRelays: 'World Relays', nationalGames: 'National Games', open: 'Open meeting' })[m.type] || m.type;
}
function sessionFor(m, roundName) {
  const fin = roundName === 'Final';
  if (m.type === 'olympics' || m.type === 'worlds') return fin ? 'night' : 'day';
  if (m.type === 'dl' || m.type === 'dlfinal' || m.type === 'ultimate') return 'evening';
  if (m.type === 'cont') return fin ? 'evening' : 'day';
  return 'day';
}
function lookFor(m, roundName) {
  const host = m.type === 'olympics' && OSS.OLYMPIC_HOSTS[m.year] ? OSS.OLYMPIC_HOSTS[m.year].country : (m.country || S.country);
  return { city: m.city || cname(m.country || S.country), session: sessionFor(m, roundName), flag: OSS.KIT[host] || OSS.KIT[S.country], subtitle: m.name, weather: wetDay(m) ? 'rain' : 'dry' };
}
// Rain is scenery only: about one outdoor meet in six, always the same for the same meet.
function wetDay(m) { let h = 2166136261; for (const c of (m.id || m.name || '') + m.year + (m.city || '')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; return ((Math.imul(h, 2246822519) >>> 0) / 4294967296) < 0.17; }

// ---------- 3D race playback ----------
async function watch(meetStore, ev, roundName, heatIdx) {
  const evs = meetStore.events[ev] || meetStore.relays[ev];
  const rd = evs.rounds.find((r) => r.name === roundName);
  const race = rd.heats[heatIdx || 0];
  const relay = !!meetStore.relays[ev];
  $('#app').classList.add('hidden');
  $('#modal').classList.add('hidden');
  const hud = $('#race-hud'); hud.classList.remove('hidden');
  const title = evName(ev);
  const roundLabel = roundName + (rd.heats.length > 1 ? ' ' + (heatIdx + 1) : '');
  hud.innerHTML = `<div class="rh-top"><div class="rh-title">${esc(title)}<small>${esc(meetStore.name)} · ${esc(roundLabel)}${race.wind !== null && race.wind !== undefined ? ' · wind ' + (race.wind > 0 ? '+' : '') + race.wind.toFixed(1) : ''}</small></div><div class="rh-clock" id="rh-clock">0.00</div></div>
    <div class="rh-ctl"><button class="sm" data-sp="1">1x</button><button class="sm" data-sp="2">2x</button><button class="sm" data-sp="4">4x</button><button class="sm" id="rh-skip">Skip</button><button class="sm" id="rh-close">Close</button></div>
    <div class="rh-big hidden" id="rh-big"></div><div class="rh-lanes" id="rh-lanes"></div>`;
  hud.querySelectorAll('[data-sp]').forEach((b) => b.onclick = () => { player.setSpeed(+b.dataset.sp); hud.querySelectorAll('[data-sp]').forEach((x) => x.classList.toggle('on', x === b)); });
  hud.querySelector('[data-sp="1"]').classList.add('on'); player.setSpeed(1);
  let closed = false;
  const close = () => { closed = true; player.clear(); hud.classList.add('hidden'); $('#app').classList.remove('hidden'); if (watchQueue) openRaceCentre(watchQueue); render(); venue.build('outdoor', { city: cname(S.country), session: 'evening', flag: OSS.KIT[S.country] }); };
  $('#rh-skip').onclick = () => player.skip();
  $('#rh-close').onclick = close;
  const lanes = race.lanes || {};
  const keyOf = (r) => relay ? r.country : r.id;
  let lastPhase = '';
  player.hud = (h) => {
    const c = $('#rh-clock'); if (!c) return;
    const done = h.finished.length;
    c.textContent = done ? fmt(h.finished[0].t) : h.t.toFixed(2);
    c.classList.toggle('fin', !!done);
    const big = $('#rh-big');
    if (h.phase !== lastPhase) {
      lastPhase = h.phase;
      big.classList.toggle('hidden', !(h.phase === 'marks' || h.phase === 'set'));
      big.textContent = h.phase === 'marks' ? 'On your marks' : 'Set';
      if (h.phase === 'race') big.classList.add('hidden');
    }
    const rows = h.phase === 'intro' || h.phase === 'marks' || h.phase === 'set'
      ? race.results.slice().sort((a, b) => (lanes[keyOf(a)] || 9) - (lanes[keyOf(b)] || 9))
      : h.finished.concat(race.results.filter((r) => !h.finished.includes(r)));
    $('#rh-lanes').innerHTML = rows.map((r, i) => {
      const fin = h.finished.includes(r);
      const name = relay ? cname(r.country) : r.name;
      const right = fin ? `<b class="num">${fmt(r.t)}</b>` : r.status && h.phase === 'done' ? `<span class="tag">${esc(r.status)}</span>` : '';
      const tags = fin && r.rec ? r.rec.map((x) => `<span class="tag wr">${x}</span>`).join(' ') : fin && r.pb ? '<span class="tag pb">PB</span>' : fin && r.sb ? '<span class="tag">SB</span>' : '';
      const ln = h.phase === 'race' || h.phase === 'done' ? (fin ? r.place || '' : '') : (lanes[keyOf(r)] || '');
      return `<div class="${r.player ? 'me' : ''}"><span class="ln">${ln}</span><span class="ct">${flag(r.country)} ${esc(r.country)}</span><span>${esc(name)}</span><span>${tags}</span>${right || '<span></span>'}</div>`;
    }).join('');
  };
  const look = lookFor({ id: meetStore.id, type: meetStore.type, city: meetStore.city, name: meetStore.full || meetStore.name, year: meetStore.year, country: meetStore.type.startsWith('nat') ? S.country : null }, roundName);
  await player.play(race, { title, round: roundLabel, look, indoor: meetStore.indoor, party: roundName === 'Final', dress: (i, team) => OSS.Wardrobe.dress(S, i.id, i.sex, meetStore.type, team, i.country) });
  if (!closed) {
    const big = $('#rh-big');
    const me = race.results.find((r) => r.player && r.place && r.place <= 3);
    if (me && big) { big.textContent = (relay ? cname(me.country) : me.name) + ' · ' + ['GOLD', 'SILVER', 'BRONZE'][me.place - 1]; big.classList.remove('hidden'); }
  }
}

// ---------- race centre ----------
function playerRounds(st) {
  const out = [];
  for (const ev in st.events) for (const rd of st.events[ev].rounds) rd.heats.forEach((h, i) => { if (h.results.some((x) => x.player) || (rd.name === 'Final' && st.tier >= 5)) out.push({ ev, rd: rd.name, i, h }); });
  for (const ev in st.relays) for (const rd of st.relays[ev].rounds) rd.heats.forEach((h, i) => { if (h.results.some((x) => x.player)) out.push({ ev, rd: rd.name, i, h, relay: true }); });
  return out;
}
function resTable(h, relay, ev) {
  return `<div class="scroll"><table><thead><tr><th>#</th><th>${relay ? 'Team' : 'Athlete'}</th><th></th><th class="num">Time</th>${relay ? '' : '<th class="num">React</th>'}</tr></thead><tbody>${h.results.map((r) => `<tr class="${r.player ? 'me' : ''}"><td>${r.place || esc(r.status || '')}</td><td>${flag(r.country)} ${esc(relay ? cname(r.country) : r.name)}${relay ? `<div class="mute2">${r.runners.map((x) => esc(x.name)).join(', ')}</div>` : ''}</td><td>${(r.rec || []).map((x) => `<span class="tag wr">${x}</span>`).join(' ')} ${r.pb && !(r.rec || []).length ? '<span class="tag pb">PB</span>' : r.sb ? '<span class="tag">SB</span>' : ''} ${r.q ? `<span class="tag">${r.q}</span>` : ''}</td><td class="num">${r.status ? '' : fmt(r.t)}</td>${relay ? '' : `<td class="num mute2">${r.rt ? r.rt.toFixed(3) : ''}</td>`}</tr>`).join('')}</tbody></table></div>` + splitTable(h, ev);
}
function openRaceCentre(ids) {
  watchQueue = ids;
  const blocks = ids.map((id) => S.results[id]).filter(Boolean).map((st) => {
    const rs = playerRounds(st);
    if (!rs.length) return '';
    return `<div class="card" style="margin-bottom:12px"><h3>${esc(st.name)}</h3><div class="mute2">${esc(typeName(st))} · ${esc(st.city || '')} · ${OSS.weekLabel(st.year, st.wk)}</div>
      ${rs.map((r) => `<div style="margin-top:10px"><div class="row"><b>${esc(evName(r.ev))}</b><span class="muted">${esc(r.rd)}${r.h && st[r.relay ? 'relays' : 'events'][r.ev].rounds.find((x) => x.name === r.rd).heats.length > 1 ? ' ' + (r.i + 1) : ''}${r.h.wind !== null && r.h.wind !== undefined ? ' · wind ' + (r.h.wind > 0 ? '+' : '') + r.h.wind.toFixed(1) : ''}</span><span class="spacer"></span><button class="pri sm" data-watch="${esc(st.id)}|${r.ev}|${esc(r.rd)}|${r.i}">Watch in 3D</button></div>${resTable(r.h, r.relay, r.ev)}</div>`).join('')}</div>`;
  }).join('');
  if (!blocks) { watchQueue = null; return; }
  const m = $('#modal');
  m.innerHTML = `<div class="modal-in"><div class="row"><h2>Race centre</h2><span class="spacer"></span><button id="rc-close">Close</button></div><p class="muted">Your athletes raced this week. Watch any race in the stadium.</p>${blocks}</div>`;
  m.classList.remove('hidden');
  $('#rc-close').onclick = () => { m.classList.add('hidden'); watchQueue = null; };
  m.querySelectorAll('[data-watch]').forEach((b) => b.onclick = () => { const [id, ev, rd, i] = b.dataset.watch.split('|'); watch(S.results[id], ev, rd, +i); });
}

// ---------- advancing time ----------
async function step(kind) {
  if (busy || !S) return;
  if (S.over) { toast('This career is complete. Start a new one from the menu.'); return; }
  busy = true;
  let reports = [];
  const forced = S.autoEntries;
  try {
    if (kind === 'week') reports = [G.advance(S)];
    else if (kind === 'race') {
      reports = await runChunked((rep) => rep.meets.some((id) => S.results[id] && playerRounds(S.results[id]).length), 26, 'Advancing to your next race');
    } else if (kind === 'games') {
      S.autoEntries = true;
      const target = nextGames();
      reports = await runChunked((rep) => rep.meets.some((id) => S.results[id] && S.results[id].type === 'olympics'), 52 * 4 + 2, 'Simulating to ' + target, true);
    } else if (kind === 'season') {
      const y = S.year;
      reports = await runChunked(() => S.year !== y, 53, 'Simulating the rest of ' + y, true);
    }
  } finally { S.autoEntries = forced; busy = false; }
  const ids = [].concat(...reports.map((r) => r.meets)).filter((id) => S.results[id]);
  const recent = kind === 'week' || kind === 'race' ? ids : ids.slice(-3);
  render();
  save();
  if (recent.some((id) => playerRounds(S.results[id]).length)) openRaceCentre(recent.filter((id) => playerRounds(S.results[id]).length));
  if (S.over) finalScreen();
}
function nextGames() { let y = S.year; while (!OSS.isOlympic(y)) y++; return OSS.hostFor('oly', y, S.seed).city + ' ' + y; }
function runChunked(stop, max, label, showProgress) {
  return new Promise((res) => {
    const reps = [];
    const m = $('#modal');
    if (showProgress) { m.innerHTML = `<div class="modal-in" style="max-width:460px"><h3>${esc(label)}</h3><p class="muted" id="sim-when"></p><div class="progress"><i id="sim-bar" style="width:0%"></i></div></div>`; m.classList.remove('hidden'); }
    let n = 0;
    const tick = () => {
      const t0 = performance.now();
      while (performance.now() - t0 < 30) {
        const rep = G.advance(S); reps.push(rep); n++;
        if (S.over || stop(rep) || n >= max) { if (showProgress) m.classList.add('hidden'); res(reps); return; }
      }
      if (showProgress) { $('#sim-bar').style.width = Math.min(100, (n / max) * 100) + '%'; $('#sim-when').textContent = 'Week ' + S.wk + ', ' + S.year; }
      setTimeout(tick, 0);
    };
    tick();
  });
}

// ---------- screens ----------
function shell() {
  const c = OSS.COUNTRY[S.country];
  const nav = [['home', 'Overview'], ['squad', 'Squad'], ['kit', 'Locker room'], ['cal', 'Season'], ['results', 'Results'], ['lists', 'World lists'], ['prog', 'Programme'], ['lab', 'Science lab'], ['hist', 'Olympic history'], ['recs', 'Records'], ['set', 'Settings']];
  return `<div class="top"><div class="brand">Olympic World <small>Sprint Program</small></div>
    <span class="chip">${c.flag} <b>${esc(c.name)}</b></span>
    <span class="chip">Week ${S.wk} · <b>${OSS.weekLabel(S.year, Math.min(52, S.wk))}, ${S.year}</b></span>
    <span class="chip">${esc(OSS.phaseOf(S.wk))}</span>
    <span class="chip">Budget <b>${money(S.prog.budget)}</b></span>
    <span class="spacer"></span>
    <button class="sm" id="b-week" title="Train for one week">Next week</button>
    <button class="sm pri" id="b-race">Play to next race</button>
    <button class="sm" id="b-season">Sim season</button>
    <button class="sm" id="b-games">Sim to ${esc(nextGames())}</button></div>
    <div class="nav">${nav.map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="panel" id="panel">${panel()}</div>`;
}

function panel() {
  switch (tab) {
    case 'squad': return ui.athlete ? athleteView(S.athletes[ui.athlete]) : squadView();
    case 'kit': return lockerView();
    case 'cal': return calView();
    case 'results': return resultsView();
    case 'lists': return listsView();
    case 'prog': return progView();
    case 'lab': return labView();
    case 'hist': return histView();
    case 'recs': return recsView();
    case 'set': return setView();
    default: return homeView();
  }
}

function homeView() {
  const c = OSS.COUNTRY[S.country];
  let gy = S.year; while (!OSS.isOlympic(gy)) gy++;
  const gm = OSS.hostFor('oly', gy, S.seed);
  const gamesDone = S.history.games.length;
  const upcoming = S.cal.filter((m) => m.wk >= S.wk && relevantMeet(m) && m.type !== 'open').slice(0, 6);
  const medals = { g: 0, s: 0, b: 0 };
  for (const a of Object.values(S.athletes).concat(S.legends)) if (a.player || a.coached) for (const md of a.medals || []) if (md.tier >= 6) medals['gsb'[md.place - 1]]++;
  const weeksToGames = gy === S.year ? Math.max(0, (S.cal.find((m) => m.type === 'olympics') || { wk: 31 }).wk - S.wk) : (gy - S.year) * 52 - S.wk + 31;
  return `<div class="hero"><div><h2>${esc(S.coach)}'s sprint group</h2><p class="muted">${esc(c.name)} · Games ${gamesDone} of ${OSS.GAMES_COUNT} completed · ${esc(policyText(c))}</p>
    <div class="row" style="gap:18px;margin:14px 0"><div><div class="cdown">${weeksToGames}</div><div class="mute2">weeks to ${esc(gm.city)} ${gy}${gm.real ? '' : ' (simulated host)'}</div></div>
    <div><div class="big">${medals.g}<span class="muted" style="font-size:22px"> · ${medals.s} · ${medals.b}</span></div><div class="mute2">Olympic gold, silver, bronze won by your athletes</div></div></div>
    <h3>Your squad</h3><div class="scroll"><table><thead><tr><th>Athlete</th><th>Age</th><th>Main event</th><th class="num">SB</th><th class="num">PB</th><th>Status</th></tr></thead><tbody>
    ${sq().map((a) => { const ev = A.mainEvent(a, false); return `<tr><td><a href="#" data-ath="${a.id}">${esc(a.name)}</a></td><td>${A.age(a, S.year)}</td><td>${esc(evName(ev))}</td><td class="num">${a.sb[ev] ? fmt(a.sb[ev]) : '–'}</td><td class="num">${a.pb[ev] ? fmt(a.pb[ev].t) : '–'}</td><td>${a.injury ? `<span class="tag inj">${esc(a.injury.name)} · ${Math.ceil(a.injury.weeks)} wk</span>` : `<span class="mute2">${esc(OSS.FOCUS[a.plan.focus].short)} · ${OSS.LOADS[a.plan.load]}</span>`}</td></tr>`; }).join('')}</tbody></table></div>
    <h3 style="margin-top:16px">Coming up</h3><div class="scroll"><table><tbody>${upcoming.map((m) => `<tr><td class="mute2">${OSS.weekLabel(S.year, m.wk)}</td><td><b>${esc(meetLabel(m))}</b><div class="mute2">${esc(typeName(m))}${m.city ? ' · ' + esc(m.city) : ''}</div></td><td>${m.indoor ? '<span class="tag">Indoor</span>' : ''} ${m.major ? '<span class="tag g">Global</span>' : ''}</td></tr>`).join('')}</tbody></table></div></div>
    <div><h3>News</h3><div class="news">${S.news.slice(0, 22).map((n) => `<div class="${esc(n.kind)}"><span class="mute2">${OSS.weekLabel(n.year, Math.min(52, n.wk))} ${n.year}</span><br>${esc(n.text)}</div>`).join('')}</div></div></div>`;
}
function policyText(c) {
  return c.policy === 'trials' ? 'Selection: top three at ' + (c.nat.olyName || c.nat.name) + ' with a qualifying mark' : c.policy === 'champ' ? 'Selection: national champion with a qualifying mark, then best ranked' : 'Selection: best ranked athletes with a qualifying mark';
}

// ---------- locker room: looks, gear and the uniform for every meet but the Olympics ----------
const WR = OSS.Wardrobe;
function modelOf(a, type) { return Object.assign({ id: a.id, country: a.country, sex: a.sex, name: a.name, bib: a.name, heightCm: a.heightCm, massKg: a.massKg }, WR.dress(S, a.id, a.sex, type, false)); }
const units = () => S.units || (/^en-(US|LR)|^my/i.test(navigator.language || '') ? 'imperial' : 'metric'); // until the player picks, follow the browser's region
const tall = (a) => WR.fmtHeight(a.heightCm, units()), heavy = (a) => WR.fmtWeight(a.massKg, units());
const sizeTable = (a) => `<table class="tight"><tr><th>Event</th><th>From this size</th><th>Best size</th></tr>${a.events.map((e) => { const d = A.bodySeconds(a, e, S.year), b = A.bestBody(e), t = Math.abs(d).toFixed(2);
  return `<tr><td>${esc(OSS.EVENTS[e].name)}</td><td style="color:${t === '0.00' ? 'inherit' : d < 0 ? '#7ddc9a' : '#ff9a8a'}">${t === '0.00' ? 'No change' : t + ' s ' + (d < 0 ? 'faster' : 'slower')}</td><td>${WR.fmtHeight(b[0], units())}, ${WR.fmtWeight(b[1], units())}</td></tr>`; }).join('')}</table>`;
const unitRow = () => `<div class="opts">${[['metric', 'Metric (cm, kg)'], ['imperial', 'Imperial (ft, lb)']].map(([v, l]) => `<button class="sm ${units() === v ? 'on' : ''}" data-units="${v}">${l}</button>`).join('')}</div>`;
// ---------- ratings and the 100m pattern ----------
// Presets move ability around rather than adding it: [name, pattern, changes to abilities]
const PATTERNS = [['Bullet start', -0.8, { start: 6, acc: 4, top: -3, send: -5 }], ['Top-end flyer', 0.2, { top: 4, start: -5, acc: -4 }], ['Strong finisher', 0.8, { send: 8, top: 1, start: -5, acc: -3 }], ['Even', 0, {}]];
const styleName = (a) => { const s = a.style || 0; return Math.abs(s) < 0.15 ? 'Even' : (Math.abs(s) > 0.6 ? 'Very ' : '') + (s < 0 ? 'fast starter' : 'strong finisher'); };
const runs100 = (a) => G.canRun(a, a.sex + '100');
const sprintOf = (a) => { const ev = a.sex + '100', t = curTime(a, ev), rt = 0.1355 + (100 - A.talent(a, 'start')) * 0.0007; return Object.assign({ t, rt }, OSS.Sprint.report(A.planOf(a, ev, t - rt, S.year), rt)); };
const fast = (v) => (units() === 'imperial' ? (v * 2.23694).toFixed(1) + ' mph' : (v * 3.6).toFixed(1) + ' km/h');
function rateTable(a) {
  const own = { tune: null, style: 0 }; if (a.char0) Object.assign(own, a.char0); const was = Object.assign({}, a, own), s = runs100(a) && sprintOf(a);
  return `<table class="tight"><tr><th>Event</th><th class="num">Time today</th><th>From your ratings</th></tr>${a.events.map((e) => { const t = curTime(a, e), d = t - curTime(was, e), x = Math.abs(d).toFixed(2); return `<tr><td>${esc(OSS.EVENTS[e].name)}</td><td class="num"><b>${fmt(t)}</b></td><td style="color:${x === '0.00' ? 'inherit' : d < 0 ? '#7ddc9a' : '#ff9a8a'}">${x === '0.00' ? 'No change' : x + ' s ' + (d < 0 ? 'faster' : 'slower')}</td></tr>`; }).join('')}</table>${s ? `<p class="mute2">Over 100m: top speed ${fast(s.top)} at ${s.peak}m, ${Math.round(s.fade * 100)}% slower over the last 20m.</p>` : ''}`;
}
function sprintCard(a) {
  const s = sprintOf(a), W = 420, H = 170, L = 34, X = (d) => L + d / 100 * (W - L - 10), lo = 0, hi = 13, k = units() === 'imperial' ? 2.23694 : 3.6, Y = (v) => 10 + (hi - v) / (hi - lo) * (H - 34), pts = [];
  for (let d = 0; d <= 100; d += 2) pts.push((d ? 'L' : 'M') + X(d).toFixed(1) + ' ' + Y(d ? OSS.Sprint.speed(s.curve, OSS.Sprint.timeAt(s.curve, d)) : 0).toFixed(1));
  const grid = (k > 3 ? [10, 20, 30, 40] : [5, 10, 15, 20, 25]).map((v) => `<line x1="${L}" x2="${W - 10}" y1="${Y(v / k).toFixed(1)}" y2="${Y(v / k).toFixed(1)}" stroke="rgba(160,190,255,.12)"/><text x="${L - 6}" y="${Y(v / k).toFixed(1)}" fill="#8fa0bf" font-size="11" text-anchor="end" dominant-baseline="middle">${v}</text>`).join('');
  const px = X(s.peak), py = Y(s.top);
  return `<div class="card"><h3>100m race pattern</h3><p class="mute2">In a ${fmt(s.t)} today: top speed ${fast(s.top)} at ${s.peak}m, ${Math.round(s.fade * 100)}% slower over the last 20m.</p>
    <svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:640px" role="img" aria-label="Speed through the 100m, peaking at ${s.peak} metres">${grid}<path d="${pts.join(' ')}" fill="none" stroke="#4da3ff" stroke-width="2.5"/><line x1="${px}" x2="${px}" y1="${py}" y2="${H - 24}" stroke="#ffd34d" stroke-dasharray="3 3"/><circle cx="${px}" cy="${py}" r="4.5" fill="#ffd34d"/>${[0, 20, 40, 60, 80, 100].map((d) => `<text x="${X(d)}" y="${H - 8}" fill="#8fa0bf" font-size="11" text-anchor="${d === 100 ? 'end' : 'middle'}">${d}m</text>`).join('')}</svg>
    <div class="splits">${s.marks.map((t, i) => `<div><span>${(i + 1) * 10}m</span><b>${t.toFixed(2)}</b><i>${(t - (i ? s.marks[i - 1] : 0)).toFixed(2)}</i></div>`).join('')}</div>
    <p class="mute2">Times include reaction. The second line is each 10m. Modelled on measured splits from championship finals.</p></div>`;
}
// splits under a 100m result
function splitTable(h, ev) {
  if (!/^[MW]100$/.test(ev || '')) return ''; const rows = h.results.filter((r) => !r.status && r.sp); if (!rows.length) return '';
  return `<details class="spl"><summary>Splits and top speed</summary><div class="scroll"><table class="tight"><thead><tr><th>Athlete</th><th class="num">30m</th><th class="num">60m</th><th class="num">80m</th><th class="num">100m</th><th class="num">Top speed</th><th class="num">At</th></tr></thead><tbody>${rows.map((r) => { const c = OSS.Sprint.curve(r.sp), a = r.rt + r.sp[0], b = a + r.sp[1]; return `<tr class="${r.player ? 'me' : ''}"><td>${esc(r.name)}</td><td class="num">${a.toFixed(2)}</td><td class="num">${b.toFixed(2)}</td><td class="num">${(b + r.sp[2]).toFixed(2)}</td><td class="num">${fmt(r.t)}</td><td class="num">${fast(OSS.Sprint.speed(c, c.tp))}</td><td class="num">${r.sp[4]}m</td></tr>`; }).join('')}</tbody></table></div></details>`;
}
const lockerAth = () => { const l = sq(); return l.find((a) => a.id === ui.locker.id) || l[0]; };
function lockerView() {
  const a = lockerAth(); if (!a) return '<h2>Locker room</h2><p class="muted">Sign an athlete first.</p>'; ui.locker.id = a.id;
  return `<div class="row"><h2>Locker room</h2><span class="muted">Dress your athletes. At the Olympics everyone wears national colours.</span></div>
    <div class="who" id="lk-who">${sq().map((x) => `<button class="sm ${x === a ? 'on' : ''}" data-who="${x.id}">${esc(x.name)}</button>`).join('')}</div>
    <div class="locker"><div class="prof-3d"><canvas id="lk"></canvas><div class="row" style="justify-content:center;margin-top:8px"><button class="sm" id="lk-game"></button></div><div class="mute2" style="text-align:center;margin-top:6px">Drag to turn. Tap to run.</div></div>
    <div><div class="parts">${[['kit', 'Uniform'], ['rate', 'Ratings'], ['body', 'Body'], ['head', 'Face'], ['hair', 'Hair'], ['gear', 'Gear'], ['feet', 'Shoes']].map(([k, l]) => `<button data-part="${k}">${l}</button>`).join('')}</div><div id="lk-ctl"></div></div></div>`;
}
const pickRow = (k, list, cur, natural) => `<div class="opts">${natural ? `<button class="sm ${cur === undefined ? 'on' : ''}" data-o="${k}" data-v="">${natural}</button>` : ''}${list.map(([v, l]) => `<button class="sm ${cur === v ? 'on' : ''}" data-o="${k}" data-v="${esc(v)}" ${v === '' ? 'data-blank="1"' : ''}>${esc(l)}</button>`).join('')}</div>`;
const dots = (k, list, cur, natural) => `<div class="opts">${natural ? `<button class="sm ${cur === undefined ? 'on' : ''}" data-o="${k}" data-v="">${natural}</button>` : ''}${list.map(([v, c, l]) => `<button class="dot ${cur === v ? 'on' : ''}" style="background:${c}" data-o="${k}" data-v="${v}" aria-label="${esc(l)}" title="${esc(l)}"></button>`).join('')}</div>`;
const SWATCH = ['#ffffff', '#14161c', '#d01f2e', '#ff6a1f', '#ffd34d', '#c8ff1a', '#14a06a', '#19d3ff', '#1f6fe0', '#1b2f6e', '#6a3fc0', '#ff3f9a'];
const colour = (k, label, cur, list) => `<div class="clr"><label>${label}<input type="color" data-c="${k}" value="${cur || '#ffffff'}"></label><div class="opts">${(list || SWATCH).map((c) => `<button class="dot sml ${cur === c ? 'on' : ''}" style="background:${c}" data-o="${k}" data-v="${c}" aria-label="${label} ${c}"></button>`).join('')}</div></div>`;
function lockerControls(a) {
  const u = ui.locker, l = a.look || {}, W = WR, h = (t) => `<h3>${t}</h3>`;
  if (u.part === 'kit') {
    const own = a.kit && a.kit.on, k = own ? a.kit : S.teamKit, cuts = (x) => W.CUT.filter((c) => c[2].includes(x)), g = a.sex === 'W' ? 'cutW' : 'cutM';
    return `<div class="opts"><button class="sm ${own ? '' : 'on'}" data-scope="team">Whole team</button><button class="sm ${own ? 'on' : ''}" data-scope="own">Only ${esc(a.name.split(' ')[0])}</button></div>
      <p class="mute2">${own ? `${esc(a.name)} races in this kit. Relay teams still match.` : S.teamKit.on ? 'Everyone on your squad races in this kit, relays included.' : 'Your squad is in national colours. Change anything here to start a team kit.'}</p>
      ${h('Ready-made')}<div class="opts">${W.PRESETS.map((p, i) => `<button class="sm pre" data-pre="${i}"><i style="background:linear-gradient(135deg,${p[1]} 45%,${p[2]} 45% 80%,${p[3]} 80%)"></i>${p[0]}</button>`).join('')}</div>
      ${h('Pattern')}${pickRow('k.design', W.DESIGN, k.design)}
      ${h('Colours')}${colour('k.a', 'Main', k.a)}${colour('k.b', 'Second', k.b)}${colour('k.c', 'Trim', k.c)}
      ${h(a.sex === 'W' ? "Women's cut" : "Men's cut")}${pickRow('k.' + g, cuts(a.sex), k[g])}
      ${h('Chest')}<div class="row"><input type="text" id="lk-text" maxlength="10" placeholder="Team name" value="${esc(k.text)}" aria-label="Team name on the chest"></div>${pickRow('k.emblem', W.EMBLEM, k.emblem)}
      ${h('Name bib')}${colour('k.bib', 'Bib', k.bib, ['#fbfbf8', '#14161c', '#ffd34d', '#c8ff1a', '#ff6a1f', '#19d3ff'])}
      <div class="row" style="margin-top:14px"><button class="sm" id="lk-rnd">Surprise me</button>${own || S.teamKit.on ? '<button class="sm" id="lk-nat">Back to national kit</button>' : ''}</div>`;
  }
  const foot = `<div class="row" style="margin-top:14px">${u.part === 'head' || u.part === 'hair' ? '<button class="sm" id="lk-rnd">Surprise me</button>' : ''}${a.look ? '<button class="sm" id="lk-orig">Reset this look</button>' : ''}</div>`;
  if (u.part === 'body') {
    const imp = units() === 'imperial', H = WR.HEIGHT[a.sex], R = WR.weightRange(a.sex, a.heightCm), other = imp ? 'metric' : 'imperial', cv = imp ? [WR.toInches, WR.toPounds] : [Math.round, Math.round];
    const inside = (r, per) => (imp ? [Math.ceil(r[0] / per), Math.floor(r[1] / per)] : r);
    const line = (k, label, val, alt, now, [lo, hi]) => `<div class="size"><div class="row"><h3>${label}</h3><span class="spacer"></span><span class="big" id="sz-${k}">${val}</span></div><div class="row step"><button data-step="${k}|-1" aria-label="${label} down">−</button><input type="range" data-size="${k}" min="${lo}" max="${hi}" step="1" value="${now}" aria-label="${label}"><button data-step="${k}|1" aria-label="${label} up">+</button></div><div class="mute2" id="sz-${k}2">${alt}</div></div>`;
    return `${h('Units')}${unitRow()}${line('h', 'Height', tall(a), WR.fmtHeight(a.heightCm, other), cv[0](a.heightCm), inside(H, 2.54))}${line('w', 'Weight', heavy(a), WR.fmtWeight(a.massKg, other), cv[1](a.massKg), inside(R, 0.45359237))}
      ${h('Effect on speed')}<div id="sz-fx">${sizeTable(a)}</div>
      <p class="mute2">Compared with ${esc(a.name.split(' ')[0])}'s original size. Shorter and stronger helps the start, taller helps top speed, leaner helps the 400m. Size is only one factor: even an extreme build costs about 1%. Ability counts for far more.</p>${a.body0 ? '<button class="sm" id="lk-body0">Back to original size</button>' : ''}`;
  }
  if (u.part === 'rate') {
    const n = esc(a.name.split(' ')[0]), bar = (k, label, v, lo, hi, step, show) => `<label>${label}<b id="rt-${k}">${show}</b><input type="range" data-rate="${k}" min="${lo}" max="${hi}" step="${step}" value="${v}"></label>`;
    return `<p class="mute2">Set ${n}'s ratings as of today. Training, age and injuries still move them from here.</p>
      ${h('Abilities')}<div class="sliders two">${OSS.ATTRS.map((k) => { const v = Math.round(A.attr(a, k, S.year)); return bar(k, OSS.ATTR_NAMES[k], v, 30, 99, 1, v); }).join('')}</div>
      ${h('100m race pattern')}<div class="opts">${PATTERNS.map((p, i) => `<button class="sm" data-pat="${i}">${p[0]}</button>`).join('')}</div>
      <div class="sliders two" style="margin-top:8px">${bar('style', 'Fast starter to strong finisher', Math.round((a.style || 0) * 100), -100, 100, 5, styleName(a))}</div>
      ${h('Character')}<div class="sliders two">${bar('consistency', 'Consistency', a.consistency, 20, 98, 1, a.consistency)}${bar('mentality', 'Big-race temperament', a.mentality, 20, 98, 1, a.mentality)}${bar('durability', 'Durability', a.durability, 15, 98, 1, a.durability)}${bar('peakAge', 'Peak age', a.peakAge, 21, 32, 0.5, (+a.peakAge).toFixed(1))}</div>
      <div class="opts" style="margin-top:10px">${Object.entries(OSS.TRAITS).map(([t, d]) => `<button class="sm ${a.trait === t ? 'on' : ''}" data-trait="${esc(t)}" title="${esc(d)}">${esc(t)}</button>`).join('')}</div><p class="mute2">${esc(OSS.TRAITS[a.trait] || '')}</p>
      ${h('What it means today')}<div id="rt-fx">${rateTable(a)}</div>
      ${a.tune || a.char0 || a.style ? '<div class="row" style="margin-top:12px"><button class="sm" id="lk-rate0">Back to original ratings</button></div>' : ''}`;
  }
  if (u.part === 'head') { const f = faceOf(modelOf(a)); return `${h('Skin')}${dots('skin', W.SKIN.map((s) => [s[0], s[4], s[1]]), l.skin, 'Original')}${h('Face shape')}${pickRow('face', W.FACE, l.face, 'Original')}${h('Eyes')}${dots('eye', W.EYES.map((e) => [e[0], e[2], e[1]]), l.eye, 'Original')}${a.sex === 'M' ? h('Beard') + pickRow('beard', W.BEARD, l.beard, 'Original') : ''}${h('Features')}<div class="sliders">${W.SLIDE.map(([k, n]) => `<label>${n}<input type="range" min="-100" max="100" step="5" data-m="${k}" value="${Math.round(f[k] * 100)}"></label>`).join('')}</div>${foot}`; }
  if (u.part === 'hair') return `${h('Style')}${pickRow('hair', W.HAIR, l.hair, 'Original')}${h('Colour')}${dots('hairC', W.HAIRC.map((c) => [c, c, 'Hair colour ' + c]), l.hairC, 'Original')}<label class="clr one">Any colour<input type="color" data-c="hairC" value="${l.hairC || '#1a120c'}"></label>${foot}`;
  if (u.part === 'gear') return `${h('Headband')}${pickRow('band', [[false, 'Off'], [true, 'On']], !!l.band)}${l.band ? colour('bandC', 'Headband', l.bandC || '#f4f4f4') : ''}${h('Sunglasses')}${pickRow('shades', W.SHADES, l.shades || '')}
    ${h('Arm sleeve')}${pickRow('sleeve', W.SIDES, l.sleeve || '')}${l.sleeve ? colour('sleeveC', 'Sleeve', l.sleeveC || '#14161c') : ''}${h('Wristbands')}${pickRow('wrist', W.SIDES, l.wrist || '')}${l.wrist ? colour('wristC', 'Wristband', l.wristC || '#f4f4f4') : ''}
    ${h('Tattoo')}${pickRow('ink', W.INK, l.ink || 0)}${l.ink ? pickRow('inkSide', W.SIDES.slice(1), l.inkSide || 'B') : ''}${foot}`;
  return `${h('Spikes')}${colour('shoe', 'Upper', l.shoe)}${colour('shoe2', 'Details', l.shoe2 || '#ffffff')}${h('Socks')}${pickRow('socks', W.SOCKS, l.socks || 0)}${colour('sockC', 'Socks', l.sockC)}${foot}`;
}
function bindLocker() {
  const cv = $('#lk'), a = lockerAth(); if (!cv || !a) return;
  try { pv = new ProfileViewer(cv); } catch (e) { cv.replaceWith(document.createTextNode('3D view unavailable in this browser.')); }
  const u = ui.locker, box = $('#lk-ctl'); let pending = 0;
  const show = () => { clearTimeout(pending); pending = setTimeout(() => { if (pv) { pv.look = { head: 'head', hair: 'head', feet: 'feet', kit: 'kit' }[u.part] || 'body'; pv.show(modelOf(a, u.games ? 'olympics' : 'dl')).catch((e) => console.error(e)); } }, 30); };
  const draw = () => {
    box.innerHTML = lockerControls(a); document.querySelectorAll('[data-part]').forEach((b) => b.classList.toggle('on', b.dataset.part === u.part)); document.querySelector('.locker').classList.toggle('flat', u.part === 'rate'); $('#lk-game').textContent = u.games ? 'Showing: Olympic kit' : 'Showing: every other meet';
    const kit = () => (a.kit && a.kit.on ? a.kit : S.teamKit);
    const set = (k, v, keep) => {
      if (k.startsWith('k.')) { const t = kit(); t[k.slice(2)] = v; t.on = true; u.games = false; }
      else { const l = Object.assign({}, a.look); if (v === undefined) delete l[k]; else l[k] = v; a.look = WR.cleanLook(l); if (!Object.keys(a.look).length) delete a.look; }
      save(); show(); if (!keep) draw();
    };
    const typed = (k, v) => (v === 'true' ? true : v === 'false' ? false : ['k.design', 'k.cutM', 'k.cutW', 'beard', 'socks', 'ink'].includes(k) ? +v : v);
    box.querySelectorAll('[data-o]').forEach((b) => b.onclick = () => set(b.dataset.o, b.dataset.v === '' && !b.dataset.blank ? undefined : typed(b.dataset.o, b.dataset.v)));
    box.querySelectorAll('[data-c]').forEach((i) => { i.oninput = () => set(i.dataset.c, i.value, true); i.onchange = () => set(i.dataset.c, i.value); });
    box.querySelectorAll('[data-m]').forEach((i) => i.oninput = () => set('m', Object.assign({}, a.look && a.look.m, { [i.dataset.m]: +i.value / 100 }), true));
    box.querySelectorAll('[data-pre]').forEach((b) => b.onclick = () => { const p = WR.PRESETS[+b.dataset.pre]; Object.assign(kit(), { on: true, a: p[1], b: p[2], c: p[3], design: p[4] }); u.games = false; save(); show(); draw(); });
    box.querySelectorAll('[data-scope]').forEach((b) => b.onclick = () => { if (b.dataset.scope === 'own') a.kit = Object.assign({}, a.kit || S.teamKit, { on: true }); else if (a.kit) a.kit.on = false; save(); show(); draw(); });
    // height and weight: dragging updates the numbers and model; letting go redraws the limits
    const size = (k, v) => { const imp = units() === 'imperial'; if (k === 'h') WR.setBody(a, imp ? WR.fromInches(v) : v); else WR.setBody(a, undefined, imp ? WR.fromPounds(v) : v); save(); show(); };
    const read = () => { $('#sz-fx').innerHTML = sizeTable(a); const o = units() === 'imperial' ? 'metric' : 'imperial'; $('#sz-h').textContent = tall(a); $('#sz-w').textContent = heavy(a); $('#sz-h2').textContent = WR.fmtHeight(a.heightCm, o); $('#sz-w2').textContent = WR.fmtWeight(a.massKg, o); };
    box.querySelectorAll('[data-size]').forEach((i) => { i.oninput = () => { size(i.dataset.size, +i.value); read(); }; i.onchange = draw; });
    box.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => { const [k, d] = b.dataset.step.split('|'), i = box.querySelector(`[data-size="${k}"]`); size(k, Math.min(+i.max, Math.max(+i.min, +i.value + +d))); draw(); const n = box.querySelector(`[data-step="${k}|${d}"]`); if (n) n.focus(); });
    box.querySelectorAll('[data-units]').forEach((b) => b.onclick = () => { S.units = b.dataset.units; save(); draw(); });
    const wrote = () => { save(); $('#rt-fx').innerHTML = rateTable(a); };
    box.querySelectorAll('[data-rate]').forEach((i) => { const k = i.dataset.rate; i.oninput = () => { const v = +i.value; if (k === 'style') { a.style = v / 100; if (!v) delete a.style; } else if (A.CHAR[k]) A.setChar(a, k, v); else A.setRating(a, k, v, S.year); $('#rt-' + k).textContent = k === 'style' ? styleName(a) : k === 'peakAge' ? v.toFixed(1) : v; wrote(); }; i.onchange = draw; });
    box.querySelectorAll('[data-trait]').forEach((b) => b.onclick = () => { A.setChar(a, 'trait', b.dataset.trait); save(); draw(); });
    box.querySelectorAll('[data-pat]').forEach((b) => b.onclick = () => { const [, st, up] = PATTERNS[+b.dataset.pat]; delete a.tune; for (const k in up) A.setRating(a, k, A.attr(a, k, S.year) + up[k], S.year); if (st) a.style = st; else delete a.style; save(); draw(); });
    const tx = $('#lk-text'); if (tx) tx.oninput = () => set('k.text', tx.value, true);
    const on = (id, f) => { const e = document.getElementById(id); if (e) e.onclick = () => { f(); save(); show(); draw(); }; };
    on('lk-nat', () => { if (a.kit && a.kit.on) a.kit.on = false; else S.teamKit.on = false; });
    on('lk-rate0', () => A.resetRatings(a));
    on('lk-body0', () => WR.resetBody(a));
    on('lk-orig', () => { delete a.look; });
    on('lk-rnd', () => { if (u.part === 'kit') { Object.assign(kit(), WR.randomKit(kit())); u.games = false; } else a.look = WR.cleanLook(Object.assign({}, a.look, u.part === 'hair' ? (({ hair, hairC }) => ({ hair, hairC }))(WR.randomLook(a.sex)) : (({ hair, hairC, ...r }) => r)(WR.randomLook(a.sex)))); });
  };
  document.querySelectorAll('[data-part]').forEach((b) => b.onclick = () => { u.part = b.dataset.part; if (pv) pv.mode = 'idle'; show(); draw(); });
  document.querySelectorAll('[data-who]').forEach((b) => b.onclick = () => { u.id = +b.dataset.who; render(); });
  $('#lk-game').onclick = () => { u.games = !u.games; show(); draw(); };
  show(); draw();
}

function squadView() {
  const max = G.squadMax(S);
  return `<div class="row"><h2>Squad</h2><span class="muted">${S.squad.length} of ${max} places · facilities set the limit</span><span class="spacer"></span><label class="sel"><label><input type="checkbox" id="allauto" ${sq().every((a) => a.plan.auto) ? 'checked' : ''}> Assistant coach plans all training</label></label></div>
    <p class="mute2">Each week every athlete trains with one focus at one load. The assistant coach builds a base in winter, sharpens for indoors, then peaks for your championships. Take control of any athlete by switching their plan to manual.</p>
    <div class="grid">${sq().map(athCard).join('')}</div>`;
}
function athCard(a) {
  const ev = A.mainEvent(a, false);
  const r = riskLevel(a);
  const sci = S.prog.staff.science;
  const now = curTime(a, ev), peak = peakTime(a, ev), band = potBand(a);
  const ra = acwr(a);
  return `<div class="card ${a.injury ? '' : ''}"><div class="row"><h3><a href="#" data-ath="${a.id}">${esc(a.name)}</a></h3><span class="spacer"></span><span class="tag">${A.age(a, S.year)}</span></div>
   <div class="mute2">${esc(OSS.ARCH[a.arch].name)} · ${tall(a)} · ${esc(a.trait)} · ${a.events.map((e) => esc(OSS.EVENTS[e].name)).join(', ')}</div>
   <div class="kv" style="margin:8px 0"><span>${esc(OSS.EVENTS[ev].name)} today</span><span><b>${fmt(now)}</b> <span class="mute2">PB ${a.pb[ev] ? fmt(a.pb[ev].t) : '–'}</span></span>
   <span>Ceiling</span><span>${fmt(peak - band * peak * OSS.EVENTS[ev].pct)} to ${fmt(peak + band * peak * OSS.EVENTS[ev].pct)}</span>
   <span>Sharpness</span><span><div class="bar f"><i style="width:${Math.round(a.sharp * 100)}%"></i></div></span>
   <span>Fatigue</span><span><div class="bar r"><i style="width:${Math.min(100, Math.round(a.fatigue * 10))}%"></i></div></span>
   <span>Health</span><span><div class="bar ${a.health < 70 ? 'r' : ''}"><i style="width:${Math.round(a.health)}%"></i></div></span>
   <span>Injury risk</span><span>${a.ban && S.year < a.ban.until ? `<span class="tag wr">Banned until ${a.ban.until === 9999 ? 'life' : a.ban.until}</span> ` : ''}${a.injury ? `<span class="tag inj">${esc(a.injury.name)} · ${Math.ceil(a.injury.weeks)} wk</span>` : esc(r.txt) + (sci >= 2 || (S.lab && S.lab.done.wearables) ? ` · ${(r.p * 100).toFixed(1)}% a week · load ratio ${ra.toFixed(2)}` : '')}</span></div>
   ${planControls(a)}</div>`;
}
function planControls(a) {
  return `<div class="row"><select data-focus="${a.id}" ${a.plan.auto ? 'disabled' : ''}>${Object.entries(OSS.FOCUS).map(([k, f]) => `<option value="${k}" ${a.plan.focus === k ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
   <select data-load="${a.id}" ${a.plan.auto ? 'disabled' : ''}>${OSS.LOADS.map((l, i) => `<option value="${i}" ${a.plan.load === i ? 'selected' : ''}>${l}</option>`).join('')}</select>
   <label class="sel"><label><input type="checkbox" data-auto="${a.id}" ${a.plan.auto ? 'checked' : ''}> Auto</label></label></div><div class="mute2" style="margin-top:4px">${esc(OSS.FOCUS[a.plan.focus].note)}</div>`;
}
function athleteView(a) {
  if (!a) { ui.athlete = null; return squadView(); }
  const sci = S.prog.staff.science;
  const ev = A.mainEvent(a, false);
  const allEv = Object.keys(OSS.EVENTS).filter((e) => OSS.EVENTS[e].sex === a.sex && G.canRun(a, e));
  const seasons = a.seasons.slice(-12).reverse();
  const banned = a.ban && S.year < a.ban.until;
  const dob = a.dob ? new Date(Date.UTC(a.dob.y, a.dob.m - 1, a.dob.d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : a.born;
  const bmi = a.massKg / ((a.heightCm / 100) ** 2);
  const traits = [a.trait].concat(a.mentality >= 80 ? ['Ice in the veins'] : a.mentality < 40 ? ['Nervy in finals'] : [], a.durability >= 80 ? ['Iron body'] : a.durability < 35 ? ['Injury-prone'] : [], a.consistency >= 80 ? ['Metronome'] : a.consistency < 40 ? ['Streaky'] : []);
  const progs = OSS.Lab.onPrograms(a);
  const rep = OSS.World.reputation(a, ev, S.year);
  const worldRank = OSS.World.list(S, ev).findIndex((x) => x.a === a) + 1;
  return `<div class="row"><button class="sm" id="back">Back to squad</button><span class="spacer"></span>${a.player ? `<button class="sm pri" data-locker="${a.id}">Customize</button> <button class="sm" id="camp" ${S.prog.staff.facilities < 2 || a.camp ? 'disabled' : ''}>Altitude camp (${money(OSS.Lab.mods(S).campCost)})</button> <button class="sm red" id="rel">Release</button>` : ''}</div>
   <div class="prof">
     <div class="prof-3d"><canvas id="pv"></canvas><div class="mute2" style="text-align:center">Drag to turn. Tap to see running, the set position and a celebration</div></div>
     <div>
       <h2>${flag(a.country)} ${esc(a.name)}</h2>
       <p class="muted">${esc(OSS.ARCH[a.arch].name)} · ${esc(cname(a.country))}${banned ? ` · <span class="tag wr">Banned until ${a.ban.until === 9999 ? 'life' : a.ban.until}</span>` : ''}${a.injury ? ` · <span class="tag inj">${esc(a.injury.name)}, ${Math.ceil(a.injury.weeks)} weeks</span>` : ''}</p>
       <div class="row" style="margin:6px 0 10px">${traits.map((t) => `<span class="chip" title="${esc(OSS.TRAITS[t] || '')}">${esc(t)}</span>`).join('')}</div>
       <div class="stats">
         <div><b>${A.age(a, S.year)}</b><span>Age</span></div><div><b>${tall(a)}</b><span>Height</span></div><div><b>${heavy(a)}</b><span>Weight (BMI ${bmi.toFixed(1)})</span></div>
         <div><b>${a.pb[ev] ? fmt(a.pb[ev].t) : '–'}</b><span>${esc(OSS.EVENTS[ev].name)} PB</span></div><div><b>${worldRank ? '#' + worldRank : '–'}</b><span>World list ${S.year}</span></div><div><b>${money(OSS.Lab.sponsorValue(S, a))}</b><span>Sponsor value a year</span></div>
       </div>
       <div class="kv" style="margin-top:10px"><span>Born</span><span>${esc(dob)} in ${esc(a.hometown || cname(a.country))}</span><span>Peak age</span><span>about ${Math.round(a.peakAge)}</span>${a.arch === 'hurdler' || a.arch === 'lhurdler' ? `<span>Lead leg</span><span>${esc(a.leadLeg)}</span>` : ''}<span>With you since</span><span>${a.signed || S.year}</span>
       <span>Health</span><span><div class="bar ${a.health < 70 ? 'r' : ''}"><i style="width:${Math.round(a.health)}%"></i></div></span>
       <span>Big-race temperament</span><span>${a.mentality}</span><span>Consistency</span><span>${a.consistency}</span><span>Durability</span><span>${a.durability}</span></div>
       ${progs.length || a.geneEdited ? `<p class="warn-box">On ${progs.map((p) => esc(OSS.PROGRAMS[p].name.toLowerCase())).join(', ') || 'no current programme'}${a.geneEdited ? ' · gene-edited in ' + a.geneEdited.year : ''}. Chance a test finds it now: ${Math.round(OSS.Lab.detectChance(S, a, false) * 100)}% out of competition.</p>` : ''}
     </div>
   </div>
   <div class="hero" style="margin-top:12px">
     <div class="card"><h3>Ability</h3><p class="mute2">Inner shape: today. Outer line: ceiling at peak age${sci >= 1 ? '' : ' (estimated; hire sports science to sharpen it)'}.</p>${radar(a)}</div>
     <div class="card"><h3>${esc(evName(ev))} by season</h3>${pbChart(a, ev)}</div>
   </div>
   ${runs100(a) ? `<div style="margin-top:12px">${sprintCard(a)}</div>` : ''}
   <div class="hero" style="margin-top:12px"><div class="card"><h3>Training</h3>${planControls(a)}<h3 style="margin-top:12px">Events</h3><div class="sel">${allEv.map((e) => `<label><input type="checkbox" data-ev="${a.id}|${e}" ${a.events.includes(e) ? 'checked' : ''}> ${esc(OSS.EVENTS[e].name)}</label>`).join('')}</div>
   <label class="sel" style="margin-top:8px"><label><input type="checkbox" data-indoor="${a.id}" ${a.indoorSeason ? 'checked' : ''}> Race the indoor season</label></label></div>
   <div class="card"><h3>Medals</h3>${a.medals.length ? a.medals.slice().reverse().map((m) => `<div style="margin:3px 0"><span class="tag ${'gsb'[m.place - 1]}">${['Gold', 'Silver', 'Bronze'][m.place - 1]}</span> ${esc(m.meet)} · ${esc(evName(m.ev))} · ${fmt(m.t)}${m.upgraded ? ' <span class="mute2">(upgraded)</span>' : ''}</div>`).join('') : '<p class="mute2">None yet.</p>'}
     <h3 style="margin-top:12px">Injury history</h3>${(a.injHist || []).length ? a.injHist.slice().reverse().map((i) => `<div class="mute2">${i.year || ''} · ${esc(i.name)} · ${i.weeks} weeks${i.where ? ' · ' + esc(i.where) : ''}</div>`).join('') : '<p class="mute2">No injuries.</p>'}</div></div>
   <div class="hero" style="margin-top:12px"><div class="card"><h3>Season bests</h3><div class="scroll"><table><thead><tr><th>Year</th><th>Age</th>${a.events.map((e) => `<th class="num">${esc(OSS.EVENTS[e].name)}</th>`).join('')}</tr></thead><tbody>
     <tr class="me"><td>${S.year}</td><td>${A.age(a, S.year)}</td>${a.events.map((e) => `<td class="num">${a.sb[e] ? fmt(a.sb[e]) : '–'}</td>`).join('')}</tr>
     ${seasons.map((s) => `<tr><td>${s.year}</td><td>${s.age || ''}</td>${a.events.map((e) => `<td class="num">${s.sb[e] ? fmt(s.sb[e]) : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
   <div class="card"><h3>Recent races</h3><div class="scroll"><table><tbody>${(a.raceLog || []).slice(-18).reverse().map((r) => `<tr><td class="mute2">${OSS.weekLabel(r.year, r.wk)} ${r.year}</td><td>${esc(r.meet)}<div class="mute2">${esc(OSS.EVENTS[r.ev].name)} · ${esc(r.round)}</div></td><td class="num">${r.place ? r.place + '.' : ''} <b>${fmt(r.t)}</b>${r.wind !== null && r.wind !== undefined ? ` <span class="mute2">${r.wind > 0 ? '+' : ''}${r.wind.toFixed(1)}</span>` : ''}</td><td>${r.rec ? `<span class="tag ${/WR/.test(r.rec) ? 'wr' : /NR/.test(r.rec) ? 'nr' : 'pb'}">${esc(r.rec)}</span>` : ''}</td></tr>`).join('') || '<tr><td class="mute2">No races yet.</td></tr>'}</tbody></table></div></div></div>`;
}

function radar(a) {
  const K = OSS.ATTRS, W = 300, H = 250, cx = W / 2, cy = H / 2 + 4, R = 92;
  const ceil = Object.assign({}, a, { def: { acc: 0, top: 0, send: 0, endu: 0, hurd: 0, start: 0 } });
  const peakYear = a.born + Math.max(Math.round(a.peakAge), A.age(a, S.year));
  const sc = (v) => Math.max(0.05, Math.min(1, (v - 40) / 62));
  const pt = (i, f) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / K.length; return [cx + Math.cos(ang) * R * f, cy + Math.sin(ang) * R * f]; };
  const poly = (fn) => K.map((k, i) => pt(i, sc(fn(k))).map((x) => x.toFixed(1)).join(',')).join(' ');
  const grid = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${K.map((k, i) => pt(i, f).join(',')).join(' ')}" fill="none" stroke="rgba(160,190,255,.18)"/>`).join('');
  const labels = K.map((k, i) => { const [x, y] = pt(i, 1.2); return `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" fill="#9fb0cf" font-size="11" text-anchor="middle" dominant-baseline="middle">${esc(OSS.ATTR_NAMES[k])}</text>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:420px">${grid}<polygon points="${poly((k) => A.attr(ceil, k, peakYear))}" fill="none" stroke="#ffd34d" stroke-width="2" stroke-dasharray="4 3"/><polygon points="${poly((k) => A.attr(a, k, S.year))}" fill="rgba(77,163,255,.35)" stroke="#4da3ff" stroke-width="2"/>${labels}</svg>`;
}

function pbChart(a, ev) {
  const pts = a.seasons.filter((s) => s.sb[ev]).map((s) => ({ y: s.year, t: s.sb[ev] }));
  if (a.sb[ev]) pts.push({ y: S.year, t: a.sb[ev] });
  if (pts.length < 1) return '<p class="mute2">No marks yet.</p>';
  const W = 420, H = 210, L = 44, B = 26, T = 10, Rr = 10;
  const ys = pts.map((p) => p.y), ts = pts.map((p) => p.t);
  const y0 = Math.min(...ys), y1 = Math.max(...ys, y0 + 1);
  const tmin = Math.min(...ts), tmax = Math.max(...ts, tmin + 0.05);
  const pad = (tmax - tmin) * 0.15 + 0.02;
  const X = (y) => L + ((y - y0) / (y1 - y0)) * (W - L - Rr), Y = (t) => T + ((t - (tmin - pad)) / (tmax + pad - (tmin - pad))) * (H - T - B);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + X(p.y).toFixed(1) + ' ' + Y(p.t).toFixed(1)).join(' ');
  const ticks = [tmin, (tmin + tmax) / 2, tmax].map((t) => `<text x="${L - 6}" y="${Y(t).toFixed(0)}" fill="#6f7f9e" font-size="11" text-anchor="end" dominant-baseline="middle">${fmt(t)}</text><line x1="${L}" x2="${W - Rr}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" stroke="rgba(160,190,255,.1)"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">${ticks}<path d="${line}" fill="none" stroke="#ffd34d" stroke-width="2.5"/>${pts.map((p) => `<circle cx="${X(p.y).toFixed(1)}" cy="${Y(p.t).toFixed(1)}" r="3.5" fill="#ffd34d"/>`).join('')}<text x="${L}" y="${H - 6}" fill="#6f7f9e" font-size="11">${y0}</text><text x="${W - Rr}" y="${H - 6}" fill="#6f7f9e" font-size="11" text-anchor="end">${y1}</text></svg><p class="mute2">Faster times sit higher. Wind-legal season bests.</p>`;
}

function labView() {
  OSS.Lab.init(S);
  const L = S.lab;
  const res = OSS.RESEARCH.map((r) => {
    const done = L.done[r.id], cur = L.current && L.current.id === r.id, locked = S.year < r.year;
    return `<div class="card ${done ? 'hi' : ''}" style="${locked ? 'opacity:.5' : ''}"><div class="row"><b>${esc(r.name)}</b><span class="spacer"></span>${done ? '<span class="tag pb">Done</span>' : cur ? `<span class="tag">${L.current.weeks} weeks left</span>` : locked ? `<span class="tag">From ${r.year}</span>` : `<button class="sm pri" data-research="${r.id}" ${L.current ? 'disabled' : ''}>Start (${money(r.cost)}, ${r.weeks} wk)</button>`}</div><div class="mute2">${esc(r.desc)}</div></div>`;
  }).join('');
  const squadRows = sq().map((a) => {
    const can = OSS.Lab.canDope(S, a);
    const cells = Object.entries(OSS.PROGRAMS).map(([pid, P]) => {
      const lv = a.dope && a.dope.progs[pid] ? a.dope.progs[pid] : 0;
      if (S.year < P.year) return `<td class="mute2">From ${P.year}</td>`;
      if (pid === 'gene' && a.geneEdited) return `<td><span class="tag wr">Edited ${a.geneEdited.year}</span></td>`;
      if (can !== 'ok') return `<td class="mute2">${can === 'refuses' ? 'Refuses' : can === 'banned' ? 'Banned' : ''}</td>`;
      return `<td><select data-prog="${a.id}|${pid}"><option value="0" ${lv === 0 ? 'selected' : ''}>None</option><option value="1" ${lv === 1 ? 'selected' : ''}>Micro-dose</option><option value="2" ${lv === 2 ? 'selected' : ''}>Full</option></select></td>`;
    }).join('');
    return `<tr><td><b>${esc(a.name)}</b><div class="mute2">${esc(a.trait)}</div></td><td><div class="bar ${a.health < 70 ? 'r' : ''}" style="width:70px"><i style="width:${Math.round(a.health)}%"></i></div></td>${cells}<td class="num">${Math.round(OSS.Lab.detectChance(S, a, false) * 100)}%</td></tr>`;
  }).join('');
  return `<h2>Science lab</h2><div class="row" style="gap:22px;margin:10px 0"><div><div class="big">${Math.round(L.integrity)}</div><div class="mute2">integrity (clean reputation)</div></div><div><div class="big">${L.strikes} / 3</div><div class="mute2">doping cases against your group</div></div><div><div class="big">${L.tests.filter((t) => t.year === S.year).length}</div><div class="mute2">tests on your athletes this year</div></div></div>
   <p class="mute2">Integrity raises federation funding and sponsor money. Three doping cases end your career with a lifetime coaching ban.</p>
   <h3>Clean research</h3><p class="mute2">One project at a time. New technology unlocks as the decades pass.</p><div class="grid">${res}</div>
   ${S.science ? `<h3 style="margin-top:18px">Performance programmes</h3><div class="warn-box">This is the dark route. Programmes add speed but cost health, and testers get better every decade. Stored samples are retested for 10 years, mostly after each Olympic Games. A positive test brings a 4-year ban, a second one a lifetime ban, and every result since the programme began is annulled. The more athletes involved, the more likely someone talks.</div>
   <div class="scroll" style="margin-top:8px"><table><thead><tr><th>Athlete</th><th>Health</th>${Object.values(OSS.PROGRAMS).map((P) => `<th title="${esc(P.desc)}">${esc(P.name)}</th>`).join('')}<th class="num">Test risk</th></tr></thead><tbody>${squadRows}</tbody></table></div>
   <p class="mute2">${Object.values(OSS.PROGRAMS).map((P) => `<b>${esc(P.name)}:</b> ${esc(P.desc)}`).join(' ')}</p>` : '<p class="mute2">This career is in clean sport mode, so doping programmes are off.</p>'}
   <div class="hero" style="margin-top:12px"><div class="card"><h3>Testing log</h3><div class="scroll"><table><tbody>${L.tests.slice(-20).reverse().map((t) => `<tr><td class="mute2">${t.year} wk ${t.wk}</td><td>${esc(t.name)}</td><td class="mute2">${esc(t.kind)}${t.where ? ' · ' + esc(t.where) : ''}</td><td>${t.result === 'Positive' ? '<span class="tag wr">Positive</span>' : '<span class="tag">Negative</span>'}</td></tr>`).join('') || '<tr><td class="mute2">No tests yet.</td></tr>'}</tbody></table></div></div>
   <div class="card"><h3>Doping cases</h3><div class="scroll"><table><tbody>${L.scandals.slice().reverse().slice(0, 20).map((x) => `<tr class="${x.player ? 'me' : ''}"><td class="mute2">${x.year}</td><td>${flag(x.country)} ${esc(x.name)}</td><td class="mute2">${esc(x.how)}</td><td>${x.life ? 'Life ban' : '4-year ban'}</td></tr>`).join('') || '<tr><td class="mute2">None.</td></tr>'}</tbody></table></div></div></div>`;
}

function calView() {
  const meets = S.cal.filter((m) => relevantMeet(m) && m.type !== 'open');
  // open meetings for this week and next
  const openW = [S.wk, S.wk + 1].map((w) => G.openMeetFor(S, w)).filter(Boolean);
  const all = meets.concat(openW.filter((m) => !meets.includes(m))).sort((a, b) => a.wk - b.wk || a.tier - b.tier);
  return `<div class="row"><h2>Season ${S.year}</h2><span class="spacer"></span><label class="sel"><label><input type="checkbox" id="autoent" ${S.autoEntries ? 'checked' : ''}> Assistant enters meets</label></label></div>
   <p class="mute2">Meet organisers invite about the top 20 in the world to Diamond League and indoor tour meetings, so enter developing athletes in open meetings. Championship teams are picked by your federation from marks and the national championships. Indoor meetings run January to March; Australian, South African and New Zealand nationals are held in their own autumn.</p>
   ${all.map((m) => meetRow(m)).join('')}`;
}
function meetRow(m) {
  const past = m.wk < S.wk;
  const isNow = m.wk === S.wk;
  const open = ui.meetOpen[m.id] || isNow;
  const st = S.results[m.id];
  let body = '';
  if (open && !past) {
    if (m.champ && m.type !== 'ultimate') {
      body = `<div class="mute2">Selection is made from current marks when the championships start. Projected team from your group:</div>` + champProjection(m);
    } else {
      body = sq().map((a) => {
        if (m.indoor && !a.indoorSeason) return `<div class="mute2">${esc(a.name)}: not racing indoors</div>`;
        const opts = m.events.filter((e) => G.canRun(a, e));
        if (!opts.length) return '';
        const ent = (S.entries[m.id] || {})[a.id] || [];
        return `<div class="row" style="margin:4px 0"><span style="width:170px">${esc(a.name)}${a.injury ? ' <span class="tag inj">injured</span>' : ''}</span><div class="sel">${opts.map((e) => `<label><input type="checkbox" data-ent="${m.id}|${a.id}|${e}" ${ent.includes(e) ? 'checked' : ''}> ${esc(OSS.EVENTS[e].name)}</label>`).join('')}</div></div>`;
      }).join('');
    }
  }
  return `<div class="card ${isNow ? 'hi' : ''}" style="margin:8px 0;${past ? 'opacity:.6' : ''}"><div class="row"><span class="mute2" style="width:62px">${OSS.weekLabel(S.year, m.wk)}</span><b>${esc(meetLabel(m))}</b><span class="mute2">${esc(typeName(m))}${m.city ? ' · ' + esc(m.city) : ''}${m.trials ? ' · Olympic trials' : ''}</span>${m.indoor ? '<span class="tag">Indoor</span>' : ''}${m.major ? '<span class="tag g">Global</span>' : ''}<span class="spacer"></span>${st ? `<button class="sm" data-res="${m.id}">Results</button>` : ''}${!past && !isNow ? `<button class="sm" data-mopen="${m.id}">${open ? 'Hide' : 'Entries'}</button>` : ''}</div>${body}</div>`;
}
function champProjection(m) {
  const rows = [];
  for (const ev of m.events) {
    const mine = sq().filter((a) => a.events.includes(ev));
    if (!mine.length) continue;
    const sel = G.selectChamp(S, m, ev);
    for (const a of mine) {
      const inn = sel.includes(a);
      const mk = G.qualMark(a, ev);
      const wd = S.withdrawn[m.id + ':' + a.id];
      rows.push(`<tr><td>${esc(a.name)}</td><td>${esc(OSS.EVENTS[ev].name)}</td><td class="num">${mk < 90 ? fmt(mk) : '–'}</td><td>${wd ? '<span class="tag">Withdrawn</span>' : inn ? '<span class="tag pb">In the team</span>' : '<span class="tag">Not selected</span>'}</td><td>${OSS.EVENTS[ev].std && (m.type === 'olympics' || m.type === 'worlds') ? `<span class="mute2">standard ${fmt(OSS.EVENTS[ev].std)}</span>` : ''}</td><td><button class="sm" data-wd="${m.id}|${a.id}">${wd ? 'Reinstate' : 'Withdraw'}</button></td></tr>`);
    }
  }
  return rows.length ? `<div class="scroll"><table><tbody>${rows.join('')}</tbody></table></div>` : '<div class="mute2">None of your athletes race these events.</div>';
}

function resultsView() {
  const ids = S.resultsOrder.slice().reverse().filter((id) => S.results[id]);
  const open = ui.resultOpen && S.results[ui.resultOpen];
  if (open) {
    const st = open;
    const evs = Object.keys(st.events).concat(Object.keys(st.relays));
    return `<div class="row"><button class="sm" id="res-back">All results</button></div><h2 style="margin-top:8px">${esc(st.name)}</h2><p class="muted">${esc(typeName(st))} · ${esc(st.city || '')} · ${OSS.weekLabel(st.year, st.wk)} ${st.year}</p>
      ${evs.map((ev) => { const relay = !!st.relays[ev]; const R = relay ? st.relays[ev] : st.events[ev]; return `<div class="card" style="margin:10px 0"><h3>${esc(evName(ev))}</h3>${R.rounds.map((rd) => rd.heats.map((h, i) => `<div style="margin-top:8px"><div class="row"><b>${esc(rd.name)}${rd.heats.length > 1 ? ' ' + (i + 1) : ''}</b>${h.wind !== null && h.wind !== undefined ? `<span class="mute2">wind ${h.wind > 0 ? '+' : ''}${h.wind.toFixed(1)}</span>` : ''}<span class="spacer"></span><button class="sm pri" data-watch="${esc(st.id)}|${ev}|${esc(rd.name)}|${i}">Watch in 3D</button></div>${resTable(h, relay, ev)}</div>`).join('')).join('')}</div>`; }).join('')}`;
  }
  return `<h2>Results</h2><p class="mute2">Meetings where your athletes raced, plus every global championship final, from this season and last.</p>
    <div class="scroll"><table><tbody>${ids.map((id) => { const st = S.results[id]; return `<tr><td class="mute2">${OSS.weekLabel(st.year, st.wk)} ${st.year}</td><td><b>${esc(st.name)}</b><div class="mute2">${esc(typeName(st))}</div></td><td>${playerRounds(st).some((r) => r.h.results.some((x) => x.player)) ? '<span class="tag pb">Your athletes</span>' : ''}</td><td><button class="sm" data-res="${id}">Open</button></td></tr>`; }).join('') || '<tr><td class="mute2">No results yet. Results appear after your first races.</td></tr>'}</tbody></table></div>`;
}

function listsView() {
  const ev = ui.listEv;
  const list = OSS.World.list(S, ev, 50);
  const nat = OSS.World.list(S, ev).filter((x) => x.a.country === S.country).slice(0, 12);
  const opts = Object.keys(OSS.EVENTS).map((e) => `<option value="${e}" ${e === ev ? 'selected' : ''}>${esc(evName(e))}</option>`).join('');
  const row = (x, i) => `<tr class="${x.a.player ? 'me' : ''}"><td>${i + 1}</td><td>${flag(x.a.country)} ${esc(x.a.name)}</td><td class="mute2">${esc(x.a.country)}</td><td class="num">${A.age(x.a, S.year)}</td><td class="num"><b>${fmt(x.t)}</b></td></tr>`;
  return `<div class="row"><h2>World lists ${S.year}</h2><span class="spacer"></span><select id="listev">${opts}</select></div>
    <p class="mute2">Best legal marks this season (wind up to +2.0 m/s). World record ${fmt(S.records.world[ev].t)}, ${esc(S.records.world[ev].who)} (${S.records.world[ev].year}).</p>
    <div class="hero"><div class="scroll"><table><thead><tr><th>#</th><th>Athlete</th><th></th><th class="num">Age</th><th class="num">Mark</th></tr></thead><tbody>${list.map(row).join('') || '<tr><td class="mute2">No marks yet this season.</td></tr>'}</tbody></table></div>
    <div><h3>${esc(cname(S.country))}</h3><div class="scroll"><table><tbody>${nat.map((x) => row(x, OSS.World.list(S, ev).indexOf(x))).join('') || '<tr><td class="mute2">No marks yet.</td></tr>'}</tbody></table></div></div></div>`;
}

function progView() {
  const f = G.funding(S), c = G.costs(S);
  const staff = Object.entries(OSS.STAFF).map(([k, s]) => {
    const lv = S.prog.staff[k];
    const next = lv < 4 ? s.cost[lv + 1] : null;
    return `<tr><td><b>${esc(s.name)}</b><div class="mute2">${esc(s.desc)}</div></td><td>${'●'.repeat(lv)}${'○'.repeat(4 - lv)}</td><td class="num">${money(s.cost[lv])}/yr</td><td>${next !== null ? `<button class="sm" data-up="${k}">Upgrade (${money(Math.round(next * 0.5))} now, ${money(next)}/yr)</button>` : ''} ${lv > 0 ? `<button class="sm" data-down="${k}">Cut</button>` : ''}</td></tr>`;
  }).join('');
  const pros = S.prospects.map((p) => {
    const a = p.a; const ev = p.main;
    const tMid = A.timeFor(ev, A.soften(p.est)), tLo = A.timeFor(ev, A.soften(p.est + p.err)), tHi = A.timeFor(ev, A.soften(p.est - p.err));
    return `<tr><td><b>${esc(a.name)}</b><div class="mute2">${S.year + 1 - a.born} · ${esc(OSS.ARCH[a.arch].name)}</div></td><td>${esc(evName(ev))}</td><td class="num">${fmt(tLo)} to ${fmt(tHi)}</td><td class="num">${p.fee ? money(p.fee) : 'Funded'}</td><td><button class="sm pri" data-sign="${p.id}">Sign</button></td></tr>`;
  }).join('');
  return `<h2>Programme</h2><div class="row" style="gap:22px;margin:10px 0"><div><div class="big">${money(S.prog.budget)}</div><div class="mute2">budget now</div></div><div><div class="big">${money(f)}</div><div class="mute2">federation funding next October</div></div><div><div class="big">${money(c)}</div><div class="mute2">yearly staff and stipends</div></div></div>
   <p class="mute2">Medals raise your standing with the federation and bring bigger funding. Prize money arrives as your athletes race. If the budget runs dry the federation cuts staff.</p>
   <div class="card"><h3>Staff</h3><div class="scroll"><table><tbody>${staff}</tbody></table></div></div>
   <div class="card" style="margin-top:12px"><div class="row"><h3>Prospects</h3><span class="spacer"></span><span class="mute2">${S.squad.length} of ${G.squadMax(S)} squad places used</span></div>${S.prospects.length ? `<p class="mute2">Projected best time at peak if they develop fully. Better scouting narrows the range.</p><div class="scroll"><table><tbody>${pros}</tbody></table></div>` : '<p class="mute2">Your scouts report each October. Unsigned prospects join other groups in January.</p>'}</div>
   <div class="card" style="margin-top:12px"><div class="row"><h3>Relay camp</h3><span class="spacer"></span><button class="sm" id="relaycamp" ${S.prog.cohesion >= 0.3 ? 'disabled' : ''}>Run a relay camp ($20k)</button></div><p class="mute2">Baton practice with the national relay pool. Better exchanges and fewer dropped batons this season when your athletes are on the team.</p></div>
   <div class="card" style="margin-top:12px"><h3>Ledger</h3><div class="scroll"><table><tbody>${S.prog.ledger.slice(-14).reverse().map((l) => `<tr><td class="mute2">${l.year} wk ${l.wk}</td><td>${esc(l.why)}</td><td class="num" style="color:${l.k < 0 ? '#ffb3ad' : '#9ff0c0'}">${l.k < 0 ? '-' : '+'}${money(Math.abs(l.k))}</td></tr>`).join('')}</tbody></table></div></div>`;
}

function histView() {
  const games = S.history.games.slice().reverse();
  const open = ui.histOpen !== null && S.history.games.find((g) => g.year === ui.histOpen);
  const futures = [];
  for (let y = OSS.FIRST_GAMES; y <= OSS.LAST_YEAR; y += 4) futures.push(y);
  if (open) {
    const evs = Object.keys(open.finals);
    const table = Object.entries(open.medals).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1] || b[1][2] - a[1][2]);
    return `<button class="sm" id="hist-back">All Games</button><h2 style="margin-top:8px">${esc(open.short)}</h2><p class="muted">${esc(open.name)}${open.realHost ? '' : ' · simulated host city'}</p>
      <div class="hero"><div>${evs.map((ev) => `<div class="card" style="margin-bottom:10px"><h3>${esc(evName(ev))}</h3><table><tbody>${open.finals[ev].top.slice(0, 8).map((x) => `<tr class="${x.player ? 'me' : ''}"><td>${x.place ? (x.place <= 3 ? `<span class="tag ${'gsb'[x.place - 1]}">${x.place}</span>` : x.place) : esc(x.status || '')}</td><td>${flag(x.country)} ${esc(x.name)}${x.runners ? `<div class="mute2">${x.runners.map(esc).join(', ')}</div>` : ''}</td><td class="num">${x.status ? '' : fmt(x.t)}</td><td>${(x.rec || []).map((r) => `<span class="tag wr">${r}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table></div>`).join('')}</div>
      <div class="card"><h3>Sprint medal table</h3><table><thead><tr><th>Country</th><th class="num">G</th><th class="num">S</th><th class="num">B</th></tr></thead><tbody>${table.map(([c, m]) => `<tr class="${c === S.country ? 'me' : ''}"><td>${flag(c)} ${esc(cname(c))}</td><td class="num">${m[0]}</td><td class="num">${m[1]}</td><td class="num">${m[2]}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  return `<h2>Olympic history</h2><p class="mute2">Twenty-four Games from Los Angeles 2028 to ${OSS.LAST_YEAR}. Los Angeles and Brisbane are the announced hosts; the game draws later hosts from cities that have bid or shown interest.</p>
   <div class="grid">${futures.map((y) => { const g = S.history.games.find((x) => x.year === y); const h = OSS.hostFor('oly', y, S.seed); const mine = g && g.medals[S.country]; return `<div class="card ${g ? '' : ''}" style="${g ? '' : 'opacity:.55'}"><div class="row"><h3>${esc(h.city)} ${y}</h3><span class="spacer"></span>${g ? `<button class="sm" data-hist="${y}">Open</button>` : '<span class="mute2">to come</span>'}</div><div class="mute2">${OSS.roman((y - 1892) / 4)} Olympiad${h.real ? '' : ' · simulated host'}</div>${mine ? `<div style="margin-top:6px">${esc(cname(S.country))}: <span class="tag g">${mine[0]}</span> <span class="tag s">${mine[1]}</span> <span class="tag b">${mine[2]}</span></div>` : ''}</div>`; }).join('')}</div>`;
}

function recsView() {
  const evs = Object.keys(OSS.EVENTS).concat(Object.keys(OSS.RELAYS));
  const R = S.records;
  const row = (ev, rec) => rec ? `<tr class="${rec.player ? 'me' : ''}"><td>${esc(evName(ev))}</td><td class="num"><b>${fmt(rec.t)}</b></td><td>${esc(rec.who)}</td><td class="num">${rec.year}</td></tr>` : `<tr><td>${esc(evName(ev))}</td><td class="mute2" colspan="3">No record yet (new event)</td></tr>`;
  const nat = R.nat[S.country];
  return `<h2>Records</h2><div class="hero"><div class="card"><h3>World records</h3><div class="scroll"><table><tbody>${evs.map((e) => row(e, R.world[e])).join('')}</tbody></table></div>
   <h3 style="margin-top:12px">World records set in your career</h3><div class="scroll"><table><tbody>${S.wrHistory.slice().reverse().slice(0, 40).map((w) => `<tr class="${w.player ? 'me' : ''}"><td class="num">${w.year}</td><td>${esc(evName(w.ev))}</td><td class="num">${fmt(w.t)}</td><td>${esc(w.who)}</td></tr>`).join('') || '<tr><td class="mute2">None yet.</td></tr>'}</tbody></table></div></div>
   <div class="card"><h3>Olympic records</h3><div class="scroll"><table><tbody>${Object.keys(R.oly).map((e) => row(e, R.oly[e])).join('')}</tbody></table></div>
   <h3 style="margin-top:12px">${esc(cname(S.country))} records</h3><p class="mute2">Marks before 2027 are estimates for this country's sprint strength.</p><div class="scroll"><table><tbody>${Object.keys(OSS.EVENTS).map((e) => row(e, nat[e])).join('')}</tbody></table></div></div></div>`;
}

function setView() {
  const q = S.quality || detectQuality().level;
  return `<h2>Settings</h2><div class="grid" style="margin-top:12px"><div class="card"><h3>Graphics</h3><p class="mute2">Ultra and High add ambient occlusion, motion blur, film focus and up to 40,000 spectators, and want a real graphics card. Use Medium or Low on phones. The picture sharpens or softens by itself to keep the race smooth.</p><div class="row">${['ultra', 'high', 'medium', 'low'].map((l) => `<button class="sm ${q === l ? 'pri' : ''}" data-q="${l}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div></div>
   <div class="card"><h3>Units</h3><p class="mute2">How height and weight are shown.</p>${unitRow()}</div>
   <div class="card"><h3>Assistant</h3><label class="sel"><label><input type="checkbox" id="autoent2" ${S.autoEntries ? 'checked' : ''}> Enter meets for me</label></label><br><label class="sel" style="margin-top:6px"><label><input type="checkbox" id="autoprog" ${S.autoProgramme ? 'checked' : ''}> Run staff and signings for me</label></label></div>
   <div class="card"><h3>Save</h3><p class="mute2">The game saves in this browser after every week. Copy a save code to move a career to another browser.</p><div class="row"><button class="sm" id="save-now">Save now</button><button class="sm" id="copy-save">Copy save code</button><button class="sm" id="load-code">Load a save code</button></div></div>
   <div class="card"><h3>New career</h3><p class="mute2">This replaces the saved career in this browser.</p><button class="sm red" id="newgame">Start a new career</button></div></div>
   <div class="card" style="margin-top:12px"><h3>About the realism</h3><p class="mute2">World records, Olympic records, the Los Angeles 2028 schedule and qualification standards, and the 2027 and 2028 championship hosts come from World Athletics. Peak ages follow research on elite sprinters (about 25 to 27). Injury risk rises with sudden jumps in training load (acute to chronic load ratio above 1.3 to 1.5), fatigue, age and previous injury, and hamstring strains are the most common. Wind over +2.0 m/s makes marks illegal for records and lists.</p></div>`;
}

function finalScreen() {
  const mine = S.legends.filter((l) => l.player).concat(sq());
  let g = 0, s = 0, b = 0;
  for (const a of mine) for (const m of a.medals || []) if (m.tier >= 6) { if (m.place === 1) g++; else if (m.place === 2) s++; else b++; }
  const m = $('#modal');
  m.innerHTML = `<div class="modal-in"><h2>${S.coachBanned ? 'Banned from coaching' : 'Ninety-six years complete'}</h2><p class="muted">${S.coachBanned ? 'A third doping case ended your career in ' + S.year + '. Before that, your' : 'From Los Angeles 2028 to ' + OSS.LAST_YEAR + ', your'} athletes won ${g} Olympic gold, ${s} silver and ${b} bronze medals and set ${S.wrHistory.filter((w) => w.player).length} world records.</p>
    <h3>Your greatest athletes</h3><table><tbody>${mine.map((a) => ({ a, n: (a.medals || []).filter((x) => x.tier >= 6 && x.place === 1).length })).sort((x, y) => y.n - x.n).slice(0, 10).map(({ a, n }) => `<tr><td>${flag(a.country)} ${esc(a.name)}</td><td>${n} Olympic gold</td></tr>`).join('')}</tbody></table>
    <div class="row" style="margin-top:14px"><button id="fin-close">Look around</button><button class="pri" id="fin-new">Start a new career</button></div></div>`;
  m.classList.remove('hidden');
  $('#fin-close').onclick = () => m.classList.add('hidden');
  $('#fin-new').onclick = () => { m.classList.add('hidden'); startScreen(); };
}

// ---------- rendering and events ----------
function render() {
  if (!S) return;
  const app = $('#app');
  const scroll = $('#panel') ? $('#panel').scrollTop : 0;
  if (pv) { pv.dispose(); try { pv.renderer.forceContextLoss(); } catch (e) {} pv = null; }
  app.innerHTML = shell();
  const pvc = $('#pv');
  if (pvc && ui.athlete && S.athletes[ui.athlete]) { try { const a = S.athletes[ui.athlete]; pv = new ProfileViewer(pvc); pv.show(modelOf(a, a.player ? 'dl' : 'olympics')).catch((e) => console.error(e)); } catch (e) { pvc.replaceWith(document.createTextNode('3D view unavailable in this browser.')); } }
  if (tab === 'set') app.querySelectorAll('[data-units]').forEach((b) => b.onclick = () => { S.units = b.dataset.units; save(); render(); });
  if (tab === 'kit') bindLocker();
  app.querySelectorAll('[data-locker]').forEach((b) => b.onclick = () => { ui.locker.id = +b.dataset.locker; tab = 'kit'; render.resetScroll = true; render(); });
  const p = $('#panel'); if (p && !render.resetScroll) p.scrollTop = scroll; render.resetScroll = false;
  $('#b-week').onclick = () => step('week');
  $('#b-race').onclick = () => step('race');
  $('#b-season').onclick = () => step('season');
  $('#b-games').onclick = () => step('games');
  app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.tab; ui.athlete = null; ui.resultOpen = null; ui.histOpen = null; render.resetScroll = true; render(); });
  app.querySelectorAll('[data-ath]').forEach((b) => b.onclick = (e) => { e.preventDefault(); ui.athlete = +b.dataset.ath; tab = 'squad'; render.resetScroll = true; render(); });
  app.querySelectorAll('[data-focus]').forEach((s) => s.onchange = () => { S.athletes[s.dataset.focus].plan.focus = s.value; save(); render(); });
  app.querySelectorAll('[data-load]').forEach((s) => s.onchange = () => { S.athletes[s.dataset.load].plan.load = +s.value; save(); render(); });
  app.querySelectorAll('[data-auto]').forEach((s) => s.onchange = () => { S.athletes[s.dataset.auto].plan.auto = s.checked; save(); render(); });
  const all = $('#allauto'); if (all) all.onchange = () => { for (const a of sq()) a.plan.auto = all.checked; save(); render(); };
  app.querySelectorAll('[data-ev]').forEach((c) => c.onchange = () => { const [id, ev] = c.dataset.ev.split('|'); const a = S.athletes[id]; if (c.checked) { if (!a.events.includes(ev)) a.events.push(ev); } else if (a.events.length > 1) a.events = a.events.filter((e) => e !== ev); save(); render(); });
  app.querySelectorAll('[data-indoor]').forEach((c) => c.onchange = () => { S.athletes[c.dataset.indoor].indoorSeason = c.checked; save(); });
  app.querySelectorAll('[data-ent]').forEach((c) => c.onchange = () => { const [mid, id, ev] = c.dataset.ent.split('|'); const cur = ((S.entries[mid] || {})[id] || []).filter((e) => e !== ev); if (c.checked) cur.push(ev); G.setEntry(S, mid, +id, cur); save(); });
  app.querySelectorAll('[data-mopen]').forEach((b) => b.onclick = () => { ui.meetOpen[b.dataset.mopen] = !ui.meetOpen[b.dataset.mopen]; render(); });
  app.querySelectorAll('[data-wd]').forEach((b) => b.onclick = () => { const k = b.dataset.wd.replace('|', ':'); if (S.withdrawn[k]) delete S.withdrawn[k]; else S.withdrawn[k] = true; save(); render(); });
  app.querySelectorAll('[data-res]').forEach((b) => b.onclick = () => { ui.resultOpen = b.dataset.res; tab = 'results'; render.resetScroll = true; render(); });
  app.querySelectorAll('[data-watch]').forEach((b) => b.onclick = () => { const [id, ev, rd, i] = b.dataset.watch.split('|'); watchQueue = null; watch(S.results[id], ev, rd, +i); });
  app.querySelectorAll('[data-hist]').forEach((b) => b.onclick = () => { ui.histOpen = +b.dataset.hist; render.resetScroll = true; render(); });
  app.querySelectorAll('[data-up]').forEach((b) => b.onclick = () => { if (!G.upgrade(S, b.dataset.up)) toast('Not enough budget for that upgrade.'); save(); render(); });
  app.querySelectorAll('[data-down]').forEach((b) => b.onclick = () => { G.downgrade(S, b.dataset.down); save(); render(); });
  app.querySelectorAll('[data-sign]').forEach((b) => b.onclick = () => { const r = G.sign(S, +b.dataset.sign); toast(r === 'ok' ? 'Signed.' : r === 'full' ? 'Your squad is full. Release an athlete or upgrade facilities.' : r === 'money' ? 'Not enough budget to sign.' : 'That prospect has gone.'); save(); render(); });
  app.querySelectorAll('[data-research]').forEach((b) => b.onclick = () => { const r = OSS.Lab.startResearch(S, b.dataset.research); toast(r === 'ok' ? 'Research started.' : r === 'money' ? 'Not enough budget.' : 'That project cannot start yet.'); save(); render(); });
  app.querySelectorAll('[data-prog]').forEach((s) => s.onchange = () => { const [id, pid] = s.dataset.prog.split('|'); const r = OSS.Lab.setProgram(S, S.athletes[id], pid, +s.value); if (r !== 'ok') toast(r === 'refuses' ? 'They refuse to take part.' : 'Not possible right now.'); save(); render(); });
  app.querySelectorAll('[data-q]').forEach((b) => b.onclick = () => { S.quality = b.dataset.q; save(true).then(() => location.reload()); });
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('back', () => { ui.athlete = null; render(); });
  on('res-back', () => { ui.resultOpen = null; render(); });
  on('hist-back', () => { ui.histOpen = null; render(); });
  on('camp', () => { if (G.altitudeCamp(S, ui.athlete)) toast('Five weeks at altitude booked.'); else toast('Altitude camps need facilities level 2 and $15k.'); save(); render(); });
  on('rel', () => confirmBox('Release ' + S.athletes[ui.athlete].name + '?', 'They will train with another coach and may race against your athletes.', () => { G.release(S, ui.athlete); ui.athlete = null; save(); render(); }));
  on('relaycamp', () => { if (G.relayCamp(S)) toast('Relay camp done. Exchanges will be sharper this season.'); else toast('Not enough budget.'); save(); render(); });
  on('save-now', () => save(true).then(() => toast('Saved.')));
  on('copy-save', async () => { try { await navigator.clipboard.writeText(G.serialize(S)); toast('Save code copied.'); } catch (e) { toast('Copying is blocked here.'); } });
  on('load-code', () => loadCodeBox());
  on('newgame', () => confirmBox('Start a new career?', 'Your current career in this browser will be replaced.', () => { store.del(); S = null; startScreen(); }));
  const ae = $('#autoent') || $('#autoent2'); if (ae) ae.onchange = () => { S.autoEntries = ae.checked; save(); };
  const ap = $('#autoprog'); if (ap) ap.onchange = () => { S.autoProgramme = ap.checked; save(); };
  const le = $('#listev'); if (le) le.onchange = () => { ui.listEv = le.value; render(); };
}

function confirmBox(title, text, yes) {
  const m = $('#modal');
  m.innerHTML = `<div class="modal-in" style="max-width:440px"><h3>${esc(title)}</h3><p class="muted">${esc(text)}</p><div class="row"><button id="cb-no">Cancel</button><button class="pri" id="cb-yes">Yes</button></div></div>`;
  m.classList.remove('hidden');
  $('#cb-no').onclick = () => m.classList.add('hidden');
  $('#cb-yes').onclick = () => { m.classList.add('hidden'); yes(); };
}
function loadCodeBox() {
  const m = $('#modal');
  m.innerHTML = `<div class="modal-in" style="max-width:520px"><h3>Load a save code</h3><textarea id="code" style="width:100%;height:160px;background:rgba(255,255,255,.06);color:inherit;border:1px solid var(--line);border-radius:8px;padding:8px"></textarea><div class="row" style="margin-top:8px"><button id="lc-no">Cancel</button><button class="pri" id="lc-yes">Load</button></div></div>`;
  m.classList.remove('hidden');
  $('#lc-no').onclick = () => m.classList.add('hidden');
  $('#lc-yes').onclick = () => { try { S = G.deserialize($('#code').value.trim()); m.classList.add('hidden'); save(true); render(); toast('Career loaded.'); } catch (e) { toast('That save code could not be read.'); } };
}

// ---------- start screen ----------
function startScreen() {
  $('#app').innerHTML = '';
  let pick = 'JAM';
  const regions = Object.keys(OSS.REGIONS);
  const stars = (c) => { const d = (c.dM + c.dF) / 2; const n = Math.max(1, Math.round(d * 5)); return '★'.repeat(n) + '☆'.repeat(5 - n); };
  const draw = () => {
    const c = OSS.COUNTRY[pick];
    $('#app').innerHTML = `<div class="start"><div class="start-card"><div><div class="logo-rings" style="margin:0 0 12px"></div><h1>Olympic World</h1><p class="lead">Coach a sprint group through 24 Olympic Games, from Los Angeles 2028 to ${OSS.LAST_YEAR}. Plan training blocks, manage injuries, race the indoor and outdoor seasons and get your athletes picked for the Games.</p>
      <label class="mute2">Coach name</label><input type="text" id="coach" value="${esc(startScreen.coach || 'Coach')}" maxlength="28" style="width:100%;margin:4px 0 14px">
      <div class="card"><h3>${c.flag} ${esc(c.name)}</h3><div class="kv" style="margin-top:6px"><span>Sprint depth</span><span class="stars">${stars(c)}</span><span>Funding</span><span>${money(G.funding({ country: c.code, prog: { fame: 0 } }))} a year</span><span>Nationals</span><span>${esc(c.nat.name)} (${OSS.monthOf(2027, c.nat.wk)})</span><span>Indoors</span><span>${c.ind ? esc(c.ind) : 'No indoor nationals'}</span><span>Selection</span><span>${esc(policyText(c).replace('Selection: ', ''))}</span></div>
      <p class="mute2" style="margin-top:8px">${c.dM + c.dF > 1.4 ? 'A sprint superpower: rich talent, but the domestic fight for three places is brutal.' : c.dM + c.dF > 0.8 ? 'A strong sprint nation with room to grow.' : 'A small sprint nation: easier selection, thinner talent and less money.'}</p></div>
      <div class="card" style="margin-top:12px"><h3>Mode</h3><div class="sel" style="margin-top:6px"><label><input type="radio" name="mode" value="science" ${startScreen.mode !== 'clean' ? 'checked' : ''}> Science franchise: clean research, or doping and gene editing at your own risk</label><label><input type="radio" name="mode" value="clean" ${startScreen.mode === 'clean' ? 'checked' : ''}> Clean sport: research only</label></div></div>
      <div class="row" style="margin-top:14px"><button class="pri" id="go">Start career</button>${startScreen.hasSave ? '<button id="cont">Continue saved career</button>' : ''}<button id="code">Load save code</button></div></div>
      <div><h3>Choose your country</h3>${regions.map((r) => `<div class="mute2" style="margin:10px 0 4px">${esc(OSS.REGIONS[r])}</div><div class="ctry">${OSS.COUNTRIES.filter((x) => x.region === r).map((x) => `<button data-c="${x.code}" class="${x.code === pick ? 'on' : ''}"><span>${x.flag} ${esc(x.name)}</span><span class="stars">${stars(x)}</span></button>`).join('')}</div>`).join('')}</div></div></div>`;
    $('#app').querySelectorAll('[name=mode]').forEach((r) => r.onchange = () => { startScreen.mode = r.value; });
    $('#app').querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { startScreen.coach = $('#coach').value; pick = b.dataset.c; draw(); venue.build('outdoor', { city: OSS.COUNTRY[pick].name, session: 'evening', flag: OSS.KIT[pick] }); });
    $('#go').onclick = () => {
      S = G.newGame({ country: pick, coach: ($('#coach').value || 'Coach').slice(0, 28), autoEntries: true, quality: startScreen.quality, science: startScreen.mode !== 'clean' });
      tab = 'home'; save(true); render();
    };
    const ct = $('#cont'); if (ct) ct.onclick = async () => { S = G.deserialize(await store.get()); render(); };
    $('#code').onclick = () => loadCodeBox();
  };
  draw();
}

// ---------- boot ----------
(async function boot() {
  await store.open();
  let saved = null;
  try { saved = await store.get(); } catch (e) {}
  let pref = null;
  if (saved) { try { S = G.deserialize(saved); pref = S.quality; } catch (e) { S = null; } }
  try {
    const quality = detectQuality(pref || undefined); await loadAthletes(quality.level);
    venue = new Venue3D($('#gl'), { quality });
    player = new RacePlayer(venue, null);
    venue.build('outdoor', { city: S ? OSS.COUNTRY[S.country].name : 'Los Angeles', session: 'evening', flag: S ? OSS.KIT[S.country] : OSS.KIT.USA });
  } catch (e) {
    console.error(e);
    $('#boot-msg').textContent = 'This browser could not start WebGL, so the 3D stadium is off. The game still plays.';
  }
  const boot = $('#boot'); boot.style.opacity = 0; setTimeout(() => boot.classList.add('hidden'), 700);
  if (S) { startScreen.hasSave = true; S = null; startScreen(); }
  else startScreen();
  window.addEventListener('keydown', (e) => { if (!S || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return; if (e.key === 'n') step('week'); if (e.key === 'r') step('race'); if (e.key === 'Escape') { $('#modal').classList.add('hidden'); } });
  window.__oss = () => S; // for debugging in the console
})();
