#!/usr/bin/env python3
"""MoneyCheck Dongle (머니체크 동글) — 귀여운 숫자 글꼴 생성기.

원본 디자인. 다른 글꼴의 윤곽선을 쓰지 않고, 아래에 적은 '뼈대(stroke skeleton)'에
둥근 펜을 굴려서 윤곽을 만든다.

만드는 방법
1. 글자마다 뼈대 획(점 목록, 점마다 펜 반지름 배율)을 정의한다.
2. 각 획의 부호 있는 거리장(SDF)을 격자 위에서 계산한다(둥근 끝·둥근 꺾임이 저절로 생김).
3. 획끼리는 smooth-min으로 합쳐서 만나는 곳에 말랑한 살(fillet)을 붙인다.
4. marching squares로 0 등고선을 따서 겹침 없는 윤곽 하나로 만든다(removeOverlaps 불필요).
5. 윤곽을 단순화한 뒤 TrueType 2차 곡선(모든 점 off-curve, B-spline)으로 저장한다.

필요한 것: fontTools 하나. 실행: python build_font.py [출력 폴더]
라이선스: SIL Open Font License 1.1, Copyright 2026 MoneyCheck.
"""
import math
import os
import sys

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

FAMILY = "MoneyCheck Dongle"
FAMILY_KO = "머니체크 동글"
VERSION = "1.000"
UPM = 1000
STEP = 4          # 거리장 격자 간격(단위)
SAMPLE = 9        # 뼈대 곡선 샘플 간격(단위)
BIG = 1e9

# 숫자 높이와 한글 상자 (Apple SD Gothic Neo 옆에 놓였을 때 중심이 비슷하도록)
FIG_TOP = 710
HAN_BOTTOM, HAN_TOP = -60, 812

WEIGHTS = {
    # R: 숫자 펜 반지름, RH: 한글 펜 반지름, ADV: 숫자 고정폭, SB: 숫자 옆 여백
    "Regular": dict(R=58, RH=44, ADV=640, SB=46, HADV=900, HSB=40, wclass=400, BALL=0.2),
    "Bold": dict(R=82, RH=49, ADV=670, SB=38, HADV=900, HSB=36, wclass=700, BALL=0.1),
}


# ---------------------------------------------------------------- 뼈대 도구
def _dist(a, b):
    return math.hypot(b[0] - a[0], b[1] - a[1])


def resample(pts):
    """점 목록(x, y, s)을 SAMPLE 간격으로 촘촘하게 만든다."""
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.ceil(_dist(a, b) / SAMPLE)))
        for i in range(1, n + 1):
            t = i / n
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t))
    return out


