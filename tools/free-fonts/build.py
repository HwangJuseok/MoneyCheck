#!/usr/bin/env python3
"""Build MoneyCheck's modified copies of the downloadable free fonts (글꼴 setting).

Two modifications, applied per font (FONTS below):

1. Equal-width digits ("tabular"): 도현, 감자꽃, 나눔펜, 하이멜로디, 베이글 and 개구 have proportional digits and no
   tnum feature, so amounts in a list do not line up (web tabular-nums / iOS monospacedDigit do nothing without tnum).
   The ten digits 0-9 get one common advance width (digit_advance, per weight for 개구) and each outline is moved
   horizontally into the middle of it, the same method as tools/jua-tabular/build.py. Kerning pairs that involve a
   digit are removed (only 베이글 has some), so digit strings keep their width. Every other glyph, the hinting and the vertical metrics stay as they
   are. 해바라기 (Sunflower) already has equal digits (560) and is not modified.

2. iOS subset: the iOS app downloads a TrueType file on first pick (CTFontManager takes TTF / OTF, not WOFF2), and
   several of the originals are 3-13 MB. Each font whose original TTF is over 3 MB gets an iOS file that keeps only
   the 2,350 KS X 1001 Hangul syllables, the Hangul jamo / compatibility jamo, ASCII, Latin-1 and the common symbol
   blocks (KEPT_BLOCKS) the font has, plus every character of the app's own source text (app_characters), with the
   hinting removed (Core Text on iOS does not use TrueType hinting). Rare syllables (e.g. 똠) and other scripts are
   then drawn by the system font, the same way a missing glyph already falls back today. The web keeps full fonts
   (WOFF2 is small and the browser falls back per glyph anyway). A font that is both gets the digits first, then the
   subset (개구, 감자꽃, 나눔펜, 하이멜로디).

Licensing: all sources are SIL OFL 1.1 (OFL.txt next to each source). A subset or an edited font is a Modified
Version, so every output is renamed "MoneyCheck <Name>" (PostScript "MoneyCheck<Name>-<Style>"). 나눔펜 declares the
Reserved Font Names "Nanum, Naver Nanum, NanumGothic, …, NanumPen", so its name must not contain "Nanum": it is
"MoneyCheck Pen Script". The copyright (0), license (13, 14) and other records are kept; the description (10) says
what was changed and the version (5) is tagged.

Sources: tools/free-fonts/src/<dir>/<file>.ttf, the official files from github.com/google/fonts (ofl/<name>), sha1
checked below.

    python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli
    /tmp/fontvenv/bin/python tools/free-fonts/build.py           # build every output
    /tmp/fontvenv/bin/python tools/free-fonts/build.py --check   # build, then report digits / coverage / sizes

Output, file naming (served under web/public/fonts/<dir>/, cached 30 days, so a changed file always gets a new name):
    MoneyCheck<Name>-<Style>.woff2     web (data/fontLoader.ts WEB_FONTS), full glyph set, only for fonts with tabular
                                       digits; subset-only fonts keep serving the original WOFF2
    MoneyCheck<Name>-<Style>-ios.ttf   iOS download (Services/FontDownloadManager.swift): the subset if the font is
                                       subset for iOS, otherwise the same full font as the WOFF2
    An iOS file whose content changed after it was first served gets a revision tag before "-ios" (ios_tag):
    개구's first iOS file was the subset only, the one with equal digits is MoneyCheckGaegu-<Style>-v2-ios.ttf.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import re
import sys
from dataclasses import dataclass
from pathlib import Path

from fontTools import subset
from fontTools.misc.timeTools import timestampFromString
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = HERE / "src"
OUT = ROOT / "web" / "public" / "fonts"

DIGIT_CHARS = "0123456789"
# head.modified of every output: fixed, so the same sources always give byte-identical files
BUILD_TIMESTAMP = timestampFromString("Sun Dec 13 00:00:00 2026")


@dataclass(frozen=True)
class Face:
    file: str  # source file name in src/<dir>/
    sha1: str
    style: str  # "Regular" / "Bold" (name ID 2 of the source)
    # common advance of 0-9 for this weight; overrides FontSpec.digit_advance (weights whose digits differ)
    digit_advance: int | None = None


@dataclass(frozen=True)
class FontSpec:
    key: str  # web FontStyle
    directory: str  # src/<dir>/ and web/public/fonts/<dir>/
    stem: str  # "MoneyCheck<Name>": PostScript name without the style
    family: str  # "MoneyCheck <Name>"
    faces: tuple[Face, ...]
    # common advance of 0-9 in font units, or None to keep the digits as they are
    digit_advance: int | None
    # iOS file = KS X 1001 subset without hinting (original TTF over 3 MB)
    subset_ios: bool
    # revision tag in the iOS file name (MoneyCheck<Name>-<Style><ios_tag>-ios.ttf), bumped when a served file changes
    ios_tag: str = ""

    def advance(self, face: Face) -> int | None:
        return face.digit_advance if face.digit_advance is not None else self.digit_advance

    def ios_file(self, face: Face) -> str:
        return f"{self.stem}-{face.style}{self.ios_tag}-ios.ttf"


FONTS: tuple[FontSpec, ...] = (
    # 도현: digits 339 (1) … 560 (4), widest ink 528 (4). 552 keeps 12 units on each side of 4.
    FontSpec("dohyeon", "dohyeon", "MoneyCheckDoHyeon", "MoneyCheck Do Hyeon",
             (Face("DoHyeon-Regular.ttf", "4c58530b67873d3be45350dfcb6450e14707b23f", "Regular"),),
             digit_advance=552, subset_ios=False),
    # 베이글: digits 468 (1) … 693 (4), widest ink 651 (4); 21 kerning pairs with digits (removed).
    FontSpec("bagel", "bagelfatone", "MoneyCheckBagelFatOne", "MoneyCheck Bagel Fat One",
             (Face("BagelFatOne-Regular.ttf", "26da4095ffb2b9654918d2f96a8d321042ca154e", "Regular"),),
             digit_advance=671, subset_ios=False),
    # 감자꽃 (1024 units/em): digits 232 (1) … 520 (4), widest ink 445 (4).
    FontSpec("gamjaflower", "gamjaflower", "MoneyCheckGamjaFlower", "MoneyCheck Gamja Flower",
             (Face("GamjaFlower-Regular.ttf", "8ca159585c416d244dfd30b419b16a623aa142e8", "Regular"),),
             digit_advance=485, subset_ios=True),
    # 나눔펜: digits 190 (1) … 464 (4), widest ink 437 (4), most digits 300-390. The name must not contain "Nanum"
    # (OFL Reserved Font Name).
    FontSpec("nanumpen", "nanumpenscript", "MoneyCheckPenScript", "MoneyCheck Pen Script",
             (Face("NanumPenScript-Regular.ttf", "e99544f1718d51d5c4baa1ad7a1e5d291f61f475", "Regular"),),
             digit_advance=455, subset_ios=True),
    # 하이멜로디 (1024 units/em): digits 222 (1) … 474 (4), widest ink 378 (4).
    FontSpec("himelody", "himelody", "MoneyCheckHiMelody", "MoneyCheck Hi Melody",
             (Face("HiMelody-Regular.ttf", "1de38d0f3aba8c53ebcb94be367959faab1d21c1", "Regular"),),
             digit_advance=420, subset_ios=True),
    # Subset for iOS only (the web keeps serving the original WOFF2): 고운바탕 (명조체) 8.4 / 8.2 MB, 고운돋움 7.2 MB with
    # all 11,172 syllables.
    FontSpec("serif", "gowunbatang", "MoneyCheckGowunBatang", "MoneyCheck Gowun Batang",
             (Face("GowunBatang-Regular.ttf", "3b20e46c2ab5cdec8d687499cb791223b7d4236b", "Regular"),
              Face("GowunBatang-Bold.ttf", "3c2f1a251fa2ea0eb9060f4e8a8f2b280fc5cae5", "Bold")),
             digit_advance=None, subset_ios=True),
    FontSpec("gowundodum", "gowundodum", "MoneyCheckGowunDodum", "MoneyCheck Gowun Dodum",
             (Face("GowunDodum-Regular.ttf", "847dceef1abac41c09bd0001f37838e6a38be537", "Regular"),),
             digit_advance=None, subset_ios=True),
    # 개구 Regular / Bold: digits 407 / 427 (1) … 573 (0), widest ink 454 / 455 (4); 494 / 495 keeps 20 units on each
    # side of 4 (a wider advance leaves '1' floating); no kerning. iOS: 3.2 / 3.0 MB has only the 2,350 KS X 1001
    # syllables already, most of it is hinting. The first iOS files (MoneyCheckGaegu-<Style>-ios.ttf) were the subset
    # alone, hence the v2 tag.
    FontSpec("gaegu", "gaegu", "MoneyCheckGaegu", "MoneyCheck Gaegu",
             (Face("Gaegu-Regular.ttf", "9762f395c88146197b2a8f5cafc1daf6acc72f88", "Regular", digit_advance=494),
              Face("Gaegu-Bold.ttf", "feb5773561512393b474453f69a793179ca5a1bc", "Bold", digit_advance=495)),
             digit_advance=None, subset_ios=True, ios_tag="-v2"),
)


def check_source(spec: FontSpec, face: Face) -> Path:
    path = SRC / spec.directory / face.file
    digest = hashlib.sha1(path.read_bytes()).hexdigest()
    if digest != face.sha1:
        sys.exit(f"{path.relative_to(ROOT)}: sha1 {digest} is not the expected official file ({face.sha1})")
    if not (SRC / spec.directory / "OFL.txt").exists():
        sys.exit(f"{spec.directory}: OFL.txt missing next to the source")
    return path


# ---- 1. tabular digits ----

def digit_glyphs(font: TTFont) -> list[str]:
    cmap = font.getBestCmap()
    return [cmap[ord(c)] for c in DIGIT_CHARS]


def make_tabular(font: TTFont, advance: int) -> None:
    glyf = font["glyf"]
    hmtx = font["hmtx"]
    for name in digit_glyphs(font):
        glyph = glyf[name]
        if glyph.isComposite():
            sys.exit(f"{name} is a composite glyph; this script only moves simple outlines")
        glyph.recalcBounds(glyf)
        ink = glyph.xMax - glyph.xMin
        if ink > advance:
            sys.exit(f"{name}: ink width {ink} is wider than the digit advance {advance}")
        dx = round((advance - ink) / 2) - glyph.xMin
        glyph.coordinates.translate((dx, 0))
        glyph.recalcBounds(glyf)
        hmtx[name] = (advance, glyph.xMin)


def remove_digit_kerning(font: TTFont) -> int:
    """Drops GPOS pair adjustments where either glyph is a digit; returns how many pairs were removed."""
    if "GPOS" not in font or not font["GPOS"].table.LookupList:
        return 0
    digits = set(digit_glyphs(font))
    removed = 0
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for sub in lookup.SubTable:
            table = sub.ExtSubTable if lookup.LookupType == 9 else sub
            if getattr(table, "LookupType", lookup.LookupType) != 2:
                continue
            if table.Format == 1:
                glyphs, sets = [], []
                for first, pair_set in zip(table.Coverage.glyphs, table.PairSet):
                    records = pair_set.PairValueRecord
                    if first in digits:
                        removed += len(records)
                        continue
                    kept = [r for r in records if r.SecondGlyph not in digits]
                    removed += len(records) - len(kept)
                    if not kept:
                        continue
                    pair_set.PairValueRecord = kept
                    pair_set.PairValueCount = len(kept)
                    glyphs.append(first)
                    sets.append(pair_set)
                table.Coverage.glyphs = glyphs
                table.PairSet = sets
                table.PairSetCount = len(sets)
            elif digits & set(table.Coverage.glyphs) or any(table.ClassDef2.classDefs.get(g, 0) for g in digits):
                # Class kerning with a digit: not needed for the current sources.
                sys.exit("a digit is in a class kerning table; extend remove_digit_kerning")
    return removed


# ---- 2. iOS subset ----

# Blocks kept from each font (whatever of them the font has), besides the KS X 1001 syllables and the app's characters.
KEPT_BLOCKS = (
    (0x0020, 0x007E),  # ASCII
    (0x00A0, 0x00FF),  # Latin-1 Supplement (punctuation, ×, ÷, accented letters)
    (0x1100, 0x11FF),  # Hangul Jamo
    (0x2000, 0x206F),  # General Punctuation (– — ‘ ’ “ ” • … ‰)
    (0x2070, 0x209F),  # Superscripts and Subscripts
    (0x20A0, 0x20CF),  # Currency Symbols (₩ €)
    (0x2100, 0x214F),  # Letterlike Symbols (№ ™ ℃)
    (0x2150, 0x218F),  # Number Forms (½ Ⅰ)
    (0x2190, 0x21FF),  # Arrows
    (0x2200, 0x22FF),  # Mathematical Operators (− ≤ ≥)
    (0x2300, 0x23FF),  # Miscellaneous Technical (⌫)
    (0x2460, 0x24FF),  # Enclosed Alphanumerics (①)
    (0x25A0, 0x25FF),  # Geometric Shapes (● ▲ ○)
    (0x2600, 0x26FF),  # Miscellaneous Symbols (★ ♥)
    (0x2700, 0x27BF),  # Dingbats (✓)
    (0x3000, 0x303F),  # CJK Symbols and Punctuation (「」 〈〉)
    (0x3130, 0x318F),  # Hangul Compatibility Jamo
    (0x3200, 0x32FF),  # Enclosed CJK (㈜)
    (0x3300, 0x33FF),  # CJK Compatibility (㎏ ㎡)
    (0xA960, 0xA97F),  # Hangul Jamo Extended-A
    (0xD7B0, 0xD7FF),  # Hangul Jamo Extended-B
    (0xFF00, 0xFFEF),  # Halfwidth and Fullwidth Forms (￦)
)


def ks_x_1001_syllables() -> set[int]:
    """The 2,350 precomposed Hangul syllables of KS X 1001 (EUC-KR rows 0xB0-0xC8)."""
    out: set[int] = set()
    for lead in range(0xB0, 0xC9):
        for trail in range(0xA1, 0xFF):
            try:
                char = bytes((lead, trail)).decode("euc_kr")
            except UnicodeDecodeError:
                continue
            if len(char) == 1 and 0xAC00 <= ord(char) <= 0xD7A3:
                out.add(ord(char))
    if len(out) != 2350:
        sys.exit(f"KS X 1001 table has {len(out)} syllables, expected 2,350")
    return out


def app_characters() -> set[int]:
    """Every non-control character in the app's source text (web/src without tests, web/index.html, iOS Swift files).

    Comments are included on purpose: the set is only used to keep glyphs, so a few extra are harmless, and the
    string literals (all UI text, legal texts included) are always in it.
    """
    files = [p for p in (ROOT / "web" / "src").rglob("*") if p.suffix in (".ts", ".tsx") and not re.search(r"\.test\.tsx?$", p.name)]
    files.append(ROOT / "web" / "index.html")
    files += (ROOT / "MoneyCheck").rglob("*.swift")
    chars: set[int] = set()
    for path in files:
        chars.update(ord(c) for c in path.read_text(encoding="utf-8") if ord(c) >= 0x20)
    return chars


def ios_codepoints(font: TTFont) -> set[int]:
    have = set(font.getBestCmap())
    wanted = ks_x_1001_syllables() | app_characters()
    for start, end in KEPT_BLOCKS:
        wanted.update(range(start, end + 1))
    return have & wanted


def make_ios_subset(font: TTFont) -> None:
    options = subset.Options()
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.name_legacy = True
    options.layout_features = ["*"]
    options.layout_scripts = ["*"]
    options.hinting = False
    options.notdef_glyph = True
    options.notdef_outline = True
    options.glyph_names = False
    options.legacy_kern = True
    options.recalc_bounds = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=ios_codepoints(font))
    subsetter.subset(font)


# ---- naming ----

def source_names(font: TTFont, face: Face) -> tuple[str, str, str]:
    """(family, first copyright line, "Version x.yz") of an unmodified source font."""
    names = font["name"]
    style = names.getDebugName(17) or names.getDebugName(2)
    if style != face.style:
        sys.exit(f"{face.file}: style {style!r}, expected {face.style!r}")
    family = names.getDebugName(16) or names.getDebugName(1)
    copyright_line = (names.getDebugName(0) or "").strip().splitlines()[0]
    version = (names.getDebugName(5) or "Version 1.000").split(";")[0].strip()
    return family, copyright_line, version


def rename(font: TTFont, spec: FontSpec, face: Face, source: tuple[str, str, str], changes: list[str], tag: str) -> None:
    names = font["name"]
    source_family, copyright_line, version = source
    postscript = f"{spec.stem}-{face.style}"
    description = (
        f"Modified version of {source_family} ({copyright_line}) by MoneyCheck: {'; '.join(changes)}; renamed. "
        "Licensed under the SIL Open Font License 1.1."
    )
    values = {
        1: spec.family,
        2: face.style,
        3: f"{version.removeprefix('Version ')};MCK;{postscript}",
        4: f"{spec.family} {face.style}",
        5: f"{version}; MoneyCheck {tag}",
        6: postscript,
        10: description,
    }
    # Typographic / WWS / variations names would still carry the source (possibly Reserved) name.
    names.names = [n for n in names.names if n.nameID not in (16, 17, 18, 21, 22, 25)]
    for name_id, value in values.items():
        names.removeNames(nameID=name_id)  # every platform and language (Korean names included)
        names.setName(value, name_id, 3, 1, 0x409)
        names.setName(value, name_id, 1, 0, 0)
    leftover = [n for n in names.names if n.nameID not in (0, 7, 8, 9, 10, 11, 12, 13, 14) and "nanum" in n.toUnicode().lower()]
    if leftover:
        sys.exit(f"{postscript}: name records still say Nanum: {[n.nameID for n in leftover]}")


# ---- build ----

def build(spec: FontSpec) -> list[Path]:
    written: list[Path] = []
    out_dir = OUT / spec.directory
    out_dir.mkdir(parents=True, exist_ok=True)
    for face in spec.faces:
        source = check_source(spec, face)
        postscript = f"{spec.stem}-{face.style}"
        font = TTFont(source, recalcTimestamp=False)
        font["head"].modified = BUILD_TIMESTAMP
        original = source_names(font, face)
        changes: list[str] = []
        advance = spec.advance(face)
        if advance is not None:
            make_tabular(font, advance)
            changes.append(f"the digits 0-9 have one common advance width {advance} (tabular figures)")
            if remove_digit_kerning(font):
                changes.append("kerning pairs with digits removed")
        if "DSIG" in font:
            del font["DSIG"]

        if advance is not None:
            rename(font, spec, face, original, changes, "tabular digits")
            buffer = io.BytesIO()
            font.save(buffer)
            web_path = out_dir / f"{postscript}.woff2"
            web_font = TTFont(io.BytesIO(buffer.getvalue()), recalcTimestamp=False)
            web_font.flavor = "woff2"
            web_font.save(web_path)
            written.append(web_path)
            font = TTFont(io.BytesIO(buffer.getvalue()), recalcTimestamp=False)

        ios_path = out_dir / spec.ios_file(face)
        if spec.subset_ios:
            make_ios_subset(font)
            ios_changes = changes + [
                "subset to the 2,350 KS X 1001 Hangul syllables, Hangul jamo, ASCII, Latin-1, common symbols and the "
                "characters of the MoneyCheck app; hinting removed"
            ]
            rename(font, spec, face, original, ios_changes, "tabular digits, iOS subset" if advance is not None else "iOS subset")
        font.save(ios_path)
        written.append(ios_path)
    return written


# ---- check ----

def describe(path: Path, source: Path) -> str:
    font = TTFont(path)
    original = TTFont(source)
    cmap = font.getBestCmap()
    original_cmap = original.getBestCmap()
    hmtx = font["hmtx"]
    advances = sorted({hmtx[cmap[ord(c)]][0] for c in DIGIT_CHARS})
    ks = ks_x_1001_syllables()
    app = app_characters()
    hangul = sum(1 for c in cmap if 0xAC00 <= c <= 0xD7A3)
    missing_ks = len(ks - set(cmap))
    lost_app = sorted(chr(c) for c in app if c in original_cmap and c not in cmap)
    lost_other = len(set(original_cmap) - set(cmap))
    # every glyph the font keeps that is not a digit has the same advance as in the source
    original_hmtx = original["hmtx"]
    digits = {cmap[ord(c)] for c in DIGIT_CHARS}
    changed = [g for c, g in cmap.items() if g not in digits and c in original_cmap
               and hmtx[g][0] != original_hmtx[original_cmap[c]][0]]
    names = font["name"]
    return (
        f"{path.relative_to(ROOT)}  {path.stat().st_size / 1e6:.2f}MB (source {source.stat().st_size / 1e6:.2f}MB)\n"
        f"    family {names.getDebugName(1)!r} / {names.getDebugName(2)} / PostScript {names.getDebugName(6)!r}\n"
        f"    digit advances {advances}, glyphs {len(font.getGlyphOrder())} (source {len(original.getGlyphOrder())}), "
        f"Hangul {hangul} (KS X 1001 missing {missing_ks}), app characters lost {len(lost_app)} {''.join(lost_app)!r}, "
        f"other code points dropped {lost_other}, non-digit advance changes {len(changed)}"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="report digit widths, coverage and sizes after building")
    args = parser.parse_args()
    for spec in FONTS:
        for path in build(spec):
            print(f"{path.relative_to(ROOT)}  {path.stat().st_size:,} bytes")
    if args.check:
        print()
        for spec in FONTS:
            for face in spec.faces:
                source = SRC / spec.directory / face.file
                postscript = f"{spec.stem}-{face.style}"
                for name in (f"{postscript}.woff2", spec.ios_file(face)):
                    path = OUT / spec.directory / name
                    if path.exists():
                        print(describe(path, source))


if __name__ == "__main__":
    main()
