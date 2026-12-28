"""Baut src/ui/match/human.json: Spielfigur (MakeHuman, CC0) und Bewegungen (CMU Mocap, frei nutzbar).
Aufruf: python3 tools/build-human.py <makehuman-Ordner> <cmu-mocap-Ordner> <Ordner data aus dem Paket makehuman-data 1.1.1 (Haut, Haare, Augen, Brauen)>
(braucht numpy scipy shapely networkx trimesh rtree fast-simplification pillow)
Schreibt human.json, hair.json, fans.json und bilder/*.jpg|png."""
import base64, json, os, sys
import networkx, numpy as np, trimesh, fast_simplification
from scipy.spatial.transform import Rotation as R
sys.path.insert(0, os.path.dirname(__file__))
import bvh

MH, CMU = sys.argv[1] + '/makehuman/data/', sys.argv[2] + '/data/'
OUT = os.path.join(os.path.dirname(__file__), '../src/ui/match/human.json')

# ---------- Grundmodell: junger, sportlicher Mann in drei Gesichtstypen ----------
V, F, g, VT, FT = [], {}, None, [], {}
LOOK = sys.argv[3] + '/'
for l in open(MH + '3dobjs/base.obj'):
    if l[:2] == 'v ': V.append([float(x) for x in l.split()[1:4]])
    elif l[:3] == 'vt ': VT.append([float(x) for x in l.split()[1:3]])
    elif l[:2] == 'g ': g = l[2:].strip()
    elif l[:2] == 'f ':
        q = [int(x.split('/')[0]) - 1 for x in l.split()[1:]]
        F.setdefault(g, []).append([q[0], q[1], q[2]])
        if len(q) == 4: F[g].append([q[0], q[2], q[3]])
        u = [int(x.split('/')[1]) - 1 for x in l.split()[1:]]
        FT.setdefault(g, []).append([u[0], u[1], u[2]])
        if len(u) == 4: FT[g].append([u[0], u[2], u[3]])
V = np.array(V); VT = np.array(VT)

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
sk = json.load(open(MH + 'rigs/default.mhskel'))
RIGW = json.load(open(MH + 'rigs/default_weights.mhw'))['weights']

# ---------- Lockere Faust: Das Modell spreizt die Finger flach ab ----------
nrm1 = lambda v: v / np.linalg.norm(v)
def hand_frame(B_, s):
    """Richtung der Finger, Daumenseite, Handfläche"""
    p = lambda b: B_[sk['joints'][sk['bones'][f'{b}.{s}']['head']]].mean(0)
    d = nrm1(p('finger3-1') - p('wrist')); t = p('finger2-1') - p('finger5-1'); t = nrm1(t - (t @ d) * d)
    return d, t, np.cross(d, t) * (1 if s == 'L' else -1)
CURL = {1: (8, 18, 28), 2: (34, 48, 30), 3: (40, 52, 32), 4: (44, 54, 34), 5: (46, 54, 34)}   # Grad je Fingerglied
def fist(B_, k_=1.0):
    out = B_.copy()
    for s in 'LR':
        _, th, palm = hand_frame(B_, s)
        for f, deg in CURL.items():
            q, at, prev = R.identity(), None, None
            for k in (1, 2, 3):
                b = sk['bones'][f'finger{f}-{k}.{s}']; h, t = (B_[sk['joints'][b[e]]].mean(0) for e in ('head', 'tail'))
                at = h if prev is None else at + q.apply(h - prev)
                to = palm if f > 1 else nrm1(palm + 0.7 * th * -1)
                q = q * R.from_rotvec(nrm1(np.cross(t - h, to)) * np.radians(deg[k - 1] * k_)); prev = h
                ws = RIGW[f'finger{f}-{k}.{s}']; i = np.array([x[0] for x in ws]); w = np.array([x[1] for x in ws])[:, None]
                out[i] += w * (q.apply(B_[i] - h) + at - B_[i])
    return out
FLAT = sum(VAR) / 3
OPEN = fist(FLAT, 0.22)   # Torwart: offene, leicht gewölbte Hände
VAR = [fist(v) for v in VAR]
A = sum(VAR) / 3

