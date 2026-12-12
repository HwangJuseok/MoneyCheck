#!/usr/bin/env python3
"""견본 PNG 만들기: out/ 의 woff2 로 HTML 을 쓰고 Playwright(Chromium)로 찍는다.

실행: python sheet.py [시트 키 ... | dongle | ttunggle | f2]   (기본: dongle = 1~5)
출력: out/sheet/*.png (동글), out/sheet/ttunggle/*.png (뚱글), out/sheet/dongle-f2/*.png (동글 F2)
      폭 800 CSS px × 2배 = 1600px
필요: web/node_modules/playwright (저장소 web 폴더에 설치된 것, 읽기만 함)
"""
import html
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(HERE, "out")
SHEET = os.path.join(OUT, "sheet")
NEW = "file://" + os.path.join(OUT, "MoneyCheckDongle-Regular.woff2")
TT = "file://" + os.path.join(OUT, "MoneyCheckTtunggle-Regular.woff2")
NEWB = "file://" + os.path.join(OUT, "MoneyCheckDongle-Bold.woff2")
OLD = "file://" + os.path.join(ROOT, "web", "public", "fonts", "numerals", "MoneyCheckDongle-Regular.woff")
PLAYWRIGHT = os.path.join(ROOT, "web", "node_modules", "playwright", "index.mjs")

sys.path.insert(0, HERE)
import hangul as H  # noqa: E402

FAMS = [("Dongle", "동글"), ("Ttunggle", "뚱글"), ("Malang", "말랑"), ("Sseukssak", "쓱싹"), ("Kongal", "콩알")]
EXTRA_FACES = ""
for _fam, _ko in FAMS:
    for _st in ("Regular", "Bold"):
        _u = "file://" + os.path.join(OUT, f"MoneyCheck{_fam}-{_st}.woff2")
        _o = "file://" + os.path.join(ROOT, "web", "public", "fonts", "numerals", f"MoneyCheck{_fam}-{_st}.woff")
        EXTRA_FACES += (f"@font-face {{ font-family: F{_fam}{_st}; src: url('{_u}') format('woff2'); }}\n"
                        f".{_fam}-{_st} {{ font-family: F{_fam}{_st}, 'Apple SD Gothic Neo'; }}\n"
                        f"@font-face {{ font-family: O{_fam}{_st}; src: url('{_o}') format('woff'); }}\n"
                        f".old-{_fam}-{_st} {{ font-family: O{_fam}{_st}, 'Apple SD Gothic Neo'; }}\n")
for _k in ("kongal_alt",):
    _u = "file://" + os.path.join(OUT, "alt", "MoneyCheckKongal-Regular.woff2")
    EXTRA_FACES += (f"@font-face {{ font-family: FKongalAlt; src: url('{_u}') format('woff2'); }}\n"
                    f".Kongal-Alt {{ font-family: FKongalAlt, 'Apple SD Gothic Neo'; }}\n")

HEAD = f"""<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@font-face {{ font-family: MCNew; src: url("{NEW}") format("woff2"); }}
@font-face {{ font-family: MCOld; src: url("{OLD}") format("woff"); }}
@font-face {{ font-family: MCTt; src: url("{TT}") format("woff2"); }}
@font-face {{ font-family: MCNewB; src: url("{NEWB}") format("woff2"); }}
html, body {{ margin: 0; background: #fff; color: #1d1d1f; }}
body {{ width: 800px; padding: 20px 24px 28px; box-sizing: border-box;
       font-family: "Apple SD Gothic Neo", sans-serif; }}
h1 {{ font-size: 15px; font-weight: 600; margin: 0 0 4px; }}
p.note {{ font-size: 11px; color: #6e6e73; margin: 0 0 14px; }}
.new {{ font-family: MCNew, "Apple SD Gothic Neo"; }}
.old {{ font-family: MCOld, "Apple SD Gothic Neo"; }}
.tt {{ font-family: MCTt, "Apple SD Gothic Neo"; }}
.newb {{ font-family: MCNewB, "Apple SD Gothic Neo"; }}
.sys {{ font-family: "Apple SD Gothic Neo"; }}
.tag {{ font: 10px/1 -apple-system, sans-serif; color: #8e8e93; width: 34px; display: inline-block; }}
table {{ border-collapse: collapse; }}
""" + EXTRA_FACES + """</style></head><body>"""


