"""Baut src/ui/match/human.json: Spielfigur (MakeHuman, CC0) und Bewegungen (CMU Mocap, frei nutzbar).
Aufruf: python3 tools/build-human.py <makehuman-Ordner> <cmu-mocap-Ordner>   (braucht numpy scipy shapely networkx trimesh rtree fast-simplification)"""
import base64, json, os, sys
import numpy as np, trimesh, fast_simplification
from scipy.spatial.transform import Rotation as R
sys.path.insert(0, os.path.dirname(__file__))
import bvh

MH, CMU = sys.argv[1] + '/makehuman/data/', sys.argv[2] + '/data/'
OUT = os.path.join(os.path.dirname(__file__), '../src/ui/match/human.json')

# ---------- Grundmodell: junger, sportlicher Mann in drei Gesichtstypen ----------
V, F, g = [], {}, None
for l in open(MH + '3dobjs/base.obj'):
    if l[:2] == 'v ': V.append([float(x) for x in l.split()[1:4]])
    elif l[:2] == 'g ': g = l[2:].strip()
    elif l[:2] == 'f ':
        q = [int(x.split('/')[0]) - 1 for x in l.split()[1:]]
        F.setdefault(g, []).append([q[0], q[1], q[2]])
        if len(q) == 4: F[g].append([q[0], q[2], q[3]])
V = np.array(V)

def target(name):
    d = np.zeros_like(V)
    for l in open(f'{MH}targets/macrodetails/{name}.target'):
        if l[0] != '#' and l.strip():
            t = l.split(); d[int(t[0])] = [float(x) for x in t[1:4]]
    return d

M = 'male-young'
common = V + 0.45 * target(f'universal-{M}-averagemuscle-averageweight') + 0.55 * target(f'universal-{M}-maxmuscle-averageweight') \
    + 0.7 * (0.45 * target(f'proportions/{M}-averagemuscle-averageweight-idealproportions') + 0.55 * target(f'proportions/{M}-maxmuscle-averageweight-idealproportions'))
eth = {k: target(f'{k}-{M}') for k in ('caucasian', 'african', 'asian')}
VAR = [common + eth['caucasian'], common + 0.85 * eth['african'] + 0.15 * eth['caucasian'], common + 0.8 * eth['asian'] + 0.2 * eth['caucasian']]
A = sum(VAR) / 3

# ---------- Skelett ----------
sk = json.load(open(MH + 'rigs/default.mhskel'))
jp = lambda n: A[sk['joints'][n]].mean(0)
head = lambda b: jp(sk['bones'][b]['head'])
BONES = [('hips', None, None), ('spine', 'hips', 'spine04'), ('chest', 'spine', 'spine02'), ('neck', 'chest', 'neck01'), ('head', 'neck', 'head')]
for s in 'LR':
    BONES += [(f'clav{s}', 'chest', f'clavicle.{s}'), (f'arm{s}', f'clav{s}', f'upperarm01.{s}'), (f'fore{s}', f'arm{s}', f'lowerarm01.{s}'), (f'hand{s}', f'fore{s}', f'wrist.{s}')]
for s in 'LR':
    BONES += [(f'thigh{s}', 'hips', f'upperleg01.{s}'), (f'shin{s}', f'thigh{s}', f'lowerleg01.{s}'), (f'foot{s}', f'shin{s}', f'foot.{s}')]
NAMES = [b[0] for b in BONES]; ix = NAMES.index
J = np.array([(head('upperleg01.L') + head('upperleg01.R')) / 2 if m is None else head(m) for _, _, m in BONES])
owner = {m: i for i, (_, _, m) in enumerate(BONES) if m}
def bone_of(b):
    while b:
        if b in owner: return owner[b]
        b = sk['bones'][b]['parent']
    return 0
W = np.zeros((len(V), len(BONES)))
for b, ws in json.load(open(MH + 'rigs/default_weights.mhw'))['weights'].items():
    for i, w in ws: W[i, bone_of(b)] += w
