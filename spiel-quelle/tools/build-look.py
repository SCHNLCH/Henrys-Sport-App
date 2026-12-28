# Teil von build-human.py (gleicher Namensraum): Hautbilder, Frisuren, Zuschauer.
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
IMG = os.path.join(os.path.dirname(__file__), '../src/ui/match/bilder/'); os.makedirs(IMG, exist_ok=True)

def fit(path, B):
    """MakeHuman-Kleidungsformat: Punkte hängen an je drei Punkten des Körpers. Liefert Punkte je Körperform"""
    rows, sc, on = [], {}, False
    for l in open(path):
        t = l.split()
        if not t or t[0] == '#': continue
        if t[0] in ('x_scale', 'y_scale', 'z_scale'): sc[t[0][0]] = (int(t[1]), int(t[2]), float(t[3]))
        elif t[0] == 'verts': on = True
        elif on:
            if len(t) == 9: rows.append([float(x) for x in t])
            elif len(t) == 1 and t[0].isdigit(): rows.append([int(t[0])] * 3 + [1, 0, 0, 0, 0, 0])
            elif rows: break
    r_ = np.array(rows); I = r_[:, :3].astype(int)
    s = [abs(B[sc[c][0]][k] - B[sc[c][1]][k]) / sc[c][2] for k, c in enumerate('xyz')]
    return (B[I] * r_[:, 3:6, None]).sum(1) + r_[:, 6:] * s
def quads(f): return np.array([[q[0], q[1], q[2]] for q in f] + [[q[0], q[2], q[3]] for q in f if q[3] != q[0]])

# ----- Haut: fünf Töne, Brauen eingerechnet, ungenutzte Körperteile entfernt -----
mask = Image.new('L', (1024, 1024)); dr = ImageDraw.Draw(mask)
for tr in np.concatenate(USED): dr.polygon([tuple(x) for x in tr], fill=255)
mask = mask.filter(ImageFilter.MaxFilter(13))
def warp(dst, src, tri_dst, tri_src):
    """ein Dreieck aus src nach dst zeichnen (mit Alpha)"""
    x0, y0 = np.floor(tri_dst.min(0)).astype(int) - 1; x1, y1 = np.ceil(tri_dst.max(0)).astype(int) + 2
    D = np.hstack([tri_dst - [x0, y0], np.ones((3, 1))])
    if abs(np.linalg.det(D)) < 1e-6: return
    M_ = np.linalg.solve(D, tri_src).T
    im = src.transform((x1 - x0, y1 - y0), Image.AFFINE, tuple(M_.ravel()), Image.BICUBIC)
    m = Image.new('L', im.size); ImageDraw.Draw(m).polygon([tuple(p - [x0, y0]) for p in tri_dst], fill=255)
    a = Image.fromarray((np.asarray(im.split()[3], float) * np.asarray(m, float) / 255).astype('u1'))
    dst.paste(im.convert('RGB'), (x0, y0), a)
def brow(dst, n, col):
    d = f'{LOOK}eyebrows/eyebrow{n:03d}/eyebrow{n:03d}'; z = np.load(d + '.npz', allow_pickle=True)
    p = fit(d + '.mhclo', A); src = Image.open(d + '.png').convert('RGBA'); a = np.asarray(src).copy(); a[..., :3] = col; a[..., 3] = np.clip(np.asarray(Image.fromarray(a[..., 3]).filter(ImageFilter.GaussianBlur(9)), float) * 1.25, 0, 215); src = Image.fromarray(a).resize((112, 112), Image.LANCZOS)
    uvb = np.array([(lambda dd, u: u[np.argmin(dd)])(*close(q_, np.unique(np.concatenate([_inc[_bid[j]] for j in _bkd.query(q_, k=6)[1]]).astype(int)))) for q_ in p])
    px = pack(uvb, np.ones(len(p), bool)); tx = z['texco'] * [1, -1] * src.size[0] + [0, src.size[0]]
    for f, u in zip(quads(z['fvert']), quads(z['fuvs'])): warp(dst, src, px[f], tx[u])