def page(name, title, note, body, folder=None):
    folder = folder or SHEET
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, name + ".html")
    with open(path, "w", encoding="utf-8") as f:
        f.write(HEAD + f"<h1>{html.escape(title)}</h1><p class=note>{html.escape(note)}</p>" + body
                + "</body></html>")
    return path


def s1():
    sents = ["이번 달 지출 3,250,000원", "남은 예산 31,750원", "2026년 12월 12일 토요일 0건",
             "결제수단 칩을 끄면 모든 결제수단을 함께 보여 줘요", "등록된 내역이 없어요."]
    rows = []
    for px in (11, 12, 13, 15, 17, 20, 28):
        rows.append(f"<div style='margin:10px 0 4px;font:600 11px -apple-system;color:#0a84ff'>{px}px</div>")
        for s in sents:
            t = html.escape(s)
            rows.append(f"<div style='font-size:{px}px;line-height:1.35;white-space:nowrap;overflow:hidden'>"
                        f"<span class=tag>동글</span><span class=new>{t}</span></div>"
                        f"<div style='font-size:{px}px;line-height:1.35;white-space:nowrap;overflow:hidden;"
                        f"margin-bottom:3px'><span class=tag>SD</span><span class=sys>{t}</span></div>")
    return page("1-sentences", "1. 앱 문장 — 동글(위) / Apple SD Gothic Neo(아래)",
                "11·12·13·15·17·20·28px. 각 쌍의 위 줄이 새 글꼴.", "".join(rows))


def s2():
    vowels = "ㅏㅗㅜㅘㅝ"
    finals = [("", "없음"), ("ㄴ", "ㄴ"), ("ㄹ", "ㄹ"), ("ㄺ", "ㄺ")]
    head = "<tr><td></td>" + "".join(
        f"<td colspan=4 style='font:600 11px -apple-system;text-align:center;color:#0a84ff;"
        f"border-left:1px solid #ddd'>{v}</td>" for v in vowels) + "</tr>"
    head += "<tr><td></td>" + "".join(
        "".join(f"<td style='font:10px -apple-system;color:#8e8e93;text-align:center;"
                f"{'border-left:1px solid #ddd' if i == 0 else ''}'>{lab}</td>"
                for i, (_, lab) in enumerate(finals)) for _ in vowels) + "</tr>"
    rows = [head]
    for ci, c in enumerate(H.CHO):
        cells = [f"<td style='font:11px -apple-system;color:#8e8e93;padding-right:4px'>{c}</td>"]
        for v in vowels:
            vi = H.JUNG.index(v)
            for i, (t, _) in enumerate(finals):
                ti = H.JONG.index(t) + 1 if t else 0
                ch = chr(0xAC00 + ci * 588 + vi * 28 + ti)
                cells.append(f"<td class=new style='font-size:28px;line-height:36px;width:36px;text-align:center;"
                             f"{'border-left:1px solid #ddd' if i == 0 else ''}'>{ch}</td>")
        rows.append("<tr>" + "".join(cells) + "</tr>")
    return page("2-grid", "2. 초성 19 × 모음(ㅏ ㅗ ㅜ ㅘ ㅝ) × 받침(없음 ㄴ ㄹ ㄺ)", "28px",
                "<table>" + "".join(rows) + "</table>")


