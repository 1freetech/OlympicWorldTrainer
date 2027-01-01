#!/usr/bin/env python3
"""Builds assets/human.{json,bin} and the athlete textures from MakeHuman's CC0 assets.

  python3 build_athletes.py --mesh <makehuman>/makehuman/data --proxies <makehuman-assets>/base \
      --textures <makehuman release>/data

Only assets that ship in MakeHuman's own bundle are used (CC0 1.0, see assets/LICENSE.md).
The game morphs and dresses the mesh at load, so each athlete gets their own face and build.
"""
import argparse, json, os, re
import numpy as np
from PIL import Image, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('--mesh', required=True); ap.add_argument('--proxies', required=True); ap.add_argument('--textures', required=True)
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'))
ap.add_argument('--mesh-only', action='store_true', help='skip the textures')
ap.add_argument('--crowd', help='also write street-clothes data here for tools/bake_crowd.js')
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
S = 0.1  # MakeHuman works in decimetres


def obj(path):
    v, vt, groups, cur = [], [], {}, 'x'
    for l in open(path, errors='ignore'):
        t = l.split()
        if not t: continue
        if t[0] == 'v': v.append([float(x) for x in t[1:4]])
        elif t[0] == 'vt': vt.append([float(x) for x in t[1:3]])
        elif t[0] == 'g': cur = ' '.join(t[1:])
        elif t[0] == 'f':
            f = [(int(p.split('/')[0]) - 1, int(p.split('/')[1]) - 1 if '/' in p and p.split('/')[1] else 0) for p in t[1:]]
            groups.setdefault(cur, []).append(f)
    return np.array(v), np.array(vt) if vt else np.zeros((1, 2)), groups


V, VT, G = obj(a.mesh + '/3dobjs/base.obj')
NV = len(V)


def target(name):
    d = np.zeros((NV, 3))
    for l in open(a.mesh + '/targets/' + name + '.target'):
        t = l.split()
        if len(t) == 4 and t[0] != '#': d[int(t[0])] = [float(x) for x in t[1:]]
    return d


# ---------- base bodies: lean, heavily muscled young adults ----------
def body(sex):
    d = np.zeros((NV, 3))
    mus = {'max': 0.85, 'average': 0.15} if sex == 'male' else {'max': 0.62, 'average': 0.38}
    wei = {'average': 0.72, 'min': 0.28}
    for m, mf in mus.items():
        for w, wf in wei.items():
            n = f'{sex}-young-{m}muscle-{w}weight'
            d += mf * wf * target('macrodetails/universal-' + n)
            p = f'macrodetails/proportions/{n}-idealproportions'
            if os.path.exists(a.mesh + '/targets/' + p + '.target'): d += 0.6 * mf * wf * target(p)
            if sex == 'female':
                b = f'breast/{n}-mincup-averagefirmness'
                if os.path.exists(a.mesh + '/targets/' + b + '.target'): d += 0.8 * mf * wf * target(b)
    return d


def both(n, k=1.0): return k * (target(n % 'l') + target(n % 'r'))


BASE = {'M': V + body('male'), 'W': V + body('female')}
# muscle sliders also harden the face: give women the average-muscle face above the neck, then soften jaw, brow and lips
soft = np.zeros((NV, 3))
for w, wf in {'average': 0.8, 'min': 0.2}.items(): soft += wf * target(f'macrodetails/universal-female-young-averagemuscle-{w}weight')
up = np.clip((BASE['W'][:, 1:2] - 5.7) / 0.5, 0, 1)
hard = sum(mf * wf * target(f'macrodetails/universal-female-young-{m}muscle-{w}weight') for m, mf in {'max': 0.62, 'average': 0.38}.items() for w, wf in {'average': 0.72, 'min': 0.28}.items())
BASE['W'] = BASE['W'] + up * ((soft - soft[up[:, 0] == 1].mean(0)) - (hard - hard[up[:, 0] == 1].mean(0)))
for n, k in [('chin/chin-width-decr', .35), ('chin/chin-jaw-drop-decr', .3), ('chin/chin-prominent-decr', .2), ('eyebrows/eyebrows-trans-up', .35), ('mouth/mouth-upperlip-volume-incr', .3), ('mouth/mouth-lowerlip-volume-incr', .25),
             ('nose/nose-scale-horiz-decr', .25), ('forehead/forehead-nubian-decr', .15), ('head/head-oval', .3)]: BASE['W'] = BASE['W'] + k * target(n)
