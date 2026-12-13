#!/usr/bin/env python3
"""Build the tiny preview subsets of the downloadable 글자 스타일 fonts.

The 글꼴 settings rows (web FontStylePreviewRow, iOS FontStylePreviewRow) draw each style's name in that style's
font before the user picks it. The full fonts (명조체 = 고운바탕, Pretendard, 개구, 고운돋움, 도현, 감자꽃, 나눔펜,
하이멜로디, 해바라기, 베이글) are downloaded only on first pick, so each style ships a subset that holds only the glyphs of its own row name. (주아, the default 글꼴, ships
with the app in full since 2026-12-13, so it needs no preview subset.)

Run again whenever a row name changes (keep the labels below equal to web FONT_STYLE_LABELS / iOS AppFontStyle
rawValues; web/src/data/fontPreview.test.ts checks that the bundled files cover them):

    python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli
    /tmp/fontvenv/bin/python tools/preview-fonts/build_previews.py

Output (Regular weight only):
    web/public/fonts/preview/MCPreview-<Name>.woff2   (web, @font-face in web/src/styles/fontPreviews.css)
    MoneyCheck/Fonts/MCPreview-<Name>.ttf|otf         (iOS, registered by FontStylePreview.registerAll)
    plus the OFL texts of the source fonts next to them.

Licensing: all are SIL OFL 1.1. Pretendard declares the Reserved Font Name "Pretendard" and Nanum Pen the names
"Nanum, Naver Nanum, …", so a modified version (a subset) may not use those names (Pretendard's subset is "MC Preview Clean
Gothic", Nanum Pen's "MC Preview Pen Script"); the others declare none. For consistency every subset gets a new family name,
"MC Preview <Name>" (PostScript "MCPreview-<Name>"), and keeps the source copyright / license name records.
"""

from __future__ import annotations

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
SOURCE_DIR = ROOT / "web" / "public" / "fonts"
# The original TTFs of the fonts MoneyCheck serves in a modified form (tools/free-fonts/build.py) live there, not under
# web/public/fonts; the previews are always cut from the originals.
ORIGINALS_DIR = ROOT / "tools" / "free-fonts" / "src"
WEB_OUT = SOURCE_DIR / "preview"
IOS_OUT = ROOT / "MoneyCheck" / "Fonts"

# style key (web FontStyle) → (source file, row label, new family name part)
STYLES = {
    "serif": ("gowunbatang/GowunBatang-Regular.ttf", "명조체", "GowunBatang"),
    # Pretendard reserves the name "Pretendard" (OFL RFN): the subset is "MC Preview Clean Gothic".
    "pretendard": ("pretendard/Pretendard-Regular.otf", "Pretendard", "CleanGothic"),
    "gaegu": ("gaegu/Gaegu-Regular.ttf", "개구", "Gaegu"),
    "gowundodum": ("gowundodum/GowunDodum-Regular.ttf", "고운돋움", "GowunDodum"),
    # added 2026-12-13 (official TTFs from github.com/google/fonts, ofl/<name>)
    "dohyeon": ("dohyeon/DoHyeon-Regular.ttf", "도현", "DoHyeon"),
    "gamjaflower": ("gamjaflower/GamjaFlower-Regular.ttf", "감자꽃", "GamjaFlower"),
    # Nanum Pen reserves the names "Nanum, Naver Nanum, …" (OFL RFN): the subset must not carry "Nanum".
    "nanumpen": ("nanumpenscript/NanumPenScript-Regular.ttf", "펜 손글씨", "PenScript"),
    "himelody": ("himelody/HiMelody-Regular.ttf", "하이멜로디", "HiMelody"),
    "sunflower": ("sunflower/Sunflower-Medium.ttf", "해바라기", "Sunflower"),
    "bagel": ("bagelfatone/BagelFatOne-Regular.ttf", "베이글", "BagelFatOne"),
}

# web file name suffix of previews rebuilt after their first deploy (30-day cache): 펜 손글씨 row label (2026-12-13)
WEB_NAME_SUFFIX = {"PenScript": "-v2"}

