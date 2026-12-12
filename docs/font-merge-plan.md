# 글꼴 합치기 + 직접 만든 한글 글꼴 4종 계획 (2026-12-13, planner)

사용자 결정: 하나 고르면 글자·숫자 모두 / 한글 11,172자 전부 / 동글·콩알·말랑·쓱싹 4종 모두. 설정 이름은 "글꼴".

## 방식
- 자모 위치별 구성 글리프(초성 19×8벌 + 중성 21×4 + 종성 27×4 = 344개)를 기존 SDF 펜 엔진으로 그리고, 11,172 음절은 TrueType 합성 글리프(오프셋 0,0)로 조립. 빽빽한 자모는 펜 0.8~1.0배 허용.
- 초성 벌: 받침 없음 ①ㅏㅐㅑㅒㅓㅔㅕㅖㅣ ②ㅗㅛㅡ ③ㅜㅠ ④ㅘㅙㅚㅢ ⑤ㅝㅞㅟ / 받침 있음 ⑥세로 ⑦가로 ⑧섞임. 중성 벌: 받침 유무 × 초성 ㄱㅋ 여부. 종성 벌: ①ㅏㅑㅘ ②ㅓㅕㅚㅝㅟㅢㅣ ③ㅐㅒㅔㅖㅙㅞ ④ㅗㅛㅜㅠㅡ.
- 쌍자음·겹모음·겹받침은 단일 SDF 글리프. ㄱ·ㅋ은 세로/가로 모음용 모양 다름.
- 가족별: 동글 그대로 / 말랑 상자 작게 + 음절별 dy ±12 / 쓱싹 흔들림 시드 + 6도 기울임 같은 식 / 콩알 점 격자(16×16, 점 반지름 ~24) 또는 뼈대 위 구슬 — 가독성 위험, 맨 마지막.
- 범위: ASCII 전부, U+00A0 · × ÷ – — ‘ ’ “ ” … − ₩, 호환 자모 U+3131~3163, 한글 U+AC00~D7A3. 그 밖은 시스템 글꼴로.
- 크기 추정: 굵기당 TTF 0.5~0.8MB, WOFF2 0.1~0.25MB. 빌드는 multiprocessing + 캐시.
- 숫자 윤곽은 지금과 동일 유지, 패밀리·PostScript 이름 유지, 버전 2.000. 기존 손그림 원·년·월·일·건·만·억은 합성판으로 교체.

## 단계
- F0 글자 조사(audit_chars.py) + 엔진 병렬·캐시(기존 8개 TTF glyf 동일 확인)
- F1 동글 Regular 한글 + 견본 PNG → **승인 1**
- F2 동글 라틴·기호·호환 자모 + Bold(RH 54~58) → **승인 2**
- F3 말랑 → F4 쓱싹 → F5 콩알 → **승인 3**(콩알 따로 가능)
- F6 배치: 웹 web/public/fonts/handmade/ woff2 8개, iOS MoneyCheck/Fonts TTF 교체(합계 6MB 이하면 4종 모두 앱 포함), 미리보기 부분 글꼴 4종 추가. numerals/ 폴더는 당분간 유지.
- I1 웹 데이터: FONT_STYLES 앞에 4종, 기본 dongle, numberFont 삭제, 새 키 mc.font(없으면 merge(mc.fontStyle, mc.numberFont)), 백업 복원 merge.
- I2 웹 스타일·로딩: @font-face 8개, --font-amount = --font-text, data-num 삭제, index.html이 첫 화면 전에 data-font + preload, fontLoader에 document.fonts.load.
- I3 웹 설정: "글꼴" 한 화면, 미리보기 행 13개(4종 먼저), 숫자 글꼴 화면·허브 행 삭제.
- I4 iOS 데이터·글꼴: AppFontStyle에 4종, PostScript 이름으로 Font.custom, NumberFontChoice 정리(옛 값 파서만), 앱 시작 시 1회 이전(fontMergedV1), 백업 규칙.
- I5 iOS 설정 화면. I6 화면 점검(4종 × 첫 화면·목록·입력·설정, 360px·SE). I7 문서·테스트.
- 통합(I)은 4종 모두 승인된 뒤 한 번에 배포.

## merge(글자 스타일, 숫자 글꼴)
1. 글자 스타일이 4종이면 그 값 2. 시스템이 아니면 그 값 3. 시스템이면: 숫자 글꼴이 4종이면 그 값, futura·followText면 시스템, 없으면 동글.
백업 내보내기(iOS): fontName에 새 값, numberFont에는 4종이면 그 키 아니면 followText(옛 클라이언트 호환).

## 숫자 표시
4종은 그 글꼴 숫자(고정폭). 나머지는 그 글꼴 숫자 + tabular-nums / monospacedDigit.

## 위험
콩알 가독성, Bold 구분 약함, 자동 조합 품질(F1 반복), 첫 방문 글꼴 0.2~0.5MB, iOS 굵기 매칭(PostScript 이름 고정), SwiftData 기본값 변경 금지.
