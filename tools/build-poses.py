#!/usr/bin/env python3
"""Builds public/images/fight-poses.bin: the particle poses of the boxing game (src/game.js).

    /usr/bin/python3 tools/build-poses.py [preview.png]

Needs numpy, scipy, pillow, onnxruntime and the u2net model at ~/.u2net/u2net.onnx.
Pose 0 is the cut-out photo (tools/me-cutout.png). The rest are cells of two 3x3 grids of video frames:
tools/poses-grid.png (P: guard and punches) and tools/hits-grid.png (H: getting hit). Each cell is cut out with u2net
and scaled into the 400x500 game box standing on its bottom edge. Every pose is sampled into N particles, and
particle i of every pose is matched to particle i of the guard (optimal assignment), so the game can morph any pose
into any other. The game mirrors poses itself (for punches and hits from the other side) using MIRROR, which pairs
every particle of the guard with the one on its mirror spot.
Output: uint16 N, uint16 P, then P*N little-endian uint24 = x | y << 10 | band << 20 (x, y in half pixels;
band 0..3 = dark..bright), then MIRROR as N uint16."""
import sys, numpy as np, onnxruntime as ort
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, binary_erosion
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist

ROOT = Path(__file__).resolve().parent.parent
GRIDS = {'P': ROOT / 'tools/poses-grid.png', 'H': ROOT / 'tools/hits-grid.png'}
PHOTO, OUT, MODEL = ROOT / 'tools/me-cutout.png', ROOT / 'public/images/fight-poses.bin', Path.home() / '.u2net/u2net.onnx'
VW, VH, N, SCALE = 400, 500, 5000, 1.1
# grid cells (row by row, 0-8), in the order game.js expects; pose 0 = the photo. Unused: P0 (no gloves), H0 H1 H8 (guards).
POSES = ['P1', 'P2', 'P8',                    # 1-3 guard
         'P3', 'P4', 'P5', 'P6', 'P7',        # 4 jab, 5 straight (both to your right), 6 hook (to your left), 7 duck, 8 overhand
         'H3', 'H4', 'H2', 'H5', 'H6', 'H7']  # 9 hit in the face (glove from your right), 10 head snaps back, 11 glancing hit, 12 cover up, 13 hunched over, 14 recover
REF = 1                                       # every pose is matched to the guard
FIT = {'H2': '', 'H4': 'l'}   # edges kept inside the box (default 'lr'): H2's glove comes in from off-frame, H4 keeps his head in
ERASE = {'H3': [(208, 92), (300, 92), (300, 146), (236, 148), (214, 143), (207, 125)]}   # stray bits of the other boxer's glove
GLOVES = {   # cell: glove ellipses (cx, cy, rx, ry) in cell pixels; gloves glow brighter so they read on the black hoodie
    'P1': [(185, 212, 38, 46), (261, 212, 39, 46)], 'P2': [(180, 242, 47, 58), (275, 242, 47, 58)],
    'P3': [(140, 235, 30, 47), (380, 142, 56, 43)], 'P4': [(139, 222, 31, 48), (309, 207, 69, 62)],
    'P5': [(300, 290, 50, 45), (255, 222, 35, 30)], 'P6': [(160, 305, 50, 50), (258, 300, 50, 48)],
    'P7': [(300, 42, 40, 34), (177, 235, 38, 45)], 'P8': [(211, 241, 43, 49), (294, 257, 40, 43)],
    'H2': [(205, 265, 48, 50), (300, 188, 50, 40)], 'H3': [(212, 312, 42, 44), (362, 345, 30, 30)],
    'H4': [(213, 263, 50, 50), (403, 313, 40, 40)], 'H5': [(177, 258, 42, 46), (260, 263, 43, 42)],
    'H6': [(187, 321, 38, 40), (260, 296, 40, 45)], 'H7': [(172, 300, 40, 42), (262, 266, 50, 46)]}
SHARE = [50, 78, 93]   # % of each pose's particles below band 1, 2, 3 (dark .. bright)
rng = np.random.default_rng(7)
sess = ort.InferenceSession(str(MODEL), providers=['CPUExecutionProvider'])