body = np.array(F['body']); bi = np.unique(body)
none = np.where(W.sum(1) < 1e-6)[0]
from scipy.spatial import cKDTree
d, n = cKDTree(A[bi]).query(A[none], k=4)
W[none] = (W[bi[n]] * (1 / (d + 1e-3))[:, :, None]).sum(1)
W /= W.sum(1, keepdims=True)

# ---------- Teile ausschneiden ----------
SKIN, SHIRT, SLEEVE, SHORTS, SOCK, BOOT, HAIR, EYE = range(8)
unit = lambda v: v / np.linalg.norm(v)
def cut(m, o, n): return trimesh.intersections.slice_mesh_plane(m, np.array(n, float), np.array(o, float))
def mesh(faces): 
    m = trimesh.Trimesh(A, np.array(faces), process=False); m.remove_unreferenced_vertices(); return m
def near(m, a, e, r):
    """nur Flächen nah an der Achse a-e behalten"""
    d = m.triangles_center - a; ax = unit(e - a); m = m.copy()
    m.update_faces(np.linalg.norm(d - (d @ ax)[:, None] * ax, axis=1) < r); m.remove_unreferenced_vertices(); return m
def reduce(m, k):
    m.merge_vertices()
    if len(m.faces) <= k: return m
    v, f = fast_simplification.simplify(m.vertices.astype('f4'), m.faces.astype('i4'), target_count=k, agg=3)
    return trimesh.Trimesh(v, f, process=False)
def weld(m, eps):
    """Splitterdreiecke an Schnittkanten entfernen: nahe Randpunkte zusammenlegen"""
    m = trimesh.Trimesh(m.vertices, m.faces, process=True); v = m.vertices.copy()
    e = m.edges_sorted; u, c = np.unique(e, axis=0, return_counts=True); rim = np.unique(u[c == 1])
    to = np.arange(len(v)); short = u[c == 1]; keep = np.linalg.norm(v[short[:, 0]] - v[short[:, 1]], axis=1) < eps
    for a, b in short[keep]:
        if to[a] == a and to[b] == b: to[b] = a
    f = to[m.faces]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    m = trimesh.Trimesh(v, f, process=False); m.remove_unreferenced_vertices(); return m