# family name part → spaced family name (the rest are single words)
SPACED = {
    "CleanGothic": "Clean Gothic",
    "GowunDodum": "Gowun Dodum",
    "GowunBatang": "Gowun Batang",
    "DoHyeon": "Do Hyeon",
    "GamjaFlower": "Gamja Flower",
    "PenScript": "Pen Script",
    "HiMelody": "Hi Melody",
    "BagelFatOne": "Bagel Fat One",
}

# name records kept from the source: copyright, family/style/unique/full/version/PostScript, license text + URL
KEPT_NAME_IDS = [0, 1, 2, 3, 4, 5, 6, 13, 14]


def source_path(source: str) -> Path:
    original = ORIGINALS_DIR / source
    return original if original.exists() else SOURCE_DIR / source


def family_name(part: str) -> str:
    return "MC Preview " + SPACED.get(part, part)


def rename(font: TTFont, part: str, source_family: str) -> None:
    family = family_name(part)
    postscript = f"MCPreview-{part}"
    names = font["name"]
    values = {
        1: family,
        2: "Regular",
        3: f"{postscript};preview subset",
        4: family,
        6: postscript,
        10: f"Subset of {source_family} (SIL Open Font License 1.1) for the MoneyCheck font style preview.",
    }
    # Drop typographic family names that would still carry the source (Reserved) name.
    names.names = [n for n in names.names if n.nameID not in (16, 17, 18, 21, 22)]
    for name_id, value in values.items():
        names.removeNames(nameID=name_id)
        names.setName(value, name_id, 3, 1, 0x409)  # Windows, Unicode BMP, en-US
        names.setName(value, name_id, 1, 0, 0)  # Mac Roman, English
    if "CFF " in font:
        cff = font["CFF "].cff
        top = cff[cff.fontNames[0]]
        cff.fontNames[0] = postscript
        top.FullName = family
        top.FamilyName = family
        top.Weight = "Regular"
    if "OS/2" in font:
        font["OS/2"].achVendID = "MCPV"


def build(style: str) -> list[Path]:
    source, label, part = STYLES[style]
    text = label
    font = TTFont(source_path(source))
    cmap = font.getBestCmap()
    missing = sorted({c for c in text if ord(c) not in cmap and not c.isspace()})
    if missing:
        sys.exit(f"{source}: no glyph for {missing!r}")
    source_family = font["name"].getDebugName(1) or part

    options = subset.Options()
    options.name_IDs = KEPT_NAME_IDS
    options.name_languages = ["*"]
    options.hinting = False
    options.layout_features = ["kern", "liga", "ccmp", "locl", "calt"]
    options.notdef_outline = True
    options.recalc_bounds = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    rename(font, part, source_family)

    written: list[Path] = []
    WEB_OUT.mkdir(parents=True, exist_ok=True)
    # Served files are cached for 30 days: a rebuilt preview gets a new web name (WEB_NAME_SUFFIX).
    web_path = WEB_OUT / f"MCPreview-{part}{WEB_NAME_SUFFIX.get(part, '')}.woff2"
    font.flavor = "woff2"
    font.save(web_path)
    written.append(web_path)

    font.flavor = None
    ext = "otf" if font.sfntVersion == "OTTO" else "ttf"
    ios_path = IOS_OUT / f"MCPreview-{part}.{ext}"
    font.save(ios_path)
    written.append(ios_path)
    return written


def write_licenses() -> list[Path]:
    """One combined OFL notice per output folder (the iOS bundle is flat, so OFL.txt would clash)."""
    parts = [
        "Preview subsets of the downloadable font styles (MC Preview …).\n"
        "Each is a modified version (glyph subset, renamed) of the font below, under the SIL Open Font License 1.1.\n"
        "Generated by tools/preview-fonts/build_previews.py.\n"
    ]
    for style, (source, _label, part) in STYLES.items():
        ofl = (SOURCE_DIR / source).parent / "OFL.txt"
        parts.append(f"\n===== MC Preview {part} (from {source}) =====\n\n" + ofl.read_text(encoding="utf-8").strip() + "\n")
    text = "".join(parts)
    paths = [WEB_OUT / "OFL.txt", IOS_OUT / "MCPreview-OFL.txt"]
    for path in paths:
        path.write_text(text, encoding="utf-8")
    return paths


def main() -> None:
    written: list[Path] = []
    for style in STYLES:
        written += build(style)
    written += write_licenses()
    for path in written:
        print(f"{path.relative_to(ROOT)}  {path.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
