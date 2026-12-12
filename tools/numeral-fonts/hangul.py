#!/usr/bin/env python3
"""머니체크 동글 한글: 자모 뼈대 + 위치별 상자표 → 구성 글리프(component) 목록.

원본 디자인. 다른 글꼴의 윤곽이나 비트맵을 쓰지 않는다. 자모마다 뼈대 획을 정의하고
build_font.py 의 SDF 펜 엔진으로 윤곽을 만든다.

조합 방식 (docs/font-merge-plan.md)
- 초성 19 × 8벌, 중성 21 × 4벌, 종성 27 × 4벌 = 344 구성 글리프.
  초성 벌: 받침 없음 ①ㅏㅐㅑㅒㅓㅔㅕㅖㅣ ②ㅗㅛㅡ ③ㅜㅠ ④ㅘㅙㅚㅢ ⑤ㅝㅞㅟ
           받침 있음 ⑥세로 모음 ⑦가로 모음 ⑧섞인 모음
  중성 벌: (받침 없음/있음) × (초성이 ㄱㄲㅋ 아님/맞음)
  종성 벌: ①ㅏㅑㅘ ②ㅓㅕㅚㅝㅟㅢㅣ ③ㅐㅒㅔㅖㅙㅞ ④ㅗㅛㅜㅠㅡ
- 쌍자음·겹모음·겹받침은 한 글리프 안에서 같이 그린다(한 번의 SDF).
- 구성 글리프는 음절 안 최종 위치에 그려 두고, 음절은 오프셋 (0,0) 합성 글리프로 만든다.

좌표: 글꼴 단위. 한글 뼈대 틀(동글 Regular, HSB 40, RH 44)은 x 84~816, y -16~768.
자모 뼈대는 상자 안 정규화 좌표(u 오른쪽, v 위쪽, 0~1)로 적는다.
"""
import contextlib
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_font as B  # noqa: E402

Frame, join, _dist = B.Frame, B.join, B._dist

CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
JONG = "ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"   # 받침 없음(0) 제외 27개

VERT = "ㅏㅐㅑㅒㅓㅔㅕㅖㅣ"
HORIZ = "ㅗㅛㅜㅠㅡ"
MIXED = "ㅘㅙㅚㅝㅞㅟㅢ"
G_LIKE = "ㄱㄲㅋ"          # 세로 모음 앞에서 다리가 휘는 자음 → 중성도 따로

DOUBLE = {"ㄲ": "ㄱㄱ", "ㄸ": "ㄷㄷ", "ㅃ": "ㅂㅂ", "ㅆ": "ㅅㅅ", "ㅉ": "ㅈㅈ",
          "ㄳ": "ㄱㅅ", "ㄵ": "ㄴㅈ", "ㄶ": "ㄴㅎ", "ㄺ": "ㄹㄱ", "ㄻ": "ㄹㅁ", "ㄼ": "ㄹㅂ",
          "ㄽ": "ㄹㅅ", "ㄾ": "ㄹㅌ", "ㄿ": "ㄹㅍ", "ㅀ": "ㄹㅎ", "ㅄ": "ㅂㅅ"}


# ================================================================ 벌 고르기
def cho_set(v, has_final):
    if has_final:
        return 6 if v in VERT else (7 if v in HORIZ else 8)
    if v in VERT:
        return 1
    if v in "ㅗㅛㅡ":
        return 2
    if v in "ㅜㅠ":
        return 3
    if v in "ㅘㅙㅚㅢ":
        return 4
    return 5                    # ㅝㅞㅟ


def jung_set(c, has_final):
    return (2 if has_final else 0) + (1 if c in G_LIKE else 0)


def jong_set(v):
    if v in "ㅏㅑㅘ":
        return 1
    if v in "ㅓㅕㅚㅝㅟㅢㅣ":
        return 2
    if v in "ㅐㅒㅔㅖㅙㅞ":
        return 3
    return 4


def decompose(code):
    s = code - 0xAC00
    return s // 588, (s % 588) // 28, s % 28


def comp_names(code):
    ci, vi, ti = decompose(code)
    c, v = CHO[ci], JUNG[vi]
    has = ti > 0
    out = ["L%02d.%d" % (ci, cho_set(v, has)), "V%02d.%d" % (vi, jung_set(c, has))]
    if has:
        out.append("T%02d.%d" % (ti - 1, jong_set(v)))
    return out