P = {k: [] for k in ('pos', 'nrm', 'uv', 'part', 'w', 'var')}; TRI = []; count = 0
ref = {}
def add(m, src, part, move=None, uv=None, smooth=0, thick=0.0):
    """m: fertig geschnittenes Netz auf der Oberfläche src; Gewichte und Gesichtstypen kommen von dort"""
    global count
    key = id(src)
    if key not in ref: ref[key] = trimesh.Trimesh(A, np.array(src), process=False)
    S = ref[key]
    m = weld(m, 0.09 if part in (SHIRT, SHORTS, SOCK) else 0.01)
    c, _, t = trimesh.proximity.closest_point(S, m.vertices)
    b = np.nan_to_num(trimesh.triangles.points_to_barycentric(S.triangles[t], c), nan=1 / 3)
    f = S.faces[t]
    w = (W[f] * b[:, :, None]).sum(1)
    var = [((v[f] - A[f]) * b[:, :, None]).sum(1) for v in VAR]
    v0, N = m.vertices.copy(), m.vertex_normals.copy()
    v = v0 + N * thick
    if move is not None: v = move(v, N)
    if smooth:
        # nur innen glätten, Säume nur entlang des Saums
        e = m.edges_sorted; u, cnt = np.unique(e, axis=0, return_counts=True)
        rim = np.unique(u[cnt == 1]); nb = m.vertex_neighbors; along = {i: [] for i in rim}
        for a_, b_ in u[cnt == 1]: along[a_].append(b_); along[b_].append(a_)
        for _ in range(smooth):
            a = np.array([v[x].mean(0) if len(x) else v[i] for i, x in enumerate(nb)]); a[rim] = [v[along[i]].mean(0) for i in rim]; v = v * 0.4 + a * 0.6
    N = trimesh.Trimesh(v, m.faces, process=False).vertex_normals
    tri = m.faces.copy(); q = uv(v) if uv else np.zeros((len(v), 2))
    idx = np.arange(len(v))
    if uv and part == SHIRT:
        # Naht hinten/vorn: Dreiecke über den Umbruch bekommen eigene Punkte
        ex, new = [], {}
        for r in range(len(tri)):
            us = q[tri[r], 0]
            if us.max() - us.min() > 0.5:
                for k in range(3):
                    i = tri[r, k]
                    if q[i, 0] < 0.5:
                        if i not in new: new[i] = len(idx) + len(ex); ex.append(i)
                        tri[r, k] = new[i]
        if ex:
            q = np.vstack([q, q[ex] + [1, 0]]); idx = np.concatenate([idx, ex])
    pt = np.full(len(idx), part)
    if part == SHIRT:
        sl = is_sleeve(v0[idx][tri].mean(1)); own = {}; ex = []
        for r in np.where(sl)[0]:
            for k in range(3):
                i = tri[r, k]
                if i not in own: own[i] = len(idx) + len(ex); ex.append(i)
                tri[r, k] = own[i]
        t_ = np.max([np.where(np.sign(v0[idx][ex][:, 0]) == sg, ((v0[idx][ex] - sh(s)[0]) @ unit(sh(s)[1] - sh(s)[0])) / (0.74 * np.linalg.norm(sh(s)[1] - sh(s)[0])), 0) for s, sg in (('L', 1), ('R', -1))], axis=0)
        q = np.vstack([q, np.stack([np.full(len(ex), .5), np.clip(1 - t_, 0, 1)], 1)]); idx = np.concatenate([idx, idx[ex]]); pt = np.concatenate([pt, np.full(len(ex), SLEEVE)])
    P['pos'].append(v[idx]); P['nrm'].append(N[idx]); P['uv'].append(q); P['part'].append(pt); P['w'].append(w[idx]); P['var'].append(np.stack([x[idx] for x in var], 1))
    TRI.append(tri + count); count += len(idx)
    print(['Haut', 'Trikot', 'Ärmel', 'Hose', 'Stutzen', 'Schuh', 'Haar', 'Auge'][part], len(m.faces))

tights = F['helper-tights']; bodyF = F['body']
sh, el, wr = (lambda s: (J[ix('arm' + s)], J[ix('fore' + s)], J[ix('hand' + s)])), None, None
hip = J[0]; neck = J[ix('neck')]; knee = J[ix('shinL')]; ank = J[ix('footL')]; hd = J[ix('head')]
HEM, WAIST = hip[1] - 0.55, hip[1] + 0.75
NECK_O, NECK_N = neck + [0, 0.02, 0.0], unit([0, 1, 0.55])

# Kopf und Hals: Gesicht dicht, Hinterkopf grob
hm = cut(mesh(bodyF), neck + [0, -0.55, 0], [0, 1, 0])
hm = cut(cut(hm, [1.35, 0, 0], [-1, 0, 0]), [-1.35, 0, 0], [1, 0, 0])
# innere Mundhöhle weglassen: nur nach außen sichtbare Flächen
hm = max(hm.split(only_watertight=False), key=lambda x: len(x.faces))
face_uv_box = [hd[0] - 0.85, hd[0] + 0.85, hd[1] - 0.75, hd[1] + 1.75]
def face_uv(v): return np.stack([(v[:, 0] - face_uv_box[0]) / 1.7, (v[:, 1] - face_uv_box[2]) / 2.5], 1)
zf = hd[2] + 0.25
front, back = cut(hm, [0, 0, zf], [0, 0, 1]), cut(hm, [0, 0, zf], [0, 0, -1])
hr = reduce(hm.copy(), 2600)
add(hr, bodyF, SKIN, uv=face_uv)