def s3():
    words = "뷁 쀍 꿿 훑 삶 않 읊 값 넋 괜찮 됐 웬 의 쇠 뭐 귀 똑같이 읽었습니다".split()
    body = []
    for px in (56, 28, 15):
        body.append(f"<div style='margin:6px 0 2px;font:600 11px -apple-system;color:#0a84ff'>{px}px</div>")
        for cls in ("new", "sys"):
            body.append(f"<div class={cls} style='font-size:{px}px;line-height:1.3;word-spacing:{px * 0.25}px'>"
                        + " ".join(words) + "</div>")
    return page("3-hard", "3. 어려운 글자 — 동글 / Apple SD Gothic Neo", "56 · 28 · 15px", "".join(body))


def s4():
    chars = "원년월일건만억"
    big = "".join(
        f"<div style='position:relative;display:inline-block;width:104px;height:120px;font-size:104px;line-height:120px'>"
        f"<span class=old style='position:absolute;left:0;top:0;color:rgba(255,59,48,.55)'>{c}</span>"
        f"<span class=new style='position:absolute;left:0;top:0;color:rgba(10,132,255,.55)'>{c}</span></div>"
        for c in chars)
    side = (f"<div style='font-size:56px;line-height:1.3'><span class=tag>옛</span><span class=old>{chars}</span></div>"
            f"<div style='font-size:56px;line-height:1.3'><span class=tag>새</span><span class=new>{chars}</span></div>"
            f"<div style='font-size:20px;line-height:1.5'><span class=tag>옛</span><span class=old>"
            f"2026년 12월 12일 · 3건 · 12만 3,000원 · 1억</span></div>"
            f"<div style='font-size:20px;line-height:1.5'><span class=tag>새</span><span class=new>"
            f"2026년 12월 12일 · 3건 · 12만 3,000원 · 1억</span></div>")
    return page("4-old-new", "4. 옛 손그림(빨강) vs 새 조합(파랑) 겹쳐 보기",
                "위: 104px 겹침. 아래: 나란히. 중간점(·)은 아직 시스템 글꼴(F2에서 추가).", big + side)


def s5():
    t = "3,250,000원 · −93.5K · 12월 2일"
    e = html.escape(t)
    body = ""
    for px in (13, 15, 20, 28, 44):
        body += (f"<div style='margin-top:6px;font:600 11px -apple-system;color:#0a84ff'>{px}px</div>"
                 f"<div style='font-size:{px}px;line-height:1.35;white-space:nowrap'><span class=tag>옛</span>"
                 f"<span class=old>{e}</span></div>"
                 f"<div style='font-size:{px}px;line-height:1.35;white-space:nowrap'><span class=tag>새</span>"
                 f"<span class=new>{e}</span></div>")
    body += (f"<div style='margin-top:6px;font:600 11px -apple-system;color:#0a84ff'>20px</div>"
             f"<div style='font-size:20px;line-height:1.35;white-space:nowrap'><span class=tag>SD</span>"
             f"<span class=sys>{e}</span></div>")
    return page("5-amount", "5. 금액 줄 — 옛 숫자 전용 동글(1.000) / 새 한글 전체 동글(2.000)",
                "옛: 손그림 원·월·일 + 굵은 숫자 펜. 새: 조합 한글 + 가는 숫자 펜. 중간점(·)은 시스템 글꼴(F2에서 추가).",
                body)


ZOOM = "가각갉 거걱 개객 게겍 기긱 고곡 구국 과곽 궈궉 괘괙 궤궥 의읜 외왼 귀귄 " \
       "빠빡 뺘뺙 뻬뻭 쁘쁜 뽀뽁 뿌뿍 뽜뽥 뿨뿪 뷁 쀍 꿿 훑 삶 않 읊 값 넋 됐 쇠 뭐 똑 같 읽 었 습 니 다 " \
       "하학 허헉 호혹 후훅 화확 훠훡 휘휜 희흰 차착 초촉 추축 짜짝 찌찍 랄랅 를릎 몰몱 밟 앉 핥 뚫"


def s0():
    txt = os.environ.get("ZOOM_TEXT", ZOOM)
    body = (f"<div class={os.environ.get('ZOOM_CLS', 'new')} style='font-size:{os.environ.get('ZOOM_PX', '72')}px;line-height:1.12;word-break:break-all'>{html.escape(txt)}</div>")
    return page("0-zoom", "0. 확대(작업용)", os.environ.get('ZOOM_PX', '72') + 'px', body)


