#!/usr/bin/env python3
"""한글 다시 그리기(redo): 뚱글·말랑·쓱싹·콩알을 동글과 '뼈대·짜임'부터 다르게 만든 시안 A/B.

동글(승인된 기본)과 지금 out/ 의 글꼴은 건드리지 않는다. 이 파일은 hangul.py·build_font.py·build_full.py 를
읽기만 하고, 모양 바꾸기는 모두 H.use_style(…) 로 잠시 덮어쓰는 방식(함수 덮어쓰기 포함)으로 한다.

구조(전체판으로 그대로 이어짐)
- OPTIONS[키] = 시안 하나. weights["Regular"|"Bold"] 마다
    over  : hangul.py 덮어쓰기(상자표·펜·모양 값, cons/jung_strokes 같은 함수도 가능)
    RH    : 한글 펜 반지름
    post  : 획 가공(구성 글리프 이름별, 고정 시드) — 기울임·붓 굵기·격자 맞춤·구슬 등
    dots  : True 면 획 대신 점(원)으로 바로 윤곽을 만든다(콩알)
  그 밖에 xform(code) = 음절마다 회전·크기·오르내림, adv = 고정 폭 또는 "prop"(비례 폭).
- 구성 글리프 344개(hangul.comp_names 규칙 그대로) + 음절은 합성 글리프(2×2 변환 + 오프셋).
- 숫자·라틴·기호·호환 자모는 바탕 가족(build_full.FAMILIES)의 지금 모양 그대로.

고른 시안(2026-12-13, RELEASE): 뚱글 = TtB 통통 튀기(회전 ±5°), 말랑 = MlB 둥근 사각(부드럽게),
쓱싹 = SsA 펜 손글씨(숫자·라틴·기호도 같은 펜), 콩알 = KgA 픽셀(숫자·라틴·기호도 같은 격자). 동글은 build_full.py 그대로.
네 가족 모두 호환 자모(ㄱ~ㅎ, ㅏ~ㅣ)도 새 한글 모양.

실행 (fontTools·brotli 가 있는 파이썬)
  python redo.py comps                  # 시안 글자만 빠르게 만들고 견본 PNG 까지
  python redo.py build MlA Regular Bold # 아무 시안이나 11,172자 전체판으로 (out/redo/full/, 시안 이름)
  python redo.py release                # 고른 4종 Regular·Bold 를 지금 글꼴과 같은 이름으로 (out/redo/release/)
  python redo.py check                  # release 8개 점검 (check_font.py 의 새 글꼴판)
  python redo.py final [copy]           # 동글 + 새 4종 비교 견본
  배포: out/redo/release/*.woff2 → web/public/fonts/handmade/, *.ttf → MoneyCheck/Fonts/
"""
import hashlib
import html
import json
import math
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_font as B  # noqa: E402
import build_full as BF  # noqa: E402
import hangul as H  # noqa: E402
from fontTools.pens.ttGlyphPen import TTGlyphPen  # noqa: E402

OUT = os.path.join(HERE, "out")
REDO = os.path.join(OUT, "redo")
SHEET = os.path.join(OUT, "sheet", "redo")
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
PLAYWRIGHT = os.path.join(ROOT, "web", "node_modules", "playwright", "index.mjs")
DESKTOP = os.path.expanduser("~/Desktop/MoneyCheck-디자인-시안/글꼴/다시")

_ORIG_CONS = H.cons
_ORIG_JUNG = H.jung_strokes


# ================================================================ 작은 도구
def rnd(*key):
    """고정 시드 난수 0~1 (같은 이름이면 늘 같은 값)."""
    h = hashlib.md5(repr(key).encode()).hexdigest()
    return int(h[:8], 16) / 0xFFFFFFFF


def arclen(s):
    acc = [0.0]
    for a, b in zip(s, s[1:]):
        acc.append(acc[-1] + B._dist(a, b))
    return acc


def tangent(s, i, w=2):
    a, b = s[max(0, i - w)], s[min(len(s) - 1, i + w)]
    return math.atan2(b[1] - a[1], b[0] - a[0])


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def map_xy(strokes, f):
    out = []
    for s in strokes:
        out.append([(*f(p[0], p[1]), p[2]) for p in s])
    return out


def cons_with(custom):
    """홑자음 함수 덮어쓰기: custom 에 있는 자음만 새로 그리고 나머지는 원래 cons."""
    def cons(ch, F, form="h"):
        if ch in custom:
            return custom[ch](F, form)
        return _ORIG_CONS(ch, F, form)
    return cons


def kind_of(name):
    """구성 글리프 이름(L00.1 등)이면 'han', 호환 자모(uni3131~318E)면 'jamo', 그 밖(숫자·라틴·기호)은 'other'."""
    if len(name) >= 5 and name[0] in "LVT" and name[1:3].isdigit() and name[3] == ".":
        return "han"
    if name.startswith("uni"):
        try:
            c = int(name[3:], 16)
        except ValueError:
            return "other"
        if 0x3131 <= c <= 0x318E:
            return "jamo"
    return "other"


def extend(s, a0, a1):
    """획 앞(a0)·뒤(a1)를 접선 방향으로 늘린다(음수면 줄임)."""
    if len(s) < 2:
        return s
    s = list(s)
    if a0:
        t = tangent(s, 0, 2)
        if a0 > 0:
            s.insert(0, (s[0][0] - math.cos(t) * a0, s[0][1] - math.sin(t) * a0, s[0][2]))
        else:
            acc = arclen(s)
            s = [p for p, d in zip(s, acc) if d >= -a0] or s[-2:]
    if a1:
        t = tangent(s, len(s) - 1, 2)
        if a1 > 0:
            s.append((s[-1][0] + math.cos(t) * a1, s[-1][1] + math.sin(t) * a1, s[-1][2]))
        else:
            acc = arclen(s)
            tot = acc[-1]
            s = [p for p, d in zip(s, acc) if d <= tot + a1] or s[:2]
    return s


# ================================================================ 뚱글 A 풍선
# 아주 두껍고 납작·넓은 음절. 획 가운데가 부푼 '풍선' 획(끝은 살짝 가늘다), 가로획은 조금 얇게(속공간 확보),
# ㅇ·ㅎ 은 크고 넓은 타원.
def balloon_post(sx=1.1, sy=0.74, cy=330, hthin=0.74, puff=0.4):
    def run(strokes, r, name):
        st = map_xy(strokes, lambda x, y: (450 + (x - 450) * sx, cy + (y - cy) * sy))
        out = []
        for s in st:
            if len(s) < 2:
                out.append(s)
                continue
            acc = arclen(s)
            tot = acc[-1] or 1
            closed = B._dist(s[0], s[-1]) < 1
            ns = []
            for i, (p, d) in enumerate(zip(s, acc)):
                th = tangent(s, i, 3)
                dirk = hthin + (1 - hthin) * abs(math.sin(th)) ** 0.7     # 가로 얇게, 세로 그대로
                t = d / tot
                bulge = 1.0 if closed else (0.8 + puff * math.sin(math.pi * t) ** 0.8) if tot > 2.6 * r else 1.0
                ns.append((p[0], p[1], p[2] * dirk * bulge))
            out.append(ns)
        return out
    return run


def big_o(F, form="h"):
    G = H.fit_aspect(F, 1.7, 1.05)
    return [G.ell(0.5, 0.5, 0.5, 0.5, 90, 450, n=2.0)]


TT_A = dict(
    RP_RAD=100, RL_RAD=44, SMILE=18, SMILE_MAX=0.08, TICK_LIFT=8,
    M_ASPECT=1.0, M_RAD=0.4, M_RAD_MAX=70, O_ASPECT=(1.7, 1.05), H_ASPECT=(1.9, 1.0),
    CURL=0.0, STEM_TRIM=(30, 40), BAR_TRIM=24, BALL_LONG=1.0,
    BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0),
    FILLET=0.8, FILLETS=dict(jong=0.45, cho_dense=0.55, jung_final=0.7),
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.92, 5: 0.92, 6: 0.9, 7: 0.8, 8: 0.78},
    JUNG_PEN={False: 1.0, True: 0.86}, MIX_PEN={False: 0.92, True: 0.8}, JONG_PEN=0.74,
)


# ================================================================ 뚱글 B 통통 튀기
# 뚱글(말린 끝) 뼈대를 작고 동그랗게 모으고, 음절마다 오르내림·기울기·크기를 다르게(고정 시드).
def bouncy_xform(amp=64, rot=9.0, sc=(0.88, 1.04)):
    def run(code):
        k = rnd("b", code)
        dy = (-1.0, -0.45, 0.15, 0.6, 1.0)[int(rnd("y", code) * 5) % 5] * amp
        a = (k * 2 - 1) * rot
        s = sc[0] + (sc[1] - sc[0]) * rnd("s", code)
        return a, s, 0, dy
    return run


TT_B = dict(BF.TTUNGGLE_STYLE, STEM_TRIM=(110, 120), BAR_TRIM=96, GEOM=(0.9, 450, 380, 0),
            CURL=1.0, CURL_SWEEP=140, BALL_H=0.5,
            BALLS=dict(cho_dense=0.26, jung_final=0.32, jong=0.2, jong_double=0.08),
            FILLETS=dict(jong=0.7, cho_dense=0.8, jung_final=0.9))


