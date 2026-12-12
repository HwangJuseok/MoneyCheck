#!/usr/bin/env python3
"""앱 문자열에 쓰인 '한글·ASCII 밖' 글자 조사 (읽기 전용).

web/src 의 .ts/.tsx 와 MoneyCheck/**/*.swift 안 문자열 리터럴만 훑어서,
한글 음절(U+AC00~D7A3)과 ASCII 를 뺀 글자를 개수와 함께 출력한다.
호환 자모(U+3131~318E)는 따로 묶어서 보여 준다. 주석은 건너뛴다.

실행: python audit_chars.py [저장소 루트]
"""
import collections
import os
import sys
import unicodedata

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
TARGETS = [("web/src", (".ts", ".tsx")), ("MoneyCheck", (".swift",))]


def literals_ts(src, rest=None):
    """TS/TSX: '…' "…" `…` (템플릿의 ${…} 안은 코드라 건너뜀). // 와 /* */ 주석은 무시.
    rest 목록을 주면 리터럴·주석 밖 글자(JSX 본문 등)를 거기에 모은다."""
    i, n, out = 0, len(src), []
    while i < n:
        c = src[i]
        if src.startswith("//", i) and not (i > 0 and src[i - 1] == ":"):
            j = src.find("\n", i)
            i = n if j < 0 else j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = n if j < 0 else j + 2
        elif c in "'\"`":
            q, j, buf, depth = c, i + 1, [], 0
            while j < n:
                d = src[j]
                if d == "\\":
                    buf.append(src[j:j + 2]); j += 2; continue
                if q == "`" and src.startswith("${", j):
                    depth = 1; j += 2
                    while j < n and depth:
                        depth += {"{": 1, "}": -1}.get(src[j], 0); j += 1
                    continue
                if d == q or (q != "`" and d == "\n"):
                    break
                buf.append(d); j += 1
            out.append("".join(buf))
            i = j + 1
        else:
            if rest is not None and ord(c) >= 0x80:
                rest.append(c)
            i += 1
    return out


def literals_swift(src):
    """Swift: "…" 와 \"\"\"…\"\"\" (\\(…) 보간 안은 코드라 건너뜀). 주석 무시."""
    i, n, out = 0, len(src), []
    while i < n:
        if src.startswith("//", i):
            j = src.find("\n", i)
            i = n if j < 0 else j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = n if j < 0 else j + 2
        elif src.startswith('"""', i) or src[i] == '"':
            multi = src.startswith('"""', i)
            q = '"""' if multi else '"'
            j, buf = i + len(q), []
            while j < n:
                if src.startswith("\\(", j):
                    depth, j = 1, j + 2
                    while j < n and depth:
                        depth += {"(": 1, ")": -1}.get(src[j], 0); j += 1
                    continue
                if src[j] == "\\":
                    buf.append(src[j:j + 2]); j += 2; continue
                if src.startswith(q, j) or (not multi and src[j] == "\n"):
                    break
                buf.append(src[j]); j += 1
            out.append("".join(buf))
            i = j + len(q)
        else:
            i += 1
    return out


def kind(ch):
    o = ord(ch)
    if o < 0x80 or 0xAC00 <= o <= 0xD7A3:
        return None
    if 0x3131 <= o <= 0x318E or 0x1100 <= o <= 0x11FF:
        return "jamo"
    return "other"


def main():
    counts = {"jamo": collections.Counter(), "other": collections.Counter(), "jsx": collections.Counter()}
    tests = collections.Counter()
    where = collections.defaultdict(collections.Counter)
    nfiles = 0
    for sub, exts in TARGETS:
        base = os.path.join(ROOT, sub)
        for dp, dns, fns in os.walk(base):
            dns[:] = [d for d in dns if d not in ("node_modules", "dist", ".build")]
            for fn in fns:
                if not fn.endswith(exts):
                    continue
                path = os.path.join(dp, fn)
                with open(path, encoding="utf-8", errors="replace") as f:
                    src = f.read()
                nfiles += 1
                rest = []
                lits = literals_swift(src) if fn.endswith(".swift") else literals_ts(src, rest)
                rel = os.path.relpath(path, ROOT)
                is_test = ".test." in fn or "Tests" in rel
                for ch in rest:
                    if kind(ch):
                        counts["jsx"][ch] += 1
                        where[ch][rel] += 1
                for lit in lits:
                    for ch in lit:
                        k = kind(ch)
                        if k:
                            counts[k][ch] += 1
                            where[ch][rel] += 1
                            tests[ch] += is_test
    print(f"훑은 파일 {nfiles}개 (web/src *.ts/*.tsx, MoneyCheck/**/*.swift 문자열 리터럴)\n")
    print("열: 코드포인트 글자 전체횟수 (테스트 파일 뺀 횟수) 이름 / 많이 쓴 파일\n")
    for k, title in (("other", "한글·ASCII 밖 글자"), ("jamo", "한글 자모(호환·조합용)"),
                     ("jsx", "참고: 문자열 리터럴 밖(TSX 본문 텍스트 등)")):
        c = counts[k]
        print(f"== {title}: {len(c)}종, {sum(c.values())}회")
        for ch, cnt in sorted(c.items(), key=lambda kv: (-kv[1], ord(kv[0]))):
            name = unicodedata.name(ch, "?")
            files = ", ".join(f"{p}({m})" for p, m in where[ch].most_common(2))
            more = len(where[ch]) - 2
            shown = ch if unicodedata.category(ch)[0] not in "CZ" else " "
            app = cnt - tests[ch] if k != "jsx" else cnt
            print(f"  U+{ord(ch):04X} {shown!s:2} {cnt:5d} ({app:4d})  {name:40s} {files}{f' 외 {more}곳' if more > 0 else ''}")
        print()


if __name__ == "__main__":
    main()