class Frame:
    """정규화 좌표(u, v: 0~1)를 글자 뼈대 상자로 옮긴다."""

    def __init__(self, x0, y0, x1, y1, r):
        self.x0, self.y0, self.x1, self.y1, self.r = x0, y0, x1, y1, r
        self.w, self.h = x1 - x0, y1 - y0

    def p(self, u, v):
        return (self.x0 + u * self.w, self.y0 + v * self.h)

    # --- 조각들: 모두 [(x, y, s)] 목록을 돌려준다
    def line(self, *uv, s=1.0):
        return [(*self.p(u, v), s) for u, v in uv]

    def bez(self, a, b, c, d, s0=1.0, s1=None, n=None):
        s1 = s0 if s1 is None else s1
        P = [self.p(*q) for q in (a, b, c, d)]
        approx = _dist(P[0], P[1]) + _dist(P[1], P[2]) + _dist(P[2], P[3])
        n = n or max(4, int(approx / 6))
        out = []
        for i in range(n + 1):
            t = i / n
            mt = 1 - t
            x = mt ** 3 * P[0][0] + 3 * mt * mt * t * P[1][0] + 3 * mt * t * t * P[2][0] + t ** 3 * P[3][0]
            y = mt ** 3 * P[0][1] + 3 * mt * mt * t * P[1][1] + 3 * mt * t * t * P[2][1] + t ** 3 * P[3][1]
            out.append((x, y, s0 + (s1 - s0) * t))
        return out

    def ell(self, cu, cv, ru, rv, a0=0, a1=360, n=2.0, s=1.0):
        """타원(또는 초타원, n>2면 더 네모나게) 호. 각도는 도, 반시계."""
        steps = max(24, int(abs(a1 - a0) / 3))
        out = []
        for i in range(steps + 1):
            a = math.radians(a0 + (a1 - a0) * i / steps)
            c, sn = math.cos(a), math.sin(a)
            cx = math.copysign(abs(c) ** (2 / n), c)
            sy = math.copysign(abs(sn) ** (2 / n), sn)
            out.append((*self.p(cu + ru * cx, cv + rv * sy), s))
        return out

    def rpoly(self, *uv, rad=0.08, s=1.0):
        """꺾인 선의 모서리를 둥글게(반지름 rad는 짧은 변 대비 비율 아님, 단위=u 기준 폭)."""
        P = [self.p(u, v) for u, v in uv]
        radu = rad * self.w
        out = [(*P[0], s)]
        for i in range(1, len(P) - 1):
            a, b, c = P[i - 1], P[i], P[i + 1]
            la, lc = _dist(a, b), _dist(b, c)
            r = min(radu, la * 0.45, lc * 0.45)
            pa = (b[0] + (a[0] - b[0]) * r / la, b[1] + (a[1] - b[1]) * r / la)
            pc = (b[0] + (c[0] - b[0]) * r / lc, b[1] + (c[1] - b[1]) * r / lc)
            for k in range(9):
                t = k / 8
                mt = 1 - t
                out.append((mt * mt * pa[0] + 2 * mt * t * b[0] + t * t * pc[0],
                            mt * mt * pa[1] + 2 * mt * t * b[1] + t * t * pc[1], s))
        out.append((*P[-1], s))
        return out

    def dot(self, u, v, s=1.0):
        return [(*self.p(u, v), s)]


def join(*parts):
    out = []
    for part in parts:
        if out and _dist(out[-1], part[0]) < 1e-6:
            part = part[1:]
        out.extend(part)
    return out


# ---------------------------------------------------------------- 윤곽 만들기
def outline_from_strokes(strokes, R, k):
    """획 목록 → 겹침 없는 윤곽(닫힌 다각형 목록)."""
    strokes = [resample(s) if len(s) > 1 else s for s in strokes]
    pad = R * 2.2 + k + 3 * STEP
    xs = [p[0] for s in strokes for p in s]
    ys = [p[1] for s in strokes for p in s]
    gx0 = math.floor((min(xs) - pad) / STEP) * STEP
    gy0 = math.floor((min(ys) - pad) / STEP) * STEP
    nx = int((max(xs) + pad - gx0) / STEP) + 2
    ny = int((max(ys) + pad - gy0) / STEP) + 2
    G = [BIG] * (nx * ny)
    band = k + 2 * STEP

    for s in strokes:
        F = [BIG] * (nx * ny)
        segs = list(zip(s, s[1:])) if len(s) > 1 else [(s[0], s[0])]
        for a, b in segs:
            ra, rb = a[2] * R, b[2] * R
            m = max(ra, rb) + band
            i0 = max(0, int((min(a[0], b[0]) - m - gx0) / STEP))
            i1 = min(nx - 1, int((max(a[0], b[0]) + m - gx0) / STEP) + 1)
            j0 = max(0, int((min(a[1], b[1]) - m - gy0) / STEP))
            j1 = min(ny - 1, int((max(a[1], b[1]) + m - gy0) / STEP) + 1)
            dx, dy = b[0] - a[0], b[1] - a[1]
            L2 = dx * dx + dy * dy
            for j in range(j0, j1 + 1):
                y = gy0 + j * STEP
                row = j * nx
                for i in range(i0, i1 + 1):
                    x = gx0 + i * STEP
                    if L2 > 0:
                        t = ((x - a[0]) * dx + (y - a[1]) * dy) / L2
                        t = 0.0 if t < 0 else (1.0 if t > 1 else t)
                    else:
                        t = 0.0
                    px, py = a[0] + dx * t - x, a[1] + dy * t - y
                    d = math.sqrt(px * px + py * py) - (ra + (rb - ra) * t)
                    if d < F[row + i]:
                        F[row + i] = d
        # smooth union
        for idx in range(nx * ny):
            b = F[idx]
            if b >= BIG:
                continue
            a = G[idx]
            if a >= BIG:
                G[idx] = b
                continue
            h = k - abs(a - b)
            if h > 0:
                h /= k
                G[idx] = min(a, b) - h * h * k * 0.25
            elif b < a:
                G[idx] = b
    return marching(G, nx, ny, gx0, gy0)