BASE['W'] = BASE['W'] + both('eyes/%s-eye-scale-incr', .3) + both('cheek/%s-cheek-bones-incr', .2)
DELTAS = {
    'M_african': target('macrodetails/african-male-young'), 'M_asian': target('macrodetails/asian-male-young'), 'M_caucasian': target('macrodetails/caucasian-male-young'),
    'W_african': target('macrodetails/african-female-young'), 'W_asian': target('macrodetails/asian-female-young'), 'W_caucasian': target('macrodetails/caucasian-female-young'),
}
# signed face sliders, shared by both sexes
for key, lo, hi in [('noseW', 'nose/nose-scale-horiz-decr', 'nose/nose-scale-horiz-incr'), ('noseL', 'nose/nose-scale-vert-decr', 'nose/nose-scale-vert-incr'),
                    ('chinW', 'chin/chin-width-decr', 'chin/chin-width-incr'), ('chinH', 'chin/chin-height-decr', 'chin/chin-height-incr'),
                    ('headFat', 'head/head-fat-decr', 'head/head-fat-incr'), ('headH', 'head/head-scale-vert-decr', 'head/head-scale-vert-incr'),
                    ('hump', 'nose/nose-hump-decr', 'nose/nose-hump-incr')]:
    DELTAS[key + '-'] = target(lo); DELTAS[key + '+'] = target(hi)
DELTAS['headSquare'] = target('head/head-square'); DELTAS['headOval'] = target('head/head-oval')

for key, lo, hi in [('lips', 'mouth/mouth-lowerlip-volume-decr', 'mouth/mouth-lowerlip-volume-incr'), ('mouthW', 'mouth/mouth-scale-horiz-decr', 'mouth/mouth-scale-horiz-incr'), ('jaw', 'chin/chin-jaw-drop-decr', 'chin/chin-jaw-drop-incr'),
                    ('browY', 'eyebrows/eyebrows-trans-down', 'eyebrows/eyebrows-trans-up')]:
    DELTAS[key + '-'] = target(lo); DELTAS[key + '+'] = target(hi)
DELTAS['cheek-'] = both('cheek/%s-cheek-volume-decr'); DELTAS['cheek+'] = both('cheek/%s-cheek-volume-incr')
# expressions, played back every frame on athletes near the camera
X = lambda n: target('expression/units/caucasian/' + n)
LR = lambda n: X(n % 'left') + X(n % 'right')
EXPR = {'blink': LR('eye-%s-closure'), 'squint': LR('eye-%s-slit'), 'frown': LR('eyebrows-%s-down') + LR('eyebrows-%s-inner-up') * 0.2 + X('nose-compression'), 'lift': LR('eyebrows-%s-up') + LR('eyebrows-%s-inner-up') * 0.4,
        'jaw': X('mouth-open'), 'smile': X('mouth-corner-puller') + 0.5 * X('mouth-upward-retraction') + 0.3 * LR('eye-%s-slit'), 'teeth': 0.5 * X('mouth-parling') + 0.9 * X('mouth-upward-retraction') + 0.5 * X('mouth-elevation'),
        'strain': 0.15 * X('mouth-retraction') + 0.9 * X('neck-platysma') + LR('nose-%s-dilatation'), 'press': X('mouth-compression')}
for k, d in EXPR.items(): DELTAS['x_' + k] = d

# ---------- reduced skeleton ----------
sk = json.load(open(a.mesh + '/rigs/default.mhskel'))
wt = json.load(open(a.mesh + '/rigs/default_weights.mhw'))['weights']


def reduce(b):
    side = b[-1] if b[-2:] in ('.L', '.R') else ''
    n = b[:-2] if side else b
    if n.startswith('toe'): return 'toe' + side
    if n.startswith('finger'): return n.replace('finger', 'f') + side
    for k, r in [('upperleg', 'thigh'), ('lowerleg', 'shin'), ('foot', 'foot'), ('wrist', 'hand'), ('metacarpal', 'hand'), ('clavicle', 'clav'),
                 ('shoulder01', 'clav'), ('upperarm', 'arm'), ('lowerarm01', 'fore'), ('lowerarm02', 'fore2')]:
        if n.startswith(k): return r + side
    if n in ('root', 'pelvis'): return 'hips'
    if n in ('spine05', 'spine04'): return 'spine1'
    if n == 'spine03': return 'spine2'
    if n in ('spine02', 'spine01', 'breast'): return 'spine3'
    if n.startswith('neck'): return 'neck'
    return 'head'