# ---------- Skelett ----------
jp = lambda n: A[sk['joints'][n]].mean(0)
head = lambda b: jp(sk['bones'][b]['head'])
BONES = [('hips', None, None), ('spine', 'hips', 'spine04'), ('chest', 'spine', 'spine02'), ('neck', 'chest', 'neck01'), ('head', 'neck', 'head')]
for s in 'LR':
    BONES += [(f'clav{s}', 'chest', f'clavicle.{s}'), (f'arm{s}', f'clav{s}', f'upperarm01.{s}'), (f'fore{s}', f'arm{s}', f'lowerarm01.{s}'), (f'hand{s}', f'fore{s}', f'wrist.{s}')]
for s in 'LR':
    BONES += [(f'thigh{s}', 'hips', f'upperleg01.{s}'), (f'shin{s}', f'thigh{s}', f'lowerleg01.{s}'), (f'foot{s}', f'shin{s}', f'foot.{s}')]
# Drehknochen: Speiche und Elle verdrehen sich über den ganzen Unterarm, nicht erst am Handgelenk
for s in 'LR': BONES += [(f'tw{s}', f'fore{s}', None)]
NAMES = [b[0] for b in BONES]; ix = NAMES.index
def joint(n, m, head):
    if m: return head(m)
    return (head('upperleg01.L') + head('upperleg01.R')) / 2 if n == 'hips' else (head('lowerarm01.' + n[-1]) + head('wrist.' + n[-1])) / 2
J = np.array([joint(n, m, head) for n, _, m in BONES])
owner = {m: i for i, (_, _, m) in enumerate(BONES) if m}
def bone_of(b):
    while b:
        if b in owner: return owner[b]
        b = sk['bones'][b]['parent']
    return 0
W = np.zeros((len(V), len(BONES)))
for b, ws in RIGW.items():
    for i, w in ws: W[i, bone_of(b)] += w
body = np.array(F['body']); bi = np.unique(body)
none = np.where(W.sum(1) < 1e-6)[0]
from scipy.spatial import cKDTree
d, n = cKDTree(A[bi]).query(A[none], k=4)
W[none] = (W[bi[n]] * (1 / (d + 1e-3))[:, :, None]).sum(1)
W /= W.sum(1, keepdims=True)
for s in 'LR':
    e, h = J[ix('fore' + s)], J[ix('hand' + s)]; t = ((A - e) @ (h - e)) / ((h - e) @ (h - e)); wf = W[:, ix('fore' + s)].copy()
    a, b = np.clip((t - 0.12) / 0.45, 0, 1), 0.6 * np.clip((t - 0.62) / 0.38, 0, 1)
    W[:, ix('fore' + s)] = wf * (1 - a); W[:, ix('tw' + s)] = wf * a * (1 - b); W[:, ix('hand' + s)] += wf * a * b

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
# ---------- Haut: Bildfeld 1024 x 1024, links der Kopf, rechts Arme, Hände, Beine, darunter das Auge ----------
HU, HV, HS = 0.625, 0.135, 1024 / 0.69          # Kopf im Originalbild ab u, v (unten); Pixel je Einheit
BX, BS = int(HS * 0.375), (1024 - int(HS * 0.375)) / 0.8
EYEBOX = (BX + 20, 640, 200)
def pack(uv, head):
    """Originalkoordinaten (v nach oben) -> Pixel im neuen Bild (y nach unten)"""
    return np.where(head[..., None], np.stack([(uv[..., 0] - HU) * HS, 1024 - (uv[..., 1] - HV) * HS], -1), np.stack([BX + uv[..., 0] * BS, (1 - uv[..., 1]) * BS], -1))
USED = []
_bt, _btu = np.array(F['body']), np.array(FT['body'])
_inc = [[] for _ in range(len(V))]
for i, f in enumerate(_bt):
    for k in f: _inc[k].append(i)
_bt3 = A[_bt]; _bkd = cKDTree(A[np.unique(_bt)]); _bid = np.unique(_bt)
def close(pts, cand):
    c = trimesh.triangles.closest_point(_bt3[cand], np.repeat(pts[None], len(cand), 0))
    b = np.nan_to_num(trimesh.triangles.points_to_barycentric(_bt3[cand], c), nan=1 / 3)
    return np.linalg.norm(c - pts, axis=1), (VT[_btu[cand]] * b[:, :, None]).sum(1)