# ================================================================ 배치 표 (조정은 여기서)
# 초성 상자 (x0, y0, x1, y1) — 뼈대 중심선 기준
CHO_BOX = {
    1: (84, 165, 440, 665),
    2: (176, 352, 724, 768),
    3: (176, 500, 724, 768),
    4: (84, 410, 466, 768),
    5: (84, 530, 470, 768),
    6: (84, 372, 440, 768),
    7: (196, 540, 704, 768),
    8: (84, 540, 450, 768),
}
CHO_PEN = {1: 0.9, 2: 0.9, 3: 0.9, 4: 0.86, 5: 0.86, 6: 0.86, 7: 0.8, 8: 0.8}
# 종성 상자
JONG_BOX = {
    1: (128, -16, 756, 204),
    2: (112, -16, 736, 204),
    3: (112, -16, 790, 204),
    4: (164, -16, 736, 184),
}
JONG_PEN = 0.8
# 중성 펜 (받침 없음, 있음)
JUNG_PEN = {False: 0.9, True: 0.84}
MIX_PEN = {False: 0.86, True: 0.8}

TOP, BOT = 768, -16
XL, XR = 84, 816

# 모양 매개변수 (기본 = 동글. 다른 가족은 use_style 로 잠시 바꿔서 쓴다)
RP_RAD = 46          # 꺾인 모서리 반지름
RL_RAD = 36          # ㄹ 모서리 반지름
SMILE, SMILE_MAX = 22, 0.1   # ㄴ·ㄷ·ㄹ·ㅌ 마지막 획 끝 올림(단위, 상자 비율 상한)
TICK_LIFT = 10       # 모음 곁획 자유 끝 올림
M_ASPECT, M_RAD, M_RAD_MAX = 1.28, 0.27, 40
O_ASPECT = (1.32, 1.22)
H_ASPECT = (1.75, 1.15)
CURL, CURL_SWEEP = 0.0, 100   # 끝 말림(펜 반지름 배수, 각도). 0 = 없음
CURL_MIN_H = 5.5      # 상자 높이가 펜 반지름의 이 배수보다 낮으면 말림 없음
STEM_TRIM = (26, 40)  # 세로 모음 줄기 위·아래 줄임
BAR_TRIM = 20         # 받침 없는 가로 모음 양끝 줄임
BALL_LONG = 1.0       # 긴 획(펜 지름 2배 넘게)의 볼 크기 배율
GEOM = None           # (배율, cx, cy, dy) 한글 전체 크기 조절
FILLETS = None        # {"jong"|"cho_dense"|"jung_final": 살 배율} 빽빽한 곳만 따로
POSTPROC = None       # 마지막 획 가공 함수