HEAD = {'hips': 'spine05', 'spine1': 'spine05', 'spine2': 'spine03', 'spine3': 'spine02', 'neck': 'neck01', 'head': 'head'}
for s in 'LR':
    HEAD.update({'clav' + s: 'clavicle.' + s, 'arm' + s: 'upperarm01.' + s, 'fore' + s: 'lowerarm01.' + s, 'fore2' + s: 'lowerarm02.' + s, 'hand' + s: 'wrist.' + s,
                 'thigh' + s: 'upperleg01.' + s, 'shin' + s: 'lowerleg01.' + s, 'foot' + s: 'foot.' + s, 'toe' + s: 'toe2-1.' + s})
    for f in range(1, 6):
        for j in range(1, 4): HEAD[f'f{f}-{j}{s}'] = f'finger{f}-{j}.{s}'
BONES = list(HEAD)
JOINTS = {b: sk['joints'][sk['bones'][h]['head']] for b, h in HEAD.items()}
TAILS = {'head': sk['joints'][sk['bones']['head']['tail']]}
for s in 'LR':
    TAILS['toe' + s] = sk['joints'][sk['bones']['toe2-3.' + s]['tail']]
    for f in range(1, 6): TAILS[f'f{f}{s}'] = sk['joints'][sk['bones'][f'finger{f}-3.{s}']['tail']]
WM = np.zeros((NV, len(BONES)))
for b, lst in wt.items():
    k = BONES.index(reduce(b))
    for i, w in lst: WM[i, k] += w
# ease the hip crease and knee so deep sprint flexion does not pinch
adj = [[] for _ in range(NV)]
for g in ('body', 'helper-tights'):
    for f in G[g]:
        for i in range(len(f)): adj[f[i][0]].append(f[(i + 1) % len(f)][0]); adj[f[(i + 1) % len(f)][0]].append(f[i][0])
limb = [BONES.index(b + s) for b in ('thigh', 'shin', 'arm', 'fore', 'clav') for s in 'LR']
mask = WM[:, limb].sum(1) > 0.02
for _ in range(4):
    W2 = WM.copy()
    for i in np.nonzero(mask)[0]:
        if adj[i]: W2[i] = 0.5 * WM[i] + 0.5 * WM[adj[i]].mean(0)
    WM = W2


def top4(W):
    idx = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, idx, 1); s = w.sum(1, keepdims=True); s[s == 0] = 1
    return idx.astype(np.uint8), np.round(w / s * 255).astype(np.uint8)


# ---------- output ----------
blob, man = bytearray(), {}


def put(name, arr):
    while len(blob) % 4: blob.append(0)
    man[name] = [len(blob), int(arr.size), {'int16': 'i16', 'uint16': 'u16', 'uint8': 'u8', 'float32': 'f32', 'uint32': 'u32'}[str(arr.dtype)]]
    blob.extend(arr.tobytes())


scales = {}


def put16(name, arr):
    s = float(np.abs(arr).max()) / 32000 or 1.0; scales[name] = s
    put(name, np.round(arr / s).astype(np.int16))


for s, b in BASE.items(): put16('base_' + s, b * S)
for k, d in DELTAS.items():
    nz = np.nonzero(np.abs(d).sum(1) > 1e-4)[0]
    put('di_' + k, nz.astype(np.uint16)); put16('dv_' + k, d[nz] * S)
si, sw = top4(WM); put('skinI', si); put('skinW', sw)