def marching(G, nx, ny, gx0, gy0):
    def val(i, j):
        v = G[j * nx + i]
        return v if v < BIG else 1e4

    def pt(eid):
        kind, i, j = eid
        if kind == 0:   # 가로 변 (i,j)-(i+1,j)
            a, b = val(i, j), val(i + 1, j)
            t = a / (a - b)
            return (gx0 + (i + t) * STEP, gy0 + j * STEP)
        a, b = val(i, j), val(i, j + 1)
        t = a / (a - b)
        return (gx0 + i * STEP, gy0 + (j + t) * STEP)

    adj = {}

    def link(e1, e2):
        adj.setdefault(e1, []).append(e2)
        adj.setdefault(e2, []).append(e1)

    for j in range(ny - 1):
        for i in range(nx - 1):
            v0, v1, v2, v3 = val(i, j), val(i + 1, j), val(i + 1, j + 1), val(i, j + 1)
            c = (v0 < 0) | ((v1 < 0) << 1) | ((v2 < 0) << 2) | ((v3 < 0) << 3)
            if c == 0 or c == 15:
                continue
            B, Rr, T, L = (0, i, j), (1, i + 1, j), (0, i, j + 1), (1, i, j)
            if c in (5, 10):
                centre_in = (v0 + v1 + v2 + v3) / 4 < 0
                if (c == 5) == centre_in:
                    link(B, Rr); link(L, T)     # 1·3 모서리 잘라냄
                else:
                    link(L, B); link(Rr, T)     # 0·2 모서리 잘라냄
                continue
            edges = []
            if (v0 < 0) != (v1 < 0): edges.append(B)
            if (v1 < 0) != (v2 < 0): edges.append(Rr)
            if (v3 < 0) != (v2 < 0): edges.append(T)
            if (v0 < 0) != (v3 < 0): edges.append(L)
            link(edges[0], edges[1])

    loops, seen = [], set()
    for start in adj:
        if start in seen:
            continue
        loop, prev, cur = [], None, start
        while True:
            seen.add(cur)
            loop.append(pt(cur))
            nb = adj[cur]
            nxt = nb[0] if nb[0] != prev else nb[1]
            if len(nb) > 1 and nb[0] == nb[1]:
                nxt = nb[0]
            prev, cur = cur, nxt
            if cur == start:
                break
        if len(loop) >= 8:
            loops.append(loop)
    return loops


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy) or 1e-9
    imax, dmax = 0, -1
    for i in range(1, len(pts) - 1):
        d = abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / L
        if d > dmax:
            imax, dmax = i, d
    if dmax > eps:
        return rdp(pts[: imax + 1], eps)[:-1] + rdp(pts[imax:], eps)
    return [a, b]


def simplify_closed(loop, eps=0.45, maxlen=18):
    far = max(range(len(loop)), key=lambda i: _dist(loop[0], loop[i]))
    a = rdp(loop[: far + 1], eps)
    b = rdp(loop[far:] + [loop[0]], eps)
    pts = a[:-1] + b[:-1]
    out = []
    for p, q in zip(pts, pts[1:] + pts[:1]):
        n = max(1, int(math.ceil(_dist(p, q) / maxlen)))
        for i in range(n):
            out.append((p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n))
    return out


def area(poly):
    return 0.5 * sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(poly, poly[1:] + poly[:1]))


def inside(pt, poly):
    x, y = pt
    c = False
    for p, q in zip(poly, poly[1:] + poly[:1]):
        if (p[1] > y) != (q[1] > y):
            if x < p[0] + (y - p[1]) * (q[0] - p[0]) / (q[1] - p[1]):
                c = not c
    return c