# Haar: Schale über der Kopfhaut
top = hd[1]
EAR = [0, top + 0.62, hd[2] - 0.15]
scalp = hr.copy()
fr = cut(cut(scalp, EAR, [0, 0, 1]), [0, top + 0.98, hd[2] + 0.95], unit([0, 1, -0.42]))   # Stirn und Schläfen
bk = cut(cut(scalp, EAR, [0, 0, -1]), [0, top + 0.02, hd[2] - 0.75], unit([0, 1, -0.75]))   # Nacken
scalp = trimesh.util.concatenate([fr, bk]); scalp.merge_vertices(); scalp = max(scalp.split(only_watertight=False), key=lambda x: len(x.faces))
def rim_uv(v):
    e = scalp.edges_sorted; u, c = np.unique(e, axis=0, return_counts=True); d, _ = cKDTree(scalp.vertices[np.unique(u[c == 1])]).query(v)
    return np.stack([(v[:, 0] * 1.3 + 5) % 1, np.clip(d / 0.55, 0, 1)], 1)
add(scalp, bodyF, HAIR, thick=0.03, smooth=2, uv=rim_uv)
for s in 'lr': add(mesh(F[f'helper-{s}-eye']), bodyF, EYE, uv=lambda v: np.stack([(v[:, 0] - v[:, 0].mean()) / 0.3 + 0.5, (v[:, 1] - v[:, 1].mean()) / 0.3 + 0.5], 1))

# Trikot
def both(m, o, n): return [cut(m, o, n), cut(m, o, -np.array(n, float))]
torso = cut(cut(mesh(tights), [0, HEM, 0], [0, 1, 0]), NECK_O, -NECK_N)
piece = []
rest = cut(cut(torso, [1.9, 0, 0], [-1, 0, 0]), [-1.9, 0, 0], [1, 0, 0])
for s, sg in (('L', 1), ('R', -1)):
    a, e, h = sh(s); ax = unit(e - a); L = np.linalg.norm(e - a)
    arm = cut(cut(torso, [1.9 * sg, 0, 0], [sg, 0, 0]), a + ax * L * 0.74, -ax)
    piece.append(arm)
torso = trimesh.util.concatenate([rest] + piece); torso.merge_vertices()
def is_sleeve(v): return np.max([((v - sh(s)[0]) @ unit(sh(s)[1] - sh(s)[0]) > 0.35) & (v[:, 0] * sg > 1.86) for s, sg in (('L', 1), ('R', -1))], axis=0)
def loose(v, N):
    low = np.clip((WAIST + 2.2 - v[:, 1]) / 2.4, 0, 1)[:, None]
    n = N * [1, 0.2, 1]
    out = v + n * (0.05 + 0.16 * low)
    for s in 'LR':
        a, e, h = sh(s); ax = unit(e - a); t = np.clip(((v - a) @ ax) / 1.6, 0, 1) * (np.abs(v[:, 0]) > 1.7)
        out += N * (0.13 * t)[:, None] * (np.sign(v[:, 0]) == np.sign(a[0]))[:, None]
    return out
def shirt_uv(v):
    th = np.arctan2(v[:, 0] / 1.45, (v[:, 2] - 0.25) / 1.0) / (2 * np.pi)
    return np.stack([th % 1, np.clip((v[:, 1] - HEM) / (neck[1] + 0.1 - HEM), 0, 1)], 1)
add(torso, tights, SHIRT, move=loose, uv=shirt_uv, smooth=5, thick=0.03)
ARM = {}
for s in 'LR':
    a, e, h = sh(s); ax = unit(e - a); L = np.linalg.norm(e - a); fx = unit(h - e); FL = np.linalg.norm(h - e)
    m = trimesh.util.concatenate([near(mesh(bodyF), a, e, 1.1), near(mesh(bodyF), e, h, 1.2)]); m.merge_vertices(); m.update_faces(m.unique_faces())
    m = cut(cut(m, a + ax * L * 0.6, ax), [1.9 * np.sign(a[0]), 0, 0], [np.sign(a[0]), 0, 0])
    add(reduce(max(m.split(only_watertight=False), key=lambda x: len(x.faces)), 720), bodyF, SKIN)
