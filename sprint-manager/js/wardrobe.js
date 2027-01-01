/* Olympic World: Sprint Program - the locker room: what athletes can look like and wear, and which kit they race in. */
(function (G) {
  const OSS = G.OSS;
  const HEX = /^#[0-9a-f]{6}$/i;
  const W = {
    // [id, name, skin texture, strength, swatch]
    SKIN: [['d1', 'Deep', 'dark', 0.85, '#3b241a'], ['d2', 'Dark', 'dark', 1.15, '#55352a'], ['d3', 'Rich brown', 'dark', 1.5, '#704a38'], ['d4', 'Brown', 'dark', 1.9, '#8c6048'], ['l1', 'Bronze', 'light', 0.46, '#96694d'], ['l2', 'Olive', 'light', 0.6, '#b48566'], ['m1', 'Golden', 'mid', 0.76, '#c89a78'], ['m2', 'Warm', 'mid', 0.92, '#dcb08e'], ['l3', 'Fair', 'light', 0.74, '#dfae90'], ['l4', 'Light', 'light', 0.86, '#efc7ae']],
    FACE: [['african', 'Shape 1'], ['asian', 'Shape 2'], ['caucasian', 'Shape 3']],
    HAIR: [['shaved', 'Shaved'], ['buzz', 'Buzz cut'], ['crew', 'Crew cut'], ['coils', 'Short coils'], ['hightop', 'High top'], ['hawk', 'Mohawk'], ['bigcoils', 'Big coils'], ['afro', 'Afro'], ['rows', 'Cornrows'], ['rowsbun', 'Cornrows and bun'], ['short01', 'Tousled'], ['short02', 'Short crop'], ['short04', 'Swept'], ['pony', 'Ponytail']],
    HAIRC: ['#0b0908', '#1a120c', '#2c1d12', '#4a3018', '#7a5429', '#b98a4a', '#d9c08a', '#8f8d8a', '#8a2f14', '#c21f2e', '#e0529c', '#6a3fc0', '#1f6fe0', '#14a06a'],
    EYES: [['eye_brown', 'Brown', '#3c2314'], ['eye_brownlight', 'Hazel', '#8a5c2c'], ['eye_blue', 'Blue', '#5f8fb8'], ['eye_green', 'Green', '#6d8a55']],
    BEARD: [[0, 'None'], [0.3, 'Stubble'], [0.6, 'Short'], [0.95, 'Full']],
    // sliders: [morph, label, range]
    SLIDE: [['headFat', 'Face fullness', 0.6], ['jaw', 'Jaw', 1], ['cheek', 'Cheekbones', 1], ['chinW', 'Chin width', 1], ['chinH', 'Chin length', 1], ['noseW', 'Nose width', 1], ['noseL', 'Nose length', 1], ['hump', 'Nose bridge', 1], ['lips', 'Lips', 1], ['mouthW', 'Mouth width', 1], ['browY', 'Brow height', 1]],
    SIDES: [['', 'None'], ['L', 'Left'], ['R', 'Right'], ['B', 'Both']],
    SOCKS: [[0, 'Low'], [1, 'Crew'], [2, 'Knee high'], [3, 'Calf sleeves']],
    INK: [[0, 'None'], [1, 'Armbands'], [2, 'Linework'], [3, 'Full sleeve']],
    SHADES: [['', 'None'], ['#101418', 'Smoke'], ['#c8781e', 'Amber'], ['#1f6fe0', 'Ice blue'], ['#b3208e', 'Magenta'], ['#1e9c5a', 'Green'], ['#c9ccd2', 'Mirror']],
    CUT: [[0, 'Singlet and half tights', 'M'], [1, 'Short-sleeve speedsuit', 'MW'], [2, 'Crop top and briefs', 'W'], [3, 'Crop top and short tights', 'W'], [5, 'Singlet and full tights', 'MW'], [4, 'Long-sleeve speedsuit', 'MW']],
    DESIGN: [[9, 'Plain'], [0, 'Side stripe'], [1, 'Chest split'], [2, 'Speed stripes'], [3, 'Hoops'], [4, 'Halftone fade'], [5, 'Lightning'], [6, 'Centre panel'], [7, 'Camo'], [8, 'Sash'], [10, 'Shards'], [11, 'Pinstripe']],
    EMBLEM: [['', 'None'], ['bolt', 'Bolt'], ['star', 'Star'], ['crown', 'Crown'], ['flame', 'Flame'], ['wings', 'Wings'], ['shield', 'Shield']],
    PRESETS: [['Midnight', '#0d1526', '#0d1526', '#19d3ff', 10], ['Inferno', '#e8231a', '#1a0d0c', '#ffb01f', 4], ['Volt', '#c8ff1a', '#14161c', '#14161c', 5], ['Glacier', '#eef4f8', '#1f6fe0', '#14161c', 2], ['Royal', '#4a1f9c', '#1b0d3c', '#ffd34d', 8], ['Jungle', '#2f5a34', '#14241a', '#c9b27a', 7], ['Sunset', '#ff6a3d', '#8a1f6a', '#ffe0a8', 4], ['Classic', '#ffffff', '#14161c', '#d01f2e', 3]],
  };
  // Body size. Stored in cm and kg; shown in either system. Weight limits follow height, so every body stays a plausible athlete.
  const LB = 0.45359237, IN = 2.54, one = (x) => Math.round(x * 10) / 10, mid = (x, a, b) => Math.min(b, Math.max(a, x));
  W.HEIGHT = { M: [155, 213], W: [145, 200] };
  W.weightRange = (sex, cm) => { const k = (cm / 100) * (cm / 100); return [Math.ceil((sex === 'W' ? 17 : 18) * k), Math.floor((sex === 'W' ? 28 : 31) * k)]; };
  W.setBody = (a, cm, kg) => {
    if (!a.body0) a.body0 = [a.heightCm, a.massKg];
    const r = W.HEIGHT[a.sex] || W.HEIGHT.M; a.heightCm = one(mid(Number.isFinite(cm) ? cm : a.heightCm, r[0], r[1])); const w = W.weightRange(a.sex, a.heightCm); a.massKg = one(mid(Number.isFinite(kg) ? kg : a.massKg, w[0], w[1]));
  };
  W.resetBody = (a) => { if (a.body0) { [a.heightCm, a.massKg] = a.body0; delete a.body0; } };
  W.toInches = (cm) => Math.round(cm / IN); W.fromInches = (i) => i * IN; W.toPounds = (kg) => Math.round(kg / LB); W.fromPounds = (l) => l * LB;
  W.fmtHeight = (cm, units) => { if (units !== 'imperial') return Math.round(cm) + ' cm'; const i = W.toInches(cm); return Math.floor(i / 12) + ' ft ' + (i % 12) + ' in'; };
  W.fmtWeight = (kg, units) => (units === 'imperial' ? W.toPounds(kg) + ' lb' : Math.round(kg) + ' kg');

  const has = (list, v) => list.some((x) => x[0] === v);
  const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);

  // A fresh team kit keeps the country's colours but not its name, so it is ready to be made your own.
  W.defaultKit = (S) => { const k = OSS.KIT[S.country] || ['#1b3a8c', '#c8102e', '#ffffff']; return { on: false, a: k[0], b: k[1], c: k[2], design: 2, cutM: 0, cutW: 3, text: '', emblem: 'bolt', bib: '#fbfbf8' }; };
  W.cleanKit = (k, d) => {
    k = k && typeof k === 'object' ? k : {};
    return { on: !!k.on, a: hex(k.a, d.a), b: hex(k.b, d.b), c: hex(k.c, d.c), design: has(W.DESIGN, k.design) ? k.design : d.design, cutM: W.CUT.some((x) => x[0] === k.cutM && x[2].includes('M')) ? k.cutM : d.cutM, cutW: W.CUT.some((x) => x[0] === k.cutW && x[2].includes('W')) ? k.cutW : d.cutW, text: typeof k.text === 'string' ? k.text.slice(0, 10) : d.text, emblem: has(W.EMBLEM, k.emblem) ? k.emblem : d.emblem, bib: hex(k.bib, d.bib) };
  };
  // Only fields the player has changed are kept; everything else stays as the athlete was born.
  W.cleanLook = (l) => {
    const o = {}; if (!l || typeof l !== 'object') return o;
    if (has(W.SKIN, l.skin)) o.skin = l.skin; if (has(W.FACE, l.face)) o.face = l.face; if (has(W.HAIR, l.hair)) o.hair = l.hair; if (has(W.EYES, l.eye)) o.eye = l.eye;
    if (has(W.BEARD, l.beard)) o.beard = l.beard; if (has(W.SOCKS, l.socks)) o.socks = l.socks; if (has(W.INK, l.ink)) o.ink = l.ink; if (has(W.SHADES, l.shades)) o.shades = l.shades;
    for (const k of ['sleeve', 'wrist', 'inkSide']) if (has(W.SIDES, l[k])) o[k] = l[k];
    for (const k of ['hairC', 'shoe', 'shoe2', 'sockC', 'sleeveC', 'wristC', 'bandC']) if (hex(l[k])) o[k] = hex(l[k]);
    if (l.band) o.band = true;
    if (l.m && typeof l.m === 'object') { const m = {}; for (const [k] of W.SLIDE) if (Number.isFinite(l.m[k])) m[k] = Math.max(-1, Math.min(1, l.m[k])); if (Object.keys(m).length) o.m = m; }
    return o;
  };
  W.init = (S) => { if (S.units !== 'imperial' && S.units !== 'metric') S.units = null; S.teamKit = W.cleanKit(S.teamKit, W.defaultKit(S)); for (const id in S.athletes) { const a = S.athletes[id]; if (a.tune || a.char0 || a.style !== undefined) OSS.Athlete.cleanRatings(a); if (a.look) a.look = W.cleanLook(a.look); if (a.body0) { if (!Array.isArray(a.body0) || a.body0.length !== 2 || !(a.body0[0] > 120 && a.body0[0] < 240 && a.body0[1] > 30 && a.body0[1] < 200)) delete a.body0; W.setBody(a, +a.heightCm, +a.massKg); } if (a.kit) a.kit = W.cleanKit(a.kit, S.teamKit); } };

  // The Olympics are raced in national colours. Everywhere else an athlete wears their own kit, then the team kit, then the national one.
  W.kitFor = (S, a, type, relay) => {
    if (type === 'olympics' || !S.teamKit) return null;
    const own = a && a.kit && a.kit.on && !relay ? a.kit : S.teamKit.on ? S.teamKit : null; if (!own) return null;
    return { colors: [own.a, own.b, own.c], design: own.design, cut: a && a.sex === 'W' ? own.cutW : own.cutM, text: own.text, emblem: own.emblem, bib: own.bib };
  };
  // Everything the 3D model needs to dress an athlete for a meet.
  W.dress = (S, id, sex, type, relay, country) => {
    const a = S.athletes[id], mine = a && a.player; if (!mine && !(relay && country === S.country)) return {}; // relay teams match, whoever runs
    const o = { look: (mine && a.look) || null, kit: W.kitFor(S, mine ? a : { sex }, type, relay) };
    if (mine && a.body0) { o.heightCm = a.heightCm; o.massKg = a.massKg; } return o;
  };

  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  W.randomLook = (sex) => {
    const o = { skin: pick(W.SKIN)[0], face: pick(W.FACE)[0], hair: pick(W.HAIR)[0], hairC: W.HAIRC[Math.floor(Math.random() * (Math.random() < 0.75 ? 5 : W.HAIRC.length))], eye: pick(W.EYES)[0], m: {} };
    if (sex === 'M') o.beard = pick(W.BEARD)[0]; for (const [k] of W.SLIDE) o.m[k] = Math.round((Math.random() * 2 - 1) * 70) / 100; return o;
  };
  W.randomKit = (k) => { const p = pick(W.PRESETS); return Object.assign({}, k, { on: true, a: p[1], b: p[2], c: p[3], design: pick(W.DESIGN)[0], emblem: pick(W.EMBLEM)[0], cutM: pick(W.CUT.filter((c) => c[2].includes('M')))[0], cutW: pick(W.CUT.filter((c) => c[2].includes('W')))[0] }); };
  OSS.Wardrobe = W;
})(typeof window !== 'undefined' ? window : globalThis);