SENTS = ["이번 달 지출 3,250,000원", "남은 예산 31,750원", "2026년 12월 12일 토요일 0건",
         "결제수단 칩을 끄면 모든 결제수단을 함께 보여 줘요", "등록된 내역이 없어요."]
HARD = "뷁 쀍 꿿 훑 삶 않 읊 값 넋 괜찮 됐 웬 의 쇠 뭐 귀 똑같이 읽었습니다".split()
TTDIR = os.path.join(SHEET, "ttunggle")


def lab(px):
    return f"<div style='margin:10px 0 4px;font:600 11px -apple-system;color:#0a84ff'>{px}</div>"


def line(px, tag, cls, text, extra=""):
    return (f"<div style='font-size:{px}px;line-height:1.38;white-space:nowrap;overflow:hidden;{extra}'>"
            f"<span class=tag>{tag}</span><span class={cls}>{html.escape(text)}</span></div>")


def t1():
    rows = []
    for px in (13, 15, 17, 20, 28):
        rows.append(lab(f"{px}px"))
        for t in SENTS:
            rows.append(line(px, "뚱글", "tt", t) + line(px, "SD", "sys", t, "margin-bottom:3px"))
    return page("1-sentences", "뚱글 1. 앱 문장 — 뚱글(위) / Apple SD Gothic Neo(아래)",
                "13·15·17·20·28px", "".join(rows), TTDIR)


def t2():
    body = []
    for px in (56, 28, 17, 15):
        body.append(lab(f"{px}px"))
        for cls in ("tt", "sys"):
            body.append(f"<div class={cls} style='font-size:{px}px;line-height:1.3;word-spacing:{px * 0.25}px'>"
                        + " ".join(HARD) + "</div>")
    return page("2-hard", "뚱글 2. 어려운 글자 — 뚱글 / Apple SD Gothic Neo", "56 · 28 · 17 · 15px",
                "".join(body), TTDIR)


def t3():
    t = "3,250,000원 · −93.5K · 12월 2일"
    body = ""
    for px in (13, 15, 20, 28, 44):
        body += lab(f"{px}px") + line(px, "뚱글", "tt", t) + line(px, "동글", "new", t)
    return page("3-amount", "뚱글 3. 금액 줄 — 뚱글 / 동글", "중간점(·)은 시스템 글꼴", body, TTDIR)


def t4():
    texts = ["이번 달 지출 3,250,000원", "등록된 내역이 없어요.", "똑같이 읽었습니다 · 괜찮아요"]
    body = ""
    for px in (20, 28, 44):
        body += lab(f"{px}px")
        for t in texts:
            body += line(px, "동글", "new", t) + line(px, "뚱글", "tt", t, "margin-bottom:6px")
    g = "가나다라마바사아자차카타파하 각난닫랄맘밥삿앙잦찿캌탙팦핳 고노도로모보소오조초코토포호"
    body += lab("40px · 자모 모양") + f"<div class=new style='font-size:40px;line-height:1.3'>{g}</div>" \
        + f"<div class=tt style='font-size:40px;line-height:1.3'>{g}</div>"
    return page("4-dongle-vs-ttunggle", "뚱글 4. 동글(위) vs 뚱글(아래)", "20 · 28 · 44px", body, TTDIR)


F2DIR = os.path.join(SHEET, "dongle-f2")
ASCII = "".join(chr(c) for c in range(0x21, 0x7F))
SYMS = "· → … ₩ − × ÷ – — • ‘ ’ “ ” ⌫"
JAMO = "".join(chr(c) for c in range(0x3131, 0x3164))
LATIN_LINES = ["MoneyCheck Pretendard iCloud Apple Google OCR", "hello.moneycheck@example.com",
               "ㅋㅋ ㅠㅠ 고마워요!", "The quick brown fox jumps over the lazy dog."]