def skin_uv(v, tri):
    """je Dreieck und Ecke: nächster Punkt der Haut, aber auf derselben Seite der Bildnaht wie die Mitte"""
    out = np.zeros((len(tri), 3, 2)); hd_ = np.zeros(len(tri), bool)
    mid = v[tri].mean(1); near_ = _bkd.query(mid, k=4)[1]; nv = _bkd.query(v, k=5)[1]
    cv = [None] * len(v)
    for i in range(len(v)):
        cand = np.unique(np.concatenate([_inc[_bid[j]] for j in nv[i]]).astype(int)); cv[i] = close(v[i], cand)
    for i in range(len(tri)):
        ca = np.unique(np.concatenate([_inc[_bid[j]] for j in near_[i]]).astype(int)); d, u = close(mid[i], ca); u0 = u[np.argmin(d)]
        bt = ca[np.argmin(d)]; E3 = _bt3[bt][1:] - _bt3[bt][0]; E2 = VT[_btu[bt]][1:] - VT[_btu[bt]][0]; Jm = np.linalg.pinv(E3) @ E2   # Abbildung Raum -> Bild an der Mitte
        hd_[i] = u0[0] > HU and 0.14 < u0[1] < 0.82
        for k in range(3):
            d, u = cv[tri[i, k]]; ok = d < d.min() + 0.03; w_ = u[ok]; out[i, k] = w_[np.argmin(np.linalg.norm(w_ - u0, axis=1))]
            r3 = v[tri[i, k]] - mid[i]
            if np.linalg.norm(out[i, k] - u0) > 2.0 * np.linalg.norm(r3) * np.linalg.norm(Jm, 2) + 0.002: out[i, k] = u0 + r3 @ Jm   # über die Bildnaht hinaus: gerade weiter statt quer durchs Bild
    px = pack(out, np.repeat(hd_[:, None], 3, 1)); USED.append(px)
    return px / 1024

P = {k: [] for k in ('pos', 'nrm', 'uv', 'part', 'w', 'var', 'open')}; TRI = []; count = 0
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
    opn = ((OPEN[f] - A[f]) * b[:, :, None]).sum(1)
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
    if part == SKIN:
        cu = skin_uv(v, tri); key_ = {}; q2, i2 = [], []
        for a_ in range(len(tri)):
            for k in range(3):
                kk = (tri[a_, k], *np.round(cu[a_, k] * 512).astype(int))
                if kk not in key_: key_[kk] = len(i2); i2.append(tri[a_, k]); q2.append(cu[a_, k])
                tri[a_, k] = key_[kk]
        q, idx = np.array(q2), np.array(i2); pt = np.full(len(idx), part)
    if part == SHIRT:
        sl = is_sleeve(v0[idx][tri].mean(1)); own = {}; ex = []
        for r in np.where(sl)[0]:
            for k in range(3):
                i = tri[r, k]
                if i not in own: own[i] = len(idx) + len(ex); ex.append(i)
                tri[r, k] = own[i]
        t_ = np.max([np.where(np.sign(v0[idx][ex][:, 0]) == sg, ((v0[idx][ex] - sh(s)[0]) @ unit(sh(s)[1] - sh(s)[0])) / (0.74 * np.linalg.norm(sh(s)[1] - sh(s)[0])), 0) for s, sg in (('L', 1), ('R', -1))], axis=0)
        ar = np.zeros(len(ex))
        for s, sg in (('L', 1), ('R', -1)):
            a_, e_, _h = sh(s); r_ = v0[idx][ex] - a_; ok = np.sign(v0[idx][ex][:, 0]) == sg; ax_ = unit(e_ - a_); r_ = r_ - (r_ @ ax_)[:, None] * ax_
            ar[ok] = np.abs(np.arctan2(r_[ok, 2], r_[ok, 1])) / np.pi
        q = np.vstack([q, np.stack([np.clip(ar, .04, .96), np.clip(1 - t_, 0, 1)], 1)]); idx = np.concatenate([idx, idx[ex]]); pt = np.concatenate([pt, np.full(len(ex), SLEEVE)])
    P['pos'].append(v[idx]); P['nrm'].append(N[idx]); P['uv'].append(q); P['part'].append(pt); P['w'].append(w[idx]); P['open'].append(opn[idx]); P['var'].append(np.stack([x[idx] for x in var], 1))
    TRI.append(tri + count); count += len(idx)
    print(['Haut', 'Trikot', 'Ärmel', 'Hose', 'Stutzen', 'Schuh', 'Haar', 'Auge'][part], len(m.faces))

