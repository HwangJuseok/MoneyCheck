#!/usr/bin/env python3
"""Build "MoneyCheck Jua": the free Jua font (주아, the default 글꼴) with equal-width digits and a few added symbols.

Jua has proportional digits ("1" is 411 units wide, "4" is 628) and no tnum feature, so amounts in a list do not line
up. This script makes a modified copy where the ten digits 0–9 share one advance width (DIGIT_ADVANCE) and each digit's
outline is moved horizontally so it sits in the middle of the new width. Nothing else changes: every other glyph,
the hinting programs (fpgm / prep / cvt, the digits' own instructions only refer to point numbers), the kerning
(no pair involves a digit) and the vertical metrics stay as they are. DSIG is dropped (the signature no longer
matches).

It also adds the symbols the app's text uses that Jua lacks (· … • − – — × ÷ → ₩ 「 」 ⌫, see draw_symbols), drawn from
Jua's own dot / hyphen / W and its stroke weight, appended after the existing glyphs so those keep their ids and bytes.

Licensing: Jua is under the SIL Open Font License 1.1 with no Reserved Font Name (OFL.txt next to this script), so a
modified version may keep the name; it is still renamed to "MoneyCheck Jua" (PostScript "MoneyCheckJua-Regular") so it
can never clash with an original Jua installed on the same device. The copyright and license records are kept and the
description (name ID 10) says what was changed.

Source: Jua-Regular.ttf next to this script, the official file from github.com/google/fonts (ofl/jua), sha1 below.

    python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli skia-pathops
    /tmp/fontvenv/bin/python tools/jua-tabular/build.py

Output:
    web/public/fonts/jua/MoneyCheckJua-Regular-v3.woff2   (web, styles/juaFont.css, preloaded by index.html)
    MoneyCheck/Fonts/MoneyCheckJua-Regular.ttf            (iOS, BundledHandmadeFonts.registerAll)

The web file name carries REVISION because /fonts/ files are cached for 30 days (vercel.json): bump it (and the
references: styles/juaFont.css, index.html, data/fontLoader.ts and their tests) whenever the output changes. The output
is byte-for-byte reproducible (the head timestamp is kept from the source).
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

import pathops
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.O_S_2f_2 import intersectUnicodeRanges

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SOURCE = HERE / "Jua-Regular.ttf"
SOURCE_SHA1 = "0059e52db6ed95edb14d63b57973bcc7fb0d71a8"
# The web file name carries the build revision: /fonts/ files are cached for 30 days (vercel.json), so a changed font
# must be served under a new URL.
REVISION = 3
WEB_OUT = ROOT / "web" / "public" / "fonts" / "jua" / f"MoneyCheckJua-Regular-v{REVISION}.woff2"
IOS_OUT = ROOT / "MoneyCheck" / "Fonts" / "MoneyCheckJua-Regular.ttf"

DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
# Original advances: 1 = 411 … 4 = 628, widest ink 550 (4). 600 keeps at least 25 units on each side of every digit
# without making the narrow ones (1) look stranded.
DIGIT_ADVANCE = 600

FAMILY = "MoneyCheck Jua"
POSTSCRIPT = "MoneyCheckJua-Regular"
DESCRIPTION = (
    "Modified version of Jua (Copyright 2018 The BM JUA Project Authors) by MoneyCheck: the digits 0-9 have one "
    "common advance width (tabular figures), the symbols U+00B7 U+00D7 U+00F7 U+2013 U+2014 U+2022 U+2026 U+20A9 "
    "U+2192 U+2212 U+232B U+300C U+300D are added (drawn from Jua's own dot, hyphen and W or with its stroke weight) "
    "and the font is renamed. Licensed under the SIL Open Font License 1.1."
)


def check_source() -> None:
    digest = hashlib.sha1(SOURCE.read_bytes()).hexdigest()
    if digest != SOURCE_SHA1:
        sys.exit(f"{SOURCE.name}: sha1 {digest} is not the expected official file ({SOURCE_SHA1})")


def make_tabular(font: TTFont) -> None:
    glyf = font["glyf"]
    hmtx = font["hmtx"]
    for name in DIGITS:
        glyph = glyf[name]
        if glyph.isComposite():
            sys.exit(f"{name} is a composite glyph; this script only moves simple outlines")
        glyph.recalcBounds(glyf)
        ink = glyph.xMax - glyph.xMin
        if ink > DIGIT_ADVANCE:
            sys.exit(f"{name}: ink width {ink} is wider than DIGIT_ADVANCE {DIGIT_ADVANCE}")
        new_lsb = round((DIGIT_ADVANCE - ink) / 2)
        dx = new_lsb - glyph.xMin
        coords = glyph.coordinates
        coords.translate((dx, 0))
        glyph.recalcBounds(glyf)
        hmtx[name] = (DIGIT_ADVANCE, glyph.xMin)


# ---- symbols Jua lacks ----
#
# The app's text uses a few symbols Jua does not have (tools/jua-tabular/audit_glyphs.mjs lists them); without them the
# next font of the stack (a thin gothic) draws them in the middle of a heavy rounded line. They are drawn here from
# Jua's own outlines (period dot, hyphen, W) or as round-capped strokes of Jua's stroke weight, on Jua's vertical
# metrics: the math axis of + and - (y 400), the cap / digit height (~715) and the bracket top / bottom (773 / -67).
# Strokes are united with skia-pathops (no overlapping contours) and written as TrueType quadratic outlines, clockwise,
# without hinting instructions. They are appended after the existing glyphs, so every original glyph keeps its id and
# its bytes.

AXIS = 400  # centre of Jua's + (151..642) and - (336..471)
OPERATOR_STROKE = 112  # the arms of Jua's + (106 / 115)
STROKE = 124  # Jua's hyphen (131), | (132), l (131), = (128)
PLUS_INK = (41, 494)  # Jua's + spans x 41..494 (advance 545)


def _path() -> pathops.Path:
    return pathops.Path()


def _stroke(points: list[tuple[float, float]], width: float, closed: bool = False) -> pathops.Path:
    """A polyline drawn with a round pen (round caps and joins), like Jua's soft stroke ends."""
    path = _path()
    path.moveTo(*points[0])
    for point in points[1:]:
        path.lineTo(*point)
    if closed:
        path.close()
    path.stroke(width, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    path.convertConicsToQuads()
    return path


def _circle(cx: float, cy: float, r: float) -> pathops.Path:
    k = 0.5522847498 * r
    path = _path()
    path.moveTo(cx + r, cy)
    path.cubicTo(cx + r, cy + k, cx + k, cy + r, cx, cy + r)
    path.cubicTo(cx - k, cy + r, cx - r, cy + k, cx - r, cy)
    path.cubicTo(cx - r, cy - k, cx - k, cy - r, cx, cy - r)
    path.cubicTo(cx + k, cy - r, cx + r, cy - k, cx + r, cy)
    path.close()
    return path


def _glyph_path(font: TTFont, name: str, transform=(1, 0, 0, 1, 0, 0)) -> pathops.Path:
    """One of Jua's own outlines as a path (optionally moved / scaled)."""
    path = _path()
    font.getGlyphSet()[name].draw(TransformPen(path.getPen(), transform))
    return path


def _stretched(
    font: TTFont, name: str, split_x: float, extra: float, dx: float = 0, y_scale: float = 1, y_centre: float = 0
) -> pathops.Path:
    """A glyph cut at split_x and pulled apart by extra units (the round ends keep their shape), optionally made
    thinner around y_centre."""
    glyf = font["glyf"]
    coords, end_points, flags = glyf[name].getCoordinates(glyf)
    path = _path()
    pen = path.getPen()
    start = 0
    for end in end_points:
        pts = [
            (x + (extra if x >= split_x else 0) + dx, y_centre + (y - y_centre) * y_scale)
            for x, y in coords[start : end + 1]
        ]
        on = [bool(f & 1) for f in flags[start : end + 1]]
        # rotate so the contour starts on an on-curve point
        first = on.index(True)
        pts, on = pts[first:] + pts[:first], on[first:] + on[:first]
        pen.moveTo(pts[0])
        offs: list[tuple[float, float]] = []
        for pt, is_on in list(zip(pts, on))[1:] + [(pts[0], True)]:
            if is_on:
                if offs:
                    pen.qCurveTo(*offs, pt)
                    offs = []
                else:
                    pen.lineTo(pt)
            else:
                offs.append(pt)
        pen.closePath()
        start = end + 1
    return path


def _clean(path: pathops.Path) -> pathops.Path:
    """Overlaps removed, outer contours clockwise (TrueType)."""
    return pathops.simplify(path, fix_winding=True, keep_starting_points=False, clockwise=True)


def _union(*paths: pathops.Path) -> pathops.Path:
    # each part is cleaned first so all run the same way (a clockwise Jua outline plus a counter-clockwise stroke
    # would cancel where they overlap)
    result = _path()
    for path in paths:
        result.addPath(_clean(path))
    return _clean(result)


def _period_centre(font: TTFont) -> tuple[float, float]:
    glyph = font["glyf"]["period"]
    return (glyph.xMin + glyph.xMax) / 2, (glyph.yMin + glyph.yMax) / 2


def _dot(font: TTFont, cx: float, cy: float, scale: float = 1.0) -> pathops.Path:
    px, py = _period_centre(font)
    return _glyph_path(font, "period", (scale, 0, 0, scale, cx - px * scale, cy - py * scale))


def draw_symbols(font: TTFont) -> list[tuple[int, str, pathops.Path, int]]:
    """(code point, glyph name, outline, advance width) for every added symbol."""
    hyphen = font["glyf"]["hyphen"]  # x 40..439, y 336..471, round ends, flat middle (154..350)
    hyphen_split = 250
    hyphen_ink = hyphen.xMax - hyphen.xMin
    plus_mid = (PLUS_INK[0] + PLUS_INK[1]) / 2
    symbols: list[tuple[int, str, pathops.Path, int]] = []

    # · middle dot: Jua's period dot, lifted to the middle of the Hangul / digit height
    symbols.append((0x00B7, "periodcentered", _dot(font, 135, 350), 270))

    # … three period dots on the baseline (the period's own centre is y 0.5), a little more open than "..." (period
    # advance 200)
    baseline_dot_y = _period_centre(font)[1]
    dots = [_dot(font, 120 + i * 240, baseline_dot_y) for i in range(3)]
    symbols.append((0x2026, "ellipsis", _union(*dots), 720))

    # • bullet: a larger round dot on the middle of the text
    symbols.append((0x2022, "bullet", _union(_dot(font, 200, 360, 1.7)), 400))

    # − minus: Jua's hyphen pulled out to the span of its + and centred in the digit width (600), so 3 − 5 lines up;
    # made as thin as the + arm (the hyphen is 135 units high) and moved onto the + arm (y 400)
    minus_ink = PLUS_INK[1] - PLUS_INK[0]
    extra = minus_ink - hyphen_ink
    hyphen_mid = (hyphen.yMin + hyphen.yMax) / 2
    minus = _stretched(
        font, "hyphen", hyphen_split, extra, (600 - minus_ink) / 2 - hyphen.xMin,
        y_scale=OPERATOR_STROKE / (hyphen.yMax - hyphen.yMin), y_centre=hyphen_mid,
    )
    minus = minus.transform(1, 0, 0, 1, 0, AXIS - hyphen_mid)
    symbols.append((0x2212, "minus", _union(minus), 600))

    # – en dash / — em dash: the hyphen (same height and thickness) pulled out to the en / em width, 40 units of
    # side bearing like the hyphen
    for codepoint, name, advance in ((0x2013, "endash", 600), (0x2014, "emdash", 1000)):
        dash = _stretched(font, "hyphen", hyphen_split, advance - 2 * hyphen.xMin - hyphen_ink)
        symbols.append((codepoint, name, _union(dash), advance))

    # × multiply: two crossing strokes of the + weight, in the + width
    r = OPERATOR_STROKE / 2
    d = 140
    cx = 545 / 2
    symbols.append((0x00D7, "multiply", _union(
        _stroke([(cx - d, AXIS - d), (cx + d, AXIS + d)], OPERATOR_STROKE),
        _stroke([(cx - d, AXIS + d), (cx + d, AXIS - d)], OPERATOR_STROKE),
    ), 545))

    # ÷ divide: the + arm with two period-size dots
    symbols.append((0x00F7, "divide", _union(
        _stroke([(PLUS_INK[0] + r, AXIS), (PLUS_INK[1] - r, AXIS)], OPERATOR_STROKE),
        _circle(plus_mid, AXIS + 180, 62),
        _circle(plus_mid, AXIS - 180, 62),
    ), 545))

    # → arrow: shaft and head with round ends and a round tip
    s = STROKE / 2
    tip = 720 - s
    head = 200
    symbols.append((0x2192, "arrowright", _union(
        _stroke([(60 + s, AXIS - 30), (tip, AXIS - 30)], STROKE),
        _stroke([(tip - head, AXIS - 30 + head), (tip, AXIS - 30), (tip - head, AXIS - 30 - head)], STROKE),
    ), 780))

    # ₩ won: Jua's W with two bars
    bar = 72
    symbols.append((0x20A9, "won", _union(
        _glyph_path(font, "W"),
        _stroke([(20 + bar / 2, 300), (777 - bar / 2, 300)], bar),
        _stroke([(20 + bar / 2, 460), (777 - bar / 2, 460)], bar),
    ), 797))

    # 「 」 corner brackets: half width like Jua's [ ] (advance 473, y -67..773), drawn with Jua's stroke
    top, bottom = 773 - s, -67 + s
    left_corner = _stroke([(130 + s, 230), (130 + s, top), (420 - s, top)], STROKE)
    right_corner = _stroke([(340 - s, 480), (340 - s, bottom), (50 + s, bottom)], STROKE)
    symbols.append((0x300C, "uni300C", _union(left_corner), 470))
    symbols.append((0x300D, "uni300D", _union(right_corner), 470))

    # ⌫ erase to the left: a key outline pointing left with an × inside, at the digit height
    k = 90
    low, high, mid_y = 70, 650, 360
    left, shoulder, right = 60 + k / 2, 330, 960 - k / 2
    xc, xd = 640, 110
    symbols.append((0x232B, "uni232B", _union(
        _stroke([(left, mid_y), (shoulder, high), (right, high), (right, low), (shoulder, low)], k, closed=True),
        _stroke([(xc - xd, mid_y - xd), (xc + xd, mid_y + xd)], k),
        _stroke([(xc - xd, mid_y + xd), (xc + xd, mid_y - xd)], k),
    ), 1020))
    return symbols


def add_symbols(font: TTFont) -> None:
    glyf = font["glyf"]
    hmtx = font["hmtx"]
    order = list(font.getGlyphOrder())
    cmap_tables = [t for t in font["cmap"].tables if t.isUnicode()]
    added: set[int] = set()
    for codepoint, name, path, advance in draw_symbols(font):
        if name in glyf or any(codepoint in t.cmap for t in cmap_tables):
            sys.exit(f"{name} (U+{codepoint:04X}) is already in the font")
        pen = TTGlyphPen(None)
        path.draw(Cu2QuPen(pen, max_err=1.0, reverse_direction=False))
        glyph = pen.glyph()
        glyph.recalcBounds(glyf)
        order.append(name)
        font.setGlyphOrder(order)
        glyf.glyphOrder = order
        glyf[name] = glyph
        hmtx[name] = (advance, glyph.xMin)
        for table in cmap_tables:
            table.cmap[codepoint] = name
        added.add(codepoint)
    os2 = font["OS/2"]
    os2.setUnicodeRanges(os2.getUnicodeRanges() | intersectUnicodeRanges(added))


def rename(font: TTFont) -> None:
    names = font["name"]
    version = names.getDebugName(5) or "Version 1.001"
    values = {
        1: FAMILY,
        2: "Regular",
        3: f"{version.removeprefix('Version ')}-r{REVISION};MCJ;{POSTSCRIPT}",
        4: f"{FAMILY} Regular",
        5: f"{version}; MoneyCheck r{REVISION}: tabular digits, added symbols",
        6: POSTSCRIPT,
        10: DESCRIPTION,
    }
    names.names = [n for n in names.names if n.nameID not in (16, 17, 18, 21, 22)]
    for name_id, value in values.items():
        names.removeNames(nameID=name_id)
        names.setName(value, name_id, 3, 1, 0x409)
        names.setName(value, name_id, 1, 0, 0)


def main() -> None:
    check_source()
    font = TTFont(SOURCE, recalcTimestamp=False)  # keep the source date: same input, same bytes
    make_tabular(font)
    add_symbols(font)
    rename(font)
    if "DSIG" in font:
        del font["DSIG"]

    IOS_OUT.parent.mkdir(parents=True, exist_ok=True)
    font.flavor = None
    font.save(IOS_OUT)
    WEB_OUT.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(IOS_OUT, recalcTimestamp=False)
    font.flavor = "woff2"
    font.save(WEB_OUT)
    for path in (IOS_OUT, WEB_OUT):
        print(f"{path.relative_to(ROOT)}  {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
