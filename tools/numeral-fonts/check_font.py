#!/usr/bin/env python3
"""build_full.py 결과 점검.

1. cmap 이 한글 음절 11,172자(U+AC00~D7A3)를 모두 덮는다.
2. 음절은 모두 합성 글리프: 구성 2~3개, 오프셋 (0,0), 변형 없음, 첫 구성에 OVERLAP_COMPOUND,
   참조하는 구성 글리프가 모두 있고 단순 글리프(중첩 합성 없음)다. 구성 글리프 344개가 모두 쓰인다.
3. TTF ↔ WOFF2 왕복: 글리프 수, 글리프 순서, 합성 구조(구성 이름·오프셋·플래그)가 같다.
4. fontTools.subset 으로 "이번 달 지출 3,250,000원동글" 부분 글꼴(woff2)을 만들고 다시 연다.
5. 숫자 전용 글꼴(build_font.py·build_more.py)을 다시 빌드하면 저장소 파일과 바이트까지 같다.
   전체판 숫자는 같은 뼈대를 더 가는 펜(build_full.FULL_DIGIT_PEN)으로 그린 것이고 고정폭은 그대로다.
   패밀리·PostScript 이름, 세로 메트릭이 그대로다. 버전은 2.000.

실행: python check_font.py [ttf 경로]
"""
import io
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fontTools import subset
from fontTools.ttLib import TTFont

import build_font as BF  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OLD = os.path.join(ROOT, "web", "public", "fonts", "numerals", "MoneyCheckDongle-Regular.ttf")
OVERLAP_COMPOUND = 0x0400
SAMPLE = "이번 달 지출 3,250,000원동글"

fails = []


def check(ok, msg):
    print(("  OK   " if ok else "  FAIL ") + msg)
    if not ok:
        fails.append(msg)


def comp_sig(glyf, name):
    g = glyf[name]
    if not g.isComposite():
        return None
    return tuple((c.glyphName, c.x, c.y, c.flags & OVERLAP_COMPOUND, hasattr(c, "transform"))
                 for c in g.components)


NUMERAL_DONE = []
NUMERAL_REF = "fe00e3d"   # 숫자 전용 글꼴 8종(web woff·ttf, iOS ttf)이 함께 들어 있는 마지막 커밋


def numeral_identity():
    """숫자 전용 글꼴(build_font.py / build_more.py)을 다시 빌드하면 저장소 파일과 바이트까지 같아야 한다."""
    NUMERAL_DONE.append(True)
    import tempfile
    import build_font as BF
    import build_more as BM
    tmp = tempfile.mkdtemp(prefix="mcfont-")
    for st in ("Regular", "Bold"):
        BF.build(st, tmp)
    saved = (BF.FIG_TOP, BF.HAN_BOTTOM, BF.HAN_TOP, BF.BALL)   # build_more 는 이 전역값을 바꾼다
    for key in BM.FONTS:
        for st in ("Regular", "Bold"):
            BM.build(key, st, tmp)
    BF.FIG_TOP, BF.HAN_BOTTOM, BF.HAN_TOP, BF.BALL = saved
    # 숫자 전용 글꼴이 마지막으로 그대로 들어 있던 커밋(NUMERAL_REF)과 비교한다.
    # 그 뒤 통합 커밋(3d5c707)에서 iOS MoneyCheck/Fonts 의 동글은 한글 전체판으로 바뀌었다.
    import subprocess
    nd, ns, bad = 0, 0, []
    for fn in sorted(os.listdir(tmp)):
        for rel in ("web/public/fonts/numerals/" + fn, "MoneyCheck/Fonts/" + fn):
            r = subprocess.run(["git", "-C", ROOT, "show", NUMERAL_REF + ":" + rel], capture_output=True)
            if r.returncode != 0:
                continue
            nd += 1
            with open(os.path.join(tmp, fn), "rb") as b:
                same = r.stdout == b.read()
            ns += same
            if not same:
                bad.append(rel)
    check(nd > 0 and ns == nd, f"숫자 전용 글꼴 다시 빌드 = 커밋된 저장소 파일 (바이트 동일 {ns}/{nd}) {bad}")