# ================================================================ 말랑 A 탈네모 젤리
# 자모가 상자를 채우지 않고 제 크기를 지킨다. 받침 없는 글자는 낮고(아래 맞춤), 세로 모음은 짧게,
# 받침은 초성 아래 왼쪽에 작게. 음절 폭도 글자마다 다름(비례 폭).
TAL_CHO = {
    1: (60, 200, 350, 520),      # 세로 모음, 받침 없음
    2: (110, 270, 430, 560),     # ㅗㅛㅡ
    3: (110, 420, 430, 700),     # ㅜㅠ
    4: (60, 410, 350, 660),      # ㅘㅙㅚㅢ
    5: (60, 520, 340, 750),      # ㅝㅞㅟ
    6: (60, 360, 350, 712),      # 세로 모음, 받침 있음
    7: (130, 530, 410, 740),     # 가로 모음, 받침 있음
    8: (60, 540, 330, 740),      # 섞인 모음, 받침 있음
}
TAL_JONG = {1: (60, -16, 440, 204), 2: (60, -16, 440, 204), 3: (60, -16, 460, 204), 4: (100, -16, 450, 194)}


def tal_jung(v, has_final, gk):
    def S(x, y0, y1):
        return [(x, y0, 1.0), (x, y1, 1.0)]

    def Hh(x0, x1, y):
        return [(x0, y, 1.0), (x1, y, 1.0)]
    dx = 12 if gk else 0
    out = []
    if v in H.VERT:
        if has_final:
            top, bot, t1, t2 = 740, 300, 560, (630, 480)
        else:
            top, bot, t1, t2 = 640, -16, 360, (430, 290)
        ys = [t1] if v in "ㅏㅓㅐㅔ" else list(t2)
        if v in "ㅏㅑ":
            x = 510 + dx
            out += [S(x, top, bot)] + [Hh(x, x + 130, y) for y in ys]
        elif v in "ㅓㅕ":
            x = 640
            out += [S(x, top, bot)] + [Hh(490 + dx, x, y) for y in ys]
        elif v in "ㅐㅒ":
            a, b = 500 + dx, 650
            out += [S(a, top, bot), S(b, top, bot)] + [Hh(a, b, y) for y in ys]
        elif v in "ㅔㅖ":
            a, b = 590 + dx, 710
            out += [S(a, top, bot), S(b, top, bot)] + [Hh(470 + dx, a, y) for y in ys]
        else:
            out += [S(500 + dx // 2, top, bot)]
        return out
    if v in H.HORIZ:
        if has_final:
            yb = {"ㅡ": 350, "ㅗ": 310, "ㅛ": 310, "ㅜ": 410, "ㅠ": 410}[v]
            up, down = 410, 300
            x0, x1 = 80, 460
        else:
            yb = {"ㅡ": 110, "ㅗ": 20, "ㅛ": 20, "ㅜ": 290, "ㅠ": 290}[v]
            up, down = 140, -16
            x0, x1 = 60, 480
        out.append(Hh(x0, x1, yb))
        c = (x0 + x1) / 2
        if v == "ㅗ":
            out.append(S(c, yb, up))
        elif v == "ㅛ":
            out += [S(c - 80, yb, up), S(c + 80, yb, up)]
        elif v == "ㅜ":
            out.append(S(c, yb, down))
        elif v == "ㅠ":
            out += [S(c - 90, yb, down), S(c + 90, yb, down)]
        return out
    lower = v in "ㅝㅞㅟ"
    if has_final:
        stop, sbot = 740, 300
        yb, tick_end, ty = (420, 310, 380) if lower else (320, 420, 560)
    else:
        stop, sbot = (760 if lower else 680), -16
        yb, tick_end, ty = (390, 220, 320) if lower else (150, 280, 420)
    if v in "ㅘㅝ":
        sx = 520 if v == "ㅘ" else 600
        bar_end = 430 if v == "ㅘ" else 400
    elif v in "ㅙㅞ":
        sx = 480 if v == "ㅙ" else 520
        bar_end = 380
    else:
        sx = 500
        bar_end = 420
    tx = 220
    out.append(Hh(50, bar_end, yb))
    if v != "ㅢ":
        out.append(S(tx, yb, tick_end))
    if v == "ㅘ":
        out += [S(sx, stop, sbot), Hh(sx, sx + 120, ty)]
    elif v == "ㅙ":
        out += [S(sx, stop, sbot), S(sx + 130, stop, sbot), Hh(sx, sx + 130, ty)]
    elif v == "ㅝ":
        out += [S(sx, stop, sbot), Hh(470, sx, ty)]
    elif v == "ㅞ":
        out += [S(sx, stop, sbot), S(sx + 120, stop, sbot), Hh(420, sx, ty)]
    else:
        out.append(S(sx, stop, sbot))
    return out


ML_A = dict(
    CHO_BOX=TAL_CHO, JONG_BOX=TAL_JONG, jung_strokes=tal_jung, GEOM=(1.08, 300, 30, 0),
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.94, 5: 0.94, 6: 0.94, 7: 0.86, 8: 0.86},
    JUNG_PEN={False: 1.0, True: 0.92}, MIX_PEN={False: 0.92, True: 0.86}, JONG_PEN=0.84,
    WIDE_CHO_WIDTH={}, JONG_WIDTH={"ㅁ": 0.86, "ㅂ": 0.86, "ㅇ": 0.86, "ㅎ": 0.86},
    RP_RAD=70, RL_RAD=48, SMILE=26, SMILE_MAX=0.12, TICK_LIFT=0, M_ASPECT=1.2, M_RAD=0.38, M_RAD_MAX=80,
    O_ASPECT=(1.12, 1.1), H_ASPECT=(1.4, 1.1), CURL=0.0, BALL_LONG=1.0,
    BALL_H=0.14, BALLS=dict(cho_dense=0.08, jung_final=0.1, jong=0.06, jong_double=0.0),
    FILLET=1.3, FILLETS=dict(jong=0.6, cho_dense=0.8, jung_final=1.0),
)


# ================================================================ 말랑 B 둥근 사각
# ㅇ·ㅎ·ㅁ·ㅂ 이 둥근 네모(초타원), 모서리는 크게 둥글고, ㅅ·ㅈ·ㅊ 은 좌우 대칭 '∧'. 음절은 옆으로 넓다.
O_SQ = 2.6        # ㅇ·ㅎ 초타원 지수(2 = 타원). ㅁ(둥근 사각)과 구별되도록 ㅇ 은 더 둥근 쪽


def squircle_o(F, form="h"):
    G = H.fit_aspect(F, 2.2, 1.3)
    return [G.ell(0.5, 0.5, 0.5, 0.5, 90, 450, n=O_SQ)]


def squircle_m(F, form="h"):
    G = H.fit_aspect(F, 2.4, 1.3)
    rad = 0.24 * min(G.w, G.h)
    return [H.rp(G, [(0.5, 0), (0, 0), (0, 1), (1, 1), (1, 0), (0.5, 0)], rad=rad)]


def squircle_b(F, form="h"):
    rad = 0.26 * min(F.w, F.h)
    return [H.rp(F, [(0, 1), (0, 0), (1, 0), (1, 1)], rad=rad), F.line((0, 0.5), (1, 0.5))]


def geo_siot(F, top=1.0):
    """좌우 대칭 ∧, 꼭짓점은 둥글게(한 획)."""
    return [H.rp(F, [(0.04, 0.0), (0.5, top), (0.96, 0.0)], rad=min(70, 0.4 * F.h))]


def geo_s(F, form="h"):
    return geo_siot(F)


def geo_j(F, form="h"):
    G = H.sub(F, 0, 0, 1, 1.0)
    return [F.line((0, 1), (1, 1))] + geo_siot(G)


def geo_ch(F, form="h"):
    h = F.h
    t = min(max(0.2 * h, 1.1 * F.r), 96) / h
    G = H.sub(F, 0, 0, 1, 1 - t)
    return [F.line((0.5, 1), (0.5, 1 - t)), G.line((0, 1), (1, 1))] + geo_siot(G)


def squircle_h(F, form="h"):
    r = F.r
    h = F.h
    t = min(max(0.13 * h, 0.5 * r), 70)
    gap = 2.0 * r + min(max(0.06 * h, 4), 16)
    bar = 1 - t / h
    ctop = max(0.3, bar - gap / h)
    G = H.fit_aspect(H.sub(F, 0.0, 0.0, 1.0, ctop), 3.0, 1.0)
    return [F.line((0.5, 1), (0.5, bar)), F.line((0.0, bar), (1.0, bar)),
            G.ell(0.5, 0.5, 0.5, 0.5, 90, 450, n=O_SQ)]


def wide_post(sx=1.13):
    def run(strokes, r, name):
        return map_xy(strokes, lambda x, y: (450 + (x - 450) * sx, y))
    return run


ML_B = dict(
    cons=cons_with({"ㅇ": squircle_o, "ㅁ": squircle_m, "ㅂ": squircle_b, "ㅎ": squircle_h,
                    "ㅅ": geo_s, "ㅈ": geo_j, "ㅊ": geo_ch}),
    RP_RAD=130, RL_RAD=64, SMILE=0, SMILE_MAX=0.0, TICK_LIFT=0,
    CURL=0.0, STEM_TRIM=(20, 30), BAR_TRIM=12, BALL_LONG=1.0,
    BALL_H=0.08, BALLS=dict(cho_dense=0.04, jung_final=0.05, jong=0.03, jong_double=0.0),
    FILLET=1.25, FILLETS=dict(jong=0.6, cho_dense=0.8, jung_final=0.95),
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.94, 5: 0.94, 6: 0.92, 7: 0.84, 8: 0.84},
    JUNG_PEN={False: 1.0, True: 0.9}, MIX_PEN={False: 0.94, True: 0.84}, JONG_PEN=0.8,
    # 자모가 상자를 꽉 채운다(음절 윤곽이 둥근 네모 타일처럼 고르게)
    CHO_BOX={1: (84, 70, 462, 740), 2: (110, 370, 790, 768), 3: (110, 520, 790, 768), 4: (84, 400, 480, 768),
             5: (84, 520, 470, 768), 6: (84, 380, 462, 768), 7: (110, 540, 790, 768), 8: (84, 540, 460, 768)},
    JONG_BOX={1: (100, -16, 800, 204), 2: (100, -16, 800, 204), 3: (100, -16, 810, 204), 4: (100, -16, 800, 184)},
    JONG_WIDTH={}, WIDE_CHO_WIDTH={}, M_ASPECT=9, O_ASPECT=(9, 9), H_ASPECT=(9, 9),
)