SK = LOOK + 'skins/textures/'
TONES = [  # Bild, Aufhellung/Tönung, Braue, Brauenfarbe, Augenfarbe
    ('young_lightskinned_male_diffuse', (1, 1, 1), 1, (70, 48, 33), 'brown'),
    ('middleage_lightskinned_male_diffuse2', (0.88, 0.80, 0.70), 2, (44, 30, 22), 'brown'),
    ('young_darkskinned_male_diffuse', (1.42, 1.34, 1.26), 4, (30, 20, 15), 'brown'),
    ('middleage_darkskinned_male_diffuse', (1.0, 0.98, 0.96), 3, (9, 6, 5), 'brown'),
    ('young_lightskinned_male_diffuse3', (1.02, 1, 0.98), 5, (108, 76, 50), 'bluegreen'),
]
for i, (n, k, b, bc, ec) in enumerate(TONES):
    im = Image.open(f'{SK}{n}.png').convert('RGB')
    def box(u0, v0, u1, v1, w, h): return im.resize((w, h), Image.LANCZOS, box=(u0 * 2048, (1 - v1) * 2048, u1 * 2048, (1 - v0) * 2048))
    out_ = Image.new('RGB', (1024, 1024))
    out_.paste(box(HU, HV, 1.0, HV + 0.69, BX, 1024), (0, 0))
    out_.paste(box(0, 0, 0.8, 1, 1024 - BX, int(BS)), (BX, 0))
    arr = np.asarray(out_, float); m = np.asarray(mask, float)[..., None] / 255
    mean = np.median(arr[300:420, BX + 60:BX + 120].reshape(-1, 3), 0)
    arr = np.clip((arr * m + mean * (1 - m)) * np.array(k), 0, 255); out_ = Image.fromarray(arr.astype('u1'))
    brow(out_, b, bc)
    e = Image.open(f'{LOOK}eyes/materials/{ec}_eye.png').convert('RGB'); w_ = e.size[0]; c_, h_ = np.array([228 / 300, 0]) , 0
    e = ImageEnhance.Brightness(ImageEnhance.Color(e).enhance(.45)).enhance(.9); e = e.crop((int(w_ * .4467), int(w_ * .0417), int(w_ * .4467) + int(w_ * .5), int(w_ * .0417) + int(w_ * .5))).resize((EYEBOX[2],) * 2, Image.LANCZOS)
    out_.paste(e, EYEBOX[:2]); out_.save(f'{IMG}haut{i}.webp', quality=84, method=6)