def jung_strokes(v, has_final, gk):
    """중성 뼈대(절대 좌표). gk: 초성이 ㄱㄲㅋ."""
    def S(x, y0, y1):
        return [(x, y0, 1.0), (x, y1, 1.0)]

    def H(x0, x1, y):
        return [(x0, y, 1.0), (x1, y, 1.0)]

    def T(x0, x1, y, side):
        """짧은 곁획: 자유 끝(side 쪽)이 살짝 올라간다."""
        lift = TICK_LIFT
        if side > 0:
            return [(x0, y, 1.0), ((x0 + x1) / 2, y + lift * 0.35, 1.0), (x1, y + lift, 1.0)]
        return [(x0, y + lift, 1.0), ((x0 + x1) / 2, y + lift * 0.35, 1.0), (x1, y, 1.0)]

    out = []
    dx = 14 if gk else 0      # ㄱ 다리가 휘는 만큼 세로 모음을 조금 오른쪽으로
    if v in VERT:
        if has_final:
            top, bot, t1, t2 = TOP - STEM_TRIM[0], 336, 560, (640, 480)
        else:
            top, bot, t1, t2 = TOP - STEM_TRIM[0], BOT + STEM_TRIM[1], 410, (500, 320)
        ys = [t1] if v in "ㅏㅓㅐㅔ" else list(t2)
        if v in "ㅏㅑ":
            x = 612 + dx
            out += [S(x, top, bot)] + [T(x, 796, y, 1) for y in ys]
        elif v in "ㅓㅕ":
            x = 772
            out += [S(x, top, bot)] + [T(576 + dx, x, y, -1) for y in ys]
        elif v in "ㅐㅒ":
            a, b = 584 + dx, 804
            out += [S(a, top, bot), S(b, top, bot)] + [H(a, b, y) for y in ys]
        elif v in "ㅔㅖ":
            a, b = 664 + dx // 2, 810
            out += [S(a, top, bot), S(b, top, bot)] + [T(566 + dx, a, y, -1) for y in ys]
        else:  # ㅣ
            out += [S(696 + dx // 2, top, bot)]
        return out
    if v in HORIZ:
        if has_final:
            yb = {"ㅡ": 368, "ㅗ": 326, "ㅛ": 326, "ㅜ": 430, "ㅠ": 430}[v]
            up, down = 430, 298
            x0, x1 = 112, 788
        else:
            yb = {"ㅡ": 120, "ㅗ": 104, "ㅛ": 104, "ㅜ": 392, "ㅠ": 392}[v]
            up, down = 236, BOT + STEM_TRIM[1]
            x0, x1 = XL + BAR_TRIM, XR - BAR_TRIM
        out.append(H(x0, x1, yb))
        if v == "ㅗ":
            out.append(S(450, yb, up))
        elif v == "ㅛ":
            out += [S(320, yb, up), S(580, yb, up)]
        elif v == "ㅜ":
            out.append(S(450, yb, down))
        elif v == "ㅠ":
            out += [S(304, yb, down), S(596, yb, down)]
        return out
    # 섞인 모음: 가로 부분(왼쪽) + 세로 부분(오른쪽)
    lower = v in "ㅝㅞㅟ"
    if has_final:
        stop, sbot = TOP - STEM_TRIM[0], 322
        if lower:
            yb, tick_end, ty = 440, 314, 392
        else:
            yb, tick_end, ty = 330, 430, 560
    else:
        stop, sbot = TOP - STEM_TRIM[0], BOT + STEM_TRIM[1]
        if lower:
            yb, tick_end, ty = 410, BOT + STEM_TRIM[1], 268
        else:
            yb, tick_end, ty = 160, 286, 420
    if v in "ㅘㅝ":
        sx = 690 if v == "ㅘ" else 790
        bar_end = 556 if v == "ㅘ" else 500
    elif v in "ㅙㅞ":
        sx = 610 if v == "ㅙ" else 666
        bar_end = 474 if v == "ㅙ" else 470
    else:  # ㅚ ㅟ ㅢ
        sx = 748 if v != "ㅟ" else 736
        bar_end = 600
    tx = 296 if not lower else 300
    if v in "ㅙ":
        tx = 270
    if v in "ㅞ":
        tx = 270
    out.append(H(XL, bar_end, yb))
    if v != "ㅢ":
        out.append(S(tx, yb, tick_end))
    if v == "ㅘ":
        out += [S(sx, stop, sbot), T(sx, 802, ty, 1)]
    elif v == "ㅙ":
        out += [S(sx, stop, sbot), S(812, stop, sbot), H(sx, 812, ty)]
    elif v == "ㅝ":
        out += [S(sx, stop, sbot), T(628, sx, ty, -1)]
    elif v == "ㅞ":
        out += [S(sx, stop, sbot), S(816, stop, sbot), T(552, sx, ty, -1)]
    else:
        out.append(S(sx, stop, sbot))
    return out


# ================================================================ 자음 뼈대 (상자 F, 펜 반지름 r)
def rp(F, pts, rad=None, s=1.0):
    """꺾인 선, 모서리는 반지름 rad(글꼴 단위, 기본 RP_RAD)로 둥글게."""
    rad = RP_RAD if rad is None else rad
    P = [F.p(u, v) for u, v in pts]
    out = [(*P[0], s)]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        la, lc = _dist(a, b), _dist(b, c)
        r = min(rad, la * 0.45, lc * 0.45)
        pa = (b[0] + (a[0] - b[0]) * r / la, b[1] + (a[1] - b[1]) * r / la)
        pc = (b[0] + (c[0] - b[0]) * r / lc, b[1] + (c[1] - b[1]) * r / lc)
        for k in range(9):
            t = k / 8
            mt = 1 - t
            out.append((mt * mt * pa[0] + 2 * mt * t * b[0] + t * t * pc[0],
                        mt * mt * pa[1] + 2 * mt * t * b[1] + t * t * pc[1], s))
    out.append((*P[-1], s))
    return out


def sub(F, u0, v0, u1, v1):
    x0, y0 = F.p(u0, v0)
    x1, y1 = F.p(u1, v1)
    return Frame(x0, y0, x1, y1, F.r)


def fit_aspect(F, max_wh, max_hw):
    """상자 비율을 가로/세로 max_wh, 세로/가로 max_hw 안으로 줄인다(가운데 기준)."""
    w, h = F.w, F.h
    if w > h * max_wh:
        d = (w - h * max_wh) / 2
        return Frame(F.x0 + d, F.y0, F.x1 - d, F.y1, F.r)
    if h > w * max_hw:
        d = (h - w * max_hw) / 2
        return Frame(F.x0, F.y0 + d, F.x1, F.y1 - d, F.r)
    return F


def siot(F, top=1.0):
    """ㅅ 모양(위 꼭짓점 (0.5, top))."""
    return [F.bez((0.5, top), (0.5, top * 0.52), (0.34, top * 0.14), (0.0, top * 0.02)),
            F.bez((0.5, top * 0.62), (0.58, top * 0.28), (0.74, top * 0.06), (1.0, top * 0.03))]


def gieok_h(F):
    """가로 모음 위 ㄱ: 둥근 어깨 + 살짝 안으로 휘는 다리."""
    rad = min(46, 0.45 * F.w, 0.45 * F.h)
    ru, rv = rad / F.w, rad / F.h
    return join(F.line((0, 1), (1 - ru, 1)),
                F.bez((1 - ru, 1), (1 - ru * 0.45, 1), (1, 1 - rv * 0.45), (1, 1 - rv)),
                F.bez((1, 1 - rv), (1.0, 0.45), (0.99, 0.16), (0.95, 0.0)))


def cons(ch, F, form="h"):
    """홑자음 뼈대. form: 'v' = 세로 모음 앞(ㄱ·ㅋ 다리가 휨), 'h' = 그 밖."""
    r = F.r
    h = F.h
    if ch == "ㄱ":
        if form == "v":
            return [join(F.line((0, 1), (0.66, 1)),
                         F.bez((0.66, 1), (0.94, 1), (1.0, 0.8), (0.92, 0.58)),
                         F.bez((0.92, 0.58), (0.8, 0.3), (0.58, 0.1), (0.22, 0.0)))]
        return [curl(gieok_h(F), r, -1)]
    if ch == "ㅋ":
        if form == "v":
            return cons("ㄱ", F, "v") + [F.line((0, 0.52), (0.86, 0.52))]
        return cons("ㄱ", F, "h") + [F.line((0, 0.5), (0.97, 0.5))]
    fl = min(SMILE_MAX, SMILE / h)          # 끝이 살짝 올라가는 '웃는' 받침 획
    _CURL_OFF[0] = h < CURL_MIN_H * r       # 낮은 상자에서는 끝 말림 없음(속공간 확보)
    if ch == "ㄴ":
        return [curl(rp(F, [(0, 1), (0, 0), (1, fl)]), r, 1)]
    if ch == "ㄷ":
        return [curl(rp(F, [(1, 1), (0, 1), (0, 0), (1, fl)]), r, 1)]
    if ch == "ㅌ":
        return [curl(rp(F, [(1, 1), (0, 1), (0, 0), (1, fl)]), r, 1), F.line((0, 0.5), (0.9, 0.5))]
    if ch == "ㄹ":
        return [curl(rp(F, [(0, 1), (1, 1), (1, 0.5), (0, 0.5), (0, 0), (1, fl)], rad=RL_RAD), r, 1)]
    if ch == "ㅁ":
        G = fit_aspect(F, 9, M_ASPECT)
        rad = min(M_RAD_MAX, M_RAD * min(G.w, G.h))
        return [rp(G, [(0.5, 0), (0, 0), (0, 1), (1, 1), (1, 0), (0.5, 0)], rad=rad)]
    if ch == "ㅂ":
        return [rp(F, [(0, 1), (0, 0), (1, 0), (1, 1)]), F.line((0, 0.5), (1, 0.5))]
    if ch == "ㅍ":
        return [F.line((0, 1), (1, 1)), F.line((0, 0), (1, 0)),
                F.line((0.3, 1), (0.32, 0)), F.line((0.7, 1), (0.68, 0))]
    if ch == "ㅅ":
        return siot(F)
    if ch == "ㅈ":
        return [F.line((0, 1), (1, 1))] + siot(F)
    if ch == "ㅊ":
        t = min(max(0.2 * h, 1.1 * r), 96) / h
        G = sub(F, 0, 0, 1, 1 - t)
        return [F.line((0.5, 1), (0.5, 1 - t))] + [G.line((0, 1), (1, 1))] + siot(G)
    if ch == "ㅇ":
        G = fit_aspect(F, *O_ASPECT)
        return [G.ell(0.5, 0.5, 0.5, 0.5, 90, 450, n=2.0)]
    if ch == "ㅎ":
        t = min(max(0.13 * h, 0.5 * r), 70)
        gap = 2.0 * r + min(max(0.06 * h, 4), 16)
        bar = 1 - t / h
        ctop = max(0.3, bar - gap / h)
        G = fit_aspect(sub(F, 0.06, 0.0, 0.94, ctop), *H_ASPECT)
        bw = min(0.98, 0.5 + (G.w / F.w) * 0.6)
        return [F.line((0.5, 1), (0.5, bar)), F.line((0.5 - bw / 2, bar), (0.5 + bw / 2, bar)),
                G.ell(0.5, 0.5, 0.5, 0.5, 90, 450, n=2.0)]
    raise KeyError(ch)


def jamo_strokes(ch, F, form="h"):
    """홑자음 또는 쌍자음·겹받침(두 자음을 나란히)."""
    if ch not in DOUBLE:
        return cons(ch, F, form)
    a, b = DOUBLE[ch]
    gap = 2 * F.r + max(22, 0.6 * F.r)
    w = (F.w - gap) / 2
    FA = Frame(F.x0, F.y0, F.x0 + w, F.y1, F.r)
    FB = Frame(F.x1 - w, F.y0, F.x1, F.y1, F.r)
    return cons(a, FA, "h") + cons(b, FB, form)


# 넓은 상자에서 자음별 폭 비율(가운데 기준). 쌍자음·겹받침은 1.0.
JONG_WIDTH = {"ㄱ": 0.86, "ㅋ": 0.86, "ㅁ": 0.7, "ㅂ": 0.72, "ㅍ": 0.8, "ㅇ": 0.75, "ㅎ": 0.72,
              "ㅅ": 0.8, "ㅈ": 0.82, "ㅊ": 0.82, "ㄷ": 0.94, "ㅌ": 0.94}
WIDE_CHO_WIDTH = {"ㅁ": 0.78, "ㅂ": 0.8, "ㅍ": 0.88, "ㅇ": 0.85, "ㅎ": 0.85, "ㄱ": 0.92, "ㅋ": 0.92}


def narrow(box, f):
    x0, y0, x1, y1 = box
    d = (x1 - x0) * (1 - f) / 2
    return (x0 + d, y0, x1 - d, y1)


# ================================================================ 동글 느낌: 볼 터미널
BALL_H = 0.24        # 자유로운 획 끝을 부풀리는 정도(숫자는 0.2)
FILLET = 0.7         # 획이 만나는 곳 살(smooth-min k = r × FILLET)
BALLS = dict(cho_dense=0.16, jung_final=0.2, jong=0.14, jong_double=0.08)


_CURL_OFF = [False]


def curl(stroke, r, turn):
    """획 끝을 동그랗게 말아 올린다(CURL > 0 일 때만). turn: +1 반시계, -1 시계."""
    if CURL <= 0 or len(stroke) < 2 or _CURL_OFF[0]:
        return stroke
    pts = B.resample(stroke)
    e, p = pts[-1], pts[-4] if len(pts) >= 4 else pts[0]
    tx, ty = e[0] - p[0], e[1] - p[1]
    tl = math.hypot(tx, ty) or 1
    tx, ty = tx / tl, ty / tl
    nx, ny = -ty * turn, tx * turn
    rad = CURL * r
    cx, cy = e[0] + nx * rad, e[1] + ny * rad
    vx, vy = -nx * rad, -ny * rad
    out = list(stroke)
    n = 10
    for i in range(1, n + 1):
        a = math.radians(CURL_SWEEP) * i / n * turn
        c, sn = math.cos(a), math.sin(a)
        out.append((cx + vx * c - vy * sn, cy + vx * sn + vy * c, e[2]))
    return out


def geom(strokes):
    """GEOM = (배율, 중심 x, 중심 y, 세로 이동) 이면 한글 전체를 그만큼 줄이고 옮긴다(펜 굵기는 그대로)."""
    if not GEOM:
        return strokes
    k, cx, cy, dy = GEOM
    return [[(cx + (p[0] - cx) * k, cy + (p[1] - cy) * k + dy, p[2]) for p in st] for st in strokes]


def post(strokes, r, name):
    """POSTPROC(획, r, 이름) 이 있으면 마지막에 적용(쓱싹 흔들림·기울임, 콩알 구슬 등)."""
    return POSTPROC(strokes, r, name) if POSTPROC else strokes


def cute(strokes, r, ball=None):
    """다른 획에 닿지 않는 획 끝(자유 끝)만 동그랗게 부풀린다."""
    ball = BALL_H if ball is None else ball
    dense = [B.resample(s) if len(s) > 1 else s for s in strokes]
    out = []
    for i, s in enumerate(dense):
        if len(s) < 2 or _dist(s[0], s[-1]) < 1:
            out.append(s)
            continue
        others = [p for j, o in enumerate(dense) if j != i for p in o]

        def free(e):
            return all(_dist(e, q) > 1.3 * r for q in others)
        total = sum(_dist(a, b) for a, b in zip(s, s[1:]))
        L = min(2.4 * r, 0.45 * total)
        bl = ball * (BALL_LONG if total > 4 * r else 1.0)
        out.append(B.swell(s, head=bl if free(s[0]) else 0.0,
                           tail=bl if free(s[-1]) else 0.0, length=L, r=r))
    return out


# ================================================================ 구성 글리프 목록
def components(W):
    """{이름: (획, 펜 반지름, k)} — 이름은 comp_names 와 같은 규칙."""
    RH = W["RH"]
    out = {}

    def put(name, strokes, scale, ball):
        r = RH * scale
        fil = FILLET
        if FILLETS:     # 빽빽한 곳은 살을 줄여 속공간을 지킨다(가족별 선택)
            cat = "jong" if name[0] == "T" else ("cho_dense" if name[0] == "L" and name[-1] in "78" else
                                                 ("jung_final" if name[0] == "V" and name[-1] in "23" else None))
            fil = FILLETS.get(cat, FILLET)
        out[name] = (post(cute(geom(strokes), r, ball), r, name), r, r * fil)

    for ci, c in enumerate(CHO):
        for st in range(1, 9):
            box = CHO_BOX[st]
            if st in (2, 3, 7):
                box = narrow(box, WIDE_CHO_WIDTH.get(c, 1.0))
            x0, y0, x1, y1 = box
            r = RH * CHO_PEN[st]
            F = Frame(x0, y0, x1, y1, r)
            form = "v" if st in (1, 6) else "h"
            put("L%02d.%d" % (ci, st), jamo_strokes(c, F, form), CHO_PEN[st],
                BALL_H if st <= 6 else BALLS["cho_dense"])
    for vi, v in enumerate(JUNG):
        for js in range(4):
            has, gk = js >= 2, js % 2 == 1
            pen = (MIX_PEN if v in MIXED else JUNG_PEN)[has]
            put("V%02d.%d" % (vi, js), jung_strokes(v, has, gk), pen, BALLS["jung_final"] if has else BALL_H)
    for ti, t in enumerate(JONG):
        for st in range(1, 5):
            x0, y0, x1, y1 = narrow(JONG_BOX[st], JONG_WIDTH.get(t, 1.0))
            r = RH * JONG_PEN
            put("T%02d.%d" % (ti, st), jamo_strokes(t, Frame(x0, y0, x1, y1, r), "h"), JONG_PEN,
                BALLS["jong_double"] if t in DOUBLE else BALLS["jong"])
    return out


def component_order():
    names = []
    for ci in range(19):
        names += ["L%02d.%d" % (ci, st) for st in range(1, 9)]
    for vi in range(21):
        names += ["V%02d.%d" % (vi, js) for js in range(4)]
    for ti in range(27):
        names += ["T%02d.%d" % (ti, st) for st in range(1, 5)]
    return names


@contextlib.contextmanager
def use_style(over):
    """모듈 매개변수(상자표·펜·모양)를 잠시 바꾼다. 끝나면 동글 기본값으로 되돌린다."""
    g = globals()
    saved = {k: g[k] for k in over}
    g.update(over)
    # ㄱ·ㅋ 은 직전 자음의 말림 판단(_CURL_OFF)을 그대로 쓴다(승인된 뚱글 Regular 모양이 이 순서에 기대므로 유지).
    # 빌드 순서와 상관없이 같은 결과가 나오도록 스타일을 켤 때마다 처음 상태로 되돌린다.
    _CURL_OFF[0] = False
    try:
        yield
    finally:
        g.update(saved)