# ================================================================ 쓱싹 A 펜 손글씨
# 가는 펜. 가로획은 오른쪽으로 6도 올라가고(세로획은 곧게 서 있음 = 기울임체 아님), 획 길이가 들쭉날쭉,
# 끝은 펜을 떼듯 가늘어짐. 손으로 쓴 ㅈ(7 모양)·ㅊ·ㅎ 위 점은 비스듬한 짧은 획, ㅇ 은 위가 살짝 열림.
def hand_o(F, form="h"):
    G = H.fit_aspect(F, 1.35, 1.25)
    return [G.ell(0.5, 0.5, 0.5, 0.5, 100, 430, n=2.0)]


def hand_s(F, form="h"):
    return [F.bez((0.46, 1.0), (0.44, 0.55), (0.3, 0.2), (0.0, 0.0)),
            F.bez((0.4, 0.5), (0.55, 0.3), (0.75, 0.12), (1.0, 0.04))]


def hand_j(F, form="h"):
    return [H.join(F.line((0.02, 1.0), (0.86, 1.0)),
                   F.bez((0.86, 1.0), (0.6, 0.62), (0.32, 0.22), (0.0, 0.0))),
            F.bez((0.5, 0.52), (0.64, 0.3), (0.8, 0.12), (1.0, 0.05))]


def hand_ch(F, form="h"):
    h = F.h
    t = min(max(0.22 * h, 1.4 * F.r), 100) / h
    G = H.sub(F, 0, 0, 1, 1 - t)
    return [F.line((0.38, 1.0), (0.6, 1 - t * 0.55))] + hand_j(G)


def hand_h(F, form="h"):
    r = F.r
    h = F.h
    t = min(max(0.16 * h, 1.0 * r), 80)
    gap = 2.4 * r + min(max(0.06 * h, 4), 16)
    bar = 1 - t / h
    ctop = max(0.3, bar - gap / h)
    G = H.fit_aspect(H.sub(F, 0.1, 0.0, 0.9, ctop), 1.4, 1.1)
    return [F.line((0.38, 1.0), (0.6, bar + 0.4 * t / h)), F.line((0.05, bar), (0.95, bar)),
            G.ell(0.5, 0.5, 0.5, 0.5, 100, 430, n=2.0)]


def free_ends(strokes, r, tol=1.3):
    """획마다 (앞 끝이 자유로운가, 뒤 끝이 자유로운가) — 다른 획에 닿지 않는 끝."""
    dense = [B.resample(s) if len(s) > 1 else s for s in strokes]
    out = []
    for i, s in enumerate(dense):
        others = [q for j, o in enumerate(dense) if j != i for q in o]
        out.append(tuple(all(B._dist(e, q) > tol * r for q in others) for e in (s[0], s[-1])))
    return out


def bbox(strokes):
    xs = [p[0] for s in strokes for p in s]
    ys = [p[1] for s in strokes for p in s]
    return min(xs), min(ys), max(xs), max(ys)


def pen_post(rise=8.0, taper=0.45, jit=1.0, bow=0.35, cho_k=0.88, sx=0.93, rise_other=7.0):
    k_han = math.tan(math.radians(rise))
    k_oth = math.tan(math.radians(rise_other))

    def run(strokes, r, name):
        kind = kind_of(name)
        if not strokes:
            return strokes
        if kind == "other":      # 숫자·라틴·기호: 제 가운데 기준으로 가로획만 살짝 오르게, 폭은 그대로
            x0, _, x1, _ = bbox(strokes)
            cx, k, sxx = (x0 + x1) / 2, k_oth, 1.0
        else:
            cx, k, sxx = 450, k_han, sx
        if name[0] == "L" and kind == "han":       # 초성은 조금 작게(손글씨처럼 모음 줄기가 길어 보이게)
            x0, y0, x1, y1 = bbox(strokes)
            cx, cy = (x0 + x1) / 2, y1
            strokes = map_xy(strokes, lambda x, y: (cx + (x - cx) * cho_k, cy + (y - cy) * cho_k))
        out = []
        for i, s in enumerate(strokes):
            if len(s) >= 2:
                s = B.resample(s)          # 두 점짜리 곧은 획도 촘촘하게(줄일 때 한 점만 남지 않도록)
                tot = arclen(s)[-1]
                if tot > 2.5 * r and B._dist(s[0], s[-1]) > 1:
                    s = extend(s, (rnd(name, i, 0) - 0.35) * jit * r, (rnd(name, i, 1) - 0.25) * jit * 1.5 * r)
                s = B.resample(s)
                acc = arclen(s)
                tot = acc[-1] or 1
                straight = B._dist(s[0], s[-1]) > 0.97 * tot and tot > 4 * r
                amp = (rnd(name, i, 2) - 0.5) * 2 * bow * r if straight else 0
                L = min(3.0 * r, 0.5 * tot)
                th = math.atan2(s[-1][1] - s[0][1], s[-1][0] - s[0][0])
                nx, ny = -math.sin(th), math.cos(th)
                ns = []
                for p, d in zip(s, acc):
                    f = 1.0
                    if tot - d < L:
                        f *= 1 - (1 - taper) * smooth(1 - (tot - d) / L)
                    o = amp * math.sin(math.pi * d / tot)
                    ns.append((p[0] + nx * o, p[1] + ny * o, p[2] * f))
                s = ns
            out.append(s)
        return map_xy(out, lambda x, y: (cx + (x - cx) * sxx, y + (x - cx) * k))
    return run


def hand_xform(code):
    """손글씨 줄 흔들림: 음절마다 아주 작게 오르내림(±12). 회전(±1.5°)도 해 봤지만 눈에 거의 안 띄면서
    woff2 가 131KB → 200KB 로 커져서 뺐다."""
    return 0.0, 1.0, 0, (rnd("hy", code) - 0.5) * 24


SS_A = dict(
    cons=cons_with({"ㅇ": hand_o, "ㅅ": hand_s, "ㅈ": hand_j, "ㅊ": hand_ch, "ㅎ": hand_h}),
    RP_RAD=14, RL_RAD=12, SMILE=6, SMILE_MAX=0.04, TICK_LIFT=0, M_RAD=0.1, M_RAD_MAX=16,
    M_ASPECT=1.3, CURL=0.0, STEM_TRIM=(10, 20), BAR_TRIM=10, BALL_LONG=1.0,
    BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0), FILLET=0.25,
    CHO_PEN={k: 1.0 for k in range(1, 9)}, JUNG_PEN={False: 1.0, True: 1.0}, MIX_PEN={False: 1.0, True: 1.0},
    JONG_PEN=0.96,
)


# ================================================================ 쓱싹 B 붓펜
# 굵기 대비: 세로·내리긋는 획은 굵고 가로획은 가늘다. 들어갈 때 꾹 눌렀다가(가로획 끝은 살짝 다시 눌러 맺고),
# 세로·삐침은 끝이 뾰족하게 빠진다. 가로획은 3도 올라감.
def brush_post(rise=3.5, thin=0.4, thick=1.15):
    k = math.tan(math.radians(rise))

    def run(strokes, r, name):
        st = map_xy(strokes, lambda x, y: (x, y + (x - 450) * k))
        # 붓 쓰는 방향으로: 가로획은 왼→오, 세로획은 위→아래(곧은 두 점 획만)
        fixed = []
        for s in st:
            if len(s) >= 2 and B._dist(s[0], s[-1]) > 0.97 * arclen(s)[-1]:
                dx, dy = s[-1][0] - s[0][0], s[-1][1] - s[0][1]
                if (abs(dx) >= abs(dy) and dx < 0) or (abs(dy) > abs(dx) and dy > 0):
                    s = s[::-1]
            fixed.append(s)
        ends = free_ends(fixed, r)
        out = []
        for s, (f0, f1) in zip(fixed, ends):
            if len(s) < 2:
                out.append(s)
                continue
            s = B.resample(s)
            acc = arclen(s)
            tot = acc[-1] or 1
            closed = B._dist(s[0], s[-1]) < 1
            end_vert = abs(math.sin(tangent(s, len(s) - 1, 3))) > 0.55
            short = tot < 3.2 * r
            ns = []
            for i, (p, d) in enumerate(zip(s, acc)):
                th = tangent(s, i, 2)
                w = thin + (thick - thin) * abs(math.sin(th)) ** 1.3
                rem = tot - d
                if short and not closed:                   # 짧은 곁획 = 붓 점(가운데 볼록)
                    w = max(w, 0.62) * (0.8 + 0.45 * math.sin(math.pi * d / tot))
                elif not closed:
                    if f0:
                        w += (0.45 if abs(math.sin(tangent(s, 0, 3))) > 0.55 else 0.3) * (1 - smooth(d / (1.5 * r)))  # 들어갈 때 누름
                    if f1 and end_vert:
                        w *= 1 - 0.68 * smooth(1 - rem / min(3.4 * r, 0.5 * tot))   # 뾰족하게 빠짐
                    elif f1:
                        w += 0.14 * (1 - smooth(rem / (1.2 * r)))        # 가로획 끝 맺음
                ns.append((p[0], p[1], p[2] * max(0.24, w)))
            out.append(ns)
        return out
    return run