def grid_cells(path):   # 3x3 grid -> 9 cell images, split on the black lines nearest each third
    im = Image.open(path).convert('RGB'); dark = np.asarray(im.convert('L')) < 40

    def bounds(frac, n):
        cuts = []
        for t in (n / 3, 2 * n / 3):
            lo = int(t) - 40; i = j = lo + int(np.argmax(frac[lo:lo + 80]))
            while i > 0 and frac[i - 1] > .3: i -= 1
            while j < n - 1 and frac[j + 1] > .3: j += 1
            cuts.append((i, j))
        return [(0, cuts[0][0]), (cuts[0][1] + 1, cuts[1][0]), (cuts[1][1] + 1, n)]
    xs, ys = bounds(dark.mean(0), im.width), bounds(dark.mean(1), im.height)
    return [im.crop((x0 + 2, y0 + 2, x1 - 2, y1 - 2)) for y0, y1 in ys for x0, x1 in xs]


def cutout(img):   # u2net background removal -> RGBA
    W, H = img.size
    x = np.asarray(img.resize((320, 320), Image.LANCZOS), dtype=np.float32) / 255.0
    x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).transpose(2, 0, 1)[None].astype(np.float32)
    out = sess.run(None, {sess.get_inputs()[0].name: x})[0][0, 0]
    m = (out - out.min()) / (out.max() - out.min() + 1e-8)
    mask = Image.fromarray((m * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)
    mask = mask.point(lambda v: 0 if v < 60 else (255 if v > 190 else int((v - 60) * 255 / 130))).filter(ImageFilter.GaussianBlur(1))
    rgba = img.convert('RGBA'); rgba.putalpha(mask); return rgba


def ground(cut, erase):   # remove stray bits, then fill each column down to the frame bottom (u2net drops the white jacket)
    if erase:
        m = cut.getchannel('A'); ImageDraw.Draw(m).polygon(erase, fill=0); cut.putalpha(m)
    a = np.asarray(cut).copy(); m = a[:, :, 3] > 110; h = m.shape[0]
    for x in range(m.shape[1]):
        ys = np.nonzero(m[h - 70:, x])[0]
        if len(ys): a[h - 70 + ys.max():, x, 3] = 255
    return Image.fromarray(a)


def place_cell(cut, glove, fit):   # scale into the box: hips centred (kept inside the box), bottom edge just below the box
    w, h = cut.size; a = np.asarray(cut)[:, :, 3] > 110
    hip = np.nonzero(a[-25:].any(0))[0].mean(); xs = np.nonzero(a.any(0))[0]
    dx = VW / 2 - hip * SCALE
    lo, hi = 6 - xs.min() * SCALE, VW - 6 - xs.max() * SCALE   # allowed dx range to keep the whole pose visible
    if fit == 'lr': dx = (lo + hi) / 2 if lo > hi else min(max(dx, lo), hi)
    elif fit == 'l': dx = max(dx, lo)
    dy = VH + 4 - h * SCALE
    out = []
    for im in (cut, glove):
        box = Image.new(im.mode, (VW, VH)); box.paste(im.resize((round(w * SCALE), round(h * SCALE)), Image.LANCZOS), (round(dx), round(dy)))
        out.append(box)
    return out


def place_photo(img):   # cover-fit, like the photo always was
    s = max(VW / img.width, VH / img.height); sc = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    box = Image.new('RGBA', (VW, VH)); box.paste(sc, ((VW - sc.width) // 2, (VH - sc.height) // 2)); return box, None


def shade(d, mask):   # 0..1 brightness: local contrast (black gloves on a black hoodie still read) + a bright rim
    M = mask.astype(np.float32); L = (d[:, :, :3] @ [.299, .587, .114]) / 255
    w = gaussian_filter(M, 10) + 1e-4; mu = gaussian_filter(L * M, 10) / w
    sd = np.sqrt(gaussian_filter((L - mu) ** 2 * M, 10) / w) + .04
    v = .45 * np.clip(L / np.percentile(L[mask], 97), 0, 1) + .55 / (1 + np.exp(-(L - mu) / sd * 1.3))
    return np.maximum(v, (mask & ~binary_erosion(mask, iterations=3)) * .8)


def sample(box, glove):   # exactly N points on a lattice sized to the pose's area, + brightness band per point
    d = np.asarray(box).astype(np.float32); mask = d[:, :, 3] > 110
    sp = np.sqrt(mask.sum() / N)
    gx, gy = np.meshgrid(np.arange(sp / 2, VW, sp), np.arange(sp / 2, VH, sp))
    gx, gy = gx.ravel(), gy.ravel(); keep = mask[gy.astype(int), gx.astype(int)]
    pts = np.stack([gx[keep], gy[keep]], 1)
    if len(pts) > N: pts = pts[rng.choice(len(pts), N, replace=False)]
    elif len(pts) < N:   # top up with random spots inside the pose
        my, mx = np.nonzero(mask); i = rng.choice(len(mx), N - len(pts), replace=False)
        pts = np.concatenate([pts, np.stack([mx[i] + rng.random(len(i)), my[i] + rng.random(len(i))], 1)])
    v = shade(d, mask)
    if glove is not None:   # gloves: lit interior + bright outline
        g = (np.asarray(glove) > 127) & mask
        v = np.where(g, .55 + .45 * v, v); v[g & ~binary_erosion(g, iterations=3)] = 1
    v = v[pts[:, 1].astype(int), pts[:, 0].astype(int)]
    return pts, np.searchsorted(np.percentile(v, SHARE), v)


cells = {k: grid_cells(p) for k, p in GRIDS.items() if p.exists()}
if 'H' not in cells: print('tools/hits-grid.png missing: building without the hit reactions')
boxes = [place_photo(Image.open(PHOTO).convert('RGBA'))]
for key in POSES:
    if key[0] not in cells: continue
    cell = cells[key[0]][int(key[1])]
    glove = Image.new('L', cell.size); d = ImageDraw.Draw(glove)
    for cx, cy, rx, ry in GLOVES.get(key, []): d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
    boxes.append(place_cell(ground(cutout(cell), ERASE.get(key)), glove, FIT.get(key, 'lr')))
poses = [sample(*b) for b in boxes]
ref = poses[REF][0]
for p, (pts, band) in enumerate(poses):   # reorder so particle i lands on the nearest-in-total spot of every pose
    if p == REF: continue
    _, col = linear_sum_assignment(cdist(ref, pts, 'sqeuclidean'))
    poses[p] = (pts[col], band[col])
mirrored = ref * [-1, 1] + [VW, 0]
_, MIRROR = linear_sum_assignment(cdist(ref, mirrored, 'sqeuclidean'))   # mirror of particle MIRROR[i] sits on particle i

P = len(poses); buf = bytearray(np.array([N, P], '<u2').tobytes())
for pts, band in poses:
    x = np.clip(np.round(pts[:, 0] * 2), 0, 2 * VW - 1).astype(np.uint32)
    y = np.clip(np.round(pts[:, 1] * 2), 0, 2 * VH - 1).astype(np.uint32)
    v = x | y << 10 | band.astype(np.uint32) << 20
    buf += np.stack([v & 255, v >> 8 & 255, v >> 16], 1).astype(np.uint8).tobytes()
buf += MIRROR.astype('<u2').tobytes()
OUT.write_bytes(buf); print(f'{OUT.relative_to(ROOT)}: {P} poses x {N} particles, {len(buf) // 1024} KB')

if len(sys.argv) > 1:   # preview sheet of the particle poses
    cols = ['#4f7a16', '#86c21c', '#c8ff3a', '#f2ffd8']
    rows = -(-P // 5); sheet = Image.new('RGB', (VW * 5, VH * rows), 'black'); px = sheet.load()
    for p, (pts, band) in enumerate(poses):
        ox, oy = (p % 5) * VW, (p // 5) * VH
        for (x, y), b in zip(pts, band):
            c = tuple(int(cols[b][i:i + 2], 16) for i in (1, 3, 5))
            for ddx in (0, 1):
                for ddy in (0, 1): px[min(ox + int(x) + ddx, VW * 5 - 1), min(oy + int(y) + ddy, VH * rows - 1)] = c
    sheet.save(sys.argv[1]); print('preview', sys.argv[1])