tights = F['helper-tights']; bodyF = F['body']
sh, el, wr = (lambda s: (J[ix('arm' + s)], J[ix('fore' + s)], J[ix('hand' + s)])), None, None
hip = J[0]; neck = J[ix('neck')]; knee = J[ix('shinL')]; ank = J[ix('footL')]; hd = J[ix('head')]
HEM, WAIST = hip[1] - 0.55, hip[1] + 0.75
NECK_O, NECK_N = neck + [0, 0.02, 0.0], unit([0, 1, 0.55])

# Kopf und Hals: Gesicht dicht, Hinterkopf grob
hm = cut(mesh(bodyF), neck + [0, -0.42, 0], [0, 1, 0])
hm = cut(hm, NECK_O - NECK_N * 0.2, NECK_N)   # endet knapp unter dem Kragen, sonst sticht die Schulter durchs Trikot
hm = cut(cut(hm, [1.35, 0, 0], [-1, 0, 0]), [-1.35, 0, 0], [1, 0, 0])
# innere Mundhöhle weglassen: nur nach außen sichtbare Flächen
hm = max(hm.split(only_watertight=False), key=lambda x: len(x.faces))
face_uv_box = [hd[0] - 0.85, hd[0] + 0.85, hd[1] - 0.75, hd[1] + 1.75]
def face_uv(v): return np.stack([(v[:, 0] - face_uv_box[0]) / 1.7, (v[:, 1] - face_uv_box[2]) / 2.5], 1)
zf = hd[2] + 0.25
front, back = cut(hm, [0, 0, zf], [0, 0, 1]), cut(hm, [0, 0, zf], [0, 0, -1])
hr = reduce(hm.copy(), 4200)
def tuck(v, N): return v - N * (0.05 * np.clip(1 - ((v - NECK_O) @ NECK_N) / 0.3, 0, 1))[:, None]   # Hals verschwindet sauber im Kragen
add(hr, bodyF, SKIN, move=tuck)

for s in 'lr': add(mesh(F[f'helper-{s}-eye']), bodyF, EYE, uv=lambda v: (np.stack([(v[:, 0] - v[:, 0].mean()) / 0.3 + 0.5, 0.5 - (v[:, 1] - v[:, 1].mean()) / 0.3], 1).clip(0.03, 0.97) * EYEBOX[2] + EYEBOX[:2]) / 1024)

# Trikot
def both(m, o, n): return [cut(m, o, n), cut(m, o, -np.array(n, float))]
torso = cut(cut(mesh(tights), [0, HEM, 0], [0, 1, 0]), NECK_O, -NECK_N)
piece = []
rest = cut(cut(torso, [1.9, 0, 0], [-1, 0, 0]), [-1.9, 0, 0], [1, 0, 0])
for s, sg in (('L', 1), ('R', -1)):
    a, e, h = sh(s); ax = unit(e - a); L = np.linalg.norm(e - a)
    arm = cut(cut(torso, [1.9 * sg, 0, 0], [sg, 0, 0]), a + ax * L * 0.74, -ax)
    piece += both(arm, a + ax * 0.35, ax)      # gerade Naht zwischen Trikot und Ärmel
torso = trimesh.util.concatenate([rest] + piece); torso.merge_vertices()
def is_sleeve(v): return np.max([((v - sh(s)[0]) @ unit(sh(s)[1] - sh(s)[0]) > 0.35) & (v[:, 0] * sg > 1.9) for s, sg in (('L', 1), ('R', -1))], axis=0)
def loose(v, N):
    low = np.clip((WAIST + 2.2 - v[:, 1]) / 2.4, 0, 1)[:, None]
    n = N * [1, 0.2, 1]
    out = v + n * (0.05 + 0.16 * low)
    for s in 'LR':
        a, e, h = sh(s); ax = unit(e - a); t = np.clip(((v - a) @ ax) / 1.6, 0, 1) * (np.abs(v[:, 0]) > 1.7)
        out += N * (0.05 * t + 0.13 * t * t)[:, None] * (np.sign(v[:, 0]) == np.sign(a[0]))[:, None]
    return out