# ----- Frisuren: starr am Kopf, je Gesichtsform eigene Lage -----
hairs = []
for i, (n, tex) in enumerate([('short02', 'short02'), ('short04', 'short04'), ('short01', 'short01'), ('afro01', 'afro')]):
    z = np.load(f'{LOOK}hair/{n}/{n}.npz', allow_pickle=True); f, u = quads(z['fvert']), quads(z['fuvs'])
    ps = [fit(f'{LOOK}hair/{n}/{n}.mhclo', B_) for B_ in VAR]
    nr = trimesh.Trimesh(ps[0], f, process=False).vertex_normals
    # weich nach außen gerichtete Normalen: einzelne Strähnen sollen nicht flimmern
    c0 = ps[0].mean(0) - [0, 0.3, 0.1]; o_ = (ps[0] - c0) / np.linalg.norm(ps[0] - c0, axis=1, keepdims=True)
    nr = nr * np.sign((nr * o_).sum(1, keepdims=True)) * 0.45 + o_ * 0.55; nr /= np.linalg.norm(nr, axis=1, keepdims=True)
    key_, vi, ui, tri = {}, [], [], []
    for a_, b_ in zip(f.ravel(), u.ravel()):
        if (a_, b_) not in key_: key_[a_, b_] = len(vi); vi.append(a_); ui.append(b_)
        tri.append(key_[a_, b_])
    hairs.append(dict(n=len(vi), pos=[b64(np.round((p_[vi] - [0, ground, 0]) * SC * 10000), '<i2') for p_ in ps], nrm=b64(np.round(nr[vi] * 127), 'i1'), uv=b64(np.round(z['texco'][ui] * 16000), '<i2'), idx=b64(np.array(tri), '<u2')))
    im = Image.open(f'{LOOK}hair/{n}/{tex}_diffuse.png').convert('RGBA'); a_ = np.asarray(im, float)
    lum = a_[..., :3].mean(-1); al = a_[..., 3]; hi = np.percentile(lum[al > 128], 97); g_ = np.clip(lum / hi, 0, 1) ** 0.8 * 255
    # Farbe unter durchsichtigen Stellen ausfüllen, sonst entstehen helle Ränder
    g2 = np.where(al > 40, g_, np.median(g_[al > 128]))
    s = Image.merge('LA', (Image.fromarray(g2.astype('u1')), Image.fromarray(al.astype('u1')))).resize((512, 512), Image.LANCZOS)
    s.convert('RGBA').save(f'{IMG}haar{i}.webp', quality=72, alpha_quality=80, method=6); print('Frisur', n, len(vi), len(tri) // 3)
json.dump(hairs, open(os.path.join(os.path.dirname(OUT), 'hair.json'), 'w'))

# ----- Falten: Stoffneigung eines genähten T-Shirts und einer Hose auf die Trikotfelder übertragen -----
SUIT = LOOK + 'clothes/male_casualsuit06/male_casualsuit06'
sz = np.load(SUIT + '.npz', allow_pickle=True); sp_, sf, su = fit(SUIT + '.mhclo', A), quads(sz['fvert']), quads(sz['fuvs']); st = sz['texco']
nmap = np.asarray(Image.open(SUIT + '_normal.png').convert('RGB').resize((1024, 1024), Image.LANCZOS), float) / 127.5 - 1
aomap = np.asarray(Image.open(SUIT + '_ao.png').convert('L').resize((1024, 1024), Image.LANCZOS), float) / 255
top_f = st[su].mean(1)[:, 1] > 0.55        # im Bild oben das Hemd, unten die Hose
SM = {True: (trimesh.Trimesh(sp_, sf[top_f], process=False), su[top_f]), False: (trimesh.Trimesh(sp_, sf[~top_f], process=False), su[~top_f])}
def tex(m, u): p = np.clip((np.stack([u[:, 0], 1 - u[:, 1]], 1) % 1 * 1024).astype(int), 0, 1023); return m[p[:, 1], p[:, 0]]
def bake(P3, N3, shirt):
    """Neigung (waagerecht, senkrecht) und Verdeckung an Raumpunkten"""
    sm, su = SM[shirt]; c, _, t = trimesh.proximity.closest_point(sm, P3); b = np.nan_to_num(trimesh.triangles.points_to_barycentric(sm.triangles[t], c), nan=1 / 3)
    u = (st[su[t]] * b[:, :, None]).sum(1); n = tex(nmap, u); ao = tex(aomap, u)
    e1, e2 = sm.triangles[t][:, 1] - sm.triangles[t][:, 0], sm.triangles[t][:, 2] - sm.triangles[t][:, 0]
    d1, d2 = st[su[t]][:, 1] - st[su[t]][:, 0], st[su[t]][:, 2] - st[su[t]][:, 0]; det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    T3 = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]; B3 = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
    nz = lambda v: v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9)
    w = nz(T3) * n[:, :1] + nz(B3) * n[:, 1:2]                  # Abweichung im Raum
    Tx = nz(np.cross([0, 1, 0], N3)); By = np.cross(N3, Tx)
    return np.stack([(w * Tx).sum(1), (w * By).sum(1)], 1), ao
