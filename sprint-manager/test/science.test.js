// Checks the science lab: clean research finishes, and doping gets caught and annulled.
// Run: node test/science.test.js
const assert = require('assert');
const O = require('./load.js');

const dirty = O.Game.newGame({ country: 'USA', seed: 9, autoManage: true, science: true });
while (!dirty.over && dirty.year < 2060) {
  if (dirty.wk === 2) for (const a of O.Game.squad(dirty)) O.Lab.setProgram(dirty, a, 'anabolic', 2);
  O.Game.advance(dirty);
}
assert(dirty.lab.scandals.some((x) => x.player), 'a full doping programme is caught');
assert(dirty.coachBanned, 'three cases end the career');
for (const x of dirty.lab.scandals.filter((s) => s.player)) {
  const a = dirty.athletes[x.id];
  if (a) assert(a.ban, 'caught athlete is banned');
}
const clean = O.Game.newGame({ country: 'GBR', seed: 4, autoManage: true, science: false });
while (clean.year < 2036) {
  if (!clean.lab.current) for (const r of O.RESEARCH) if (O.Lab.startResearch(clean, r.id) === 'ok') break;
  O.Game.advance(clean);
}
assert(Object.keys(clean.lab.done).length >= 5, 'clean research projects finish');
assert.strictEqual(clean.lab.strikes, 0);
assert(O.Lab.setProgram(clean, O.Game.squad(clean)[0], 'anabolic', 2) === 'off', 'doping is off in clean mode');
const a = O.Game.squad(clean)[0];
assert(a.heightCm > 150 && a.massKg > 40 && a.hometown && a.trait, 'athletes have profiles');
console.log('science ok: doping career ended in', dirty.year, 'after', dirty.lab.scandals.filter((s) => s.player).length, 'cases; clean career finished', Object.keys(clean.lab.done).length, 'projects');