def shirt_uv(v):
    th = np.arctan2(v[:, 0] / 1.45, (v[:, 2] - 0.25) / 1.0) / (2 * np.pi)
    return np.stack([th % 1, np.clip((v[:, 1] - HEM) / (neck[1] + 0.1 - HEM), 0, .955)], 1)
add(torso, tights, SHIRT, move=loose, uv=shirt_uv, smooth=8, thick=0.03)
# Kragen: glatter Ring entlang des Halsausschnitts
def collar(m):
    e = m.edges_sorted; u, c = np.unique(e, axis=0, return_counts=True); g_ = networkx.Graph([tuple(x) for x in u[c == 1]])
    loop = max(networkx.connected_components(g_), key=lambda s_: m.vertices[list(s_)][:, 1].mean() + (len(s_) > 12) * 100 - (np.abs(m.vertices[list(s_)][:, 0]).mean() > 1) * 200)
    q = m.vertices[list(loop)]; mid = q.mean(0); X = np.array([1.0, 0, 0]); Zc = np.cross(X, NECK_N); r = q - mid
    an = np.arctan2(r @ X, r @ Zc); ra = np.linalg.norm(r - (r @ NECK_N)[:, None] * NECK_N, axis=1); hh = r @ NECK_N
    th = np.linspace(-np.pi, np.pi, 40, endpoint=False); ks = lambda y: np.array([(np.exp(5 * (np.cos(an - t) - 1)) * y).sum() / np.exp(5 * (np.cos(an - t) - 1)).sum() for t in th])
    R0, H0 = ks(ra), ks(hh); rows = []
    for dr, dh in ((.14, -.22), (.145, -.02), (.10, .07), (.03, .06), (.0, -.06)):
        rows.append(mid + ((R0 + dr) * np.sin(th))[:, None] * X + ((R0 + dr) * np.cos(th))[:, None] * Zc + (H0 + dh)[:, None] * NECK_N)
    n = len(th); f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + j] for i in range(4) for j in range(n)] + [[i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(4) for j in range(n)]
    o = trimesh.Trimesh(np.concatenate(rows), f, process=False)
    if ((o.triangles_center[:n] - mid) * o.face_normals[:n]).sum() < 0: o.invert()
    return o
_sh = trimesh.Trimesh(P['pos'][-1], TRI[-1] - TRI[-1].min(), process=False); _sh.merge_vertices()
def weldless(m, *a): return m
_w, weld = weld, weldless
add(collar(_sh), tights, SOCK, uv=lambda v: np.zeros((len(v), 2))); weld = _w
_wc = P['w'][-1]; _r = _wc.reshape(5, -1, _wc.shape[1])          # Gewichte rundum glätten, sonst wellt sich der Kragen
_r = _r.mean(0); _k = np.exp(5 * (np.cos(np.subtract.outer(*[np.arange(len(_r)) * 2 * np.pi / len(_r)] * 2)) - 1)); _r = _k @ _r; _r /= _r.sum(1, keepdims=True); P['w'][-1] = np.tile(_r, (5, 1))
_q = _k / _k.sum(1, keepdims=True); P['var'][-1] = np.tile(np.einsum('ab,bcd->acd', _q, P['var'][-1].reshape(5, 40, 3, 3).mean(0)), (5, 1, 1))
P['part'][-1][:] = SHIRT; P['uv'][-1] = np.tile([.13, .99], (len(P['uv'][-1]), 1))
ARM = {}
for s in 'LR':
    a, e, h = sh(s); ax = unit(e - a); L = np.linalg.norm(e - a); fx = unit(h - e); FL = np.linalg.norm(h - e)
    m = trimesh.util.concatenate([near(mesh(bodyF), a, e, 1.1), near(mesh(bodyF), e, h, 1.2)]); m.merge_vertices(); m.update_faces(m.unique_faces())
    m = cut(cut(m, a + ax * L * 0.6, ax), [1.9 * np.sign(a[0]), 0, 0], [np.sign(a[0]), 0, 0])
    m = reduce(max(m.split(only_watertight=False), key=lambda x: len(x.faces)), 720)
    d, _, _ = hand_frame(FLAT, s); m = trimesh.util.concatenate(both(m, h - d * 0.42, d)); m.merge_vertices()   # gerade Kante für den Bund der Torwarthandschuhe
    add(m, bodyF, SKIN, move=lambda v, N, a=a, ax=ax, L=L: v - N * (0.16 * np.clip((0.80 - ((v - a) @ ax) / L) / 0.08, 0, 1))[:, None])   # unter dem Ärmel schmaler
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
    MAP |= {f'clav{s}': S + 'Shoulder', f'arm{s}': S + 'Arm', f'fore{s}': S + 'ForeArm', f'hand{s}': S + 'FingerBase', f'thigh{s}': S + 'UpLeg', f'shin{s}': S + 'Leg', f'foot{s}': S + 'Foot'}
NEXT = dict(arm='fore', fore='hand', thigh='shin', shin='foot')
def align(a, b):
    a, b = unit(a), unit(b); c = np.cross(a, b); s = np.linalg.norm(c); return R.from_rotvec(c / (s + 1e-9) * np.arctan2(s, a @ b))
def frame(a, b):
    """Drehung, die x auf a und z auf die Senkrechte dazu in Richtung b legt"""
    a = unit(a); b = unit(b - (b @ a) * a); return R.from_matrix(np.stack([a, np.cross(b, a), b], 1))
# Ruhelage der Arme im Netz: Knochenrichtung und Scharnierachse des Ellbogens, dazu die Hand mit Daumenseite
REST = {}
for s in 'LR':
    a, e, h = joints[ix('arm' + s)], joints[ix('fore' + s)], joints[ix('hand' + s)]; hinge = unit(np.cross(e - a, h - e)); d, th, _ = hand_frame(FLAT, s)
    REST[s] = dict(arm=frame(e - a, hinge), fore=frame(h - e, hinge), hand=frame(d, th), axis=unit(h - e))
def half_twist(s, rel):
    """halbe Drehung der Hand um die Unterarmachse"""
    q = rel.as_quat().reshape(-1, 4); a = 2 * np.arctan2(q[:, :3] @ REST[s]['axis'], q[:, 3]); a = (a + np.pi) % (2 * np.pi) - np.pi
    return R.from_rotvec(REST[s]['axis'] * (a / 2)[:, None])
def retarget(f, step=4):
    n, par, off, WR, PO = bvh.load(CMU + f)
    child = lambda j: next(i for i, p in enumerate(par) if p == j)
    G = []
    # Der Ellbogen ist in den Aufnahmen ein Scharnier: Seine Achse steht in den Daten, sie muss auf die Achse des Modells
    hinge = {}
    for s, S in (('L', 'Left'), ('R', 'Right')):
        rv = (WR[n.index(S + 'Arm')].inv() * WR[n.index(S + 'ForeArm')])[2:].as_rotvec(); hinge[s] = unit(rv[np.linalg.norm(rv, axis=1) > 0.15].mean(0))
    for nm in NAMES:
        if nm[:2] == 'tw': q = G[ix('fore' + nm[-1])]; G.append(q * half_twist(nm[-1], q.inv() * G[ix('hand' + nm[-1])])); continue
        j = n.index(MAP[nm]); base = nm[:-1] if nm[-1] in 'LR' else nm
        q = WR[j]
        if base in ('arm', 'fore', 'hand'):
            out = np.array([1.0 if nm[-1] == 'L' else -1.0, 0, 0])
            q = q * frame(out, np.array([0, 0, 1.0]) if base == 'hand' else hinge[nm[-1]]) * REST[nm[-1]][base].inv()
        elif base in NEXT: q = q * align(joints[ix(NEXT[base] + nm[-1])] - joints[ix(nm)], off[child(j)])
        elif base == 'foot': pass
        if base == 'hand':
            # Die Handmarker übertreiben das Abknicken: nur die Drehung um den Unterarm ganz, den Knick zu 45 % übernehmen
            fo = G[ix('fore' + nm[-1])]; rel = fo.inv() * q; tw = half_twist(nm[-1], rel); tw = tw * tw
            q = fo * R.from_rotvec((rel * tw.inv()).as_rotvec() * 0.45) * tw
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
# Sprint: Arme schwingen kräftiger als in der Aufnahme eines lockeren Laufs
for s in 'LR':
    q = R.from_quat(clips['run']['q'][:, ix('arm' + s)]); m = q.mean(); clips['run']['q'][:, ix('arm' + s)] = (m * R.from_rotvec((m.inv() * q).as_rotvec() * 1.5)).as_quat()
shot('shot', '011/11_01.bvh', 372, 478, 405)
shot('pass', '010/10_01.bvh', 566, 662, 598)
# Ruhestand: ruhigstes Stück von 3 Sekunden, hin und zurück abgespielt
G, yaw, H, hh, _ = retarget('082/82_08.bvh'); sp = np.linalg.norm(np.diff(H, axis=0), axis=1); sp[:5] = 9; k = int(np.argmin(np.convolve(sp, np.ones(360), 'valid')))
idx = np.arange(k, k + 360, 12); idx = np.concatenate([idx, idx[::-1]]); IQ = local(G, idx, yaw[k + 180]); IQ[:, 3:5] = blend(IQ[:, 3:5], np.broadcast_to([0, 0, 0, 1.0], IQ[:, 3:5].shape), 0.85)
clips['idle'] = dict(q=IQ, y=(H[idx, 1] / hh - 1) * HIPH, dur=6.0)

# Torwarthände: dieselben Punkte, Finger offen, dazu Lage auf dem Handschuh (0 = Bund, 1 = Fingerspitze)
gl = np.zeros(len(C['pos'])); on = np.zeros(len(C['pos']), bool); flat = C['pos'] + C['open']; sk_ = C['part'] == SKIN
for s in 'LR':
    d, _, _ = hand_frame(FLAT, s); t = (flat - J[ix('hand' + s)]) @ d; m = sk_ & (t > -0.40) & (np.linalg.norm(flat - J[ix('hand' + s)], axis=1) < 2.6); on |= m; gl[m] = (t[m] + 0.42) / (t[m].max() + 0.42)
gi = np.where(on)[0]
# Punkte an Bildnähten zusammenlegen, damit die Handschuhe keine Kanten bekommen
_, inv = np.unique(np.round(C['pos'] * 500).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); rep = np.zeros(inv.max() + 1, int); rep[inv] = np.arange(len(inv))
gm = trimesh.Trimesh(flat[rep], inv[T], process=False); gn = gm.vertex_normals[inv[gi]]
glove = dict(i=gi, d=C['open'][gi] * SC, n=gn, v=gl[gi]); print('Handschuhpunkte', len(gi))
b64 = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()
# Hängende Arme für Jubel, Grätsche und Parade: Ellbogen beugt nach vorn, Daumen zeigt nach vorn
hang = []
for s in 'LR':
    dn = np.array([0, -1.0, 0]); a, f = (frame(dn, np.array([-1.0, 0, 0])) * REST[s][k].inv() for k in ('arm', 'fore')); h = frame(dn, np.array([0, 0, 1.0])) * REST[s]['hand'].inv()
    rel = f.inv() * h; hang.append({k: [round(float(x), 5) for x in q.as_quat().ravel()] for k, q in dict(arm=a, fore=f, hand=rel, tw=half_twist(s, rel)).items()})
out = dict(hang=hang, glove=dict(i=b64(glove['i'], '<u2'), d=b64(np.round(glove['d'] * 10000), '<i2'), n=b64(np.round(glove['n'] * 127), 'i1'), v=b64(np.round(glove['v'] * 255), 'u1')), bones=[dict(n=n, p=-1 if p is None else ix(p), j=[round(float(x), 4) for x in joints[i]]) for i, (n, p, _) in enumerate(BONES)],
    count=len(pos), pos=b64(np.round(pos * 10000), '<i2'), var=[b64(np.round(var[:, i] * 10000), '<i2') for i in range(3)],
    nrm=b64(np.round(C['nrm'] * 127), 'i1'), uv=b64(np.round(C['uv'] * 16000), '<i2'), part=b64(C['part'], 'u1'), si=b64(o, 'u1'), sw=b64(np.round(w4 * 255), 'u1'), idx=b64(T, '<u2'),
    clips={k: dict(n=len(c['q']), dur=c['dur'], hit=c.get('hit', 0), stride=c.get('stride', 0), q=b64(np.round(c['q'] * 32767), '<i2'), y=[round(float(x), 4) for x in c['y']]) for k, c in clips.items()})
exec(open(os.path.join(os.path.dirname(__file__), 'build-look.py')).read())
json.dump(out, open(OUT, 'w')); print('Datei %d KB' % (os.path.getsize(OUT) // 1024))