def contours_from_loops(loops):
    """윤곽 다각형 → 정수 좌표 B-spline 점 목록(방향 정리 끝난 것)."""
    polys = [simplify_closed(l) for l in loops]
    out = []
    for n, poly in enumerate(polys):
        depth = sum(1 for m, other in enumerate(polys) if m != n and inside(poly[0], other))
        want_cw = depth % 2 == 0          # TrueType: 바깥 윤곽은 시계 방향
        if (area(poly) < 0) != want_cw:
            poly = poly[::-1]
        ipts = [(round(x), round(y)) for x, y in poly]
        dedup = [p for i, p in enumerate(ipts) if p != ipts[i - 1]]
        out.append(dedup)
    return out


def glyph_from_contours(contours):
    pen = TTGlyphPen(None)
    for dedup in contours:
        pen.qCurveTo(*[tuple(p) for p in dedup], None)
        pen.closePath()
    return pen.glyph()


def to_glyph(loops):
    return glyph_from_contours(contours_from_loops(loops))


# ---------------------------------------------------------------- 병렬 + 디스크 캐시
# 같은 (뼈대, 펜 반지름, 살 k, 엔진 설정)이면 같은 윤곽이 나오므로 결과를 파일로 저장해 둔다.
ENGINE_TAG = "sdf-v1"
CACHE_DIR = os.environ.get("MC_FONT_CACHE") or os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "out", "cache")
STATS = {"jobs": 0, "hits": 0, "computed": 0, "compute_s": 0.0}


def _job_key(strokes, R, k):
    import hashlib
    import json
    blob = json.dumps([ENGINE_TAG, STEP, SAMPLE, BIG, R, k, strokes], separators=(",", ":"))
    return hashlib.sha256(blob.encode()).hexdigest()


def _render_job(job):
    import time
    strokes, R, k = job
    t0 = time.perf_counter()
    contours = contours_from_loops(outline_from_strokes(strokes, R, k))
    return contours, time.perf_counter() - t0


def render_many(jobs, workers=None, cache=True):
    """[(획 목록, R, k)] → [윤곽 점 목록]. 캐시에 없는 것만 여러 프로세스로 계산한다."""
    import json
    jobs = [([[tuple(p) for p in s] for s in strokes], R, k) for strokes, R, k in jobs]
    keys = [_job_key(*j) for j in jobs]
    results = [None] * len(jobs)
    todo = {}
    for i, key in enumerate(keys):
        path = os.path.join(CACHE_DIR, key[:2], key + ".json")
        if cache and os.path.exists(path):
            with open(path) as f:
                results[i] = json.load(f)
            STATS["hits"] += 1
        else:
            todo.setdefault(key, []).append(i)
    STATS["jobs"] += len(jobs)
    if todo:
        order = list(todo)
        work = [jobs[todo[key][0]] for key in order]
        n = workers if workers is not None else min(len(work), os.cpu_count() or 1)
        if n > 1 and len(work) > 1:
            import multiprocessing as mp
            with mp.get_context("spawn").Pool(n) as pool:
                done = pool.map(_render_job, work, chunksize=1)
        else:
            done = [_render_job(w) for w in work]
        for key, (contours, secs) in zip(order, done):
            STATS["computed"] += 1
            STATS["compute_s"] += secs
            for i in todo[key]:
                results[i] = contours
            if cache:
                d = os.path.join(CACHE_DIR, key[:2])
                os.makedirs(d, exist_ok=True)
                tmp = os.path.join(d, key + ".tmp%d" % os.getpid())
                with open(tmp, "w") as f:
                    json.dump(contours, f, separators=(",", ":"))
                os.replace(tmp, os.path.join(d, key + ".json"))
    return [[[tuple(p) for p in c] for c in r] for r in results]


# ---------------------------------------------------------------- 글자 뼈대
def digit_frame(W):
    R = W["R"]
    return Frame(W["SB"] + R, R, W["ADV"] - W["SB"] - R, FIG_TOP - R, R)


def han_frame(W):
    R = W["RH"]
    return Frame(W["HSB"] + R, HAN_BOTTOM + R, W["HADV"] - W["HSB"] - R, HAN_TOP - R, R)


def overshoot(F, units=10):
    return units / F.h


BALL = 0.2       # 끝이 동글게 부푸는 정도(볼 터미널)
MOCHI = 2.6      # 원형 획의 네모짐(2=타원, 클수록 찹쌀떡)


