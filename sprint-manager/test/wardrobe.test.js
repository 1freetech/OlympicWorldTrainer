// Checks who wears what: custom kits everywhere but the Olympics, looks everywhere, and saves old and new.
// Run: node test/wardrobe.test.js
const assert = require('assert');
const O = require('./load.js');
const W = O.Wardrobe, S = O.Game.newGame({ country: 'JAM', seed: 5 });
const [a, b] = S.squad.map((i) => S.athletes[i]);
const wear = (x, type, relay) => W.dress(S, x.id, x.sex, type, relay, x.country).kit;

assert(S.teamKit && !S.teamKit.on, 'a new career starts in national colours');
for (const m of ['dl', 'olympics', 'nat']) assert.strictEqual(wear(a, m), null);

S.teamKit = W.cleanKit(W.randomKit(S.teamKit), W.defaultKit(S)); S.teamKit.a = '#112233';
const types = ['tour', 'natIndoor', 'worldIndoor', 'contIndoor', 'nat', 'worldRelays', 'dl', 'dlfinal', 'cont', 'nationalGames', 'olympics', 'worlds', 'ultimate', 'open'];
for (const t of types) assert.strictEqual(!!wear(a, t), t !== 'olympics', 'team kit at ' + t);
assert.strictEqual(wear(a, 'dl').colors[0], '#112233');

a.kit = Object.assign({}, S.teamKit, { on: true, a: '#abcdef' });
assert.strictEqual(wear(a, 'worlds').colors[0], '#abcdef', 'an own kit beats the team kit');
assert.strictEqual(wear(b, 'worlds').colors[0], '#112233');
assert.strictEqual(wear(a, 'worldRelays', true).colors[0], '#112233', 'relay teams match');
assert.strictEqual(wear(a, 'olympics', true), null);
const mate = { id: -1, sex: 'M', country: 'JAM' }, rival = { id: -2, sex: 'M', country: 'USA' };
assert(wear(mate, 'worldRelays', true) && !wear(mate, 'dl') && !wear(rival, 'worldRelays', true), 'only your own relay team is dressed');

a.look = W.cleanLook({ skin: 'l2', hair: 'hawk', hairC: '#C21F2E', beard: 0.95, m: { jaw: 9, nope: 1 }, shoe: 'red', extra: 1 });
assert.deepStrictEqual(a.look, { skin: 'l2', hair: 'hawk', beard: 0.95, hairC: '#c21f2e', m: { jaw: 1 } }, 'odd values are dropped');
assert.strictEqual(W.dress(S, a.id, a.sex, 'olympics', false, 'JAM').look, a.look, 'looks go to the Olympics too');

// height and weight, in both systems
const h0 = b.heightCm, m0 = b.massKg;
for (let i = 58; i <= 83; i++) { W.setBody(a, W.fromInches(i)); if (W.fromInches(i) >= W.HEIGHT[a.sex][0]) assert.strictEqual(W.toInches(a.heightCm), i, 'inches survive saving'); }
W.setBody(b, 1000, 1); assert.deepStrictEqual([b.heightCm, b.massKg], [W.HEIGHT[b.sex][1], W.weightRange(b.sex, b.heightCm)[0]], 'limits hold');
W.resetBody(b); assert.deepStrictEqual([b.heightCm, b.massKg, b.body0], [h0, m0, undefined]);
W.setBody(a, W.fromInches(72), W.fromPounds(180)); assert.strictEqual(W.fmtHeight(a.heightCm, 'imperial') + W.fmtWeight(a.massKg, 'imperial'), '6 ft 0 in180 lb'); assert.strictEqual(W.fmtHeight(a.heightCm, 'metric') + W.fmtWeight(a.massKg, 'metric'), '183 cm82 kg');
assert.strictEqual(W.fmtHeight(182.6, 'imperial'), '6 ft 0 in', 'never 5 ft 12 in'); assert.strictEqual(W.dress(S, a.id, a.sex, 'olympics', false, 'JAM').massKg, a.massKg, 'the new body races everywhere');

// size and speed
const A = O.Athlete, c = S.athletes[S.squad[2]], secs = (ev, cm, kg) => { W.resetBody(c); W.setBody(c, cm, kg); const d = A.bodySeconds(c, ev, S.year); W.resetBody(c); return d; };
const before = c.events.map((e) => A.eventRating(c, e, S.year));
for (const ev of c.events) {
  assert.strictEqual(A.bodySeconds(c, ev, S.year), 0, 'nobody changes until resized');
  const [cm, kg] = A.bestBody(ev), best = secs(ev, cm, kg);
  assert(best < 0.001 && best > -0.012 * O.EVENTS[ev].t95, 'the best size helps a little: ' + ev + ' ' + best);
  for (const [dh, dw] of [[12, 0], [-12, 0], [0, 12], [0, -9]]) assert(secs(ev, cm + dh, kg + dw) > best, 'every other size is slower: ' + ev);
  const r = W.HEIGHT[c.sex]; for (const H of r) for (const kg2 of W.weightRange(c.sex, H)) { const d = secs(ev, H, kg2); assert(d > 0 && d < 0.014 * O.EVENTS[ev].t95, 'size is a factor, not the end-all'); assert(d < 0.014 * O.EVENTS[ev].t95, 'extreme bodies are slow, not broken: ' + ev + ' ' + d); }
}
assert(A.bestBody('M400')[0] > A.bestBody('M100')[0] && A.bestBody('W400')[1] < A.bestBody('M400')[1]);
assert.deepStrictEqual(c.events.map((e) => A.eventRating(c, e, S.year)), before, 'resetting restores speed');

const back = O.Game.deserialize(O.Game.serialize(S));
assert.deepStrictEqual([back.teamKit, back.athletes[a.id].look, back.athletes[a.id].kit, back.athletes[a.id].heightCm, back.athletes[a.id].massKg], [S.teamKit, a.look, a.kit, a.heightCm, a.massKg], 'saved and loaded');
const old = JSON.parse(O.Game.serialize(S)); delete old.teamKit; delete old.athletes[a.id].look; delete old.athletes[a.id].kit;
assert.strictEqual(O.Game.deserialize(JSON.stringify(old)).teamKit.on, false, 'older saves load in national colours');
const bad = JSON.parse(O.Game.serialize(S)); bad.teamKit = { on: 1, a: '"><script>', design: 99, text: 'far too long a name', cutM: 2 };
const k = O.Game.deserialize(JSON.stringify(bad)).teamKit; assert(/^#[0-9a-f]{6}$/.test(k.a) && k.design !== 99 && k.text.length === 10 && k.cutM !== 2, 'broken kits are repaired');
for (let i = 0; i < 300; i++) for (const s of ['M', 'W']) { const l = W.randomLook(s); assert.deepStrictEqual(W.cleanLook(l), W.cleanLook(W.cleanLook(l))); assert(W.cleanLook(l).hair && W.cleanKit(W.randomKit(S.teamKit), S.teamKit).on); }
console.log('wardrobe ok:', types.length, 'meet types');