def main(ttf):
    fails.clear()
    woff2 = ttf[:-4] + ".woff2"
    f = TTFont(ttf)
    glyf, cmap, order = f["glyf"], f.getBestCmap(), f.getGlyphOrder()
    print(f"{os.path.basename(ttf)}: glyphs {len(order)}, {os.path.getsize(ttf):,} B; "
          f"{os.path.basename(woff2)} {os.path.getsize(woff2):,} B")

    print("1. cmap")
    missing = [c for c in range(0xAC00, 0xD7A4) if c not in cmap]
    check(not missing, f"한글 11,172자 모두 있음 (빠짐 {len(missing)})")

    print("2. 합성 구조")
    fam = f["name"].getDebugName(1)
    style = f["name"].getDebugName(2) or "Regular"
    bouncy = fam != "MoneyCheck Dongle"      # 뚱글: 음절마다 같은 작은 dy 허용
    used, bad, dys = set(), [], set()
    for c in range(0xAC00, 0xD7A4):
        g = glyf[cmap[c]]
        if not g.isComposite() or not 2 <= len(g.components) <= 3:
            bad.append((c, "합성 아님/구성 수")); continue
        offs = {(comp.x, comp.y) for comp in g.components}
        if len(offs) != 1:
            bad.append((c, "구성마다 오프셋 다름"))
        for i, comp in enumerate(g.components):
            used.add(comp.glyphName)
            if comp.glyphName not in glyf.glyphs:
                bad.append((c, "구성 없음 " + comp.glyphName))
            elif glyf[comp.glyphName].isComposite():
                bad.append((c, "중첩 합성"))
            dys.add(comp.y)
            if comp.x != 0 or hasattr(comp, "transform") or (comp.y != 0 and not bouncy) or abs(comp.y) > 16:
                bad.append((c, "오프셋/변형"))
            if (i == 0) != bool(comp.flags & OVERLAP_COMPOUND):
                bad.append((c, "OVERLAP_COMPOUND 위치"))
    check(not bad, f"음절 합성 규칙 위반 {len(bad)}건" + (f" 예: {bad[:3]}" if bad else "")
          + f" (세로 오프셋 종류 {sorted(dys)})"),
    empty = [n for n in used if glyf[n].numberOfContours <= 0]
    check(len(used) == 344, f"쓰인 구성 글리프 {len(used)}개 (기대 344)")
    check(not empty, f"빈 구성 글리프 {len(empty)}개")
    first_syl = order.index(cmap[0xAC00])
    comp_idx = sorted(order.index(n) for n in used)
    check(comp_idx[-1] < first_syl and order[first_syl:] == [cmap[c] for c in range(0xAC00, 0xD7A4)],
          "글리프 순서: … → 구성 → 음절(코드 순서)")
    check(order[0] == ".notdef", ".notdef 가 0번")
    check(f["post"].formatType == 3.0, "post 형식 3 (글리프 이름 저장 안 함)")
    check(f["maxp"].maxComponentDepth == 1, f"maxComponentDepth {f['maxp'].maxComponentDepth}")

    print("3. TTF ↔ WOFF2 왕복")
    w = TTFont(woff2)
    check(w.flavor == "woff2", "WOFF2 형식")
    check(len(w.getGlyphOrder()) == len(order), f"글리프 수 {len(w.getGlyphOrder())} = {len(order)}")
    wg = w["glyf"]
    diff = [n for n in order if comp_sig(glyf, n) != comp_sig(wg, n)]
    ncomp = sum(1 for n in order if glyf[n].isComposite())
    check(not diff, f"합성 글리프 {ncomp}개 구조 동일 (다름 {len(diff)})")
    simple_diff = [n for n in order if not glyf[n].isComposite() and
                   glyf[n].getCoordinates(glyf)[0] != wg[n].getCoordinates(wg)[0]]
    check(not simple_diff, f"단순 글리프 좌표 동일 (다름 {len(simple_diff)})")
    buf = io.BytesIO()
    w.flavor = None
    w.save(buf)
    back = TTFont(io.BytesIO(buf.getvalue()))
    check(len(back.getGlyphOrder()) == len(order), "WOFF2 → TTF 로 다시 저장해도 글리프 수 같음")

    print("4. 부분 글꼴")
    opts = subset.Options()
    opts.flavor = "woff2"
    s = subset.Subsetter(opts)
    sf = TTFont(ttf)
    s.populate(text=SAMPLE)
    s.subset(sf)
    buf = io.BytesIO()
    sf.save(buf)
    re = TTFont(io.BytesIO(buf.getvalue()))
    rc = re.getBestCmap()
    need = {ord(ch) for ch in SAMPLE if ch != " " or 0x20 in cmap}
    check(need <= set(rc), f"부분 글꼴 열림, cmap {len(rc)}자 모두 있음 ({len(buf.getvalue()):,} B)")
    rg = re["glyf"]
    okc = all(cn.glyphName in rg.glyphs for ch in SAMPLE if 0xAC00 <= ord(ch) <= 0xD7A3
              for cn in rg[rc[ord(ch)]].components)
    check(okc, "부분 글꼴에 음절의 구성 글리프 포함")

    print("5. 숫자·이름·메트릭")
    if not NUMERAL_DONE:
        numeral_identity()
    # 5b. 전체판 숫자: 같은 뼈대를 전체판 펜(build_full.FULL_DIGIT_PEN)으로 그린 것과 같고, 폭(고정폭)은 옛것과 같다.
    import build_full as BFU
    key = fam.replace("MoneyCheck ", "")
    if os.path.basename(os.path.dirname(os.path.abspath(ttf))) == "alt" and key + "Alt" in BFU.FAMILIES:
        key += "Alt"      # 견본 비교용 대안(out/alt/)
    spec = BFU.FAMILIES[key]
    over = spec["digits"].get(style)
    saved = (BF.FIG_TOP, BF.HAN_BOTTOM, BF.HAN_TOP, BF.BALL, BF.MOCHI)
    exp, exp_m, exp_c, _ = BFU.basic_for(key, style)
    BF.FIG_TOP, BF.HAN_BOTTOM, BF.HAN_TOP, BF.BALL, BF.MOCHI = saved
    codes = sorted(exp_c)
    same = [c for c in codes if c in cmap and
            exp[exp_c[c]].compile(None) == glyf[cmap[c]].compile(glyf) and
            exp_m[exp_c[c]][0] == f["hmtx"][cmap[c]][0]]
    check(len(same) == len(codes),
          f"전체판 숫자·기호 {len(codes)}자 = {key} {style} 숫자 펜 {over} 판 ({len(same)})")
    old_path = os.path.join(os.path.dirname(OLD), (spec.get("more") and spec["ps"] or "MoneyCheckDongle")
                            + "-" + style + ".ttf")
    if os.path.exists(old_path):
        o = TTFont(old_path)
        oc = o.getBestCmap()
        digits = [ord(ch) for ch in "0123456789"]
        check(all(o["hmtx"][oc[c]][0] == f["hmtx"][cmap[c]][0] for c in digits),
              f"숫자 고정폭 그대로 ({f['hmtx'][cmap[0x30]][0]})")
        for tag, attrs in (("hhea", ("ascent", "descent", "lineGap")),
                           ("OS/2", ("sTypoAscender", "sTypoDescender", "sTypoLineGap",
                                     "usWinAscent", "usWinDescent", "sCapHeight")),
                           ("head", ("unitsPerEm",))):
            for a in attrs:
                check(getattr(o[tag], a) == getattr(f[tag], a), f"{tag}.{a} = {getattr(f[tag], a)}")
        check(f["name"].getDebugName(2) == style, f"name 2: {style}")
        check(f["name"].getDebugName(6) == spec["ps"] + "-" + style, f"name 6: {f['name'].getDebugName(6)}")
        check(fam == spec["family"], f"name 1: {fam}")
    else:
        check(False, "옛 숫자 글꼴 없음: " + OLD)
    check(abs(f["head"].fontRevision - 2.0) < 1e-6 and f["name"].getDebugName(5) == "Version 2.000",
          f"버전 {f['name'].getDebugName(5)}")
    old_won = TTFont(OLD)["glyf"][TTFont(OLD).getBestCmap()[0xC6D0]] if os.path.exists(OLD) else None
    check(glyf[cmap[0xC6D0]].isComposite() and old_won is not None and not old_won.isComposite(),
          "원·년·월·일·건·만·억은 합성판으로 교체됨")

    if 0x41 in cmap:
        print("6. 라틴·기호·호환 자모")
        want = list(range(0x20, 0x7F)) + [0xA0, 0xB7, 0xD7, 0xF7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D,
                                          0x2022, 0x2026, 0x20A9, 0x2192, 0x2212] + list(range(0x3131, 0x3164))
        miss = [hex(c) for c in want if c not in cmap]
        check(not miss, f"ASCII 전부 + 기호 15자 + 호환 자모 51자 있음 (빠짐 {miss[:8]})")
        empty = [hex(c) for c in want if c not in (0x20, 0xA0) and c in cmap and glyf[cmap[c]].numberOfContours == 0]
        check(not empty, f"빈 글리프 없음 ({empty[:8]})")
        caps = glyf[cmap[0x48]]
        capt = f["OS/2"].sCapHeight
        check(abs(caps.yMax - capt) <= 8, f"대문자 H 높이 {caps.yMax} ≈ {capt}")
        xg = glyf[cmap[0x78]]
        check(abs(xg.yMax - round(capt * 0.7)) <= 14, f"x 높이 {xg.yMax} ≈ {round(capt * 0.7)}")
        pg = glyf[cmap[0x70]]
        check(abs(pg.yMin + 200) <= 12, f"p 디센더 {pg.yMin} ≈ -200")
    print()
    print("결과:", "모두 통과" if not fails else f"실패 {len(fails)}건")
    return 1 if fails else 0


if __name__ == "__main__":
    paths = sys.argv[1:] or [os.path.join(HERE, "out", "MoneyCheckDongle-Regular.ttf")]
    rc = 0
    for path in paths:
        rc |= main(path)
        print()
    sys.exit(rc)
