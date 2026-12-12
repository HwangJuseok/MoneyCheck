#!/usr/bin/env python3
"""머니체크 한글 전체 글꼴(2.000): 동글(Dongle) · 뚱글(Ttunggle).

- 숫자·기호는 build_font.py 의 뼈대를 쓰되, 가족·굵기마다 펜(R)과 볼 크기를 따로 준다
  (숫자 전용 글꼴 build_font.py / build_more.py 의 기본값은 건드리지 않는다).
- 한글은 hangul.py 의 구성 글리프 344개를 TrueType 합성 글리프로 조립한다.
  첫 구성에 OVERLAP_COMPOUND, 중첩 없음. 동글은 오프셋 (0,0),
  뚱글은 음절마다 같은 작은 세로 오프셋(dy, 통통 튀는 느낌)을 모든 구성에 똑같이 준다.
- 라틴·기호·호환 자모는 latin.py (있으면) 에서 가져온다.
- 글리프 순서: .notdef → 기본(숫자·기호) → 라틴·기호·자모 → 구성 → 음절(코드 순서).

실행: python build_full.py [출력 폴더] [가족-굵기 ...]   (기본: Dongle-Regular)
예:   python build_full.py out Dongle-Regular Dongle-Bold Ttunggle-Regular
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_font as B  # noqa: E402
import hangul as H  # noqa: E402
from fontTools.pens.ttGlyphPen import TTGlyphPen  # noqa: E402

VERSION = "2.000"
OVERLAP_COMPOUND = 0x0400
# 동글 Regular 숫자 펜(전체판만). 숫자 전용 글꼴은 그대로.
FULL_DIGIT_PEN = {"Regular": dict(R=46)}

TTUNGGLE_STYLE = dict(
    RP_RAD=72, RL_RAD=50, SMILE=44, SMILE_MAX=0.12, TICK_LIFT=20,
    M_ASPECT=1.14, M_RAD=0.38, M_RAD_MAX=80, O_ASPECT=(1.16, 1.08), H_ASPECT=(1.45, 1.08),
    CURL=0.85, CURL_SWEEP=115, STEM_TRIM=(70, 90), BAR_TRIM=56, BALL_LONG=0.5,
    BALL_H=0.42, FILLET=1.05,
    BALLS=dict(cho_dense=0.24, jung_final=0.3, jong=0.18, jong_double=0.08),
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.94, 5: 0.94, 6: 0.94, 7: 0.82, 8: 0.82},
    JUNG_PEN={False: 1.0, True: 0.9}, MIX_PEN={False: 0.94, True: 0.84}, JONG_PEN=0.78,
)

DONGLE_BOLD_STYLE = dict(JONG_PEN=0.76, CHO_PEN={1: 0.9, 2: 0.9, 3: 0.9, 4: 0.86, 5: 0.86, 6: 0.86, 7: 0.78, 8: 0.78},
                         MIX_PEN={False: 0.86, True: 0.78})

FAMILIES = {
    "Dongle": dict(
        family="MoneyCheck Dongle", ko="머니체크 동글", ps="MoneyCheckDongle",
        desc="Cute rounded Hangul and tabular numerals for the MoneyCheck budgeting app.",
        digits={"Regular": FULL_DIGIT_PEN["Regular"], "Bold": dict(R=58)},
        hangul={"Regular": ({}, {}),           # (hangul.py 매개변수, WEIGHTS 덮어쓰기)
                "Bold": (DONGLE_BOLD_STYLE, dict(RH=54))},
        bounce=0, mochi=None),
    "Ttunggle": dict(
        family="MoneyCheck Ttunggle", ko="머니체크 뚱글", ps="MoneyCheckTtunggle",
        desc="Extra chubby, bouncy Hangul and tabular numerals for the MoneyCheck budgeting app.",
        digits={"Regular": dict(R=56, BALL=0.34)},
        hangul={"Regular": (TTUNGGLE_STYLE, dict(RH=48))},
        bounce=10, mochi=2.25),
}
FAMILIES["Ttunggle"]["digits"]["Bold"] = dict(R=70, BALL=0.3)
FAMILIES["Ttunggle"]["hangul"]["Bold"] = (dict(
    TTUNGGLE_STYLE, BALL_H=0.36,
    BALLS=dict(cho_dense=0.18, jung_final=0.24, jong=0.12, jong_double=0.06),
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.9, 5: 0.9, 6: 0.9, 7: 0.7, 8: 0.7},
    JUNG_PEN={False: 1.0, True: 0.8}, MIX_PEN={False: 0.9, True: 0.72}, JONG_PEN=0.66,
    FILLETS=dict(jong=0.7, cho_dense=0.8, jung_final=0.9)), dict(RH=62))

# 말랑: 마시멜로처럼 두툼하고 이음새가 크게 부푼 모양, 한글 상자를 조금 작게, 음절마다 통통 튐
MALANG_STYLE = dict(
    RP_RAD=80, RL_RAD=52, SMILE=30, SMILE_MAX=0.12, TICK_LIFT=14,
    M_ASPECT=1.16, M_RAD=0.4, M_RAD_MAX=90, O_ASPECT=(1.15, 1.08), H_ASPECT=(1.45, 1.08),
    CURL=0.0, STEM_TRIM=(56, 70), BAR_TRIM=46, BALL_LONG=1.0,
    BALL_H=0.1, FILLET=1.35, BALLS=dict(cho_dense=0.06, jung_final=0.08, jong=0.04, jong_double=0.0),
    CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.94, 5: 0.94, 6: 0.94, 7: 0.84, 8: 0.84},
    JUNG_PEN={False: 1.0, True: 0.92}, MIX_PEN={False: 0.94, True: 0.84}, JONG_PEN=0.8,
    GEOM=(0.94, 450, 376, -14), FILLETS=dict(jong=0.55, cho_dense=0.8, jung_final=1.0),
)
FAMILIES["Malang"] = dict(
    family="MoneyCheck Malang", ko="머니체크 말랑", ps="MoneyCheckMalang", more="Malang",
    desc="Puffy marshmallow Hangul and tabular numerals for the MoneyCheck budgeting app.",
    digits={"Regular": dict(R=52), "Bold": dict(R=66)},
    hangul={"Regular": (MALANG_STYLE, dict(RH=46)),
            "Bold": (dict(MALANG_STYLE, FILLET=1.25, FILLETS=dict(jong=0.45, cho_dense=0.65, jung_final=0.9),
                          CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.92, 5: 0.92, 6: 0.92, 7: 0.76, 8: 0.76},
                          JUNG_PEN={False: 1.0, True: 0.86}, MIX_PEN={False: 0.92, True: 0.78}, JONG_PEN=0.72),
                     dict(RH=55))},
    bounce=12, mochi=None)


# 쓱싹: 매직펜 손글씨. 구성 글리프 이름으로 시드를 정해 흔들림·필압을 주고 6도 기울임(build_more.sseuk_process).
def _sseuk_post(strokes, r, name):
    import build_more as BM
    return BM.sseuk_process(strokes, r, dict(name=name, kind="han"))[0]


SSEUK_STYLE = dict(
    RP_RAD=22, RL_RAD=18, SMILE=8, SMILE_MAX=0.05, TICK_LIFT=6, M_RAD=0.14, M_RAD_MAX=24,
    O_ASPECT=(1.4, 1.25), CURL=0.0, STEM_TRIM=(18, 26), BAR_TRIM=14, BALL_LONG=1.0,
    BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0), FILLET=0.3,
    POSTPROC=_sseuk_post,
)


# 콩알: 뼈대를 따라 동그란 구슬을 꿴다. pitch = 구슬 간격(펜 반지름 배수)
def _beads(pitch):
    def run(strokes, r, name):
        beads = []
        step = pitch * r
        for s in strokes:
            if len(s) == 1:
                cand = [s[0]]
            else:
                pts = B.resample(s)
                acc = [0.0]
                for a, b in zip(pts, pts[1:]):
                    acc.append(acc[-1] + B._dist(a, b))
                n = max(1, int(round(acc[-1] / step)))
                cand, j = [], 0
                for i in range(n + 1):
                    d = acc[-1] * i / n
                    while j < len(acc) - 2 and acc[j + 1] < d:
                        j += 1
                    a, b = pts[j], pts[j + 1]
                    seg = (acc[j + 1] - acc[j]) or 1e-9
                    t = min(1.0, max(0.0, (d - acc[j]) / seg))
                    cand.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.0))
            for p in cand:
                if all(B._dist(p, q) > 0.72 * step for q in beads):
                    beads.append(p)
        return [[(x, y, 1.0)] for x, y, _ in beads]
    return run


KONGAL_STYLE = dict(BALL_H=0.0, BALLS=dict(cho_dense=0.0, jung_final=0.0, jong=0.0, jong_double=0.0),
                    FILLET=0.25, POSTPROC=_beads(2.5), STEM_TRIM=(30, 40))
KONGAL_DENSE = dict(CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.95, 5: 0.95, 6: 0.95, 7: 0.85, 8: 0.85},
                    JUNG_PEN={False: 1.0, True: 0.92}, MIX_PEN={False: 0.95, True: 0.86}, JONG_PEN=0.82)

FAMILIES["Sseukssak"] = dict(
    family="MoneyCheck Sseukssak", ko="머니체크 쓱싹", ps="MoneyCheckSseukssak", more="Sseukssak",
    desc="Friendly marker-pen Hangul and tabular numerals for the MoneyCheck budgeting app.",
    digits={"Regular": dict(R=42), "Bold": dict(R=56)},
    hangul={"Regular": (SSEUK_STYLE, dict(RH=44)),
            "Bold": (dict(SSEUK_STYLE, CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.92, 5: 0.92, 6: 0.92, 7: 0.76, 8: 0.76},
                          JUNG_PEN={False: 1.0, True: 0.86}, MIX_PEN={False: 0.92, True: 0.78}, JONG_PEN=0.74),
                     dict(RH=54))},
    bounce=0, mochi=None)
FAMILIES["Kongal"] = dict(
    family="MoneyCheck Kongal", ko="머니체크 콩알", ps="MoneyCheckKongal", more="Kongal",
    desc="Candy-bead Hangul and tabular numerals for the MoneyCheck budgeting app.",
    digits={"Regular": dict(R=44), "Bold": dict(R=52)},
    # 크고 촘촘한 구슬(반지름 42, 간격 2.1r). 굵게는 구슬을 더 크게, 간격을 더 좁게.
    hangul={"Regular": (dict(KONGAL_STYLE, POSTPROC=_beads(2.1), FILLET=0.4, **KONGAL_DENSE), dict(RH=42)),
            "Bold": (dict(KONGAL_STYLE, POSTPROC=_beads(2.0), FILLET=0.45,
                          CHO_PEN={1: 1.0, 2: 1.0, 3: 1.0, 4: 0.94, 5: 0.94, 6: 0.94, 7: 0.8, 8: 0.8},
                          JUNG_PEN={False: 1.0, True: 0.9}, MIX_PEN={False: 0.94, True: 0.82}, JONG_PEN=0.78),
                     dict(RH=50))},
    bounce=0, mochi=None)


def bounce_dy(code, amp):
    """음절마다 정해진 작은 위아래 흔들림(-amp ~ +amp)."""
    if not amp:
        return 0
    k = ((code * 2654435761) >> 11) % 5
    return int(round((-1.0, -0.4, 0.2, 0.7, 1.0)[k] * amp))


def build(family="Dongle", style="Regular", outdir=None):
    """build_font 전역값(FIG_TOP 등)은 끝나면 되돌린다."""
    saved = (B.FIG_TOP, B.HAN_BOTTOM, B.HAN_TOP, B.BALL, B.MOCHI)
    try:
        return _build(family, style, outdir)
    finally:
        B.FIG_TOP, B.HAN_BOTTOM, B.HAN_TOP, B.BALL, B.MOCHI = saved


def basic_for(family, style):
    """가족의 숫자·기호 글리프(전체판 숫자 펜). (glyphs, metrics, cmap, W)"""
    spec = FAMILIES[family]
    hstyle, wover = spec["hangul"][style]
    if spec.get("more"):
        import build_more as BM
        W = dict(BM.FONTS[spec["more"]]["weights"][style], **wover)
        g, m, c = BM.basic_glyphs(spec["more"], style, hangul=False, overrides=spec["digits"].get(style))
        return g, m, c, W
    W = dict(B.WEIGHTS[style], **wover)
    if spec["mochi"]:
        B.MOCHI = spec["mochi"]
    g, m, c = B.basic_glyphs(style, hangul=False, overrides=spec["digits"].get(style))
    return g, m, c, W


def _build(family, style, outdir):
    spec = FAMILIES[family]
    outdir = outdir or os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
    if spec.get("subdir"):
        outdir = os.path.join(outdir, spec["subdir"])
    t0 = time.perf_counter()
    hstyle, wover = spec["hangul"][style]
    glyphs, metrics, cmap, W = basic_for(family, style)

    try:
        import latin as L
    except ImportError:
        L = None
    if L is not None and spec.get("latin", True):
        with H.use_style(hstyle):
            extra = L.extra_glyphs(family, style, W, cmap)
        jobs = [(n, job) for n, job, _, _ in extra if job is not None]
        rendered = dict(zip([n for n, _ in jobs], B.render_many([j for _, j in jobs])))
        for n, job, adv, codes in extra:
            if n in rendered:
                g = B.glyph_from_contours(rendered[n])
                g.recalcBounds(None)
                metrics[n] = (adv, g.xMin)
            else:
                g = TTGlyphPen(None).glyph()
                metrics[n] = (adv, 0)
            glyphs[n] = g
            for c in codes:
                cmap[c] = n

    with H.use_style(hstyle):
        comps = H.components(W)
    order = H.component_order()
    assert set(order) == set(comps), "구성 글리프 이름 불일치"
    done = B.render_many([comps[n] for n in order])
    xmin = {}
    for name, contours in zip(order, done):
        g = B.glyph_from_contours(contours)
        g.recalcBounds(None)
        glyphs[name] = g
        metrics[name] = (W["HADV"], g.xMin)
        xmin[name] = g.xMin

    for code in range(0xAC00, 0xD7A4):
        parts = H.comp_names(code)
        dy = bounce_dy(code, spec["bounce"])
        pen = TTGlyphPen(glyphs)
        for p in parts:
            pen.addComponent(p, (1, 0, 0, 1, 0, dy))
        g = pen.glyph()
        g.components[0].flags |= OVERLAP_COMPOUND
        name = "uni%04X" % code
        glyphs[name] = g
        metrics[name] = (W["HADV"], min(xmin[p] for p in parts))
        cmap[code] = name

    font = B.make_font(style, glyphs, metrics, cmap, version=VERSION, description=spec["desc"],
                       keep_names=False, family=spec["family"], family_ko=spec["ko"], ps_prefix=spec["ps"])
    ps = spec["ps"] + "-" + style
    os.makedirs(outdir, exist_ok=True)
    ttf = os.path.join(outdir, ps + ".ttf")
    font.save(ttf)
    from fontTools.ttLib import TTFont
    f2 = TTFont(ttf, recalcTimestamp=False)
    f2.flavor = "woff2"
    woff2 = os.path.join(outdir, ps + ".woff2")
    f2.save(woff2)
    return ttf, woff2, time.perf_counter() - t0


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else None
    targets = sys.argv[2:] or ["Dongle-Regular"]
    for tgt in targets:
        fam, st = tgt.split("-")
        ttf, woff2, secs = build(fam, st, out)
        s = B.STATS
        per = s["compute_s"] / s["computed"] if s["computed"] else 0
        print(f"built {ttf} ({os.path.getsize(ttf):,} B)")
        print(f"built {woff2} ({os.path.getsize(woff2):,} B)")
        print(f"time {secs:.1f}s; SDF jobs {s['jobs']}, cache hits {s['hits']}, computed {s['computed']}"
              f" ({per:.2f}s/glyph CPU)")