SS_B = dict(
    RP_RAD=24, RL_RAD=18, SMILE=0, SMILE_MAX=0.0, TICK_LIFT=0, M_RAD=0.16, M_RAD_MAX=26,
    O_ASPECT=(1.3, 1.2), CURL=0.0, STEM_TRIM=(16, 24), BAR_TRIM=8, BALL_LONG=1.0,
    BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0), FILLET=0.35,
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.94, 5: 0.94, 6: 0.94, 7: 0.86, 8: 0.86},
    JUNG_PEN={False: 1.0, True: 0.94}, MIX_PEN={False: 0.94, True: 0.88}, JONG_PEN=0.84,
)


# ================================================================ 콩알 A 픽셀
# 뼈대를 굵은 격자(칸 56)에 맞춰 동그란 픽셀(LED)로 찍는다. 대각선은 계단, ㅇ 은 팔각형.
def pixel_post(cell=56, dot=0.47, hx0=450 - 28, hy0=-16):
    def run(strokes, r, name):
        x0, y0 = (hx0, hy0) if kind_of(name) != "other" else (0, 0)   # 숫자·라틴은 기준선(0)에 맞춘 격자
        cells = []
        seen = set()
        for s in strokes:
            pts = B.resample(s) if len(s) > 1 else s
            path = []
            for p in pts:
                c = (round((p[0] - x0) / cell), round((p[1] - y0) / cell))
                if not path or path[-1] != c:
                    path.append(c)
            # L자 모서리 칸 지우기(8방향으로 이어지면 충분)
            changed = True
            while changed and len(path) > 2:
                changed = False
                for i in range(1, len(path) - 1):
                    a, b, c = path[i - 1], path[i], path[i + 1]
                    if abs(a[0] - c[0]) == 1 and abs(a[1] - c[1]) == 1:
                        del path[i]
                        changed = True
                        break
            for c in path:
                if c not in seen:
                    seen.add(c)
                    cells.append(c)
        rad = dot * cell
        return [[(x0 + cx * cell, y0 + cy * cell, rad / r)] for cx, cy in cells]
    return run


# ================================================================ 콩알 B 큰 구슬
# 크고 성긴 구슬. 획 끝·꺾인 곳에는 꼭 구슬, 그 사이는 고르게. 이음새는 구슬 하나를 같이 쓴다.
def bead_post(size=1.0, pitch=2.9, corner_deg=42):
    def run(strokes, r, name):
        rb = r * size
        step = pitch * rb
        beads = []
        for s in strokes:
            if len(s) == 1:
                cand = [s[0]]
            else:
                pts = B.resample(s)
                acc = arclen(pts)
                tot = acc[-1]
                closed = B._dist(pts[0], pts[-1]) < 1
                w = 4
                angs = []
                for i in range(len(pts)):
                    if i < w or i >= len(pts) - w:
                        angs.append(0)
                        continue
                    a = math.atan2(pts[i][1] - pts[i - w][1], pts[i][0] - pts[i - w][0])
                    b = math.atan2(pts[i + w][1] - pts[i][1], pts[i + w][0] - pts[i][0])
                    angs.append(abs((b - a + math.pi) % (2 * math.pi) - math.pi))
                anchors = [0.0] if not closed else []
                i = 0
                while i < len(pts):
                    if math.degrees(angs[i]) > corner_deg:
                        j = i
                        while j + 1 < len(pts) and math.degrees(angs[j + 1]) > corner_deg:
                            j += 1
                        if not closed or (j - i) < len(pts) * 0.5:
                            anchors.append(acc[(i + j) // 2])
                        i = j + 1
                    else:
                        i += 1
                if not closed:
                    anchors.append(tot)
                if closed and not anchors:
                    anchors = [0.0]
                anchors = sorted(set(round(a, 1) for a in anchors))
                ds = []
                segs = list(zip(anchors, anchors[1:])) + ([(anchors[-1], anchors[0] + tot)] if closed else [])
                for a0, a1 in segs:
                    n = max(1, int(round((a1 - a0) / step)))
                    ds += [a0 + (a1 - a0) * k / n for k in range(n)]
                if not closed:
                    ds.append(tot)
                cand = []
                for d in ds:
                    d = d % tot if closed and tot else d
                    j = 0
                    while j < len(acc) - 2 and acc[j + 1] < d:
                        j += 1
                    seg = (acc[j + 1] - acc[j]) or 1e-9
                    t = min(1.0, max(0.0, (d - acc[j]) / seg))
                    a, b = pts[j], pts[j + 1]
                    cand.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.0))
            for p in cand:
                if all(B._dist(p, q) > 1.55 * rb for q in beads):
                    beads.append(p)
        return [[(x, y, size)] for x, y, _ in beads]
    return run


def corner_idx(pts, deg=50, w=4):
    """꺾인 곳(접선이 deg 도 넘게 도는 곳)의 가운데 점 번호."""
    angs = [0.0] * len(pts)
    for i in range(w, len(pts) - w):
        a = math.atan2(pts[i][1] - pts[i - w][1], pts[i][0] - pts[i - w][0])
        b = math.atan2(pts[i + w][1] - pts[i][1], pts[i + w][0] - pts[i][0])
        angs[i] = math.degrees(abs((b - a + math.pi) % (2 * math.pi) - math.pi))
    out, i = [], 0
    while i < len(pts):
        if angs[i] > deg:
            j = i
            while j + 1 < len(pts) and angs[j + 1] > deg:
                j += 1
            out.append((i + j) // 2)
            i = j + 1
        else:
            i += 1
    return out


def bean_post(gap=1.9, end=0.55, mid=1.12, maxlen=9.0, ring=0):
    """콩깍지: 획을 꺾인 곳·이음새에서 끊고, 조각마다 가운데가 볼록한 콩알(캡슐) 하나. 아주 긴 조각만 둘로."""
    def run(strokes, r, name):
        G = gap * r
        ends = free_ends(strokes, r, tol=1.2)
        out = []
        for s, (f0, f1) in zip(strokes, ends):
            if len(s) < 2:
                out.append(s)
                continue
            s = B.resample(s)
            acc = arclen(s)
            tot = acc[-1]
            closed = B._dist(s[0], s[-1]) < 1
            cuts = [acc[i] for i in corner_idx(s)]
            if closed:
                if not cuts and not ring:          # ㅇ 같은 고리는 끊지 않고 도넛 하나
                    out.append([(p[0], p[1], p[2] * 1.0) for p in s])
                    continue
                if not cuts:
                    cuts = [tot * (k + 0.5) / ring for k in range(ring)]
                spans = [(c0 + G / 2, c1 - G / 2) for c0, c1 in zip(cuts, cuts[1:] + [cuts[0] + tot])]
            else:
                lo = 0.0 if f0 else min(G / 2, 0.2 * tot)
                hi = tot if f1 else max(tot - G / 2, 0.8 * tot)
                edges = [lo] + [c for c in cuts if lo + G < c < hi - G] + [hi]
                spans = []
                for k, (c0, c1) in enumerate(zip(edges, edges[1:])):
                    spans.append((c0 + (G / 2 if k > 0 else 0), c1 - (G / 2 if k < len(edges) - 2 else 0)))
            pieces = []
            for a0, a1 in spans:
                L = a1 - a0
                n = max(1, int(round(L / (4.6 * r)))) if L > maxlen * r else 1
                per = (L + G) / n
                pieces += [(a0 + k * per, a0 + k * per + per - G if n > 1 else a1) for k in range(n)]
            for a0, a1 in pieces:
                def at(d):
                    d = d % tot if closed else min(max(d, 0), tot)
                    j = 0
                    while j < len(acc) - 2 and acc[j + 1] < d:
                        j += 1
                    seg = (acc[j + 1] - acc[j]) or 1e-9
                    t = min(1.0, max(0.0, (d - acc[j]) / seg))
                    p, q = s[j], s[j + 1]
                    return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2])
                L = max(a1 - a0, 1)
                n = max(2, int(L / 8))
                bean = []
                for k in range(n + 1):
                    x, y, sv = at(a0 + L * k / n)
                    t = k / n
                    bean.append((x, y, sv * (end + (mid - end) * math.sin(math.pi * t) ** 0.6)))
                out.append(bean)
        return out
    return run