def swell(pts, head=0.0, tail=0.0, length=None, r=60):
    """획 끝을 동그랗게 부풀린다(머니체크 동글의 '볼 터미널')."""
    L = length or r * 2.6
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + _dist(a, b))
    total = acc[-1]
    out = []
    for p, d in zip(pts, acc):
        s = p[2]
        if head and d < L:
            t = 1 - d / L
            s *= 1 + head * t * t * (3 - 2 * t)
        if tail and total - d < L:
            t = 1 - (total - d) / L
            s *= 1 + tail * t * t * (3 - 2 * t)
        out.append((p[0], p[1], s))
    return out


def g_zero(F):
    o = overshoot(F)
    return [F.ell(0.5, 0.5, 0.5, 0.5 + o, 90, 450, n=MOCHI)]


def g_one(F):
    flag = join(F.bez((0.08, 0.69), (0.28, 0.73), (0.48, 0.86), (0.6, 1.0)),
                F.line((0.6, 1.0), (0.6, 0.0)))
    return [swell(flag, head=BALL, r=F.r)]


def g_two(F):
    o = overshoot(F)
    s = join(F.bez((0.03, 0.72), (0.06, 1.0 + o), (0.95, 1.03 + o), (0.95, 0.7)),
             F.bez((0.95, 0.7), (0.95, 0.42), (0.45, 0.28), (0.08, 0.05)),
             F.bez((0.08, 0.05), (0.03, 0.02), (0.04, 0.0), (0.14, 0.0)),
             F.bez((0.14, 0.0), (0.45, 0.0), (0.78, -0.02), (1.0, 0.1)))
    return [swell(s, head=BALL, tail=BALL * 0.6, r=F.r)]


def g_three(F):
    o = overshoot(F)
    s = join(F.bez((0.05, 0.84), (0.18, 1.03 + o), (0.86, 1.05 + o), (0.86, 0.79)),
             F.bez((0.86, 0.79), (0.86, 0.61), (0.66, 0.55), (0.4, 0.55)),
             F.bez((0.4, 0.55), (0.78, 0.55), (1.0, 0.47), (1.0, 0.27)),
             F.bez((1.0, 0.27), (1.0, 0.02), (0.72, -o), (0.48, -o)),
             F.bez((0.48, -o), (0.28, -o), (0.08, 0.04), (0.02, 0.16)))
    return [swell(s, head=BALL, tail=BALL, r=F.r)]


def g_four(F):
    diag = join(F.bez((0.66, 1.0), (0.5, 0.82), (0.2, 0.52), (0.04, 0.32)),
                F.bez((0.04, 0.32), (0.0, 0.27), (0.02, 0.26), (0.1, 0.26)),
                F.line((0.1, 0.26), (1.0, 0.26)))
    return [swell(diag, head=BALL * 0.7, r=F.r),
            F.line((0.74, 0.62 - (F.r - 58) * 0.005), (0.74, 0.0))]


def g_five(F):
    o = overshoot(F)
    s = join(F.rpoly((0.96, 1.03), (0.2, 1.0), (0.14, 0.56), rad=0.06),
             F.bez((0.14, 0.56), (0.3, 0.66), (1.0, 0.72), (1.0, 0.31)),
             F.bez((1.0, 0.31), (1.0, -0.02 - o), (0.4, -0.05 - o), (0.02, 0.15)))
    return [swell(s, tail=BALL, r=F.r)]


def g_six(F):
    o = overshoot(F)
    tail = F.bez((0.92, 0.98), (0.5, 1.14 + o), (0.02, 0.92), (0.02, 0.3))
    return [swell(tail, head=BALL, r=F.r),
            F.ell(0.5, 0.3, 0.48, 0.3 + o, 90, 450, n=MOCHI)]


def g_seven(F):
    s = join(F.bez((0.0, 0.99), (0.3, 1.02), (0.7, 1.0), (0.98, 1.0)),
             F.bez((0.98, 1.0), (1.02, 1.0), (1.0, 0.94), (0.92, 0.84)),
             F.bez((0.92, 0.84), (0.68, 0.56), (0.48, 0.3), (0.44, 0.0)))
    return [s]


def g_eight(F):
    o = overshoot(F)
    return [F.ell(0.5, 0.77, 0.39, 0.23 + o, 90, 450, n=MOCHI),
            F.ell(0.5, 0.28, 0.5, 0.28 + o, 90, 450, n=MOCHI)]


