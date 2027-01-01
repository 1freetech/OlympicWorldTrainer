// Plays complete 96-year careers headless and checks that the simulation stays realistic.
// Run: node test/full-career.test.js        (add USA or NZL to play just that career, for example to run both at once)
const assert = require('assert');
const O = require('./load.js');

function career(country, seed, opts) {
  const s = O.Game.newGame(Object.assign({ country, seed }, opts));
  let weeks = 0, minSquad = 99;
  while (!s.over) {
    O.Game.advance(s);
    weeks++;
    if (s.year > 2030) minSquad = Math.min(minSquad, s.squad.length);
    assert(weeks < 52 * 100, 'career did not end');
  }
  return { s, minSquad };
}

const t0 = Date.now();
for (const [c, seed, opts] of [['USA', 1, { autoManage: true }], ['NZL', 2, { autoEntries: true }]].filter((x) => !process.argv[2] || x[0] === process.argv[2])) {
  const { s, minSquad } = career(c, seed, opts);
  assert.strictEqual(s.history.games.length, 24, '24 Olympic Games');
  assert.strictEqual(s.history.games[0].year, 2028);
  assert.strictEqual(s.history.games[23].year, 2120);
  assert(s.history.games[0].city === 'Los Angeles' && s.history.games[1].city === 'Brisbane');
  for (const g of s.history.games) {
    for (const ev of ['M100', 'W100', 'M400', 'W400H', 'R4x100M']) assert(g.finals[ev], g.year + ' has a ' + ev + ' final');
    const m100 = g.finals.M100.top.find((x) => x.place === 1).t;
    const w100 = g.finals.W100.top.find((x) => x.place === 1).t;
    assert(m100 > 9.3 && m100 < 10.2, 'men 100m Olympic winning time ' + m100 + ' in ' + g.year);
    assert(w100 > 10.2 && w100 < 11.2, 'women 100m Olympic winning time ' + w100 + ' in ' + g.year);
  }
  const indivWR = s.wrHistory.filter((w) => !w.ev.startsWith('R'));
  assert(indivWR.length < 60, 'individual world records stay rare: ' + indivWR.length);
  assert(minSquad >= 2, 'squad never collapses (' + minSquad + ')');
  const kb = Math.round(O.Game.serialize(s).length / 1024);
  assert(kb < 8000, 'save size ' + kb + ' KB');
  const back = O.Game.deserialize(O.Game.serialize(s));
  assert.strictEqual(back.year, s.year);
  console.log(c, 'ok:', s.history.games.length, 'Games,', indivWR.length, 'individual WRs,', 'min squad', minSquad, ',', kb, 'KB save');
}
console.log('all careers passed in', Math.round((Date.now() - t0) / 1000), 's');