AT = {SHIRT: (0, 0, 1024, 512), SLEEVE: (356, 516, 56, 508), SHORTS: (424, 516, 176, 508)}
fold = np.zeros((512, 512, 3)); fold[..., 2] = 1; got = np.zeros((512, 512), bool)
CN = C['nrm']
for part, (ax_, ay_, aw_, ah_) in AT.items():
    fs = T[(C['part'][T] == part).all(1)]
    if part == SHORTS: fs = fs[(C['pos'][fs].mean(1)[:, 0] > 0) & (CN[fs].mean(1)[:, 2] > -0.2)]
    if part == SLEEVE: fs = fs[C['pos'][fs].mean(1)[:, 0] > 0]
    px = C['uv'].copy(); px[:, 0] = (ax_ + px[:, 0] * aw_) / 2; px[:, 1] = (ay_ + (1 - px[:, 1]) * ah_) / 2
    Ps, Ns, XY = [], [], []
    for f in fs:
        q_ = px[f]; x0, y0 = np.floor(q_.min(0)).astype(int); x1, y1 = np.ceil(q_.max(0)).astype(int)
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); g2_ = np.stack([gx.ravel() + .5, gy.ravel() + .5], 1)
        M2 = np.array([q_[1] - q_[0], q_[2] - q_[0]]).T
        if abs(np.linalg.det(M2)) < 1e-9: continue
        ab = np.linalg.solve(M2, (g2_ - q_[0]).T).T; ok = (ab[:, 0] >= -.05) & (ab[:, 1] >= -.05) & (ab.sum(1) <= 1.05); ab = ab[ok]
        if not len(ab): continue
        bb = np.stack([1 - ab.sum(1), ab[:, 0], ab[:, 1]], 1); Ps.append(bb @ C['pos'][f]); Ns.append(bb @ CN[f]); XY.append(g2_[ok])
    Ps, Ns, XY = np.concatenate(Ps), np.concatenate(Ns), np.concatenate(XY).astype(int); XY[:, 0] %= 512; XY[:, 1] = XY[:, 1].clip(0, 511)
    sl_, ao_ = bake(Ps, Ns / np.linalg.norm(Ns, axis=1, keepdims=True), part != SHORTS)
    fold[XY[:, 1], XY[:, 0], :2] = sl_; fold[XY[:, 1], XY[:, 0], 2] = ao_; got[XY[:, 1], XY[:, 0]] = True
    print('Falten', part, len(XY), 'Neigung', np.abs(sl_).mean().round(3), 'Verdeckung', ao_.mean().round(2))
from scipy.ndimage import distance_transform_edt, gaussian_filter
_, (iy, ix2) = distance_transform_edt(~got, return_indices=True); far_ = distance_transform_edt(~got) > 5; fold = fold[iy, ix2]; fold[far_] = [0, 0, 1]
s2 = np.stack([gaussian_filter(fold[..., i], 0.7) for i in range(3)], -1); s2[..., :2] = np.clip(s2[..., :2] * 2.4, -.85, .85)
nz_ = np.sqrt(np.clip(1 - (s2[..., :2] ** 2).sum(-1), .1, 1))
Image.fromarray(np.uint8(np.clip(np.stack([s2[..., 0] * .5 + .5, s2[..., 1] * .5 + .5, nz_ * .5 + .5], -1) * 255, 0, 255))).save(IMG + 'falten.webp', quality=88, method=6)
Image.fromarray(np.uint8(np.clip(s2[..., 2], .62, 1) * 255)).save(IMG + 'schatten.webp', quality=80, method=6)

# ----- Zuschauer: angezogene Menschen in vier Haltungen, je fein und mittel -----
FM = 'female-young'
fem = V + target(f'universal-{FM}-averagemuscle-averageweight') + target(f'caucasian-{FM}')
man = V + target('universal-male-young-averagemuscle-averageweight') + target('caucasian-male-young')
skinimg = np.asarray(Image.open(SK + 'young_lightskinned_male_diffuse.png').convert('L').resize((1024, 1024), Image.LANCZOS), float) / 255
def small(m, k):
    """kleiner rechnen, auch wenn offene Ränder im Weg sind"""
    for agg in (3, 6, 9):
        if len(m.faces) <= k * 1.15: break
        v, f = fast_simplification.simplify(m.vertices.astype('f4'), m.faces.astype('i4'), target_count=k, agg=agg); m = trimesh.Trimesh(v, f, process=True)
    g_ = 0.12
    while len(m.faces) > k * 1.3 and g_ < 1.2:   # Rest: Punkte im Würfelraster zusammenlegen
        _, inv = np.unique(np.floor(m.vertices / g_).astype(int), axis=0, return_inverse=True); inv = inv.ravel(); cnt = np.bincount(inv)
        nv = np.stack([np.bincount(inv, m.vertices[:, i]) / cnt for i in range(3)], 1); f = inv[m.faces]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
        m = trimesh.Trimesh(nv, f, process=False); m.update_faces(m.unique_faces()); g_ *= 1.25
    return m