# Hose
for s, sg in (('L', 1), ('R', -1)):
    a, k, f = J[ix('thigh' + s)], J[ix('shin' + s)], J[ix('foot' + s)]
    m = cut(cut(cut(mesh(tights), [0, WAIST - 0.55, 0], [0, -1, 0]), a + (k - a) * 0.63, unit(a - k)), [0, 0, 0], [sg, 0, 0])
    ax = unit(k - a)
    def flare(v, N, a=a, ax=ax, sg=sg):
        t = np.clip(((v - a) @ ax) / 2.6, 0, 1)[:, None]
        r = (v - a) - ((v - a) @ ax)[:, None] * ax
        o = v + unit(np.array([1.0, 1, 1])) * 0 + (r / (np.linalg.norm(r, axis=1, keepdims=True) + 1e-6)) * 0.34 * t + N * 0.07 * (1 - t)
        o[np.abs(v[:, 0]) < 1e-4, 0] = 0
        return o
    add(m, tights, SHORTS, move=flare, smooth=5, uv=lambda v, a=a, sg=sg: np.stack([np.clip(((v[:, 0] - a[0]) * sg) / 2.5 + .5, 0, 1), np.clip((v[:, 1] - k[1]) / 5, 0, 1)], 1))
    leg = cut(cut(mesh(bodyF), a + (k - a) * 0.5, unit(k - a)), k + (f - k) * 0.28, unit(k - f))
    leg = max(leg.split(only_watertight=False), key=lambda x: len(x.faces) if (x.vertices[:, 0].mean() * sg) > 0 and x.vertices[:, 1].mean() > f[1] else 0)
    add(reduce(leg, 260), bodyF, SKIN)
    so = cut(cut(cut(mesh(tights), k + (f - k) * 0.17, unit(f - k)), [0, f[1] - 0.05, 0], [0, 1, 0]), [0, 0, 0], [sg, 0, 0])
    add(so, tights, SOCK, thick=0.05, smooth=1, uv=lambda v: np.stack([np.full(len(v), .5), np.clip((v[:, 1] - f[1]) / (k[1] - f[1]), 0, 1)], 1))
    bo = cut(cut(mesh(bodyF), [0, f[1] + 0.12, 0], [0, -1, 0]), [0, 0, 0], [sg, 0, 0])
    # Schuh: Hülle um den Fuß, damit keine Zehen zu sehen sind
    pts = bo.vertices; c0 = pts.mean(0)
    rings, NZ, NA = [], 11, 14
    z0, z1 = pts[:, 2].min() - 0.06, pts[:, 2].max() + 0.08
    ground = pts[:, 1].min() - 0.03
    for i in range(NZ):
        t = i / (NZ - 1); z = z0 + (z1 - z0) * (0.5 - 0.5 * np.cos(np.pi * t))
        near = pts[np.abs(pts[:, 2] - np.clip(z, z0 + .15, z1 - .2)) < 0.22]
        x0, x1, y1 = near[:, 0].min() - .05, near[:, 0].max() + .05, near[:, 1].max() + .05
        e = min(1, 0.32 + 2.1 * np.sin(np.pi * min(t, 1 - t)) ** 0.8)
        cx, rx, hy = (x0 + x1) / 2, (x1 - x0) / 2 * e, (y1 - ground) * (0.6 + 0.4 * e)
        for j in range(NA):
            th = 2 * np.pi * j / NA; cs, sn = np.cos(th), np.sin(th)
            rings.append([cx + rx * np.sign(cs) * abs(cs) ** 0.7, ground + hy * (0.5 + 0.5 * np.sign(sn) * abs(sn) ** 0.6), z])
    fs = [[i * NA + j, i * NA + (j + 1) % NA, (i + 1) * NA + j] for i in range(NZ - 1) for j in range(NA)] + [[i * NA + (j + 1) % NA, (i + 1) * NA + (j + 1) % NA, (i + 1) * NA + j] for i in range(NZ - 1) for j in range(NA)]
    n0 = len(rings); rings += [np.mean(rings[:NA], 0), np.mean(rings[-NA:], 0)]
    fs += [[(j + 1) % NA, j, n0] for j in range(NA)] + [[n0 - NA + j, n0 - NA + (j + 1) % NA, n0 + 1] for j in range(NA)]
    bm = trimesh.Trimesh(np.array(rings), np.array(fs), process=False); 
    if bm.volume < 0: bm.invert()
    add(bm, bodyF, BOOT, uv=lambda v: np.stack([(v[:, 2] - z0) / (z1 - z0), np.clip((v[:, 1] - ground) / 1.0, 0, 1)], 1))