def g_nine(F):
    o = overshoot(F)
    tail = F.bez((0.98, 0.7), (0.98, 0.08), (0.5, -0.14 - o), (0.08, 0.02))
    return [F.ell(0.5, 0.7, 0.48, 0.3 + o, 90, 450, n=MOCHI),
            swell(tail, tail=BALL, r=F.r)]


def dot_size(W):
    return 1.22


def g_period(W):
    R = W["R"]
    s = dot_size(W)
    rr = R * s
    adv = int(2 * rr + 2 * 34)
    F = Frame(0, 0, adv, 1, R)  # 절대 좌표로 쓰려고 높이 1
    return adv, [[(adv / 2, rr, s)]]


def g_comma(W):
    R = W["R"]
    s = dot_size(W)
    rr = R * s
    adv = int(2 * rr + 2 * 34)
    cx = adv / 2
    tail = []
    for i in range(13):
        t = i / 12
        # 아래로 휘어지는 꼬리, 끝으로 갈수록 가늘게
        x = cx + rr * 0.15 - (rr * 0.95) * t * t
        y = rr - (rr * 2.55) * t
        tail.append((x, y, s * (1 - 0.5 * t)))
    return adv, [tail]


def g_colon(W):
    R = W["R"]
    s = dot_size(W)
    rr = R * s
    adv = int(2 * rr + 2 * 46)
    return adv, [[(adv / 2, rr, s)], [(adv / 2, FIG_TOP * 0.62, s)]]


MATH_Y = 0.48   # 더하기/빼기 높이 (숫자 뼈대 기준)


def g_minus(F):
    return [F.line((0.12, MATH_Y), (0.88, MATH_Y))]


def g_plus(F):
    hw = 0.38
    vh = hw * F.w / F.h
    return [F.line((0.5 - hw, MATH_Y), (0.5 + hw, MATH_Y)),
            F.line((0.5, MATH_Y - vh), (0.5, MATH_Y + vh))]


def g_K(F):
    return [F.line((0.06, 0.0), (0.06, 1.0)),
            F.line((0.94, 1.0), (0.1, 0.38)),
            F.bez((0.36, 0.58), (0.6, 0.38), (0.86, 0.14), (0.98, 0.0))]


def g_M(F):
    return [F.rpoly((0.0, 0.0), (0.04, 1.0), (0.5, 0.34), (0.96, 1.0), (1.0, 0.0), rad=0.06)]


def g_slash(F):
    return [F.line((0.08, -0.06), (0.92, 1.06))]


def g_percent(F):
    return [F.ell(0.17, 0.78, 0.17, 0.22, 90, 450, n=2.2),
            F.ell(0.83, 0.22, 0.17, 0.22, 90, 450, n=2.2),
            F.line((0.24, -0.02), (0.76, 1.02))]


# --- 한글: 정규화 좌표 (u 0~1 가로, v 0~1 세로)
def h_won(F):   # 원
    return [F.ell(0.3, 0.87, 0.22, 0.13, 90, 450, n=2.1),
            F.line((0.02, 0.585), (0.58, 0.585)),
            F.line((0.3, 0.585), (0.3, 0.455)),
            F.line((0.72, 0.465), (0.95, 0.465)),
            F.line((0.95, 1.0), (0.95, 0.34)),
            F.rpoly((0.13, 0.24), (0.13, 0.0), (0.97, 0.0), rad=0.07)]


def h_nyeon(F):  # 년
    return [F.rpoly((0.06, 0.98), (0.06, 0.56), (0.48, 0.56), rad=0.07),
            F.line((0.68, 0.85), (0.93, 0.85)),
            F.line((0.68, 0.63), (0.93, 0.63)),
            F.line((0.93, 1.0), (0.93, 0.36)),
            F.rpoly((0.13, 0.24), (0.13, 0.0), (0.97, 0.0), rad=0.07)]


def h_wol(F):    # 월
    return [F.ell(0.3, 0.89, 0.22, 0.11, 90, 450, n=2.1),
            F.line((0.02, 0.625), (0.58, 0.625)),
            F.line((0.3, 0.625), (0.3, 0.525)),
            F.line((0.72, 0.56), (0.95, 0.56)),
            F.line((0.95, 1.0), (0.95, 0.5)),
            F.rpoly((0.12, 0.36), (0.84, 0.36), (0.84, 0.18), (0.13, 0.18), (0.13, 0.0), (0.9, 0.0),
                    rad=0.05, s=0.9)]