MIXED = ["iCloud 백업을 켜면 OCR 결과도 함께 저장돼요.", "Apple로 로그인 · Google로 로그인",
         "카드 결제 3,250원 (VAT 포함) → 확인", "예산 100% 사용 · 남은 돈 ₩12,000", "\"점심\" 메뉴 – 김밥 × 2 … 끝"]


def f1():
    body = ""
    for px in (15, 20, 28, 44):
        body += lab(f"{px}px")
        for t in LATIN_LINES:
            body += line(px, "보통", "new", t) + line(px, "굵게", "newb", t, "margin-bottom:4px")
    return page("1-latin", "동글 F2 1. 라틴·이메일·ㅋㅋ — 보통 / 굵게", "15 · 20 · 28 · 44px", body, F2DIR)


def f2():
    body = lab("28px · ASCII 전부")
    for cls in ("new", "newb"):
        body += (f"<div class={cls} style='font-size:28px;line-height:1.35;word-break:break-all'>"
                 f"{html.escape(ASCII)}</div>")
    body += lab("28px · 기호 (⌫ 는 시스템 글꼴로 대체)")
    for cls in ("new", "newb", "sys"):
        body += f"<div class={cls} style='font-size:28px;line-height:1.4'>{html.escape(SYMS)}</div>"
    body += lab("28px · 호환 자모 U+3131~3163")
    for cls in ("new", "newb"):
        body += (f"<div class={cls} style='font-size:28px;line-height:1.35;word-break:break-all'>"
                 f"{html.escape(JAMO)}</div>")
    body += lab("44px · Hamburgefonstiv 0123456789")
    for cls in ("new", "newb"):
        body += f"<div class={cls} style='font-size:44px;line-height:1.3'>Hamburgefonstiv 0123456789</div>"
    return page("2-ascii-symbols-jamo", "동글 F2 2. ASCII · 기호 · 호환 자모 — 보통 / 굵게", "", body, F2DIR)


def f3():
    body = ""
    for px in (13, 15, 17, 20):
        body += lab(f"{px}px")
        for t in MIXED:
            body += (line(px, "보통", "new", t) + line(px, "굵게", "newb", t)
                     + line(px, "SD", "sys", t, "margin-bottom:4px"))
    return page("3-mixed-ui", "동글 F2 3. 한글·영어 섞인 UI 문장 — 보통 / 굵게 / SD", "13 · 15 · 17 · 20px", body, F2DIR)


def f4():
    texts = ["이번 달 지출 3,250,000원", "등록된 내역이 없어요.", "뷁 쀍 꿿 훑 삶 않 읊 값 넋 괜찮", "−93.5K · 12월 2일 · 100%"]
    body = ""
    for px in (15, 20, 28, 44):
        body += lab(f"{px}px")
        for t in texts:
            body += line(px, "보통", "new", t) + line(px, "굵게", "newb", t, "margin-bottom:4px")
    return page("4-regular-vs-bold", "동글 F2 4. 보통 / 굵게", "15 · 20 · 28 · 44px", body, F2DIR)