KG_A = dict(BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0), FILLET=0.2,
            RP_RAD=1, RL_RAD=1, SMILE=0, SMILE_MAX=0.0, TICK_LIFT=0, M_RAD=0.0, M_RAD_MAX=0,
            STEM_TRIM=(0, 0), BAR_TRIM=0, CURL=0.0)
KG_B = dict(BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0), FILLET=0.2,
            RP_RAD=30, RL_RAD=20, SMILE=0, SMILE_MAX=0.0, TICK_LIFT=0, M_RAD=0.2, M_RAD_MAX=30,
            STEM_TRIM=(30, 40), BAR_TRIM=20, CURL=0.0,
            CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.9, 5: 0.9, 6: 0.88, 7: 0.78, 8: 0.76},
            JUNG_PEN={False: 1.0, True: 0.86}, MIX_PEN={False: 0.9, True: 0.8}, JONG_PEN=0.74)


TT_B_BOLD = dict(TT_B, GEOM=(0.92, 450, 380, 0),
                 CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.9, 5: 0.9, 6: 0.9, 7: 0.72, 8: 0.72},
                 JUNG_PEN={False: 1.0, True: 0.82}, MIX_PEN={False: 0.9, True: 0.74}, JONG_PEN=0.62,
                 BALL_H=0.4, BALLS=dict(cho_dense=0.16, jung_final=0.22, jong=0.1, jong_double=0.05),
                 FILLETS=dict(jong=0.55, cho_dense=0.65, jung_final=0.8))
ML_B_BOLD = dict(ML_B, FILLET=1.15, FILLETS=dict(jong=0.5, cho_dense=0.65, jung_final=0.85),
                 CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.92, 5: 0.92, 6: 0.9, 7: 0.78, 8: 0.78},
                 JUNG_PEN={False: 1.0, True: 0.86}, MIX_PEN={False: 0.92, True: 0.8}, JONG_PEN=0.72)
KG_DOT = {"Regular": 0.58, "Bold": 0.7}     # 픽셀 반지름(칸 대비). 0.5 = 이웃 점이 딱 닿음


def _pen_digits(style):
    post = OPTIONS["SsA"]["weights"][style]["post"]
    return lambda st, r, ctx: (post(st, r, ctx["name"]), r * 0.25)


def _pixel_digits(style):
    post = OPTIONS["KgA"]["weights"][style]["post"]
    return lambda st, r, ctx: (post(st, r, ctx["name"]), 0)


# ================================================================ 시안 목록
OPTIONS = {
    "TtA": dict(base="Ttunggle", ko="뚱글 A 풍선", adv=980, shift=40,
                weights={"Regular": dict(over=TT_A, RH=60, post=balloon_post()),
                         "Bold": dict(over=dict(TT_A, JONG_PEN=0.66, CHO_PEN={**TT_A["CHO_PEN"], 7: 0.72, 8: 0.7}),
                                      RH=70, post=balloon_post(hthin=0.7))}),
    "TtB": dict(base="Ttunggle", ko="뚱글 B 통통 튀기", adv=900, xform=bouncy_xform(rot=5.0),
                desc="Extra chubby, bouncy Hangul and tabular numerals for the MoneyCheck budgeting app.",
                weights={"Regular": dict(over=TT_B, RH=54),
                         "Bold": dict(over=TT_B_BOLD, RH=64)}),
    "MlA": dict(base="Malang", ko="말랑 A 탈네모 젤리", adv="prop", lsb=50,
                weights={"Regular": dict(over=ML_A, RH=41),
                         "Bold": dict(over=dict(ML_A, JONG_PEN=0.76), RH=52)}),
    "MlB": dict(base="Malang", ko="말랑 B 둥근 사각", adv=960, shift=30,
                desc="Soft rounded-square Hangul and tabular numerals for the MoneyCheck budgeting app.",
                weights={"Regular": dict(over=ML_B, RH=48, post=wide_post(1.06)),
                         "Bold": dict(over=ML_B_BOLD, RH=58, post=wide_post(1.06))}),
    "SsA": dict(base="Sseukssak", ko="쓱싹 A 펜 손글씨", adv=850, shift=-14, xform=hand_xform,
                desc="Upright pen-handwriting Hangul, Latin and numerals for the MoneyCheck budgeting app.",
                # 숫자·기호는 쓱싹의 손글씨 숫자 뼈대(s_zero 등)를 같은 펜 가공으로, 라틴은 같은 펜으로 다시 그린다.
                digits=dict(R={"Regular": 33, "Bold": 45}, process=lambda st: _pen_digits(st)),
                latin="new", latin_pen={"Regular": 32, "Bold": 44},
                weights={"Regular": dict(over=SS_A, RH=30, post=pen_post()),
                         "Bold": dict(over=SS_A, RH=42, post=pen_post())}),
    "SsB": dict(base="Sseukssak", ko="쓱싹 B 붓펜", adv=900,
                weights={"Regular": dict(over=SS_B, RH=42, post=brush_post(rise=5.0, thin=0.32, thick=1.3)),
                         "Bold": dict(over=SS_B, RH=52, post=brush_post(rise=5.0, thin=0.38, thick=1.25))}),
    "KgA": dict(base="Kongal", ko="콩알 A 픽셀", adv=900,
                desc="Round-pixel dot-matrix Hangul, Latin and numerals for the MoneyCheck budgeting app.",
                # 숫자·기호는 동글 숫자 뼈대를 같은 격자에 찍는다(손으로 찍은 5×7 콩알 숫자 대신).
                digits=dict(R={"Regular": 46, "Bold": 46}, process=lambda st: _pixel_digits(st), standard=True,
                            set=list(B.DIGITS)),
                latin="new",
                weights={"Regular": dict(over=KG_A, RH=40, post=pixel_post(dot=KG_DOT["Regular"]), dots=True),
                         "Bold": dict(over=KG_A, RH=40, post=pixel_post(dot=KG_DOT["Bold"]), dots=True)}),
    "KgB": dict(base="Kongal", ko="콩알 B 콩깍지", adv=900,
                weights={"Regular": dict(over=KG_B, RH=50, post=bean_post()),
                         "Bold": dict(over=KG_B, RH=60, post=bean_post(gap=1.75))}),
}


# ================================================================ 윤곽 만들기
def circle(cx, cy, rad, n=8):
    """원 = 정다각형 꼭짓점을 모두 off-curve 로(2차 B-스플라인). 시계 방향."""
    R = rad / math.cos(math.pi / n)
    return [(round(cx + R * math.cos(-2 * math.pi * k / n)), round(cy + R * math.sin(-2 * math.pi * k / n)))
            for k in range(n)]


PIXEL_N = 2.6      # 픽셀 모양: 초타원 지수(2 = 원, 클수록 네모). 둥근 네모 픽셀이라 같은 크기의 원보다 글자색이 진하다


def pixel_shape(cx, cy, rad, n=PIXEL_N, k=16):
    """둥근 네모 픽셀(초타원). 점을 모두 off-curve 로(2차 B-스플라인), 시계 방향."""
    f = 1 / math.cos(math.pi / k)
    out = []
    for i in range(k):
        a = -2 * math.pi * i / k + math.pi / k
        c, s_ = math.cos(a), math.sin(a)
        out.append((round(cx + f * rad * math.copysign(abs(c) ** (2 / n), c)),
                    round(cy + f * rad * math.copysign(abs(s_) ** (2 / n), s_))))
    return out


def dots_contours(strokes, r):
    return [pixel_shape(st[0][0], st[0][1], r * st[0][2]) for st in strokes]


_ORIG_RENDER = B.render_many


def render_any(jobs, dots=False, **kw):
    """점만 있는 일(콩알 픽셀)은 원으로 바로, 나머지는 SDF 엔진으로."""
    jobs = list(jobs)
    out = [None] * len(jobs)
    rest = []
    for i, (st, R, k) in enumerate(jobs):
        if dots and st and all(len(x) == 1 for x in st):
            out[i] = dots_contours(st, R)
        else:
            rest.append(i)
    if rest:
        for i, c in zip(rest, _ORIG_RENDER([jobs[i] for i in rest], **kw)):
            out[i] = c
    return out


def render_components(comps, names, dots):
    return render_any([comps[n] for n in names], dots)


def glyph_of(contours, dots=False):
    g = B.glyph_from_contours(contours)
    if dots and len(contours) > 1:
        from fontTools.ttLib.tables._g_l_y_f import flagOverlapSimple
        g.flags[0] |= flagOverlapSimple      # 겹치는 점(픽셀)들: 겹침 있는 단순 글리프
    g.recalcBounds(None)
    return g


def affine(m, p):
    a, b, c, d, e, f = m
    return (a * p[0] + c * p[1] + e, b * p[0] + d * p[1] + f)


def syl_matrix(opt, code):
    """음절 변환 (a, b, c, d, dx, dy) — 회전·크기는 음절 가운데(450, 376) 기준."""
    xf = opt.get("xform")
    if not xf:
        return (1, 0, 0, 1, 0, 0)
    ang, sc, dx, dy = xf(code)
    t = math.radians(ang)
    a, b, c, d = sc * math.cos(t), sc * math.sin(t), -sc * math.sin(t), sc * math.cos(t)
    cx, cy = 450, 376
    return (a, b, c, d, cx - (a * cx + c * cy) + dx, cy - (b * cx + d * cy) + dy)