def render_mesh(name, faces, uvs, hide=None):
    """verts split by uv; stores source vertex, uv and triangles."""
    key, src, uv, tri = {}, [], [], []
    for f in faces:
        if hide is not None and any(hide[p[0]] for p in f): continue
        ids = []
        for p in f:
            if p not in key: key[p] = len(src); src.append(p[0]); uv.append(uvs[p[1]])
            ids.append(key[p])
        for i in range(1, len(ids) - 1): tri += [ids[0], ids[i], ids[i + 1]]
    put(name + '_src', np.array(src, np.uint16)); put(name + '_uv', np.array(uv, np.float32)); put(name + '_idx', np.array(tri, np.uint16))
    print(name, len(src), 'verts', len(tri) // 3, 'tris')


foot = WM[:, [BONES.index(b + s) for b in ('foot', 'toe') for s in 'LR']].sum(1)
render_mesh('body', G['body'], VT, foot > 0.93)
render_mesh('suit', G['helper-tights'], VT, None)

PROX = {'shoes': 'clothes/shoes06/shoes06', 'hair_short01': 'hair/short01/short01', 'hair_short02': 'hair/short02/short02', 'hair_short04': 'hair/short04/short04',
        'hair_afro': 'hair/afro01/afro01', 'hair_braid': 'hair/braid01/braid01', 'hair_pony': 'hair/ponytail01/ponytail01', 'brow': 'eyebrows/eyebrow001/eyebrow001', 'browW': 'eyebrows/eyebrow010/eyebrow010',
        'lash': 'eyelashes/eyelashes01/eyelashes01', 'eyes': 'EYES', 'teeth': 'teeth/teeth_base/teeth_base'}
prox_scale = {}


def proxy(name, p):
    clo = a.mesh + '/eyes/low-poly/low-poly.mhclo' if p == 'EYES' else f'{a.proxies}/{p}.mhclo'
    refs, ws, off, on, sc, objf, dele, hide = [], [], [], False, {}, None, False, set()
    for l in open(clo):
        t = l.split()
        if not t or t[0].startswith('#'): continue
        if t[0] == 'obj_file': objf = t[1]
        m = re.match(r'([xyz])_scale', t[0])
        if m: sc[m[1]] = [int(t[1]), int(t[2]), float(t[3])]
        if t[0] == 'verts': on = True; continue
        if t[0] == 'delete_verts': dele = True; continue
        if dele:
            k, prev, rng = 0, None, False
            for x in t:
                if x == '-': rng = True
                elif rng: hide.update(range(prev, int(x) + 1)); rng = False
                else: prev = int(x); hide.add(prev)
            continue
        if on:
            if re.match(r'^-?\d+$', t[0]):
                if len(t) == 1: refs.append([int(t[0])] * 3); ws.append([1, 0, 0]); off.append([0, 0, 0])
                elif len(t) >= 9: refs.append([int(x) for x in t[:3]]); ws.append([float(x) for x in t[3:6]]); off.append([float(x) for x in t[6:9]])
                else: break
            elif refs: break
    v, vt, g = obj(os.path.join(os.path.dirname(clo), objf))
    assert len(v) == len(refs), (name, len(v), len(refs))
    put(name + '_ref', np.array(refs, np.uint16)); put(name + '_w', np.array(ws, np.float32)); put(name + '_off', np.array(off, np.float32))
    prox_scale[name] = sc
    W = (WM[np.array(refs)] * np.clip(np.array(ws), 0, None)[:, :, None]).sum(1)
    if name.split('_')[0] in ('hair', 'brow', 'browW', 'lash', 'eyes', 'teeth'): W[:] = 0; W[:, BONES.index('head')] = 1
    i, w = top4(W); put(name + '_skinI', i); put(name + '_skinW', w)
    render_mesh(name, [f for gg in g.values() for f in gg], vt)
    return hide


for name, p in PROX.items(): proxy(name, p)



def save(path):
    open(path + '.bin', 'wb').write(blob)
    json.dump({'bones': BONES, 'joints': JOINTS, 'tails': TAILS, 'scales': scales, 'proxScale': prox_scale, 'nv': NV, 'data': man}, open(path + '.json', 'w'), separators=(',', ':'))


save(a.out + '/human')
if a.crowd:
    os.makedirs(a.crowd, exist_ok=True); keep = len(blob)
    for n in ['male_casualsuit0%d' % i for i in range(1, 7)] + ['female_casualsuit01', 'female_casualsuit02', 'shoes05']:
        h = proxy('c_' + n, f'clothes/{n}/{n}'); m = np.zeros(NV, bool); m[[i for i in h if i < NV]] = True
        put('hide_' + n, m.astype(np.uint8))
        Image.open(f'{a.textures}/clothes/{n}/{n}_diffuse.png').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f'{a.crowd}/{n}.jpg', quality=92)
    save(a.crowd + '/crowd'); del blob[keep:]