def h_il(F):     # 일
    return [F.ell(0.35, 0.77, 0.3, 0.23, 90, 450, n=2.1),
            F.line((0.92, 1.0), (0.92, 0.52)),
            F.rpoly((0.12, 0.36), (0.88, 0.36), (0.88, 0.18), (0.13, 0.18), (0.13, 0.0), (0.92, 0.0),
                    rad=0.05, s=0.94)]


def h_geon(F):   # 건
    return [join(F.line((0.03, 0.93), (0.46, 0.93)),
                 F.bez((0.46, 0.93), (0.5, 0.8), (0.46, 0.6), (0.28, 0.45))),
            F.line((0.71, 0.7), (0.93, 0.7)),
            F.line((0.93, 1.0), (0.93, 0.34)),
            F.rpoly((0.13, 0.24), (0.13, 0.0), (0.97, 0.0), rad=0.07)]


def h_man(F):    # 만
    return [F.ell(0.3, 0.74, 0.25, 0.2, 90, 450, n=3.6),
            F.line((0.8, 1.0), (0.8, 0.34)),
            F.line((0.8, 0.68), (1.0, 0.68)),
            F.rpoly((0.13, 0.24), (0.13, 0.0), (0.97, 0.0), rad=0.07)]


def h_eok(F):    # 억
    return [F.ell(0.26, 0.75, 0.22, 0.21, 90, 450, n=2.1),
            F.line((0.7, 0.75), (0.93, 0.75)),
            F.line((0.93, 1.0), (0.93, 0.42)),
            F.rpoly((0.05, 0.28), (0.88, 0.28), (0.88, 0.0), rad=0.07)]


DIGITS = [g_zero, g_one, g_two, g_three, g_four, g_five, g_six, g_seven, g_eight, g_nine]
NAMES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
HANGUL = {0xC6D0: h_won, 0xB144: h_nyeon, 0xC6D4: h_wol, 0xC77C: h_il,
          0xAC74: h_geon, 0xB9CC: h_man, 0xC5B5: h_eok}


def basic_glyphs(style, hangul=True, overrides=None):
    """숫자·기호(와 손그림 한글 7자) 글리프. (glyphs, metrics, cmap) — 넣은 순서 유지.
    overrides: WEIGHTS 값 일부를 바꿔 그린다(예: 한글 전체판의 더 가는 숫자 펜 R). 기본은 그대로."""
    global BALL
    W = dict(WEIGHTS[style], **overrides) if overrides else WEIGHTS[style]
    BALL = W['BALL']
    R, ADV = W["R"], W["ADV"]
    k = R * 0.55
    glyphs, metrics, cmap = {}, {}, {}
    pending = []

    def add(name, adv, strokes, codes, r=R, kk=k):
        glyphs[name] = None
        metrics[name] = adv
        if strokes:
            pending.append((name, (strokes, r, kk)))
        for c in codes:
            cmap[c] = name

    add(".notdef", ADV, [], [])
    F = digit_frame(W)
    for i, fn in enumerate(DIGITS):
        add(NAMES[i], ADV, fn(F), [0x30 + i])
    add("space", int(ADV * 0.42), [], [0x20])
    adv, st = g_period(W); add("period", adv, st, [0x2E])
    adv, st = g_comma(W); add("comma", adv, st, [0x2C])
    adv, st = g_colon(W); add("colon", adv, st, [0x3A])
    add("minus", ADV, g_minus(F), [0x2212, 0x2D])
    add("plus", ADV, g_plus(F), [0x2B])
    sw = int(ADV * 0.68)
    add("slash", sw, g_slash(Frame(W["SB"] * 0.6 + R, R, sw - W["SB"] * 0.6 - R, FIG_TOP - R, R)), [0x2F])
    pw = int(ADV * 1.38)
    add("percent", pw, g_percent(Frame(W["SB"] + R * 0.8, R * 0.8, pw - W["SB"] - R * 0.8, FIG_TOP - R * 0.8, R)), [0x25])
    add("K", ADV, g_K(F), [0x4B])
    mw = int(ADV * 1.32)
    add("M", mw, g_M(Frame(W["SB"] + R, R, mw - W["SB"] - R, FIG_TOP - R, R)), [0x4D])
    HF = han_frame(W)
    for code, fn in (HANGUL.items() if hangul else ()):
        add("uni%04X" % code, W["HADV"], fn(HF), [code], r=W["RH"], kk=W["RH"] * 0.35)

    done = dict(zip([n for n, _ in pending], render_many([j for _, j in pending])))
    for name in glyphs:
        adv = metrics[name]
        if name in done:
            g = glyph_from_contours(done[name])
            g.recalcBounds(None)
            metrics[name] = (adv, g.xMin)
        else:
            g = TTGlyphPen(None).glyph()
            metrics[name] = (adv, 0)
        glyphs[name] = g
    return glyphs, metrics, cmap