C = {k: np.concatenate(v) for k, v in P.items()}; T = np.concatenate(TRI)
ground = C['pos'][:, 1].min(); SC = 1.8 / (A[bi][:, 1].max() - ground)   # Meter, 1,80 groß
pos = (C['pos'] - [0, ground, 0]) * SC; var = C['var'] * SC; joints = (J - [0, ground, 0]) * SC
o = np.argsort(-C['w'], 1)[:, :4]; w4 = np.take_along_axis(C['w'], o, 1); w4 /= w4.sum(1, keepdims=True)
print('Punkte', len(pos), 'Dreiecke', len(T))

# ---------- Bewegungen übertragen ----------
MAP = dict(hips='Hips', spine='LowerBack', chest='Spine1', neck='Neck1', head='Head')
for s, S in (('L', 'Left'), ('R', 'Right')):
    MAP |= {f'clav{s}': S + 'Shoulder', f'arm{s}': S + 'Arm', f'fore{s}': S + 'ForeArm', f'hand{s}': S + 'Hand', f'thigh{s}': S + 'UpLeg', f'shin{s}': S + 'Leg', f'foot{s}': S + 'Foot'}
NEXT = dict(arm='fore', fore='hand', thigh='shin', shin='foot')
def align(a, b):
    a, b = unit(a), unit(b); c = np.cross(a, b); s = np.linalg.norm(c); return R.from_rotvec(c / (s + 1e-9) * np.arctan2(s, a @ b))
def retarget(f, step=4):
    n, par, off, WR, PO = bvh.load(CMU + f)
    child = lambda j: next(i for i, p in enumerate(par) if p == j)
    G = []
    for nm in NAMES:
        j = n.index(MAP[nm]); base = nm[:-1] if nm[-1] in 'LR' else nm
        q = WR[j]
        if base in NEXT: q = q * align(joints[ix(NEXT[base] + nm[-1])] - joints[ix(nm)], off[child(j)])
        elif base == 'hand': q = q * align(joints[ix(nm)] - joints[ix('fore' + nm[-1])], off[j])
        elif base == 'foot': pass
        G.append(q)
    fw = WR[0].apply([0, 0, 1]); yaw = np.arctan2(fw[:, 0], fw[:, 2])
    hh = np.median(PO[1:, 0, 1])
    return G, yaw, PO[:, 0], hh, PO[:, n.index('LeftFoot')] - PO[:, n.index('RightFoot')]
def local(G, idx, yaw):
    idx = np.asarray(idx); Y = R.from_euler('y', -yaw)
    g = [Y * q[idx] for q in G]; out = []
    for i, (_, p, _) in enumerate(BONES): out.append((g[i] if p is None else g[ix(p)].inv() * g[i]).as_quat())
    return np.stack(out, 1)      # Bilder x Knochen x 4