def fam_sheets(fam, ko, extra_alt=False):
    d = os.path.join(SHEET, fam.lower())
    R, Bd = f"{fam}-Regular", f"{fam}-Bold"
    files = []
    rows = []
    for px in (12, 13, 15, 17, 20, 28):
        rows.append(lab(f"{px}px"))
        for t in SENTS:
            rows.append(line(px, ko, R, t))
            if extra_alt:
                rows.append(line(px, "대안", "Kongal-Alt", t))
            rows.append(line(px, "SD", "sys", t, "margin-bottom:3px"))
    note = "12·13·15·17·20·28px" + (" · 대안 = 더 크고 촘촘한 구슬(out/alt)" if extra_alt else "")
    files.append(page("1-sentences", f"{ko} 1. 앱 문장 — {ko}(위) / SD(아래)", note, "".join(rows), d))
    body = []
    for px in (56, 28, 17, 15):
        body.append(lab(f"{px}px"))
        classes = [R, Bd] + (["Kongal-Alt"] if extra_alt else []) + ["sys"]
        for cls in classes:
            body.append(f"<div class={cls} style='font-size:{px}px;line-height:1.3;word-spacing:{px * 0.25}px'>"
                        + " ".join(HARD) + "</div>")
    files.append(page("2-hard", f"{ko} 2. 어려운 글자 — 보통 / 굵게{' / 구슬 대안' if extra_alt else ''} / SD",
                      "56 · 28 · 17 · 15px", "".join(body), d))
    t = "3,250,000원 · −93.5K · 12월 2일"
    body = ""
    for px in (13, 15, 20, 28, 44):
        body += (lab(f"{px}px") + line(px, "옛", f"old-{fam}-Regular", t) + line(px, "보통", R, t)
                 + line(px, "굵게", Bd, t))
    files.append(page("3-amount", f"{ko} 3. 금액 줄 — 옛 숫자 전용 / 새 보통 / 새 굵게", "중간점(·)·₩ 등은 새 글꼴에 포함", body, d))
    texts = ["이번 달 지출 3,250,000원", "등록된 내역이 없어요.", "iCloud 백업 · Apple로 로그인", "뷁 쀍 꿿 훑 삶 않 읊 값 넋 괜찮"]
    body = ""
    for px in (17, 28, 44):
        body += lab(f"{px}px")
        for tt in texts:
            body += line(px, "보통", R, tt) + line(px, "굵게", Bd, tt, "margin-bottom:5px")
    files.append(page("4-regular-vs-bold", f"{ko} 4. 보통 / 굵게", "17 · 28 · 44px", body, d))
    return files


def compare5():
    d = os.path.join(SHEET, "compare-5")
    texts = ["이번 달 지출 3,250,000원", "등록된 내역이 없어요. iCloud OK"]
    body = ""
    for px in (17, 28):
        body += lab(f"{px}px")
        for t in texts:
            for fam, ko in FAMS:
                body += line(px, ko, f"{fam}-Regular", t)
                body += line(px, ko + "B", f"{fam}-Bold", t)
            body += "<div style='height:4px'></div>"
            body += "<div style='height:8px'></div>"
    return page("1-five-families", "5가족 비교 — 동글 · 뚱글 · 말랑 · 쓱싹 · 콩알 (보통/굵게)", "17 · 28px", body, d)


SHEETS = {"0": s0, "1": s1, "2": s2, "3": s3, "4": s4, "5": s5,
          "t1": t1, "t2": t2, "t3": t3, "t4": t4, "f1": f1, "f2": f2, "f3": f3, "f4": f4}
GROUPS = {"dongle": ["1", "2", "3", "4", "5"], "ttunggle": ["t1", "t2", "t3", "t4"],
          "f2": ["f1", "f2", "f3", "f4"]}

JS = """
import { chromium } from %r;
const files = JSON.parse(process.argv[2]);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
for (const f of files) {
  await page.goto('file://' + f);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({ path: f.replace(/\\.html$/, '.png'), fullPage: true });
  console.log(f.replace(/\\.html$/, '.png'));
}
await browser.close();
"""


def main(which):
    files = []
    for w in which:
        if w.startswith("fam:"):
            fam = w[4:]
            files += fam_sheets(fam, dict(FAMS)[fam], extra_alt=(fam == "Kongal" and
                                os.path.exists(os.path.join(OUT, "alt", "MoneyCheckKongal-Regular.woff2"))))
        elif w == "compare5":
            files.append(compare5())
        else:
            files += [SHEETS[k]() for k in GROUPS.get(w, [w])]
    js = os.path.join(SHEET, "_render.mjs")
    with open(js, "w") as f:
        f.write(JS % PLAYWRIGHT)
    import json
    subprocess.run(["node", js, json.dumps(files)], check=True)


if __name__ == "__main__":
    main(sys.argv[1:] or ["dongle"])
