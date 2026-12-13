#!/usr/bin/env python3
"""Build "MoneyCheck Jua": the free Jua font (주아, the default 글꼴) with equal-width digits.

Jua has proportional digits ("1" is 411 units wide, "4" is 628) and no tnum feature, so amounts in a list do not line
up. This script makes a modified copy where the ten digits 0–9 share one advance width (DIGIT_ADVANCE) and each digit's
outline is moved horizontally so it sits in the middle of the new width. Nothing else changes: every other glyph,
the hinting programs (fpgm / prep / cvt, the digits' own instructions only refer to point numbers), the kerning
(no pair involves a digit) and the vertical metrics stay as they are. DSIG is dropped (the signature no longer
matches).

Licensing: Jua is under the SIL Open Font License 1.1 with no Reserved Font Name (OFL.txt next to this script), so a
modified version may keep the name; it is still renamed to "MoneyCheck Jua" (PostScript "MoneyCheckJua-Regular") so it
can never clash with an original Jua installed on the same device. The copyright and license records are kept and the
description (name ID 10) says what was changed.

Source: Jua-Regular.ttf next to this script, the official file from github.com/google/fonts (ofl/jua), sha1 below.

    python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli
    /tmp/fontvenv/bin/python tools/jua-tabular/build.py

Output:
    web/public/fonts/jua/MoneyCheckJua-Regular.woff2   (web, styles/juaFont.css, preloaded by index.html)
    MoneyCheck/Fonts/MoneyCheckJua-Regular.ttf         (iOS, BundledHandmadeFonts.registerAll)

A new file name (not Jua-Regular.woff2) because /fonts/ files are cached for 30 days (vercel.json).
"""

from __future__ import annotations

import hashlib
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SOURCE = HERE / "Jua-Regular.ttf"
SOURCE_SHA1 = "0059e52db6ed95edb14d63b57973bcc7fb0d71a8"
WEB_OUT = ROOT / "web" / "public" / "fonts" / "jua" / "MoneyCheckJua-Regular.woff2"
IOS_OUT = ROOT / "MoneyCheck" / "Fonts" / "MoneyCheckJua-Regular.ttf"

DIGITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
# Original advances: 1 = 411 … 4 = 628, widest ink 550 (4). 600 keeps at least 25 units on each side of every digit
# without making the narrow ones (1) look stranded.
DIGIT_ADVANCE = 600

FAMILY = "MoneyCheck Jua"
POSTSCRIPT = "MoneyCheckJua-Regular"
DESCRIPTION = (
    "Modified version of Jua (Copyright 2018 The BM JUA Project Authors) by MoneyCheck: the digits 0-9 have one "
    "common advance width (tabular figures) and the font is renamed. Licensed under the SIL Open Font License 1.1."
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


def rename(font: TTFont) -> None:
    names = font["name"]
    version = names.getDebugName(5) or "Version 1.001"
    values = {
        1: FAMILY,
        2: "Regular",
        3: f"{version.removeprefix('Version ')};MCJ;{POSTSCRIPT}",
        4: f"{FAMILY} Regular",
        5: f"{version}; MoneyCheck tabular digits",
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
    font = TTFont(SOURCE)
    make_tabular(font)
    rename(font)
    if "DSIG" in font:
        del font["DSIG"]

    IOS_OUT.parent.mkdir(parents=True, exist_ok=True)
    font.flavor = None
    font.save(IOS_OUT)
    WEB_OUT.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(IOS_OUT)
    font.flavor = "woff2"
    font.save(WEB_OUT)
    for path in (IOS_OUT, WEB_OUT):
        print(f"{path.relative_to(ROOT)}  {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