def new_style(key, style):
    ws = OPTIONS[key]["weights"][style]
    over = dict(ws["over"])
    if ws.get("post"):
        over["POSTPROC"] = ws["post"]
    return over


def hangul_comps(key, style, W):
    W2 = dict(W, RH=OPTIONS[key]["weights"][style]["RH"])
    with H.use_style(new_style(key, style)):
        comps = H.components(W2)
    return comps, W2


def basic_for(key, style):
    """숫자·기호 (glyphs, metrics, cmap, W). 시안에 digits 가 있으면 새 가공으로 다시 그린다."""
    opt = OPTIONS[key]
    fam = opt["base"]
    spec = BF.FAMILIES[fam]
    d = opt.get("digits")
    if not d:
        return BF.basic_for(fam, style)
    import build_more as BM
    base = BM.FONTS[spec["more"]]
    tmp = dict(base, process=d["process"](style), digits=d.get("set") or base["digits"])
    if d.get("standard"):
        tmp.pop("glyphs", None)
    BM.FONTS["_redo"] = tmp
    dots = opt["weights"][style].get("dots")
    B.render_many = lambda jobs, **kw: render_any(jobs, dots, **kw)
    try:
        g, m, c = BM.basic_glyphs("_redo", style, hangul=False, overrides=dict(R=d["R"][style]))
    finally:
        B.render_many = _ORIG_RENDER
        del BM.FONTS["_redo"]
    if dots:
        for n in g:
            if g[n].numberOfContours > 1:
                from fontTools.ttLib.tables._g_l_y_f import flagOverlapSimple
                g[n].flags[0] |= flagOverlapSimple
    W = dict(base["weights"][style], **spec["hangul"][style][1])
    return g, m, c, W


def is_jamo_code(c):
    return 0x3131 <= c <= 0x318E


def build(key, style="Regular", codes=None, outdir=REDO, woff2=False, release=False):
    saved = (B.FIG_TOP, B.HAN_BOTTOM, B.HAN_TOP, B.BALL, B.MOCHI)
    try:
        return _build(key, style, codes, outdir, woff2, release)
    finally:
        B.FIG_TOP, B.HAN_BOTTOM, B.HAN_TOP, B.BALL, B.MOCHI = saved
        B.render_many = _ORIG_RENDER


def _build(key, style, codes, outdir, woff2, release):
    t0 = time.perf_counter()
    opt = OPTIONS[key]
    fam = opt["base"]
    spec = BF.FAMILIES[fam]
    hstyle, _ = spec["hangul"][style]
    dots = opt["weights"][style].get("dots")
    glyphs, metrics, cmap, W = basic_for(key, style)
    W2 = dict(W, RH=opt["weights"][style]["RH"])
    nstyle = new_style(key, style)
    import latin as L
    # 라틴·기호: 바탕 가족 지금 모양(기본) 또는 새 펜(latin="new"). 호환 자모는 늘 새 한글 모양.
    saved_pen = dict(L.PEN)
    if opt.get("latin_pen"):
        L.PEN[(fam, style)] = opt["latin_pen"][style]
    try:
        with H.use_style(nstyle if opt.get("latin") == "new" else hstyle):
            extra = L.extra_glyphs(fam, style, W, dict(cmap))
    finally:
        L.PEN.clear()
        L.PEN.update(saved_pen)
    with H.use_style(nstyle):
        jamo = {n: e for n, *e in L.extra_glyphs(fam, style, W2, dict(cmap)) if any(map(is_jamo_code, e[2]))}
    extra = [(n, *jamo[n]) if n in jamo else (n, job, adv, cs) for n, job, adv, cs in extra]
    jobs = [(n, job) for n, job, _, _ in extra if job is not None]
    rendered = dict(zip([n for n, _ in jobs], render_any([j for _, j in jobs], dots)))
    jshift = opt.get("shift", 0) if isinstance(opt["adv"], int) else 0
    for n, job, adv, cs in extra:
        if n in rendered:
            contours = rendered[n]
            if n in jamo and isinstance(opt["adv"], int):      # 호환 자모는 음절과 같은 폭·자리
                contours = [[(x + jshift, y) for x, y in c] for c in contours]
                adv = opt["adv"]
            g = glyph_of(contours, dots)
            metrics[n] = (adv, g.xMin)
        else:
            g = TTGlyphPen(None).glyph()
            metrics[n] = (adv, 0)
        glyphs[n] = g
        for c in cs:
            cmap[c] = n

    codes = sorted(set(codes)) if codes else list(range(0xAC00, 0xD7A4))
    comps, _ = hangul_comps(key, style, W)
    need = {n for c in codes for n in H.comp_names(c)}
    names = [n for n in H.component_order() if n in need]
    t1 = time.perf_counter()
    done = render_components(comps, names, dots)
    t_render = time.perf_counter() - t1
    pts = {}
    for n, contours in zip(names, done):
        g = glyph_of(contours, dots)
        glyphs[n] = g
        metrics[n] = (900, g.xMin)
        pts[n] = [p for c in contours for p in c]
    for code in codes:
        parts = H.comp_names(code)
        m = syl_matrix(opt, code)
        if opt["adv"] == "prop":
            xs = [affine(m, p)[0] for n in parts for p in pts[n]]
            lsb = opt.get("lsb", 50)
            shift = lsb - min(xs)
            adv = int(round(max(xs) - min(xs) + 2 * lsb))
        else:
            shift, adv = opt.get("shift", 0), opt["adv"]
        m = (m[0], m[1], m[2], m[3], int(round(m[4] + shift)), int(round(m[5])))
        pen = TTGlyphPen(glyphs)
        for p in parts:
            pen.addComponent(p, m)
        g = pen.glyph()
        g.components[0].flags |= BF.OVERLAP_COMPOUND
        name = "uni%04X" % code
        glyphs[name] = g
        metrics[name] = (adv, 0)
        cmap[code] = name

    if release:
        ps, family, family_ko, version, desc = spec["ps"], spec["family"], spec["ko"], RELEASE_VERSION, opt["desc"]
    else:
        ps = "MoneyCheckRedo" + key
        family, family_ko, version = "MoneyCheck Redo " + key, "머니체크 시안 " + opt["ko"], "0.100"
        desc = "Draft Hangul direction %s (%s) for MoneyCheck." % (key, fam)
    font = B.make_font(style, glyphs, metrics, cmap, version=version, description=desc,
                       keep_names=False, family=family, family_ko=family_ko, ps_prefix=ps)
    # 왼쪽 여백(lsb)을 실제 윤곽(합성은 변환 뒤)의 xMin 으로 맞춘다.
    glyf, hmtx = font["glyf"], font["hmtx"]
    for n in font.getGlyphOrder():
        g = glyf[n]
        if g.isComposite() or g.numberOfContours > 0:
            g.recalcBounds(glyf)
            hmtx[n] = (hmtx[n][0], g.xMin)
    os.makedirs(outdir, exist_ok=True)
    ttf = os.path.join(outdir, "%s-%s.ttf" % (ps, style))
    font.save(ttf)
    if woff2:
        from fontTools.ttLib import TTFont
        f2 = TTFont(ttf, recalcTimestamp=False)
        f2.flavor = "woff2"
        f2.save(ttf[:-4] + ".woff2")
    return ttf, dict(total=time.perf_counter() - t0, render=t_render, comps=len(names), syllables=len(codes))


RELEASE_VERSION = "3.000"
RELEASE = {"Ttunggle": "TtB", "Malang": "MlB", "Sseukssak": "SsA", "Kongal": "KgA"}   # 고른 시안(2026-12-13)
RELEASE_DIR = os.path.join(REDO, "release")


# ================================================================ 견본
TEXTS = ["이번 달 지출 3,250,000원", "등록된 내역이 없어요.", "점심 식비 12,800원 · 카페",
         "다음 달 예산을 정해 보세요", "뷁 쀍 똠 앍 읊 핥 꿻 맑음"]
LIST_ROWS = [("점심 식비", "카페 · 12월 13일", "-12,800원"), ("이번 달 월급", "급여 · 12월 10일", "+3,250,000원"),
             ("편의점 간식", "생활 · 12월 9일", "-4,500원")]
FONTS_FOR = {"뚱글": ["TtA", "TtB"], "말랑": ["MlA", "MlB"], "쓱싹": ["SsA", "SsB"], "콩알": ["KgA", "KgB"]}
ORDER = ["TtA", "TtB", "MlA", "MlB", "SsA", "SsB", "KgA", "KgB"]


def sample_codes():
    s = "".join(TEXTS) + "".join("".join(r) for r in LIST_ROWS) + "한눈에보기동글"
    return sorted({ord(c) for c in s if 0xAC00 <= ord(c) <= 0xD7A3})


def css_faces(keys):
    dongle = "file://" + os.path.join(OUT, "MoneyCheckDongle-Regular.woff2")
    out = f"@font-face {{ font-family: RefDongle; src: url('{dongle}') format('woff2'); }}\n"
    out += ".Dongle { font-family: RefDongle, 'Apple SD Gothic Neo'; }\n"
    for k in keys:
        u = "file://" + os.path.join(REDO, "MoneyCheckRedo%s-Regular.ttf" % k)
        out += (f"@font-face {{ font-family: R{k}; src: url('{u}') format('truetype'); }}\n"
                f".{k} {{ font-family: R{k}, 'Apple SD Gothic Neo'; }}\n")
    return out


