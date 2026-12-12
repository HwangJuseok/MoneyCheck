#!/usr/bin/env python3
"""MoneyCheck 숫자 글꼴 3종 생성기: 콩알(Kongal) · 말랑(Malang) · 쓱싹(Sseukssak).

build_font.py(머니체크 동글)의 엔진을 그대로 쓴다: 뼈대 획 → 거리장 → 겹침 없는 윤곽.
글꼴마다 '획 가공(process)'과 일부 숫자 뼈대가 다르다.
- 콩알: 뼈대를 따라 같은 간격으로 동그란 구슬을 꿴다(사탕 구슬 목걸이).
- 말랑: 아주 두꺼운 펜 + 크게 부푼 이음새 + 숫자마다 살짝 통통 튀는 높이와 기울기.
- 쓱싹: 매직펜 손글씨. 획 굵기가 조금씩 변하고 중심선이 살짝 흔들리며 6도 기울어짐.

필요한 것: fontTools 하나, 같은 폴더의 build_font.py.
실행: python build_more.py [출력 폴더] [Kongal|Malang|Sseukssak ...]
라이선스: SIL Open Font License 1.1, Copyright 2026 MoneyCheck.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_font as B  # noqa: E402
from fontTools.fontBuilder import FontBuilder  # noqa: E402
from fontTools.pens.ttGlyphPen import TTGlyphPen  # noqa: E402
from fontTools.ttLib import newTable  # noqa: E402
from fontTools.misc.timeTools import timestampFromString  # noqa: E402

Frame, join, swell = B.Frame, B.join, B.swell
VERSION = "1.000"


# ================================================================ 공용 도구
def arclen(pts):
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + B._dist(a, b))
    return acc


def at_length(pts, acc, d):
    for i in range(1, len(pts)):
        if acc[i] >= d:
            a, b = pts[i - 1], pts[i]
            seg = acc[i] - acc[i - 1] or 1e-9
            t = (d - acc[i - 1]) / seg
            return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
    return pts[-1]


def xform(strokes, fn):
    return [[(*fn(p[0], p[1]), p[2]) for p in s] for s in strokes]


# ================================================================ 콩알
# ---- 콩알 v2: 손으로 찍은 동글 도트(숫자 5×7, 한글 11×12). 모든 점이 콩알 하나.
K_DIGITS = {
    "zero":  [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    "one":   ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "two":   [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
    "three": [".###.", "#...#", "....#", "..##.", "....#", "#...#", ".###."],
    "four":  ["..#..", ".#...", "#..#.", "#..#.", "#####", "...#.", "...#."],
    "five":  ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
    "six":   ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
    "seven": ["#####", "....#", "...#.", "..#..", "..#..", ".#...", ".#..."],
    "eight": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
    "nine":  [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
    "percent": ["##...", "##..#", "...#.", "..#..", ".#...", "#..##", "...##"],
    "K":     ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
    "plus":  [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
    "minus": [".....", ".....", ".....", ".####", ".....", ".....", "....."],
}
K_M = ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"]
K_HAN = {
    0xC6D0: ["..####...#.", ".#....#..#.", "..####...#.", ".........#.", "#######..#.", "...#...###.",
             "...#.....#.", "...........", "...........", ".#.........", ".#.........", ".#########."],
    0xB144: ["#........#.", "#......###.", "#........#.", "#......###.", "#........#.", "######...#.",
             ".........#.", "...........", "...........", ".#.........", ".#.........", ".#########."],
    0xC6D4: ["..####...#.", ".#....#..#.", "..####...#.", ".........#.", "#######..#.", "...#...###.",
             "...........", ".########..", "........#..", ".########..", ".#.........", ".########.."],
    0xC77C: ["..####...#.", ".#....#..#.", ".#....#..#.", "..####...#.", ".........#.", ".........#.",
             "...........", ".########..", "........#..", ".########..", ".#.........", ".########.."],
    0xAC74: [".........#.", "#####....#.", "....#....#.", "....#..###.", "...#.....#.", "..#......#.",
             ".........#.", "...........", "...........", ".#.........", ".#.........", ".#########."],
    0xB9CC: ["#####...#..", "#...#...#..", "#...#...##.", "#####...#..", "........#..", "........#..",
             "...........", "...........", "...........", ".#.........", ".#.........", ".#########."],
    0xC5B5: [".###.....#.", "#...#....#.", "#...#..###.", ".###.....#.", ".........#.", ".........#.",
             "...........", "...........", ".########..", "........#..", "........#..", "........#.."],
}


def grid_strokes(rows, x0, ytop, pitch, s=1.0, soft=0.2):
    """'#' 자리마다 콩알 하나. ㄱ자 모서리 콩알은 안쪽으로 살짝 당겨 둥글게."""
    def on(i, j):
        return 0 <= j < len(rows) and 0 <= i < len(rows[j]) and rows[j][i] == "#"

    out = []
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != "#":
                continue
            dx = (1 if on(i + 1, j) else 0) - (1 if on(i - 1, j) else 0)
            dy = (1 if on(i, j + 1) else 0) - (1 if on(i, j - 1) else 0)
            n = sum(on(i + a, j + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            ox = oy = 0.0
            if n == 2 and dx and dy:          # 모서리
                ox, oy = dx * soft, dy * soft
            out.append([(x0 + (i + ox) * pitch, ytop - (j + oy) * pitch, s)])
    return out


def kongal_glyphs(W, FT):
    """(이름, 폭, 획, 코드, 종류, 반지름) 목록."""
    R = W["R"]
    pitch = (FT - 2 * R) / 6
    adv = W["ADV"]
    x0 = (adv - 4 * pitch) / 2
    ytop = FT - R
    G = []
    for name, rows in K_DIGITS.items():
        code = {"percent": [0x25], "K": [0x4B], "plus": [0x2B], "minus": [0x2212, 0x2D]}.get(
            name, [0x30 + B.NAMES.index(name)] if name in B.NAMES else [])
        G.append((name, adv, grid_strokes(rows, x0, ytop, pitch), code, "digit", R))
    mw = int(4 * pitch * 1.25 + 2 * R + 2 * W["SB"])
    # M: 가로 간격만 1.25배로 넓힌다
    m = []
    for j, row in enumerate(K_M):
        for i, ch in enumerate(row):
            if ch == "#":
                m.append([((mw - 4 * pitch * 1.25) / 2 + i * pitch * 1.25, ytop - j * pitch, 1.0)])
    G.append(("M", mw, m, [0x4D], "digit", R))
    dadv = int(2 * R * 1.15 + 2 * 34)
    G.append(("period", dadv, [[(dadv / 2, R * 1.15, 1.15)]], [0x2E], "punct", R))
    G.append(("comma", dadv, [[(dadv / 2 + R * 0.25, R * 1.15, 1.15)],
                              [(dadv / 2 - R * 0.45, -R * 1.05, 0.62)]], [0x2C], "punct", R))
    cadv = int(2 * R + 2 * 46)
    G.append(("colon", cadv, [[(cadv / 2, ytop - 1.5 * pitch, 1.0)], [(cadv / 2, ytop - 5 * pitch, 1.0)]],
              [0x3A], "punct", R))
    sadv = int(2.4 * pitch + 2 * R + 2 * W["SB"])
    sl = []
    for t in range(7):
        sl.append([(W["SB"] + R + 2.4 * pitch * t / 6, ytop - (6 - t) * pitch, 1.0)])
    G.append(("slash", sadv, sl, [0x2F], "punct", R))
    rh = W["RH"]
    hp = (B.HAN_TOP - B.HAN_BOTTOM - 2 * rh) / 11
    hx0 = (W["HADV"] - 10 * hp) / 2
    for code, rows in K_HAN.items():
        G.append(("uni%04X" % code, W["HADV"], grid_strokes(rows, hx0, B.HAN_TOP - rh, hp), [code], "han", rh))
    return G


# ================================================================ 말랑: 통통 튀기
BOUNCE = {  # 숫자별 (높이 이동, 기울기 도)
    "zero": (0, -3.0), "one": (20, 4.0), "two": (-12, -3.5), "three": (14, 3.0), "four": (-14, -3.0),
    "five": (12, 3.5), "six": (-10, -3.0), "seven": (18, 3.0), "eight": (-6, -2.0), "nine": (12, 3.5),
}


def malang_process(strokes, R, ctx):
    name = ctx["name"]
    k = R * 0.95 if ctx["kind"] != "han" else R * 0.35
    if name in ("eight", "six", "nine", "four"):
        k = R * 0.35
    if name in BOUNCE:
        dy, deg = BOUNCE[name]
        cx, cy = ctx["adv"] / 2, 320
        c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        strokes = xform(strokes, lambda x, y: (cx + (x - cx) * c - (y - cy) * s,
                                              cy + (x - cx) * s + (y - cy) * c + dy))
    return strokes, k


def m_one(F):
    flag = join(F.bez((0.1, 0.7), (0.3, 0.76), (0.46, 0.86), (0.56, 1.0)),
                F.line((0.56, 1.0), (0.56, 0.0)))
    return [swell(flag, head=B.BALL, r=F.r), F.line((0.2, 0.0), (0.92, 0.0))]


def m_seven(F):
    s = join(F.bez((0.0, 0.97), (0.3, 1.03), (0.7, 1.0), (0.98, 1.0)),
             F.bez((0.98, 1.0), (1.02, 1.0), (1.0, 0.94), (0.92, 0.84)),
             F.bez((0.92, 0.84), (0.62, 0.52), (0.44, 0.3), (0.44, 0.0)))
    return [swell(s, tail=B.BALL, r=F.r)]


def m_eight(F):
    o = B.overshoot(F)
    return [F.ell(0.5, 0.75, 0.42, 0.25 + o, 90, 450, n=2.2),
            F.ell(0.5, 0.265, 0.5, 0.265 + o, 90, 450, n=2.2)]


def m_zero(F):
    o = B.overshoot(F)
    return [F.ell(0.5, 0.5, 0.5, 0.5 + o, 90, 450, n=2.2)]


# ================================================================ 쓱싹: 매직펜 손글씨
SLANT = math.tan(math.radians(6))


def _noise(t, seed):
    return (math.sin(t * 1.0 + seed * 1.7) * 0.55 + math.sin(t * 2.3 + seed * 3.1) * 0.3
            + math.sin(t * 4.1 + seed * 0.7) * 0.15)


def sseuk_process(strokes, R, ctx):
    seed0 = sum(ord(ch) * (i + 1) for i, ch in enumerate(ctx["name"])) % 97
    amp = 10.0 if ctx["kind"] != "han" else 4.5
    out = []
    for si, s in enumerate(strokes):
        seed = seed0 + si * 13.0
        if len(s) == 1:
            out.append(s)
            continue
        pts = B.resample(s)
        acc = arclen(pts)
        L = acc[-1] or 1
        new = []
        for i, p in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            tx, ty = b[0] - a[0], b[1] - a[1]
            tl = math.hypot(tx, ty) or 1
            nx_, ny_ = -ty / tl, tx / tl
            t = acc[i] / 170.0
            off = amp * _noise(t, seed)
            # 펜 압력: 시작은 조금 굵고, 중간은 살짝 출렁, 끝은 조금 가늘게
            u = acc[i] / L
            press = 1.0 + 0.18 * _noise(t * 0.8, seed + 5) + 0.15 * max(0, 1 - u * 6) - 0.08 * max(0, u * 5 - 4)
            new.append((p[0] + nx_ * off, p[1] + ny_ * off, p[2] * press))
        out.append(new)
    out = xform(out, lambda x, y: (x + (y - 340) * SLANT, y))
    k = R * 0.45 if ctx["kind"] != "han" else R * 0.3
    return out, k


def s_zero(F):
    pts = []
    for i in range(0, 131):
        a = math.radians(64 + 384 * i / 130)
        f = 1 - 0.07 * max(0.0, (i / 130 - 0.88) / 0.12)
        pts.append((*F.p(0.5 + 0.5 * f * math.cos(a), 0.5 + 0.51 * f * math.sin(a)), 1.0))
    return [pts]


def s_one(F):
    return [join(F.line((0.2, 0.76), (0.6, 1.0)), F.line((0.6, 1.0), (0.6, 0.0)))]


def s_two(F):
    o = B.overshoot(F)
    return [join(F.bez((0.04, 0.74), (0.08, 1.0 + o), (0.92, 1.04 + o), (0.92, 0.72)),
                 F.bez((0.92, 0.72), (0.92, 0.48), (0.4, 0.28), (0.04, 0.0)),
                 F.line((0.04, 0.0), (0.98, 0.0)))]


def s_four(F):
    return [F.rpoly((0.68, 1.0), (0.02, 0.3), (1.0, 0.3), rad=0.02),
            F.line((0.76, 0.66 - (F.r - 46) * 0.007), (0.76, -0.02))]


def s_five(F):
    o = B.overshoot(F)
    return [join(F.line((0.2, 1.0), (0.15, 0.56)),
                 F.bez((0.15, 0.56), (0.32, 0.66), (0.98, 0.7), (0.98, 0.31)),
                 F.bez((0.98, 0.31), (0.98, -0.02 - o), (0.4, -0.05 - o), (0.02, 0.15))),
            F.line((0.17, 1.0), (0.96, 1.02))]


def s_seven(F):
    return [F.rpoly((0.02, 1.0), (0.98, 1.0), (0.38, -0.01), rad=0.03)]


def s_eight(F):
    pts = []
    n = 160
    for i in range(n + 1):
        t = 2 * math.pi * i / n + 0.35
        y = math.cos(t)
        x = math.sin(2 * t)
        x = math.copysign(abs(x) ** 0.8, x)
        if y >= 0:      # 위 고리: 작게
            u, v = 0.5 + 0.38 * x, 0.53 + 0.47 * y
        else:           # 아래 고리: 크게
            u, v = 0.5 + 0.5 * x, 0.53 + 0.53 * y
        pts.append((*F.p(u, v), 1.0))
    return [pts]


def s_nine(F):
    return [F.ell(0.48, 0.7, 0.46, 0.3, 90, 450, n=2.0),
            join(F.bez((0.94, 0.72), (0.94, 0.45), (0.93, 0.2), (0.88, 0.06)),
                 F.bez((0.88, 0.06), (0.84, -0.02), (0.72, -0.02), (0.64, 0.04)))]


# ================================================================ 글꼴 정의
DIG = list(B.DIGITS)


def digits_with(**over):
    names = B.NAMES
    return [over.get(n, DIG[i]) for i, n in enumerate(names)]


FONTS = {
    "Kongal": dict(
        family="MoneyCheck Kongal", ko="머니체크 콩알", ko_short="콩알",
        desc="Candy-bead tabular numerals for the MoneyCheck budgeting app.",
        fig_top=710, process=lambda st, r, ctx: (st, r * 0.25), digits=DIG, glyphs=kongal_glyphs,
        weights={
            "Regular": dict(R=46, RH=32, ADV=620, SB=36, HADV=900, HSB=40, wclass=400, BALL=0.0),
            "Bold": dict(R=55, RH=37, ADV=640, SB=30, HADV=900, HSB=36, wclass=700, BALL=0.0),
        }),
    "Malang": dict(
        family="MoneyCheck Malang", ko="머니체크 말랑", ko_short="말랑",
        desc="Puffy marshmallow tabular numerals for the MoneyCheck budgeting app.",
        fig_top=655, han=(-45, 770), process=malang_process,
        digits=digits_with(zero=m_zero, one=m_one, seven=m_seven, eight=m_eight),
        weights={
            "Regular": dict(R=60, RH=42, ADV=690, SB=34, HADV=900, HSB=38, wclass=400, BALL=0.22),
            "Bold": dict(R=86, RH=46, ADV=740, SB=24, HADV=910, HSB=34, wclass=700, BALL=0.12),
        }),
    "Sseukssak": dict(
        family="MoneyCheck Sseukssak", ko="머니체크 쓱싹", ko_short="쓱싹",
        desc="Friendly marker-pen tabular numerals for the MoneyCheck budgeting app.",
        fig_top=700, process=sseuk_process,
        digits=digits_with(zero=s_zero, one=s_one, two=s_two, four=s_four, five=s_five,
                           seven=s_seven, eight=s_eight, nine=s_nine),
        weights={
            "Regular": dict(R=46, RH=40, ADV=610, SB=44, HADV=890, HSB=40, wclass=400, BALL=0.0),
            "Bold": dict(R=66, RH=45, ADV=640, SB=36, HADV=890, HSB=36, wclass=700, BALL=0.0),
        }),
}


def standard_glyphs(spec, W, FT, add):
    R, ADV = W["R"], W["ADV"]
    F = Frame(W["SB"] + R, R, ADV - W["SB"] - R, FT - R, R)
    for i, fn in enumerate(spec["digits"]):
        add(B.NAMES[i], ADV, fn(F), [0x30 + i])
    add("space", int(ADV * 0.42), [], [0x20])
    adv, st = B.g_period(W); add("period", adv, st, [0x2E], "punct")
    adv, st = B.g_comma(W); add("comma", adv, st, [0x2C], "punct")
    adv, st = B.g_colon(W); add("colon", adv, st, [0x3A], "punct")
    add("minus", ADV, B.g_minus(F), [0x2212, 0x2D], "punct")
    add("plus", ADV, B.g_plus(F), [0x2B], "punct")
    sw = int(ADV * 0.68)
    add("slash", sw, B.g_slash(Frame(W["SB"] * 0.6 + R, R, sw - W["SB"] * 0.6 - R, FT - R, R)), [0x2F], "punct")
    pw = int(ADV * 1.38)
    add("percent", pw, B.g_percent(Frame(W["SB"] + R * 0.8, R * 0.8, pw - W["SB"] - R * 0.8, FT - R * 0.8, R)),
        [0x25], "punct")
    add("K", ADV, B.g_K(F), [0x4B], "punct")
    mw = int(ADV * 1.32)
    add("M", mw, B.g_M(Frame(W["SB"] + R, R, mw - W["SB"] - R, FT - R, R)), [0x4D], "punct")
    HF = B.han_frame(W)
    for code, fn in B.HANGUL.items():
        add("uni%04X" % code, W["HADV"], fn(HF), [code], "han", r=W["RH"])


def basic_glyphs(key, style, hangul=True, overrides=None):
    """숫자·기호(와 손그림 한글 7자). (glyphs, metrics, cmap). build_font 전역값(FIG_TOP 등)을 이 가족 값으로 바꾼다.
    overrides: 굵기 값 일부를 바꿔 그린다(한글 전체판의 숫자 펜 등). 기본은 그대로."""
    spec = FONTS[key]
    W = dict(spec["weights"][style], **overrides) if overrides else spec["weights"][style]
    B.FIG_TOP = spec["fig_top"]
    B.HAN_BOTTOM, B.HAN_TOP = spec.get("han", (-60, 812))
    B.BALL = W["BALL"]
    R, ADV = W["R"], W["ADV"]
    FT = spec["fig_top"]
    glyphs, metrics, cmap = {}, {}, {}
    pending = []

    def add(name, adv, strokes, codes, kind="digit", r=R):
        glyphs[name] = None
        metrics[name] = adv
        if strokes:
            st, k = spec["process"](strokes, r, dict(name=name, kind=kind, adv=adv))
            pending.append((name, (st, r, k)))
        for c in codes:
            cmap[c] = name

    add(".notdef", ADV, [], [])
    if spec.get("glyphs"):
        for name, adv, strokes, codes, kind, r in spec["glyphs"](W, FT):
            add(name, adv, strokes, codes, kind, r=r)
        add("space", int(ADV * 0.42), [], [0x20])
    else:
        standard_glyphs(spec, W, FT, add)

    done = dict(zip([n for n, _ in pending], B.render_many([j for _, j in pending])))
    for name in glyphs:
        adv = metrics[name]
        if name in done:
            g = B.glyph_from_contours(done[name])
            g.recalcBounds(None)
            metrics[name] = (adv, g.xMin)
        else:
            g = TTGlyphPen(None).glyph()
            metrics[name] = (adv, 0)
        glyphs[name] = g
    if not hangul:
        for name in [n for n in glyphs if n.startswith("uni") and 0xAC00 <= int(n[3:], 16) <= 0xD7A3]:
            del glyphs[name], metrics[name]
            for c in [c for c, n in cmap.items() if n == name]:
                del cmap[c]
    return glyphs, metrics, cmap


def build(key, style, outdir):
    spec = FONTS[key]
    W = spec["weights"][style]
    glyphs, metrics, cmap = basic_glyphs(key, style)
    FT = spec["fig_top"]

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs.keys()))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=900, descent=-300, lineGap=0)
    ps = spec["family"].replace(" ", "") + "-" + style
    ko_style = "보통" if style == "Regular" else "굵게"
    fb.setupNameTable({
        "copyright": "Copyright 2026 MoneyCheck",
        "familyName": {"en": spec["family"], "ko": spec["ko"]},
        "styleName": {"en": style, "ko": ko_style},
        "uniqueFontIdentifier": f"{VERSION};MNCK;{ps}",
        "fullName": {"en": f"{spec['family']} {style}", "ko": f"{spec['ko']} {ko_style}"},
        "version": f"Version {VERSION}",
        "psName": ps,
        "designer": "MoneyCheck",
        "description": spec["desc"],
        "licenseDescription": ("This Font Software is licensed under the SIL Open Font License, Version 1.1. "
                               "Original design; no outlines were copied from other fonts."),
        "licenseInfoURL": "https://openfontlicense.org",
    }, mac=False)
    bold = style == "Bold"
    fb.setupOS2(version=4, usWeightClass=W["wclass"], usWidthClass=5, fsType=0,
                sTypoAscender=900, sTypoDescender=-300, sTypoLineGap=0,
                usWinAscent=950, usWinDescent=320, sxHeight=int(FT * 0.7), sCapHeight=FT,
                fsSelection=(0x20 if bold else 0x40) | 0x80, achVendID="MNCK")
    fb.setupPost(isFixedPitch=0)
    ts = timestampFromString("Sat Dec 12 12:00:00 2026")
    fb.setupHead(unitsPerEm=1000, fontRevision=float(VERSION), macStyle=1 if bold else 0,
                 created=ts, modified=ts)
    gasp = newTable("gasp")
    gasp.gaspRange = {0xFFFF: 0x000A}
    fb.font["gasp"] = gasp
    font = fb.font
    os2 = font["OS/2"]
    os2.recalcAvgCharWidth(font)
    os2.recalcUnicodeRanges(font)
    os2.recalcCodePageRanges(font)
    os2.updateFirstAndLastCharIndex(font)
    os.makedirs(outdir, exist_ok=True)
    path = os.path.join(outdir, ps + ".ttf")
    font.save(path)
    font.flavor = "woff"
    font.save(os.path.join(outdir, ps + ".woff"))
    return path


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
    keys = sys.argv[2:] or list(FONTS)
    for key in keys:
        for st in ("Regular", "Bold"):
            print("built", build(key, st, out))