def make_font(style, glyphs, metrics, cmap, version=VERSION,
              description="Cute rounded tabular numerals for the MoneyCheck budgeting app.",
              keep_names=True, family=None, family_ko=None, ps_prefix=None):
    W = WEIGHTS[style]
    FAM = family or FAMILY
    FAM_KO = family_ko or FAMILY_KO
    order = list(glyphs.keys())
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=900, descent=-300, lineGap=0)
    ps = (ps_prefix or "MoneyCheckDongle") + "-" + style
    lic = ("This Font Software is licensed under the SIL Open Font License, Version 1.1. "
           "Original design; no outlines were copied from other fonts.")
    names = {
        "copyright": "Copyright 2026 MoneyCheck",
        "familyName": {"en": FAM, "ko": FAM_KO},
        "styleName": {"en": style, "ko": "보통" if style == "Regular" else "굵게"},
        "uniqueFontIdentifier": f"{version};MNCK;{ps}",
        "fullName": {"en": f"{FAM} {style}", "ko": f"{FAM_KO} {'보통' if style == 'Regular' else '굵게'}"},
        "version": f"Version {version}",
        "psName": ps,
        "designer": "MoneyCheck",
        "description": description,
        "licenseDescription": lic,
        "licenseInfoURL": "https://openfontlicense.org",
    }
    fb.setupNameTable(names, mac=False)
    bold = style == "Bold"
    fb.setupOS2(
        version=4,
        usWeightClass=W["wclass"], usWidthClass=5, fsType=0,
        sTypoAscender=900, sTypoDescender=-300, sTypoLineGap=0,
        usWinAscent=950, usWinDescent=320,
        sxHeight=int(FIG_TOP * 0.7), sCapHeight=FIG_TOP,
        fsSelection=(0x20 if bold else 0x40) | 0x80,   # BOLD|REGULAR + USE_TYPO_METRICS
        achVendID="MNCK",
    )
    fb.setupPost(isFixedPitch=0, keepGlyphNames=keep_names)
    from fontTools.misc.timeTools import timestampFromString
    ts = timestampFromString("Sat Dec 12 12:00:00 2026")
    fb.setupHead(unitsPerEm=UPM, fontRevision=float(version), macStyle=1 if bold else 0,
                 created=ts, modified=ts)
    from fontTools.ttLib import newTable
    gasp = newTable("gasp")
    gasp.gaspRange = {0xFFFF: 0x000A}   # 힌팅 없음: 그레이스케일+대칭 스무딩
    fb.font["gasp"] = gasp
    font = fb.font
    os2 = font["OS/2"]
    os2.recalcAvgCharWidth(font)
    os2.recalcUnicodeRanges(font)
    os2.recalcCodePageRanges(font)
    os2.updateFirstAndLastCharIndex(font)
    return font


def build(style, outdir):
    glyphs, metrics, cmap = basic_glyphs(style)
    font = make_font(style, glyphs, metrics, cmap)
    ps = "MoneyCheckDongle-" + style
    os.makedirs(outdir, exist_ok=True)
    path = os.path.join(outdir, ps + ".ttf")
    font.save(path)
    font.flavor = "woff"
    font.save(os.path.join(outdir, ps + ".woff"))
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
    styles = sys.argv[2:] or ["Regular", "Bold"]
    for st in styles:
        print("built", build(st, out))