HEAD = """<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
html, body { margin: 0; background: #fff; color: #1d1d1f; }
body { width: 800px; padding: 20px 24px 28px; box-sizing: border-box; font-family: "Apple SD Gothic Neo", sans-serif; }
h1 { font-size: 16px; font-weight: 700; margin: 0 0 4px; }
p.note { font-size: 11px; color: #6e6e73; margin: 0 0 12px; line-height: 1.5; }
.sz { margin: 14px 0 4px; font: 600 11px -apple-system; color: #0a84ff; }
.row { display: flex; align-items: baseline; white-space: nowrap; overflow: hidden; }
.tag { font: 10px/1.2 -apple-system, sans-serif; color: #8e8e93; width: 112px; flex: none; }
.tag b { color: #1d1d1f; font-weight: 600; }
.grp { margin-bottom: 6px; padding-bottom: 4px; border-bottom: 1px solid #f0f0f2; }
.card { border: 1px solid #e5e5ea; border-radius: 12px; padding: 2px 12px; width: 330px; }
.li { display: flex; justify-content: space-between; align-items: center; padding: 7px 0; border-bottom: 1px solid #f2f2f7; }
.li:last-child { border-bottom: 0; }
.li .t { font-size: 17px; line-height: 1.25; }
.li .s { font-size: 12px; color: #8e8e93; line-height: 1.3; }
.li .a { font-size: 17px; }
.li .a.plus { color: #0a84ff; }
.lists { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; }
.lt { font: 10px -apple-system; color: #8e8e93; margin: 2px 0 3px; }
"""


def label(k):
    if k == "Dongle":
        return "<b>동글</b> (기준)"
    ko = OPTIONS[k]["ko"]
    fam, ab, *rest = ko.split(" ")
    return f"<b>{fam} {ab}</b> {' '.join(rest)}"


def write_page(name, title, note, body, keys):
    os.makedirs(SHEET, exist_ok=True)
    path = os.path.join(SHEET, name + ".html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(HEAD + css_faces(keys) + "</style></head><body>"
                + f"<h1>{html.escape(title)}</h1><p class=note>{note}</p>" + body + "</body></html>")
    return path


def font_sheet(fam):
    keys = FONTS_FOR[fam]
    rows = ["Dongle"] + keys
    body = ""
    for px in (15, 17, 22, 34):
        body += f"<div class=sz>{px}px</div>"
        for t in TEXTS:
            body += "<div class=grp>"
            for k in rows:
                body += (f"<div class=row style='font-size:{px}px;line-height:1.38'><span class=tag>{label(k)}</span>"
                         f"<span class={k}>{html.escape(t)}</span></div>")
            body += "</div>"
    note = ("맨 위 줄은 승인된 동글(그대로). A·B 는 새 방향 시안 — 숫자·라틴은 지금 " + fam +
            " 것을 그대로 썼다(나중에 맞춤). 보통 굵기만.")
    return write_page({"뚱글": "1-ttunggle", "말랑": "2-malang", "쓱싹": "3-sseukssak", "콩알": "4-kongal"}[fam],
                      f"{fam} 다시 그리기 시안 — A · B (동글과 비교)", note, body, keys)


def overview_sheet():
    rows = ["Dongle"] + ORDER
    body = ""
    for px in (17, 28):
        body += f"<div class=sz>{px}px</div>"
        for t in TEXTS[:2]:
            body += "<div class=grp>"
            for k in rows:
                body += (f"<div class=row style='font-size:{px}px;line-height:1.36'><span class=tag>{label(k)}</span>"
                         f"<span class={k}>{html.escape(t)}</span></div>")
            body += "</div>"
    body += "<div class=sz>앱 목록 (제목·금액 17px, 보조 12px)</div><div class=lists>"
    for k in rows:
        body += f"<div><div class=lt>{label(k)}</div><div class='card {k}'>"
        for t, s, a in LIST_ROWS:
            body += (f"<div class=li><div><div class=t>{html.escape(t)}</div><div class=s>{html.escape(s)}</div></div>"
                     f"<div class='a{' plus' if a.startswith('+') else ''}'>{html.escape(a)}</div></div>")
        body += "</div></div>"
    body += "</div>"
    return write_page("0-overview", "한눈에 — 동글 + 새 시안 8개 (뚱글·말랑·쓱싹·콩알 × A/B)",
                      "17px·28px 문장, 그리고 앱 목록 모형. 숫자·라틴은 각 가족의 지금 모양.", body, ORDER)


JS = """
import { chromium } from %r;
const files = JSON.parse(process.argv[2]);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
for (const f of files) {
  await page.goto('file://' + f);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.screenshot({ path: f.replace(/\\.html$/, '.png'), fullPage: true });
  console.log(f.replace(/\\.html$/, '.png'));
}
await browser.close();
"""


def shoot(files):
    js = os.path.join(SHEET, "_render.mjs")
    with open(js, "w") as f:
        f.write(JS % PLAYWRIGHT)
    subprocess.run(["node", js, json.dumps(files)], check=True)


DESK_NAMES = {"0-overview": "0-한눈에", "1-ttunggle": "1-뚱글-A풍선-B통통튀기", "2-malang": "2-말랑-A탈네모젤리-B둥근사각",
              "3-sseukssak": "3-쓱싹-A펜손글씨-B붓펜", "4-kongal": "4-콩알-A픽셀-B콩깍지"}


def comps(keys=None, sheets=True, copy=False):
    codes = sample_codes()
    for k in keys or ORDER:
        ttf, st = build(k, "Regular", codes)
        print(k, os.path.basename(ttf), {a: (round(b, 2) if isinstance(b, float) else b) for a, b in st.items()})
    if sheets:
        files = [overview_sheet()] + [font_sheet(f) for f in FONTS_FOR]
        shoot(files)
        if copy:
            os.makedirs(DESKTOP, exist_ok=True)
            for f in files:
                base = os.path.basename(f)[:-5]
                shutil.copy(f[:-5] + ".png", os.path.join(DESKTOP, DESK_NAMES[base] + ".png"))
                print("copied", DESK_NAMES[base])


# ================================================================ 최종 비교 견본 (새 글꼴 4종 + 동글)
FINAL_FAMS = [("Dongle", "동글"), ("Ttunggle", "뚱글"), ("Malang", "말랑"), ("Sseukssak", "쓱싹"), ("Kongal", "콩알")]
FINAL_TEXTS = ["이번 달 지출 3,250,000원", "등록된 내역이 없어요. ㅋㅋ ㅠㅠ", "iCloud OK · 12:30 +5% (₩4,500)"]


def final_sheet(folder=None):
    folder = folder or RELEASE_DIR
    css = ""
    for fam, _ in FINAL_FAMS:
        for st in ("Regular", "Bold"):
            src = os.path.join(OUT if fam == "Dongle" else folder, f"MoneyCheck{fam}-{st}.woff2")
            css += (f"@font-face {{ font-family: N{fam}{st}; src: url('file://{src}') format('woff2'); }}\n"
                    f".{fam}-{st} {{ font-family: N{fam}{st}, 'Apple SD Gothic Neo'; }}\n")
    body = ""
    for px in (17, 28):
        body += f"<div class=sz>{px}px</div>"
        for t in FINAL_TEXTS:
            body += "<div class=grp>"
            for fam, ko in FINAL_FAMS:
                for st in ("Regular", "Bold"):
                    tag = f"<b>{ko}</b> {'보통' if st == 'Regular' else '굵게'}"
                    body += (f"<div class=row style='font-size:{px}px;line-height:1.36'><span class=tag>{tag}</span>"
                             f"<span class={fam}-{st}>{html.escape(t)}</span></div>")
            body += "</div>"
    body += "<div class=sz>앱 목록 (제목·금액 17px 굵게/보통, 보조 12px)</div><div class=lists>"
    for fam, ko in FINAL_FAMS:
        body += f"<div><div class=lt><b>{ko}</b></div><div class='card {fam}-Regular'>"
        for t, sub, amt in LIST_ROWS:
            body += (f"<div class=li><div><div class='t {fam}-Bold'>{html.escape(t)}</div><div class=s>{html.escape(sub)}"
                     f"</div></div><div class='a{' plus' if amt.startswith('+') else ''}'>{html.escape(amt)}</div></div>")
        body += "</div></div>"
    body += "</div>"
    os.makedirs(SHEET, exist_ok=True)
    path = os.path.join(SHEET, "5-final.html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(HEAD + css + "</style></head><body><h1>새 글꼴 5종 — 동글(그대로) · 뚱글 · 말랑 · 쓱싹 · 콩알</h1>"
                "<p class=note>뚱글 = 통통 튀기, 말랑 = 둥근 사각, 쓱싹 = 펜 손글씨(숫자·라틴 새로), "
                "콩알 = 픽셀(숫자·라틴 새로). 보통/굵게, 17·28px, 앱 목록 모형.</p>" + body + "</body></html>")
    return path