def person(B_, suit, pose, hairlen, nfine):
    Jp = lambda n: B_[sk['joints'][n]].mean(0); hd_ = lambda b: Jp(sk['bones'][b]['head'])
    JB = np.array([(hd_('upperleg01.L') + hd_('upperleg01.R')) / 2 if m is None else hd_(m) for _, _, m in BONES])
    G = [R.identity() for _ in BONES]
    for s, sg in (('L', 1), ('R', -1)):
        a, f, h = ix('arm' + s), ix('fore' + s), ix('hand' + s); up, lo = [np.array(x, float) * [sg, 1, 1] for x in pose[:2]]
        if len(pose) > 2 and sg < 0: up, lo = [np.array(x, float) * [sg, 1, 1] for x in pose[2:]]
        G[a] = align(JB[f] - JB[a], up); G[f] = G[h] = align(JB[h] - JB[f], lo)
        if up[1] > 0: G[ix('clav' + s)] = R.from_rotvec([0, 0, sg * .3])
    PB = JB.copy()
    for i, (_, p_, _) in enumerate(BONES):
        if p_ is not None: PB[i] = PB[ix(p_)] + G[ix(p_)].apply(JB[i] - JB[ix(p_)])
    def bend(v, w): return sum(w[:, i:i + 1] * (G[i].apply(v - JB[i]) + PB[i]) for i in range(len(BONES)))
    low = B_[bi][:, 1].min(); sc_ = (1.75 if B_ is man else 1.66) / (B_[bi][:, 1].max() - low)
    parts = []
    # Kleidung
    z = np.load(suit + '.npz', allow_pickle=True); cv_, cf, cu = fit(suit + '.mhclo', B_), quads(z['fvert']), quads(z['fuvs'])
    ao = np.asarray(Image.open(suit + '_ao.png').convert('L').resize((1024, 1024)), float) / 255; nm_ = np.asarray(Image.open(suit + '_normal.png').convert('RGB').resize((1024, 1024)), float) / 127.5 - 1
    sh_ = np.ones(len(cv_)); uvv = np.zeros((len(cv_), 2)); uvv[cf.ravel()] = z['texco'][cu.ravel()]
    a8 = gaussian_filter(ao, 3); n8 = gaussian_filter(nm_[..., 1], 3); sh_ = tex(a8, uvv) * (1 + 0.5 * tex(n8, uvv))
    _, nb = cKDTree(B_[bi]).query(cv_, k=3); w = W[bi[nb]].mean(1)
    cm = trimesh.Trimesh(cv_, cf, process=False)
    hipY = JB[0][1]; which = np.zeros(len(cf), int)
    comps = trimesh.graph.connected_components(cm.face_adjacency, min_len=1)
    for comp in comps:
        f_ = cf[comp]; y_ = cv_[f_.ravel()][:, 1]; pt_ = 3 if y_.mean() < hipY - 0.2 else 0
        which[comp] = pt_
    for pt_ in (0, 3): parts.append((bend(cv_, w), cf[which == pt_], sh_, pt_))
    # Haut: Kopf, Hals, Unterarme, Füße
    y_ = B_[_bt].mean(1); keep = np.zeros(len(_bt), bool)
    keep |= y_[:, 1] > JB[ix('neck')][1] - 0.35
    keep |= np.abs(y_[:, 0]) > np.abs(JB[ix('foreL')][0]) - 0.9
    keep &= ~((y_[:, 1] < JB[ix('neck')][1] - 0.05) & (np.abs(y_[:, 0]) < 1.2))
    su_ = np.ones(len(V)); su_[_bt.ravel()] = tex(gaussian_filter(skinimg, 2), VT[_btu.ravel()]); su_ = su_ / np.median(su_[bi])
    bv = bend(B_, W); parts.append((bv, _bt[keep], su_, 1))
    parts.append((bv, _bt[y_[:, 1] < JB[ix('footL')][1] + 0.05], su_ * .4, 3))
    # Haar: Kopfhaut nach außen geschoben
    top_ = JB[ix('head')]; e_ = [0, top_[1] + .62, top_[2] - .15]
    front_ = y_[:, 2] > e_[2]; hs = np.where(front_, y_[:, 1] > top_[1] + .9 - (y_[:, 2] - top_[2] - .95) * .4, y_[:, 1] > (top_[1] + .15 if not hairlen else top_[1] - .35)) & (y_[:, 1] > top_[1] - .4) & (np.abs(y_[:, 0]) < 1.1)
    if hairlen: hs |= (y_[:, 1] > top_[1] - .2) & (y_[:, 2] < top_[2] + .35) & (np.abs(y_[:, 0]) < 1.1)
    vn = trimesh.Trimesh(B_, _bt, process=False).vertex_normals; vn = vn * [1, .6, 1]
    rnd_ = np.random.default_rng(3).random(len(V)) * .3 + .85
    parts.append((bend(B_ + vn * (.22 if hairlen else .13), W), _bt[hs], rnd_, 2))
    eyes = np.array(F['helper-l-eye'] + F['helper-r-eye']); ec = [B_[np.unique(F[f'helper-{s}-eye'])].mean(0) for s in 'lr']
    # Augen und Mund als dunkle Stellen: von weitem macht das den Blick aus
    out_ = []
    for goal in (nfine, 250):
        total = sum(len(f) for _, f, _, _ in parts); acc = dict(pos=[], nrm=[], part=[], shade=[], idx=[]); k0 = 0
        for v_, f_, s_, pt_ in parts:
            m = trimesh.Trimesh(v_, f_, process=False); m.remove_unreferenced_vertices(); src = cKDTree(v_[np.unique(f_)]); sv = s_[np.unique(f_)]
            want = int(goal * {0: .36, 1: .34, 2: .12, 3: .24}[pt_] / max(1, sum(1 for q in parts if q[3] == pt_ and len(q[1]) > 60)))
            if len(f_) <= 60 and goal != nfine: continue
            m = weld(m, 0.01); n_in = len(m.faces); m = small(m, max(want, 12)); print('   Teil', pt_, n_in, '->', len(m.faces), 'Ziel', want)
            if not len(m.faces): continue
            n_ = m.vertex_normals; acc['pos'].append(m.vertices); acc['nrm'].append(n_); acc['part'].append(np.full(len(m.vertices), pt_)); acc['shade'].append(sv[src.query(m.vertices)[1]]); acc['idx'].append(m.faces + k0); k0 += len(m.vertices)
        a_ = {k: np.concatenate(v) for k, v in acc.items()}
        p3 = (a_['pos'] - [0, low, 0]) * sc_ * [-1, 1, -1]; n3 = a_['nrm'] * [-1, 1, -1]
        out_.append(dict(n=len(p3), pos=b64(np.round(p3 * 10000), '<i2'), nrm=b64(np.round(n3 * 127), 'i1'), part=b64(a_['part'], 'u1'), shade=b64(np.clip(a_['shade'], 0, 1.5) * 160, 'u1'), idx=b64(a_['idx'], '<u2')))
        print('Zuschauer', len(p3), len(a_['idx']))
    return out_
W2 = LOOK + 'clothes/female_casualsuit01/female_casualsuit01'
fans = dict(
    klatscht=person(man, SUIT, ([.35, -.85, .4], [-.62, .35, .75]), 0, 760),
    jubelt=person(fem, W2, ([.62, .72, .2], [.12, 1, .12], [.75, .45, .3], [.1, 1, .25]), 1, 760),
    steht=person(fem, W2, ([.2, -1, .02], [.02, -1, .3]), 1, 760),
    schal=person(man, SUIT, ([.72, .55, .3], [.05, 1, .15]), 0, 760))
json.dump(fans, open(os.path.join(os.path.dirname(OUT), 'fans.json'), 'w'))