HIPH = joints[0][1]
clips = {}
def blend(a, b, t):
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b); q = a * (1 - t) + b * t; return q / np.linalg.norm(q, axis=-1, keepdims=True)
def cycle(name, f, frames, lo, hi, avoid=2):
    G, yaw, H, hh, LR = retarget(f); N = len(yaw); my = np.arctan2(np.sin(yaw[avoid:]).mean(), np.cos(yaw[avoid:]).mean())
    Q = local(G, range(N), my); best = (9e9,)
    for T_ in range(lo, hi):
        for s in range(avoid, N - T_ - 1, 2):
            c = sum((1 - np.abs((Q[s + k] * Q[s + T_ + k]).sum(-1))).sum() for k in (0, 1)) 
            if c < best[0]: best = (c, s, T_)
    c, s, T_ = best; t = np.arange(T_) / T_
    q = Q[s:s + T_].copy()
    # Rest zwischen Anfang und Ende auf den ganzen Schritt verteilen
    a, b = Q[s], Q[s + T_]; b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b); fix = R.from_quat(a) * R.from_quat(b).inv()
    rv = fix.as_rotvec()
    for i in range(T_): q[i] = (R.from_rotvec(rv * (i / T_)) * R.from_quat(q[i])).as_quat()
    y = H[s:s + T_, 1] / hh; y = y - (H[s + T_, 1] - H[s, 1]) / hh * t
    d = np.array([np.sin(my), np.cos(my)]); fwd = LR[s:s + T_, 0] * d[0] + LR[s:s + T_, 2] * d[1]
    k0 = int(np.argmax(fwd)); order = (k0 + np.round(np.arange(frames) * T_ / frames).astype(int)) % T_
    stride = np.linalg.norm(H[s + T_, [0, 2]] - H[s, [0, 2]]) / hh * HIPH
    clips[name] = dict(q=q[order], y=(y[order] - 1) * HIPH, dur=T_ / 120, stride=stride)
    print(name, 'Fehler %.3f' % c, 'Dauer %.2f' % (T_ / 120), 'Schritt %.2f m' % stride, 'Tempo %.1f' % (stride / T_ * 120))
def shot(name, f, a, b, hit, step=4, turn=0):
    G, yaw, H, hh, _ = retarget(f); idx = np.arange(a, b, step)
    clips[name] = dict(q=local(G, idx, yaw[hit] + turn), y=(H[idx, 1] / hh - 1) * HIPH, dur=(b - a) / 120, hit=(hit - a) / 120)
cycle('walk', '016/16_15.bvh', 32, 120, 150)
cycle('jog', '016/16_35.bvh', 32, 78, 110)
cycle('run', '016/16_45.bvh', 32, 70, 100)
shot('shot', '011/11_01.bvh', 372, 478, 405)
shot('pass', '010/10_01.bvh', 566, 662, 598)
# Ruhestand: ruhigstes Stück von 3 Sekunden, hin und zurück abgespielt
G, yaw, H, hh, _ = retarget('082/82_08.bvh'); sp = np.linalg.norm(np.diff(H, axis=0), axis=1); sp[:5] = 9; k = int(np.argmin(np.convolve(sp, np.ones(360), 'valid')))
idx = np.arange(k, k + 360, 12); idx = np.concatenate([idx, idx[::-1]]); IQ = local(G, idx, yaw[k + 180]); IQ[:, 3:5] = blend(IQ[:, 3:5], np.broadcast_to([0, 0, 0, 1.0], IQ[:, 3:5].shape), 0.85)
clips['idle'] = dict(q=IQ, y=(H[idx, 1] / hh - 1) * HIPH, dur=6.0)

b64 = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
out = dict(bones=[dict(n=n, p=-1 if p is None else ix(p), j=[round(float(x), 4) for x in joints[i]]) for i, (n, p, _) in enumerate(BONES)],
    count=len(pos), pos=b64(np.round(pos * 10000), '<i2'), var=[b64(np.round(var[:, i] * 10000), '<i2') for i in range(3)],
    nrm=b64(np.round(C['nrm'] * 127), 'i1'), uv=b64(np.round(C['uv'] * 16000), '<i2'), part=b64(C['part'], 'u1'), si=b64(o, 'u1'), sw=b64(np.round(w4 * 255), 'u1'), idx=b64(T, '<u2'),
    clips={k: dict(n=len(c['q']), dur=c['dur'], hit=c.get('hit', 0), stride=c.get('stride', 0), q=b64(np.round(c['q'] * 32767), '<i2'), y=[round(float(x), 4) for x in c['y']]) for k, c in clips.items()})
json.dump(out, open(OUT, 'w')); print('Datei %d KB' % (os.path.getsize(OUT) // 1024))