print('human.bin', len(blob) // 1024, 'KB')


if a.crowd: raise SystemExit  # street clothes only; the athlete textures are unchanged


if a.mesh_only: raise SystemExit


# ---------- textures ----------
def tx(p): return Image.open(a.textures + '/' + p)
def strip_badge(im):
    """The source skins carry a licence badge in an unused corner; flatten it."""
    px = np.array(im.convert('RGB')); h, w, _ = px.shape
    px[int(h * .74):, int(w * .972):] = px[int(h * .70), int(w * .99)]; return Image.fromarray(px)
for n, f in {'skin_m_dark': 'young_darkskinned_male_diffuse', 'skin_m_light': 'young_lightskinned_male_diffuse2', 'skin_m_mid': 'young_lightskinned_male_diffuse3',
             'skin_w_dark': 'young_darkskinned_female_diffuse', 'skin_w_light': 'young_lightskinned_female_diffuse2', 'skin_w_mid': 'young_lightskinned_female_diffuse3'}.items():
    strip_badge(tx(f'skins/textures/{f}.png')).save(f'{a.out}/{n}.jpg', quality=86, optimize=True)


def normal_from(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8))


# skin relief: pores and creases from the photo detail of the light skin
g = np.array(strip_badge(tx('skins/textures/young_lightskinned_male_diffuse2.png')).convert('L').resize((1024, 1024), Image.LANCZOS)).astype(float)
lo = np.array(Image.fromarray(g.astype(np.uint8)).filter(ImageFilter.GaussianBlur(10))).astype(float)
rng = np.random.default_rng(1); pores = np.array(Image.fromarray((rng.random((1024, 1024)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1))).astype(float) - 127
normal_from(np.clip(g - lo, -26, 26) + pores * 0.35, 0.045).save(a.out + '/skin_n.jpg', quality=88)

# shoe: keep the photographed mesh and laces as a tintable greyscale, without any brand mark
sh = np.array(tx('clothes/shoes06/shoes06_diffuse.png').convert('RGB')).astype(float)
sh = np.array(Image.fromarray(sh.astype(np.uint8)).convert('RGB'))
y0, y1, x0, x1 = 800, 850, 450, 545
patch = sh[y0 - 62:y1 - 62, x0:x1].copy(); sh[y0:y1, x0:x1] = patch
Image.fromarray(sh).save(a.out + '/shoe.jpg', quality=88)
for n, f in {'hair_short01': 'hair/short01/short01_diffuse.png', 'hair_short02': 'hair/short02/short02_diffuse.png', 'hair_short04': 'hair/short04/short04_diffuse.png', 'hair_afro': 'hair/afro01/afro_diffuse.png',
             'hair_braid': 'hair/braid01/braid01_diffuse.png', 'hair_pony': 'hair/ponytail01/ponytail01_diffuse.png', 'brow': 'eyebrows/eyebrow001/eyebrow001.png', 'browW': 'eyebrows/eyebrow010/eyebrow010.png', 'lash': 'eyelashes/eyelashes01/eyelashes01.png'}.items():
    im = tx(f).convert('RGBA'); im = im.resize((1024, 1024) if 'hair' in n else (256, 256), Image.LANCZOS)
    px = np.array(im).astype(float); al = px[..., 3:] / 255
    # neutral grey strands, tinted per athlete; bleed colour under the transparent edge
    lum = (px[..., :3] @ [.3, .59, .11]); m = al[..., 0] > .5; lum = lum / max(1, np.percentile(lum[m], 92)) * 200
    lum = np.where(al[..., 0] > .05, lum, 90); px[..., :3] = np.clip(lum, 0, 255)[..., None]
    Image.fromarray(px.astype(np.uint8)).save(f'{a.out}/{n}.webp', quality=82, method=6)
tx('teeth/materials/teeth.png' if os.path.exists(a.textures + '/teeth/materials/teeth.png') else 'teeth/teeth.png').convert('RGB').resize((256, 256), Image.LANCZOS).save(a.out + '/teeth.jpg', quality=88)
for c in ('brown', 'brownlight', 'blue', 'green'):
    tx(f'eyes/materials/{c}_eye.png').convert('RGB').resize((256, 256), Image.LANCZOS).save(f'{a.out}/eye_{c}.jpg', quality=90)
print('textures', sum(os.path.getsize(os.path.join(a.out, f)) for f in os.listdir(a.out)) // 1024, 'KB total')