# ================================================================ 점검 (check_font.py 의 새 글꼴판)
def check_release(ttf, ref_dir=None):
    """새 글꼴 점검. check_font.py 와 같은 항목을 보되, 음절 합성은 '구성 모두 같은 변환·오프셋'을 허용한다
    (뚱글 통통 튀기·쓱싹 손글씨는 음절마다 회전·오르내림, 말랑 둥근 사각은 가로 이동)."""
    import io
    import subprocess
    from fontTools import subset
    from fontTools.ttLib import TTFont
    fails = []

    def check(ok, msg):
        print(("  OK   " if ok else "  FAIL ") + msg)
        if not ok:
            fails.append(msg)

    def sig(glyf, n):
        g = glyf[n]
        if not g.isComposite():
            return None
        return tuple((c.glyphName, c.x, c.y, c.flags & BF.OVERLAP_COMPOUND,
                      tuple(map(tuple, c.transform)) if hasattr(c, "transform") else None) for c in g.components)

    woff2 = ttf[:-4] + ".woff2"
    f = TTFont(ttf)
    glyf, cmap, order = f["glyf"], f.getBestCmap(), f.getGlyphOrder()
    fam, style = f["name"].getDebugName(1), f["name"].getDebugName(2)
    print(f"{os.path.basename(ttf)}: glyphs {len(order)}, {os.path.getsize(ttf):,} B; "
          f"{os.path.basename(woff2)} {os.path.getsize(woff2):,} B")
    print("1. cmap")
    want = list(range(0x20, 0x7F)) + [0xA0, 0xB7, 0xD7, 0xF7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D,
                                      0x2022, 0x2026, 0x20A9, 0x2192, 0x2212] + list(range(0x3131, 0x3164))
    check(all(c in cmap for c in range(0xAC00, 0xD7A4)), "한글 11,172자 모두 있음")
    miss = [hex(c) for c in want if c not in cmap]
    check(not miss, f"ASCII + 기호 15자 + 호환 자모 51자 ({miss[:6]})")
    empty = [hex(c) for c in want if c not in (0x20, 0xA0) and c in cmap and glyf[cmap[c]].numberOfContours == 0]
    check(not empty, f"빈 글리프 없음 ({empty[:6]})")
    print("2. 합성 구조")
    used, bad = set(), []
    for c in range(0xAC00, 0xD7A4):
        g = glyf[cmap[c]]
        if not g.isComposite() or not 2 <= len(g.components) <= 3:
            bad.append((c, "합성 아님/구성 수"))
            continue
        tr = {(comp.x, comp.y, tuple(map(tuple, comp.transform)) if hasattr(comp, "transform") else None)
              for comp in g.components}
        if len(tr) != 1:
            bad.append((c, "구성마다 변환 다름"))
        for i, comp in enumerate(g.components):
            used.add(comp.glyphName)
            if comp.glyphName not in glyf.glyphs or glyf[comp.glyphName].isComposite():
                bad.append((c, "구성 없음/중첩 " + comp.glyphName))
            if (i == 0) != bool(comp.flags & BF.OVERLAP_COMPOUND):
                bad.append((c, "OVERLAP_COMPOUND 위치"))
    check(not bad, f"음절 합성 규칙 위반 {len(bad)}건 {bad[:3]}")
    check(len(used) == 344, f"쓰인 구성 글리프 {len(used)}개 (기대 344)")
    check(not [n for n in used if glyf[n].numberOfContours <= 0], "빈 구성 글리프 없음")
    first = order.index(cmap[0xAC00])
    check(max(order.index(n) for n in used) < first and order[first:] == [cmap[c] for c in range(0xAC00, 0xD7A4)],
          "글리프 순서: … → 구성 → 음절(코드 순서)")
    check(order[0] == ".notdef" and f["post"].formatType == 3.0 and f["maxp"].maxComponentDepth == 1,
          ".notdef 0번, post 형식 3, maxComponentDepth 1")
    print("3. 윤곽 범위 (winAscent 950 / winDescent 320 안)")
    ymax = max((glyf[n].yMax, n) for n in order if hasattr(glyf[n], "yMax"))
    ymin = min((glyf[n].yMin, n) for n in order if hasattr(glyf[n], "yMin"))
    check(ymax[0] <= 950 and ymin[0] >= -320, f"yMax {ymax}, yMin {ymin}")
    lsb_bad = [n for n in order if hasattr(glyf[n], "xMin") and f["hmtx"][n][1] != glyf[n].xMin]
    check(not lsb_bad, f"hmtx lsb = xMin ({lsb_bad[:3]})")
    print("4. TTF ↔ WOFF2 왕복, 부분 글꼴")
    w = TTFont(woff2)
    wg = w["glyf"]
    check(w.flavor == "woff2" and w.getGlyphOrder() == order, "WOFF2 글리프 순서 같음")
    diff = [n for n in order if sig(glyf, n) != sig(wg, n)]
    check(not diff, f"합성 구조 같음 (다름 {len(diff)})")
    sd = [n for n in order if not glyf[n].isComposite() and
          glyf[n].getCoordinates(glyf)[0] != wg[n].getCoordinates(wg)[0]]
    check(not sd, f"단순 글리프 좌표 같음 (다름 {len(sd)})")
    sample = "이번 달 지출 3,250,000원 ㅋㅋ ㅠㅠ iCloud"
    opts = subset.Options()
    opts.flavor = "woff2"
    sf = TTFont(ttf)
    sub = subset.Subsetter(opts)
    sub.populate(text=sample)
    sub.subset(sf)
    buf = io.BytesIO()
    sf.save(buf)
    rc = TTFont(io.BytesIO(buf.getvalue())).getBestCmap()
    check({ord(ch) for ch in sample} <= set(rc), f"부분 글꼴 ({len(buf.getvalue()):,} B)")
    print("5. 이름·메트릭 = 지금 저장소 글꼴")
    ps = f["name"].getDebugName(6)
    rel = "MoneyCheck/Fonts/" + os.path.basename(ttf)
    r = subprocess.run(["git", "-C", ROOT, "show", "HEAD:" + rel], capture_output=True)
    if r.returncode != 0:
        check(False, "저장소에 옛 글꼴 없음 " + rel)
    else:
        o = TTFont(io.BytesIO(r.stdout))
        for i in (1, 2, 4, 6, 16, 17):
            check(o["name"].getDebugName(i) == f["name"].getDebugName(i), f"name {i}: {f['name'].getDebugName(i)}")
        for tag, attrs in (("hhea", ("ascent", "descent", "lineGap")),
                           ("OS/2", ("sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent",
                                     "usWinDescent", "usWeightClass", "fsSelection")),
                           ("head", ("unitsPerEm", "macStyle"))):
            bad = [a for a in attrs if getattr(o[tag], a) != getattr(f[tag], a)]
            check(not bad, f"{tag} 같음 {bad}")
        oc = o.getBestCmap()
        dig = [o["hmtx"][oc[0x30 + i]][0] for i in range(10)]
        check(dig == [f["hmtx"][cmap[0x30 + i]][0] for i in range(10)] and len(set(dig)) == 1,
              f"숫자 고정폭 그대로 ({dig[0]})")
    check(f["name"].getDebugName(5) == "Version " + RELEASE_VERSION, f["name"].getDebugName(5))
    print("결과:", "모두 통과" if not fails else f"실패 {len(fails)}건")
    return fails


def release(keys=None, styles=("Regular", "Bold")):
    out = []
    for fam, key in RELEASE.items():
        if keys and key not in keys and fam not in keys:
            continue
        for st in styles:
            ttf, info = build(key, st, None, RELEASE_DIR, woff2=True, release=True)
            print(os.path.basename(ttf), {a: (round(b, 1) if isinstance(b, float) else b) for a, b in info.items()},
                  "woff2 %d B" % os.path.getsize(ttf[:-4] + ".woff2"), flush=True)
            out.append(ttf)
    return out


if __name__ == "__main__":
    args = sys.argv[1:] or ["comps"]
    if args[0] == "comps":
        keys = [a for a in args[1:] if a in OPTIONS] or None
        comps(keys, sheets="nosheet" not in args, copy="copy" in args)
    elif args[0] == "sheets":
        files = [overview_sheet()] + [font_sheet(f) for f in FONTS_FOR]
        shoot(files)
    elif args[0] == "release":
        release([a for a in args[1:]] or None)
    elif args[0] == "final":
        f = final_sheet()
        shoot([f])
        if "copy" in args:
            os.makedirs(DESKTOP, exist_ok=True)
            shutil.copy(f[:-5] + ".png", os.path.join(DESKTOP, "5종-새로-비교.png"))
    elif args[0] == "check":
        import glob
        allf = []
        for t in sorted(glob.glob(os.path.join(RELEASE_DIR, "*.ttf"))):
            allf += check_release(t)
            print()
        sys.exit(1 if allf else 0)
    elif args[0] == "build":
        key, styles = args[1], args[2:] or ["Regular"]
        for st in styles:
            ttf, info = build(key, st, None, os.path.join(REDO, "full"), woff2=True)
            print(ttf, info)


def debug_sheet(keys=None, px=64):
    keys = keys or ORDER
    body = ""
    for k in ["Dongle"] + keys:
        body += f"<div class=lt>{label(k)}</div>"
        for t in (TEXTS[4], TEXTS[1], TEXTS[3]):
            body += f"<div class={k} style='font-size:{px}px;line-height:1.25;white-space:nowrap'>{html.escape(t)}</div>"
    return write_page("9-debug", "확대 점검", "", body, keys)
