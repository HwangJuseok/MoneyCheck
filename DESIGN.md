---
name: MoneyCheck
description: 달력이 첫 화면인 가족 공용 가계부. 무채색 바탕 위에 색은 데이터와 동작 파랑만 갖고, 맨 위 색 판(상단 색상)만 사용자가 고른다.
colors:
  # Light 테마(= System 밝게). 웹 web/src/styles/themes.css, iOS MCPalette.light (값 차이는 Plan Deviations)
  ground: "#f1f2f4"
  surface: "#ffffff"
  control: "#e1e4e9"
  ink: "#1e2229"
  ink-soft: "#5d6472"
  faded: "#a8aeb9"
  rule: "#e6e8ec"
  rule-strong: "#8a919d"
  accent: "#1f62e0"
  accent-fill: "#1f62e0"
  on-accent: "#ffffff"
  on-ink: "#ffffff"
  income: "#1f62e0"
  expense: "#b3222c"
  spend: "#f0525a"
  danger: "#b3222c"
  fixed: "#8f5a0a"
  recurring: "#1f7a55"
  sunday: "#b3222c"
  saturday: "#1f62e0"
  backdrop: "rgba(20, 22, 26, 0.4)"
  # Dark 테마(= System 어둡게). iOS MCPalette.dark
  ground-night: "#1d2025"
  surface-night: "#282c33"
  control-night: "#353a42"
  ink-night: "#eceef2"
  ink-soft-night: "#a4abb7"
  faded-night: "#5a616d"
  rule-night: "#353a42"
  rule-strong-night: "#7a828f"
  accent-night: "#76a6ff"
  accent-fill-night: "#2f6bdb"
  on-accent-night: "#ffffff"
  on-ink-night: "#1d2025"
  income-night: "#7fb0ff"
  expense-night: "#ff9da0"
  spend-night: "#ff6b70"
  danger-night: "#ff9da0"
  fixed-night: "#e2b15b"
  recurring-night: "#7fc8a4"
  sunday-night: "#ff9da0"
  saturday-night: "#7fb0ff"
  backdrop-night: "rgba(0, 0, 0, 0.55)"
headerColors:
  # 상단 색상 프리셋 6종 (웹 web/src/data/headerColors.ts HEADER_PALETTES, iOS HeaderColor.light/.dark — 같은 키·같은 hex).
  # bg 판 / fg 숫자·제목 / sec 라벨 / btn 아이콘 버튼 바탕 / cap 그룹 캡슐 트랙 / track·fill 예산 막대 / warn 예산 초과.
  # 밝은 짝·어두운 짝은 테마의 화면 모드(Dark·BlackPink·System 어둡게)가 고른다. 기본값 basic.
  basic:
    light: { bg: "#FFFFFF", fg: "#1E2229", sec: "#5D6472", btn: "#F1F2F4", cap: "#F1F2F4", track: "#E6E8EC", fill: "#1E2229", warn: "#D63A43" }
    dark: { bg: "#282C33", fg: "#ECEEF2", sec: "#A4ABB7", btn: "#353A42", cap: "#353A42", track: "#3A3F48", fill: "#C9CED8", warn: "#FF6B70" }
  sky:
    light: { bg: "#DCEAFE", fg: "#0F2347", sec: "#3E4F6E", btn: "rgba(255,255,255,.7)", cap: "rgba(255,255,255,.7)", track: "#BFD3F2", fill: "#0F2347", warn: "#C0263A" }
    dark: { bg: "#22344F", fg: "#E7EFFD", sec: "#AFC1DF", btn: "rgba(255,255,255,.10)", cap: "rgba(255,255,255,.10)", track: "rgba(255,255,255,.16)", fill: "#E7EFFD", warn: "#FFD25E" }
  cobalt:
    light: { bg: "#1360E2", fg: "#FFFFFF", sec: "#E8EFFD", btn: "rgba(255,255,255,.14)", cap: "rgba(0,0,0,.16)", track: "rgba(255,255,255,.26)", fill: "#FFFFFF", warn: "#FFD25E" }
    dark: { bg: "#0F3C93", fg: "#FFFFFF", sec: "#D6E2FA", btn: "rgba(255,255,255,.12)", cap: "rgba(255,255,255,.12)", track: "rgba(255,255,255,.2)", fill: "#FFFFFF", warn: "#FFD25E" }
  navy:
    light: { bg: "#1F2D52", fg: "#FFFFFF", sec: "#C9D3EA", btn: "rgba(255,255,255,.12)", cap: "rgba(0,0,0,.16)", track: "rgba(255,255,255,.2)", fill: "#FFFFFF", warn: "#FFD25E" }
    dark: { bg: "#141C33", fg: "#FFFFFF", sec: "#B4C0DC", btn: "rgba(255,255,255,.10)", cap: "rgba(255,255,255,.10)", track: "rgba(255,255,255,.18)", fill: "#FFFFFF", warn: "#FFD25E" }
  green:
    light: { bg: "#1F6B50", fg: "#FFFFFF", sec: "#D5EDE3", btn: "rgba(255,255,255,.14)", cap: "rgba(0,0,0,.16)", track: "rgba(255,255,255,.24)", fill: "#FFFFFF", warn: "#FFD25E" }
    dark: { bg: "#154634", fg: "#FFFFFF", sec: "#BFDCCF", btn: "rgba(255,255,255,.10)", cap: "rgba(255,255,255,.10)", track: "rgba(255,255,255,.18)", fill: "#FFFFFF", warn: "#FFD25E" }
  pink:
    light: { bg: "#B83A67", fg: "#FFFFFF", sec: "#FFEBF2", btn: "rgba(255,255,255,.14)", cap: "rgba(0,0,0,.16)", track: "rgba(255,255,255,.26)", fill: "#FFFFFF", warn: "#FFD25E" }
    dark: { bg: "#6E2440", fg: "#FFFFFF", sec: "#F5C9D8", btn: "rgba(255,255,255,.10)", cap: "rgba(255,255,255,.10)", track: "rgba(255,255,255,.2)", fill: "#FFFFFF", warn: "#FFD25E" }
typography:
  # text = 글자 스타일(--font). 기본 "시스템 폰트" 스택. 다른 글자 스타일을 고르면 이 스택이 바뀐다.
  # numeral = 숫자 요소 전용(--font-amount): 숫자 글꼴(기본 MoneyCheck Dongle) 뒤에 글자 스타일 스택.
  month-title:
    fontFamily: "'MoneyCheck Dongle', Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  amount-figure:
    fontFamily: "'MoneyCheck Dongle', Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "21px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  amount-xl:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  title:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  heading:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  input:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  body-strong:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.25
  label:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
  micro:
    fontFamily: "Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  calendar-day:
    fontFamily: "'MoneyCheck Dongle', Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1
  calendar-amount:
    fontFamily: "'MoneyCheck Dongle', Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif"
    fontSize: "10.5px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.01em"
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
  settings-card: "16px"
  list: "18px"
  lg: "20px"
  full: "999px"
spacing:
  sp-1: "4px"
  sp-2: "8px"
  sp-3: "12px"
  sp-4: "16px"
  sp-5: "20px"
  sp-6: "24px"
  sp-8: "32px"
  screen: "16px"
  sheet: "20px"
components:
  header-panel:
    backgroundColor: "{headerColors.<고른 색>.bg}"
    textColor: "{headerColors.<고른 색>.fg}"
    rounded: "0"
    padding: "safe-area + 6px 16px 20px"
  summary-band:
    backgroundColor: "{headerColors.<고른 색>.bg}"
    textColor: "{headerColors.<고른 색>.fg}"
    rounded: "0"
    padding: "0 16px 18px"
  top-bar:
    height: "48px"
  top-bar-month-title:
    textColor: "{headerColors.<고른 색>.fg}"
    typography: "{typography.month-title}"
    rounded: "{rounded.sm}"
    height: "44px"
  top-bar-month-arrow:
    textColor: "{headerColors.<고른 색>.sec}"
    width: "32px"
    height: "44px"
  top-bar-icon:
    textColor: "{headerColors.<고른 색>.fg}"
    width: "40px"
    height: "44px"
  top-bar-icon-active:
    backgroundColor: "{headerColors.<고른 색>.btn}"
    rounded: "{rounded.full}"
    height: "34px"
  group-capsule-track:
    backgroundColor: "{headerColors.<고른 색>.cap}"
    rounded: "20px"
    padding: "3px"
  group-capsule:
    textColor: "{headerColors.<고른 색>.fg}"
    rounded: "16px"
    height: "32px"
    padding: "0 14px"
  group-capsule-selected:
    backgroundColor: "{headerColors.<고른 색>.fg}"
    textColor: "{headerColors.<고른 색>.bg}"
    rounded: "16px"
    height: "32px"
  group-manage-button:
    backgroundColor: "{headerColors.<고른 색>.btn}"
    textColor: "{headerColors.<고른 색>.fg}"
    rounded: "{rounded.full}"
    size: "38px"
  summary-label:
    textColor: "{headerColors.<고른 색>.sec}"
    typography: "{typography.label}"
  summary-figure:
    textColor: "{headerColors.<고른 색>.fg}"
    typography: "{typography.amount-figure}"
  budget-bar-track:
    backgroundColor: "{headerColors.<고른 색>.track}"
    rounded: "4px"
    height: "8px"
  budget-bar-fill:
    backgroundColor: "{headerColors.<고른 색>.fill}"
    rounded: "4px"
    height: "8px"
  budget-bar-overflow:
    backgroundColor: "{headerColors.<고른 색>.warn}"
    rounded: "0 4px 4px 0"
    height: "8px"
  month-picker-popover:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    width: "272px"
    padding: "8px 12px 12px"
  month-picker-month-selected:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.sm}"
    height: "44px"
  source-chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.full}"
    height: "30px"
    padding: "0 12px"
  source-chip-all-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.full}"
    height: "30px"
  calendar-cell:
    rounded: "{rounded.sm}"
    height: "68px"
  calendar-day:
    textColor: "{colors.ink}"
    typography: "{typography.calendar-day}"
    rounded: "{rounded.full}"
    size: "24px"
  calendar-day-selected:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.full}"
    size: "24px"
  calendar-amount-income:
    textColor: "{colors.income}"
    typography: "{typography.calendar-amount}"
  calendar-amount-expense:
    textColor: "{colors.expense}"
    typography: "{typography.calendar-amount}"
  spend-circle:
    backgroundColor: "{colors.spend}"
    rounded: "{rounded.full}"
    size: "6px – 24px"
  day-list-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.list}"
    padding: "4px 14px 6px"
  transaction-row:
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "60px"
    padding: "8px 12px"
  category-circle:
    rounded: "{rounded.full}"
    size: "38px"
  badge:
    typography: "{typography.micro}"
    rounded: "{rounded.xs}"
    padding: "1px 5px"
  fab-add:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.full}"
    size: "58px"
  fab-receipt:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.accent}"
    rounded: "{rounded.full}"
    size: "48px"
  button-primary:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    height: "48px"
    width: "100%"
  button-secondary:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "44px"
  button-text:
    textColor: "{colors.accent}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "0 8px"
  button-destructive:
    textColor: "{colors.danger}"
    rounded: "{rounded.md}"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "0 12px"
  segmented-track:
    backgroundColor: "{colors.control}"
    rounded: "{rounded.md}"
    padding: "4px"
  segmented-segment:
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.sm}"
    height: "40px"
  segmented-pill-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "32px"
  switch:
    backgroundColor: "{colors.control}"
    rounded: "{rounded.full}"
    width: "51px"
    height: "31px"
  switch-on:
    backgroundColor: "{colors.accent-fill}"
    rounded: "{rounded.full}"
    width: "51px"
    height: "31px"
  sheet:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0 20px 20px"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    width: "300px"
  toast:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "12px 8px 12px 16px"
  keypad-key:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "54px"
  keypad-key-equals:
    backgroundColor: "{colors.fixed}"
    textColor: "{colors.on-ink}"
    rounded: "{rounded.md}"
    height: "54px"
  keypad-key-done:
    backgroundColor: "{colors.accent-fill}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    height: "54px"
  settings-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.settings-card}"
    padding: "4px"
  settings-row:
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "58px"
    padding: "10px 12px"
  settings-row-icon:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "9px"
    size: "32px"
  side-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  empty-state:
    textColor: "{colors.ink-soft}"
    typography: "{typography.body}"
    height: "96px"
---

# Design System: MoneyCheck

<!-- 2026-12-12 디자인 재개편(시안 D 혼합 + 그룹 1안 + 첫 화면 구성 + 숫자 글꼴 + 맨 위 버튼 1안)이 끝난 코드에서 다시 뽑은 최종본.
     이전판(같은 날 오전, "따뜻한 종이·장부" 방향)을 대체한다.
     값의 출처: web/src/styles/themes.css, web/src/styles/numerals.css, web/src/data/headerColors.ts, numberFont.ts,
     homeLayout.ts, fontLoader.ts, web/src/components/*.module.css(TopBar, GroupTabs, Dashboard, Calendar, HomeColumn 등),
     web/src/screens/settings/*, MoneyCheck/Helpers/DesignTokens.swift, HeaderColor.swift, NumberFont.swift, HomeLayout.swift,
     MoneyCheck/Views/Main/HomeScreenBlocks.swift, MainView.swift.
     방향·이유는 DECISIONS.md "## 디자인 재개편", 시안은 docs/design-comps/README.md(D, 그룹 선택 변형, 첫 화면 구성 1·2차, 맨 위 버튼 배치).
     시안과 코드, 웹과 iOS가 다르면 코드 값을 적고 맨 아래 "Plan Deviations"에 남겼다. -->

## Overview

**Creative North Star: "색 판 하나, 나머지는 데이터"**

첫 화면 맨 위에 사용자가 고른 색으로 칠한 판 하나가 있고, 그 아래는 무채색 바탕(#F1F2F4) 위 흰 면이다. 색은 두 가지 일에만 쓴다: 데이터(지출 원, 수입·지출 금액, 결제수단·그룹·카테고리 색)와 동작(파랑 #1F62E0). 장식으로 칠한 색이 없어서, 맨 위 색 판과 달력의 빨간 씀씀이 원이 화면에서 가장 먼저 눈에 들어온다. 이전판의 크림 종이 바탕·장부 겹줄·가는 선 지면은 frontend-design 기준의 흔한 AI 디자인 군집(크림 바탕, 신문 지면)에 해당해 버렸다(DECISIONS.md "디자인 재개편").

첫 화면은 위에서부터 색 판(맨 위 막대 → 그룹 캡슐 → 이번 달 요약과 예산 막대) → 결제수단 칩 → 씀씀이 원 달력 → 선택한 날 목록이다. 이 순서는 설정 "첫 화면 구성"에서 바꿀 수 있지만 맨 위 막대와 그룹 캡슐은 늘 색 판 안 맨 위에 있다. 주 동작 "내역 추가"는 오른쪽 아래 파란 원 하나다. 면은 평평하다. 깊이는 바탕(ground)과 면(surface)의 색 차이로 만들고, 그림자는 실제로 떠 있는 것(떠 있는 버튼, 팝오버·토스트, 시트·대화상자)에만 쓴다.

숫자가 이 앱의 얼굴이다. 금액·날짜·건수 같은 숫자 요소는 이 앱을 위해 직접 만든 숫자 글꼴(기본 "동글")로 그리고, 문장은 사용자가 고른 글자 스타일로 그린다. 숫자 글꼴은 숫자와 그 바로 뒤의 단위 글자(원·년·월·일·건·만·억)에만 들어가고, 문장 속 같은 글자("안내 문구만", "토요일")에는 들어가지 않는다.

밝게·어둡게 둘 다 1급이다. 어둡게는 같은 무채색을 어둡게 내린 값(#1D2025 바탕, #282C33 면)이고, 상단 색상도 프리셋마다 어두운 짝을 따로 갖는다. Pink·BlackPink 테마는 같은 구조에 분홍 바탕·분홍 동작색을 얹은 것이다. 웹과 iPhone/iPad는 같은 가계부라 색·용어·배치는 같고, 조작 방식만 각 플랫폼을 따른다.

**Key Characteristics:**
- 무채색 바탕(ground #F1F2F4) 위 흰 면(surface), 먹색(#1E2229) 글자, 동작 파랑(#1F62E0).
- 맨 위 색 판은 상단 색상 프리셋 6종(기본·하늘·코발트·남색·초록·분홍)에서 고르고, 테마와 따로 움직인다. 아래 모서리는 직각.
- 그룹 선택은 색 판 안의 캡슐 스위치(그룹 1안), 맨 위 막대는 월 왼쪽 + 동그라미 없는 아이콘 4개(맨 위 1안).
- 달력은 씀씀이 지도: 칸마다 날짜 → 금액 → 하루 예산 기준 √ 크기의 빨간 원.
- 숫자 글꼴은 직접 만든 4종(동글 기본·콩알·말랑·쓱싹) + Futura + 글자 스타일 따라가기. 숫자 요소에만 쓴다.
- 글자 스타일은 기기 글꼴 5종 + 처음 고를 때 내려받는 무료 한글 글꼴 4종(Pretendard·주아·개구·고운돋움).
- 카드는 테두리·그림자 없이 바탕과 면의 색 차이로만 나눈다.
- 첫 화면 구성(배치·블록 순서·프리셋·스위치 8개)과 상단 색상·숫자 글꼴은 기기에만 저장하고 동기화하지 않는다.

## Colors

무채색 바탕 위에 동작 파랑 하나와 데이터 잉크(수입·지출·씀씀이·고정·반복)만 얹은 팔레트다. 맨 위 색 판의 색은 이 팔레트가 아니라 상단 색상(`headerColors`)이 정한다.

### Primary
- **동작 파랑 (accent / accent-fill)**: 링크·텍스트 버튼·포커스 링·"한 달 보기"(글자로 쓸 때 `--accent`), 선택한 날 원·연·월 팝업의 선택한 달·주요 버튼·"내역 추가" 버튼·스위치 켜짐(채울 때 `--accent-fill`). 밝게는 둘이 같은 #1F62E0이고, 어둡게는 글자용 #76A6FF(바탕 위 6.7:1)과 흰 글자를 얹는 채움용 #2F6BDB(4.9:1)로 나뉜다. 같은 파랑이 수입(`--income`)과 토요일(`--saturday`)에도 쓰인다.
- **채움 위 글자 (on-accent)**: accent-fill 위 글자·아이콘. Light·Dark·Pink는 흰색, BlackPink는 검정(흰색은 분홍 위 3.7:1).

### Secondary
- **지출 (expense)**: 지출 금액 글자, 달력 칸 지출 금액, 일요일. 지출에는 늘 "-" 부호가 붙는다. 밝게 #B3222C, 어둡게 #FF9DA0.
- **씀씀이 (spend)**: 달력의 지출 원 하나에만 쓰는 채움 색(밝게 #F0525A, 어둡게 #FF6B70). 글자로는 쓰지 않는다(밝은 바탕 위 3.1:1).
- **위험 (danger)**: 삭제·위험 동작, 오류 토스트 테두리. 값은 지출과 같다.

### Tertiary
- **고정 지출 (fixed)**: 고정 지출 금액과 "고정" 배지, 계산기 연산자 글자와 "=" 키 채움(#8F5A0A, 어둡게 #E2B15B).
- **반복 (recurring)**: "반복" 배지 하나에만 쓴다(#1F7A55, 어둡게 #7FC8A4).
- **잉크 위 글자 (on-ink)**: 수입·지출·고정·위험 색으로 채운 면 위 글자(밝게 흰색, 어둡게 #1D2025).

### Neutral
- **바탕 (ground, `--bg`)**: 화면 바탕, 시트·대화상자 바탕, 설정 행 아이콘 타일 바탕, "전체" 칩이 켜졌을 때의 글자색.
- **면 (surface)**: 선택한 날 목록 묶음, 설정 묶음 카드, 결제수단 칩, 팝오버, 입력칸, 토스트, 확인 대화상자, 데스크톱/iPad 오른쪽 패널, "영수증" 버튼, 스위치 손잡이.
- **컨트롤 (control)**: 세그먼트 트랙, 계산기 키, 보조 버튼, 스위치 꺼짐, 시트 닫기 원, 달력 칸 hover.
- **먹 (ink, `--text`)**: 본문, 금액, 오늘 날짜 테두리(1.5px), "전체" 칩 켜짐 채움.
- **옅은 먹 (ink-soft, `--text-secondary`)**: 보조 글자, 요일 머리, 꺼진 칩 글자, 설정 값·설명, 내역 건수. 바탕 위 5.3:1, 면 위 5.9:1.
- **바랜 먹 (faded)**: 비활성, 빈 상태 장식 아이콘, 시트 손잡이, 스크롤바. 읽어야 하는 글자에는 쓰지 않는다. 다른 달 날짜는 이 색이 아니라 칸 전체를 투명도 45%로 흐린다.
- **선 (rule)**: 1px 구분선. 설정·목록 행 사이(들여쓴 선), 팝오버·토스트·입력칸 테두리, 세그먼트 알약 선택 칸 테두리. 카드 테두리로는 쓰지 않는다.
- **진한 선 (rule-strong)**: 저축 총 자산 위 선, 꺼진 스위치 테두리, "미지정" 분류 점.
- **덮개 (backdrop)**: 시트·대화상자 뒤 덮개.

### 상단 색상 (header color)

맨 위 색 판과 떨어진 요약 띠의 색이다. 프리셋 하나가 판(bg)·숫자(fg)·라벨(sec)·아이콘 버튼 바탕(btn)·그룹 캡슐 트랙(cap)·예산 막대(track/fill)·예산 초과(warn)를 한 묶음으로 갖고 있어, 무엇을 골라도 글자 대비가 4.5:1 이상으로 유지된다. 값은 프론트매터 `headerColors`가 정본이고 웹 `HEADER_PALETTES`와 iOS `HeaderColor`가 같은 키·같은 hex를 쓴다.

| 이름 (키) | 밝게 판 / 글자 | 어둡게 판 / 글자 | 성격 |
|---|---|---|---|
| 기본 (`basic`, 처음 설정) | #FFFFFF / #1E2229 | #282C33 / #ECEEF2 | 흰 면 판. 막대 채움 먹, 초과 빨강 |
| 하늘 (`sky`) | #DCEAFE / #0F2347 | #22344F / #E7EFFD | 옅은 판. 밝게 초과 빨강, 어둡게 노랑 |
| 코발트 (`cobalt`) | #1360E2 / #FFFFFF | #0F3C93 / #FFFFFF | 진한 판, 흰 글자·흰 막대, 초과 노랑 #FFD25E |
| 남색 (`navy`) | #1F2D52 / #FFFFFF | #141C33 / #FFFFFF | 진한 판 |
| 초록 (`green`) | #1F6B50 / #FFFFFF | #154634 / #FFFFFF | 진한 판 |
| 분홍 (`pink`) | #B83A67 / #FFFFFF | #6E2440 / #FFFFFF | 진한 판 |

- 밝은 짝·어두운 짝은 테마의 화면 모드가 고른다(Dark·BlackPink·System 어둡게 = 어두운 짝). 상단 색상은 테마를 바꾸지 않고, 테마도 상단 색상을 바꾸지 않는다.
- 진한 판(코발트·남색·초록·분홍)의 밝은 짝은 그룹 캡슐 트랙(cap)을 흰 덮개 대신 검정 16% 덮개로 둔다. 반투명 흰색이면 흰 글자가 4.3:1로 떨어진다.
- 빨강·주황 계열 판은 지출 빨강과 겹쳐 넣지 않았다.
- 웹은 `headerPanelVars()`가 판 요소에 `--p-bg --p-fg --p-sec --p-btn --p-cap --p-track --p-fill --p-warn`을 인라인으로 넣고, 판 안 부품(TopBar, GroupTabs, Dashboard)은 `--p-*`만 쓴다. iOS는 `HeaderColor.colors(for:)` → `HeaderPanelStyle`을 `\.headerPanelStyle` 환경 값으로 내려 준다.
- 상태 표시줄: 웹은 메인 화면에서 페이지 바탕(`html` 배경, `--status-bar-bg`)과 `theme-color`를 판 색으로 맞춘다(iOS 26 Safari가 상태 표시줄 아래를 페이지 색으로 흐리게 칠하기 때문, `data/statusBar.ts`). iOS는 판이 진하면(`isDarkPanel`) 상태 표시줄 글자를 흰색으로 바꾸고, 한 열에서는 판 바탕을 상태 표시줄 밑까지 위로 늘린다. iPad 2열에서는 판이 상태 표시줄 아래에서 시작한다.

### 테마별 값

프론트매터는 Light(= System 밝게)와 Dark(= System 어둡게)를 담는다. System 테마는 웹에서 `prefers-color-scheme`, iOS에서 `MCPalette.dynamic(light:dark:)` 동적 색으로 둘 사이를 따라간다. Pink와 BlackPink는 아래가 웹 `themes.css` 값이다. iOS `MCPalette.pink`/`.blackPink`는 몇 칸이 다르다(Plan Deviations).

| 역할 (웹 변수) | Pink | BlackPink |
|---|---|---|
| ground (`--bg`) | #FCEDF2 | #000000 |
| surface (`--surface`) | #FFFFFF | #18181C |
| control (`--control`) | #F6DDE6 | #27242B |
| ink (`--text`) | #2C1A2C | #FFFFFF |
| ink-soft (`--text-secondary`) | #6F5F71 | #A8979F |
| faded (`--faded`) | #B09CAA | #6B5E67 |
| rule (`--rule`) | #F0DDE3 | #2C282E |
| rule-strong (`--rule-strong`) | #9E8A98 | #8A7A86 |
| accent / accent-fill | #C2255A | #FF2A85 |
| on-accent | #FFFFFF | #000000 |
| income (`--income`) | #8E3570 | #5CA4FF |
| expense (`--expense`) | #B8322F | #FF7A72 |
| spend (`--spend`) | #F0587E | #FF453A |
| danger (`--danger`) | #B8322F | #FF7A72 |
| fixed (`--fixed`) | #A34A63 | #FF9500 |
| recurring (`--recurring`) | #2A7354 | #10B981 |
| sunday / saturday | #B8322F / #3A66C4 | #FF7A72 / #5CA4FF |
| backdrop | rgba(44,26,44,.35) | rgba(0,0,0,.6) |

옛 연분홍 장식색(`--accent-2`, iOS `Theme.secondaryAccentColor`)은 Pink #FFB7C5, BlackPink #FF85B3이고 글자로는 쓰지 않는다.

측정한 대비(Light, 바탕 #F1F2F4 / 면 #FFFFFF 기준): ink 14.2 / 16.0, ink-soft 5.3 / 5.9, accent 4.8 / 5.4, expense 5.9 / 6.6, fixed 5.2 / 5.8, recurring 4.7 / 5.3, accent-fill 위 흰 글자 5.4. Dark(바탕 #1D2025 / 면 #282C33): ink 14.1 / 12.1, ink-soft 7.1 / 6.1, accent 6.7 / 5.8, income 7.4, expense 8.2, accent-fill 위 흰 글자 4.9. control 위에 accent 글자를 얹으면 밝게 4.2라 쓰지 않는다.

### Named Rules

**The Neutral Ground Rule.** 바탕과 면은 색을 갖지 않는다. 바탕은 ground, 내용 면은 surface, 누르는 것은 control이다. 색은 데이터(수입·지출·씀씀이·고정·반복, 사용자가 정한 결제수단·그룹·카테고리 색)와 동작 파랑에만 들어간다. 맨 위 색 판이 이 규칙의 유일한 예외이고, 그 색은 사용자가 고른 것이다.

**The Panel Owns Its Colors Rule.** 색 판과 떨어진 요약 띠 안의 부품은 `--p-*`(iOS `headerPanelStyle`)만 쓰고 테마 변수를 쓰지 않는다. 판 밖 부품은 `--p-*`를 쓰지 않는다. 포커스 링도 판 안에서는 판 글자색(`--p-fg`)이다.

**The Data Colors Rule.** 분류·카테고리 24색 팔레트(`web/src/domain/palette.ts`, `MoneyCheck/Helpers/ColorPalette.swift`)와 기본 카테고리 색은 두 플랫폼이 동기화하는 사용자 데이터라 바꾸지 않는다. 그 색을 채운 면 위 글자는 `readableOn`(웹 `palette.ts`, iOS `Color.readableOn`)이 고른다. 그룹 색 점은 판 위에서 판 색 1.5px 테를 둘러 어느 판·캡슐 위에서도 떨어져 보이게 한다.

**The Sign-and-Color Rule.** 금액의 종류는 색만으로 알리지 않는다. 수입은 "+", 지출·고정 지출은 "-" 부호를 색과 함께 붙인다. 예산 초과도 색만이 아니라 빗금·느낌표 아이콘·문구("예산보다 N원 더 썼어요")가 함께 바뀐다.

## Typography

**Display Font:** 없음. 큰 숫자(월 제목, 요약 금액)는 숫자 글꼴이 맡는다.
**Body Font:** 글자 스타일(`--font`). 기본 "시스템 폰트" = `Futura, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', system-ui, -apple-system, sans-serif`(웹 `--font-base`). 라틴 글자·숫자는 Futura, 한글은 Apple SD Gothic Neo(둘 다 macOS·iOS 기본 글꼴). iOS 시스템 폰트는 시스템 글꼴.
**Numeral Font:** 숫자 글꼴(`--font-amount` = `--font-num`, 글자 스타일 스택). 기본 MoneyCheck Dongle.

**Character:** 문장은 차분한 고딕, 숫자는 둥글고 귀여운 손맛. 두 층을 섞지 않는다: 숫자 글꼴은 숫자 요소에만, 글자 스타일은 문장에만.

### 숫자 글꼴

설정 "숫자 글꼴"(웹 `data/numberFont.ts`, iOS `NumberFontChoice`)에서 고르고, 기기에만 저장한다(웹 `mc.numberFont`, iOS `@AppStorage("numberFont")`, 기본 `dongle`).

| 값 | 이름 | 파일 |
|---|---|---|
| `dongle` | 동글(기본) | MoneyCheck Dongle, 직접 만듦 |
| `kongal` | 콩알 | MoneyCheck Kongal, 직접 만듦 |
| `malang` | 말랑 | MoneyCheck Malang, 직접 만듦 |
| `sseukssak` | 쓱싹 | MoneyCheck Sseukssak, 직접 만듦 |
| `futura` | Futura | 기기 Futura를 같은 글자 범위로만 쓰는 "MoneyCheck Futura"(Medium·Bold) |
| `followText` | 글자 스타일 따라가기 | 숫자 글꼴 없음, 글자 스타일의 고정폭 숫자 |

- 직접 만든 4종은 SIL OFL 1.1, 보통(400)·굵게(700) 두 벌, 고정폭 숫자다. 각 WOFF 약 8KB라 앱·웹에 기본으로 넣고 내려받기가 없다(웹 `public/fonts/numerals`, iOS `MoneyCheck/Fonts`, 생성 스크립트 `tools/numeral-fonts`). 600 이상은 굵게를 쓴다.
- 들어 있는 글자는 숫자, `, . : + % /`, 공백, `K M`, 빼기(U+2212, U+002D), 한글 단위 `원 년 월 일 건 만 억`뿐이다. 웹 `@font-face`의 `unicode-range`가 정확히 이 범위라(`numberFont.test.ts`가 확인) 나머지 글자는 글자 스타일로 이어진다. iOS는 `UIFontDescriptor.cascadeList`(`NumberFontCascade`)로 같은 일을 한다.
- 웹은 고른 글꼴 파일만 `index.html`이 미리 불러온다. `<html data-num>`이 `--font-num`을 바꾼다.
- 설정 화면: 행마다 견본 "3,250,000원 · −93.5K · 12월 2일"을 그 글꼴로 그린 라디오 행(견본은 잘리지 않고 줄바꿈). 꼬리말 "금액과 날짜의 숫자, 그 바로 뒤의 원·년·월·일 같은 단위 글자에만 쓰여요…".

### 글자 스타일

설정 "글자 스타일"(웹 `<html data-font>` → `--font-text`, iOS `ThemeManager.fontName` → `AppFontStyle`). 기기에만 저장.

- **기기 글꼴 5종:** 시스템 폰트(기본), 명조체(Georgia·Noto Serif KR·AppleMyungjo), 둥근 고딕(Avenir Next·ui-rounded), 고정폭 폰트(Menlo·ui-monospace·D2Coding), 얇은 캡션(Helvetica Neue, 본문 300).
- **내려받는 무료 한글 글꼴 4종:** Pretendard(약 1.6MB), 주아(2.1MB), 개구(6.1MB), 고운돋움(7.2MB). 모두 OFL이고 우리 사이트 `/fonts/<글꼴>/`(web/public/fonts, 사용권 문서 포함)에 있다. 처음 고를 때(또는 그 스타일이 저장된 채 앱을 열 때)만 내려받는다. 웹은 `data/fontLoader.ts`가 받아 `document.fonts`에 "MC …" 이름으로 넣고, 받는 동안·실패하면 `--font-download-fallback`(Apple SD Gothic Neo 계열, Futura 없음)으로 보인다. 행 설명에 "처음 고를 때 1.6MB를 내려받아요", 받는 중 "글꼴을 내려받는 중이에요", 실패하면 다시 고르라는 문구. iOS는 `FontDownloadManager`가 같은 주소에서 받아 `CTFontManagerRegisterFontsForURL`로 이 앱에만 등록한다(CTFontManager가 TTF/OTF만 받아 원본 형식을 유지, 웹도 같은 파일).

### Hierarchy

웹은 `--fs-*` 변수(px), iOS는 `MCTextRole` + `View.mcFont(_:)`(숫자는 `mcNumberFont`·`MCMoneyText`·`MCNumberedText`)이다. iOS 글자는 텍스트 스타일에 묶여 Dynamic Type으로 커진다. 척도 자체는 이전판과 같고, 메인 화면은 시안 D의 크기를 리터럴로 쓴다(아래 두 번째 표).

| 역할 | 웹 | iOS `MCTextRole` (텍스트 스타일, 기준 pt) | 굵기 | 쓰임 |
|---|---|---|---|---|
| amount-xl | `--fs-amount-xl` 28 | `.amountXL` (`.title`, 28) | 700 | 입력 금액, 계산기 값, 저축 총 자산(웹) |
| title | `--fs-title` 20 | `.title` (`.title3`, 20) | 700 | 로그인 앱 이름, 저축 총 자산(iOS) |
| heading | `--fs-heading` 17 | `.heading` (`.headline`, 17) | 600 | 시트 제목, 섹션 제목, 도넛 가운데 합계, 연·월 팝업 연도, "총 자산" |
| input | `--fs-input` 16 | `.body` (`.body`, 17) | 400 / 500 | 웹 입력칸(iOS Safari 확대 방지로 16 고정), 설정 행 제목(500) |
| body | `--fs-body` 15 | `.body` / `.subhead` (15) | 400 | 본문, 빈 상태, 토스트, 설정 값 |
| body-strong | `--fs-body` 15 + 700 | `.bodyStrong` (`.subheadline`, 15) | 700 | 선택한 날 제목, 내역 행 제목, "남은 예산" 문구 |
| label | `--fs-label` 13 | `.label` (`.footnote`, 13) | 500~600 | 요약 라벨, 예산 사용률, 세그먼트, 설정 묶음 제목, 내역 건수, 주간 범위 |
| caption | `--fs-caption` 12 | `.caption` (`.caption`, 12) | 500~600 | 요일 머리(600), 설정 꼬리말 |
| micro | `--fs-micro` 11 | `.micro` (`.caption2`, 11) | 600 | 배지 |

**메인 화면 크기 (시안 D, 웹 css 리터럴 / iOS 같은 값)**

| 요소 | 크기 / 굵기 | 글꼴 |
|---|---|---|
| 맨 위 월 제목 "12월" | 26 / 800 (iOS `.heavy`), 좁으면 20 | 숫자 글꼴(제목 전체가 숫자+단위) |
| 요약 라벨 | 13 / 500, `--p-sec` | 글자 스타일 |
| 요약 금액 | 4개 21, 3개 18, 2개 21, 1개 34 / 500. 떨어진 띠는 18 / 16.5 / 19 / 28. 360급 폰은 19(4·2개)·16(3개) | 숫자 글꼴 |
| 예산 문구 "남은 예산 31,750원" | 15 / 700, 금액만 17 / 600 | 문장 글자 스타일, 금액+원 숫자 글꼴 |
| 그룹 캡슐 | 14 / 600, 선택 700 | 글자 스타일 |
| 결제수단 칩 | 13.5 / 600 (iOS `.label`) | 글자 스타일 |
| 달력 날짜 | 14 / 500, 선택·오늘 700 (데스크톱 15) | 숫자 글꼴 |
| 달력 칸 금액 | 10.5 / 500 (데스크톱 11), 자간 -0.01em | 숫자 글꼴 |
| 선택한 날 제목 / 건수 | 15 / 700 / 13 / 500 | 날짜·건수는 `NumberedText` / 숫자 글꼴 |
| 내역 행 제목 · 메모 · 금액 · 날짜 | 15/700 · 12.5 · 16/500 · 11.5/400 | 금액·날짜는 숫자 글꼴 |

줄 높이: `--lh-tight` 1.25(한 줄 금액·제목), `--lh-label` 1.4, `--lh-body` 1.5(`body` 기본값).

### Named Rules

**The Numeral Scope Rule.** 숫자 글꼴은 숫자 요소에만 쓴다: 금액, 달력 날짜·금액, 날짜 머리, 건수, 월 제목. 웹은 그런 요소에 `font-family: var(--font-amount)`를, 숫자와 한글이 섞인 글자("2026년 12월 12일 토요일", "11월 29일 – 12월 5일")는 `components/NumberedText.tsx`로 숫자 묶음만 감싼다(`numberRuns`: 숫자·`, . % + - / :`·U+2212와 그 바로 뒤의 `원 년 월 일 건 만 억`). 그래서 "토요일"의 "일", "문구만"의 "만"은 글자 스타일로 남는다. 일반 글자(`--font`)에는 숫자 글꼴을 넣지 않는다. iOS는 `mcNumberFont` / `MCMoneyText`(숫자 + "원") / `MCNumberedText`(같은 규칙, 앱 전용 글꼴일 때만 단위 포함)가 같다. 입력 화면 금액·계산기·연·월 팝업은 두 플랫폼 모두 글자 스타일을 쓴다.

**The Unit Rule.** 금액 뒤 "원"은 앱 전용 숫자 글꼴이면 숫자와 같은 글꼴·크기로 그린다(글꼴에 숫자에 맞춰 그려 둠). Futura·따라가기면 숫자보다 한 단계 작은 한글 글자(iOS 0.76배, 600, 웹 `WonAmount`)로 붙인다. 낭독기는 "3,250,000원"을 그대로 읽는다.

**The Tabular Rule.** 금액·날짜·퍼센트·건수는 고정폭 숫자다(직접 만든 글꼴은 원래 고정폭, 그 밖에는 `tabular-nums` / `.monospacedDigit()`). 금액은 오른쪽 정렬하고, 요약 칸은 개수에 따라 왼쪽·가운데·오른쪽으로 정렬한다.

**The Hangul Rule.** 본문 줄 높이 1.5, 라벨 1.4 이상. 웹 `body`에 `word-break: keep-all`, 문단 `p`에 `text-wrap: pretty`, 대화상자 제목에 `text-wrap: balance`.

**The Weight Rule.** 800은 맨 위 월 제목 하나. 700은 제목 성격의 한 줄(선택한 날 제목, 내역 행 제목, "남은 예산" 문구, 선택한 그룹 캡슐, 달력의 선택한 날·오늘, 주요 버튼)에 쓴다. 금액 숫자는 500이 기본이고 굵기 대신 크기로 위계를 만든다. "얇은 캡션" 글자 스타일에서도 caption·micro는 400 아래로 내리지 않는다(iOS `MCTextRole.weight(for:)`).

## Layout

간격은 4px 기반이다: 웹 `--sp-1`~`--sp-8`(4·8·12·16·20·24·32), iOS `MCSpace.xxs`~`.xxl`(같은 값). 화면 좌우 여백 16(`--sp-4`, `MCSpace.screen`), 시트 본문 좌우 20(`MCSpace.sheet`), 눌림 영역 최소 44(`MCSpace.minTap`). 메인 화면에는 시안 D의 리터럴 값(6·10·14·18 등)이 부분적으로 쓰인다.

### 첫 화면 구성 (블록과 배치)

메인 화면 기둥은 웹 `components/HomeColumn.tsx`, iOS `HomeColumnView`(`HomeScreenBlocks.swift`)이고, 설정의 미리보기도 같은 뷰를 쓴다.

- **색 판(늘 맨 위):** 맨 위 막대 → 그룹 캡슐(그룹이 1개 이상일 때만) → 요약(요약이 첫 블록일 때만). 판 아래 여백은 요약이 있으면 20, 없으면 12.
- **움직이는 블록 3개:** 요약(숫자 + 예산 막대), 달력(결제수단 칩 + 달력, 칩은 늘 달력 바로 위), 선택한 날 목록. 순서는 6가지.
- **요약이 첫 블록이 아니면** 그 자리에 같은 상단 색상으로 칠한 **요약 띠**가 놓인다: 화면 폭, 직각, 위아래 여백(웹 띠 바깥 10, 안쪽 아래 18), 숫자가 한 단계 작고 예산 막대 6. 흰 카드로 바꾸지 않는다(사용자 요청, 시안 L2의 "흰 카드"를 대체).

| 배치 (`homeLayout`) | 이름 | 블록 순서 |
|---|---|---|
| `summaryFirst` (처음 설정) | 요약 먼저 | [색 판 + 요약] → 칩 + 달력 → 목록 |
| `calendarFirst` | 달력 먼저 | [색 판] → 칩 + 달력 → 요약 띠 → 목록 |
| `weekly` | 주간 달력 | 요약 먼저와 같은 순서, 달력은 고른 날이 있는 한 주만("한 달 보기"로 펼침, 펼친 상태는 저장 안 함) |
| `custom` | 직접 배치 | 설정에서 끌어 바꾼 순서가 어느 템플릿과도 같지 않을 때 |

- 끌어서 바꾼 순서가 템플릿과 같으면 그 템플릿으로 돌아간다(주간 달력은 요약 먼저와 순서가 같아 끌어서는 되지 않음, `matchingLayout`).
- 보이는 항목은 스위치 8개(아래 Components "첫 화면 구성 설정")와 프리셋 간단·보통·자세히로 정한다.
- 저장(기기만, 동기화 안 함, 웹 백업 내보내기에도 넣지 않음. iOS 백업을 웹에서 복원할 때는 읽고, 잘못된 값은 항목별로 무시):

| 값 | 웹 저장 키 | iOS `@AppStorage` | 처음 값 |
|---|---|---|---|
| 배치 | `mc.homeLayout` | `homeLayout` | `summaryFirst` |
| 블록 순서 | `mc.homeBlockOrder` (`summary,calendar,dayList`) | `homeBlockOrder` | 요약, 달력, 목록 |
| 수입 · 지출 · 월간 합계 | `mc.homeShowIncome` · `mc.homeShowExpense` · `mc.homeShowMonthlyTotal` | `homeShowIncome` … | true |
| 연간 합계 | `mc.showYearlyTotal` (기존 키) | `showYearlyTotal` (기존, `UserSettings`) | true |
| 예산 막대 · 결제수단 칩 · 날짜별 금액 · 지출 원 | `mc.homeShowBudgetBar` · `mc.homeShowSourceChips` · `mc.homeShowDayAmounts` · `mc.homeShowSpendCircles` | `homeShowBudgetBar` … | true |
| 마지막으로 누른 프리셋 | `mc.homeLastPreset` | `homeLastPreset` | 없음 |
| 상단 색상 · 숫자 글꼴 | `mc.headerColor` · `mc.numberFont` | `headerColor` · `numberFont` | `basic` · `dongle` |

### 웹 반응형 (`web/src/screens/MainScreen.module.css`, `useMediaQuery.ts`)
- 휴대폰(< 768px): 한 열, 페이지 전체가 스크롤. 떠 있는 버튼은 화면에 고정, 본문 아래 여백 100px + 안전 영역.
- 태블릿(768~1023px): 같은 한 열을 가운데 560px로. 떠 있는 버튼도 그 열 안에. 시트는 가운데 480px 대화상자로 바뀐다.
- 데스크톱(≥ 1024px, `DESKTOP_QUERY`): 2열 격자 `minmax(440px, 560px) minmax(380px, 1fr)`, 간격 28, 최대 폭 1320. 왼쪽 열(색 판·블록)은 따로 스크롤하고 선택한 날 목록은 오른쪽 패널로 간다(선택한 날 / 월 목록 / 그래프). 목록·그래프 아이콘은 시트 대신 패널 보기를 바꾸고, 그때 그 아이콘 뒤에 캡슐이 깔린다. 달력 칸이 68 → 76으로 커진다.
- 맨 위 막대는 크기 컨테이너(`container: topbar`)라 화면 폭이 아니라 막대 폭으로 단계가 바뀐다(설정 미리보기·데스크톱 왼쪽 열도 같은 모양). 단계는 Components "Top Bar" 참고.

### iOS 반응형 (`MainView.swift`)
- 가로 `.compact`(iPhone, iPad 분할 좁은 쪽): 한 열 스크롤, 색 판 바탕이 상태 표시줄 밑까지(위로 당겨도 같은 색이 보이게 800pt 위로 늘림), 오른쪽 아래 떠 있는 버튼 둘.
- 가로 `.regular`(iPad): `horizontalSizeClass`로만 판단. 왼쪽 열 320~560 + 오른쪽 패널(최소 300, 나머지 폭), 간격 16, 최대 폭 1320. 색 판은 왼쪽 열 폭의 네모 판으로 상태 표시줄 아래에서 시작한다. 패널 위 `MCSegmentedPicker`로 "선택한 날 / 월 목록 / 그래프" 전환, 패널 스크롤 끝 여백 90.
- 달력 격자와 맨 위 아이콘은 `.dynamicTypeSize(...DynamicTypeSize.xxLarge)`에서 멈춘다. 맨 위 막대의 월 제목은 `ViewThatFits`로 단계를 고른다.

## Elevation & Depth

평평한 면이 기본이다. 깊이는 바탕(ground)과 면(surface)의 색 차이로 만들고, 카드·패널·목록 묶음에는 테두리도 그림자도 없다. 맨 위 색 판도 그림자·둥근 모서리 없이 색 차이만으로 아래와 나뉜다(기본 판: 흰 판 / #F1F2F4 바탕, 어둡게 #282C33 / #1D2025). 그림자는 화면 위에 실제로 떠 있는 것에만 쓴다.

### Shadow Vocabulary
- **팝오버·토스트 (`--shadow-1`, iOS `MCShadow.popover`)**: `0 2px 6px rgba(30,34,41,.08), 0 8px 24px rgba(30,34,41,.12)`. 연·월 팝업, 토스트, 로그인 화면 앱 아이콘 타일. 1px rule 테두리를 같이 둔다.
- **떠 있는 보조 버튼 (`--shadow-2`, iOS `MCShadow.floating`)**: `0 4px 12px rgba(30,34,41,.16)`. "영수증" 버튼.
- **주 동작 버튼 (`--shadow-accent`)**: `0 6px 16px rgba(31,98,224,.35)`(파란 그림자). "내역 추가" 버튼. iOS는 `Theme.actionFill.opacity(0.35)`, radius 8, y 6.
- **시트·대화상자 (`--shadow-3`, iOS `MCShadow.sheet`)**: `0 16px 48px rgba(20,22,26,.24)`. iOS 시트는 시스템 시트라 직접 쓰지 않는다.
- **어둡게(Dark·System 어둡게)**: `--shadow-1`·`--shadow-3`은 `0 0 0 1px var(--rule)` 고리 + 검정 40~45% 한 겹, `--shadow-2`·`--shadow-accent`는 검정 45% 한 겹(고리 없음). BlackPink는 세 단계 모두 고리 + 검정 60%. Pink는 자두색 그림자(`rgba(44,26,44,…)`)와 분홍 동작 그림자.
- **iOS 변환**: `MCShadow`는 CSS blur의 절반을 SwiftUI `radius`로 쓴다. `View.mcShadow(_:in:)`가 어둡게에서는 팝오버·시트 모양을 따라 1pt rule 테두리를 덧그린다(떠 있는 버튼은 빼고).

### Named Rules

**The Flat Surface Rule.** 카드·패널·목록 묶음에는 그림자와 테두리를 쓰지 않는다. 선택한 날 목록 묶음은 surface + 반경 18, 설정 묶음 카드는 반경 16, 오른쪽 패널은 반경 20. 카드 안에 카드를 넣지 않는다. 예외: 바탕과 면이 가까운 iOS Pink·BlackPink는 `Theme.cardEdge` 1pt 테두리를 둔다(웹은 없음).

**The Only-What-Floats Rule.** 그림자가 있다는 것은 "이것은 화면 위에 떠 있다"는 뜻이다. 떠 있는 버튼·팝오버·토스트·시트·대화상자 밖에서는 그림자를 쓰지 않는다(예외: 로그인 화면 앱 아이콘 타일의 `--shadow-1`).

## Shapes

모서리 단계: `--r-xs` 4(배지), `--r-sm` 8(달력 칸 포커스 면, 연·월 칸, 작은 텍스트 버튼, 세그먼트 한 칸, 월 제목 눌림 면), `--r-md` 12(버튼, 입력칸, 계산기 키, 토스트, 팝오버, 세그먼트 트랙, 설정 행·내역 행 눌림 면), 16(설정 묶음 카드), 18(선택한 날 목록 묶음, iOS `MCRadius.list`), `--r-lg` 20(시트, 대화상자, 오른쪽 패널), `--r-full`(칩, 그룹 캡슐, 아이콘 캡슐, 떠 있는 버튼, 스위치, 달력 날짜 원, 씀씀이 원, 점). 예산 막대는 반경 4(높이 8, 떨어진 띠는 높이 6·반경 3). iOS는 `MCRadius.*`에 `style: .continuous`, 완전한 원은 `Circle()`·`Capsule()`이다. 웹 시트는 휴대폰에서 위 두 모서리만 20, 768px 이상에서 네 모서리 20.

선은 1px(iOS 1pt)이 기본이다. 예외: 오늘 날짜의 1.5px 먹 테두리, 씀씀이 원이 24에서 멈춘 날의 1.5px 바깥 테(1.5 틈), 꺼진 분류 칩의 1.5px 속 빈 점, 그룹 색 점의 1.5px 판 색 테, 저축 총 자산 위 1.5px rule-strong 선. 설정·목록 행 사이 선은 제목이 시작하는 위치부터 긋는다(웹 설정: 아이콘 칸이 있으면 58px, 없으면 16px).

### Named Rules

**The Square Panel Rule.** 맨 위 색 판과 요약 띠는 직각이다. 둥근 아래 모서리·그림자·테두리를 두지 않고 화면 폭(2열에서는 왼쪽 열 폭)을 꽉 채운다. 판이 "떠 있는 카드"가 아니라 "화면의 윗부분"으로 읽히게 하려는 것이다(사용자 결정, 시안 D의 26pt 둥근 모서리를 뺌).

**The Capsule Family Rule.** 판 안에서 누르는 것은 모두 캡슐이다: 그룹 캡슐 트랙과 알약, 맨 위 아이콘의 hover·활성 캡슐, 그룹 관리 원 버튼. 판 밖의 결제수단 칩도 캡슐이라 위아래가 한 가족으로 보인다. 네모난 탭·밑줄 탭은 쓰지 않는다.

**The Total Rule.** 합계 위 진한 선은 저축 계좌 목록 끝의 "총 자산" 한 곳에만 쓴다(웹 `.totalRuled`, iOS `LedgerTotalRule`). 계좌가 0개면 선도 긋지 않는다. 메인 요약에는 더 이상 합계 선이 없다(2×2 칸 배치로 바뀜).

## Components

모든 컴포넌트는 역할 변수만 쓴다(웹 컴포넌트 css에 hex 없음, Google/Apple 로그인 버튼의 규격색만 예외. 상단 색상 값은 `data/headerColors.ts`에만). 공통 상태: hover는 먹 4~10% 덧칠(판 안에서는 `--p-fg` 8~10%), 누름은 `scale(0.98)`(아이콘·떠 있는 버튼 0.9~0.94), 키보드 포커스는 `:focus-visible` 2px 외곽선(판 밖 accent, 판 안 `--p-fg`), 비활성은 투명도 0.4. hover 효과는 `@media (hover: hover)` 안에서만.

### Header Panel (색 판)
- **구성:** 맨 위 막대(높이 48) → 그룹 캡슐 줄(위 10, 그룹이 있을 때만) → 요약(위 14). 좌우 안쪽 16, 위 = 안전 영역 + 6(설정 미리보기는 14), 아래 20(요약 없으면 12). 바탕 `--p-bg`, 글자 `--p-fg`.
- **모양:** 직각, 그림자·테두리 없음, 화면 폭. 웹 `HomeColumn.module.css` `.panel`, iOS `HomeColumnView.headerPanel`.
- **떨어진 요약 띠:** 같은 `--p-*`, 직각, 화면 폭(웹 `.band`, iOS `summaryBand`).

### Top Bar (맨 위 막대, 1안 "아이콘만")
- **구성:** 왼쪽 ‹ 12월 ⌄ ›, 오른쪽에 동그라미 없는 아이콘 4개: 검색 · 그래프 · 목록 · 설정(이 순서). 웹 `TopBar.tsx`, iOS `MainView.topAppBar` + `TopBarMetrics`·`TopBarIconLabel`·`TopBarMonthArrow`·`TopBarMonthTitle`.
- **월 제목:** 26/800, 숫자 글꼴(iOS `MCNumberedText`, `.heavy`), `--p-fg`, 높이 44, 반경 8. 올해면 "12월", 다른 해면 "2025년 12월". 옆의 ⌄(16, 굵기 2.8)는 장식이고 팝업이 열리면 180° 돈다. 열린 동안 제목 바탕 `--p-btn`, hover는 `--p-fg` 8%.
- **이전/다음 화살표:** 눌림 32×44, 아이콘 20(굵기 2.4), `--p-sec`, hover `--p-fg`.
- **오른쪽 아이콘:** 아이콘 22(굵기 2, iOS `.title2` medium), `--p-fg`, 눌림 40×44, 아이콘 사이 4. 원 바탕 없음. hover와 포커스 링은 아이콘 뒤 40×34 캡슐로 그린다(hover `--p-btn` 70%, 포커스 2px `--p-fg` 고리).
- **활성:** 데스크톱/iPad에서 그 보기(목록·그래프)가 오른쪽 패널에 열려 있으면 아이콘 뒤에 `--p-btn` 캡슐(높이 34)을 깐다(웹 `data-active` + `aria-pressed`, iOS `isActive`). 동작 파랑으로 채우지 않는다.
- **가장자리:** 왼쪽 화살표 모양과 마지막 아이콘 모양이 화면 여백 16 근처에 오도록 막대를 판 안쪽 여백으로 8 / 4 내민다.
- **긴 제목 단계 (막대 폭 기준, 숫자는 잘리지도 줄바꿈되지도 않음):** "2025년 12월"은 막대 460 미만에서 20 → 416 미만에서 두 줄(위에 연도 12/700 `--p-sec`, 아래 월 22) → 324 미만에서 ⌄ 뺌. 올해 "12월"은 340 미만에서 20 → 319 미만에서 ⌄ 뺌. 고정 부분 합 = 2×32 + 8 + 4×40 + 3×4 = 244, 가장 넓은 숫자 글꼴(말랑) 기준. iOS는 `ViewThatFits`로 같은 차례(26 → 20 → 두 줄 → ⌄ 뺌)를 밟고, 낭독기는 한 줄 제목 그대로 읽는다. iOS 아이콘 간격 4pt로 iPhone SE에서도 26 제목을 지킨다.
- **동기화 표시 (iOS):** 진행 중·오류일 때만 설정 아이콘 오른쪽 아래 작은 표시.
- **데모 표시 (웹):** 데모 모드면 판 바로 아래 페이지 흐름 안에 "데모 모드" 작은 알약(`MainScreen` `DemoBadge`). 떠 있지 않아 아무것도 가리지 않는다.

### Month Picker (연·월 팝업)
- **Style:** surface + 1px rule + `--shadow-1`, 반경 12, 폭 272(iOS 264, 시스템 팝오버). 월 묶음(맨 위 막대 왼쪽)에 **왼쪽 정렬**해 휴대폰에서 화면 밖으로 나가지 않는다. 위로 4px 내려오며 나타난다. 위: 연도(heading) + 44×44 화살표. 아래: 3열 월 칸(높이 44, 반경 8). 맨 아래: "오늘" 보조 버튼(control).
- **State:** 선택한 달 = accent-fill + on-accent, hover = control. 비모달 팝오버라 포커스를 가두지 않는다. 글자는 글자 스타일(숫자 글꼴 아님).

### Group Capsules (그룹 선택, 1안 "판 안 캡슐")
- **위치:** 색 판 안, 맨 위 막대와 요약 사이. 살아 있는 그룹이 1개 이상일 때만 보인다(그룹을 안 쓰면 이전과 같은 화면).
- **트랙:** 완전한 캡슐(반경 20), 바탕 `--p-cap`, 안쪽 3. 그룹이 많으면 가로 스크롤(스크롤바 숨김).
- **알약:** 높이 32(위아래 6씩 늘린 눌림 44), 좌우 14, 반경 16, 14/600. 기본 = 투명 바탕 + `--p-fg` 글자, hover `--p-fg` 10%. 선택 = `--p-fg` 채움 + `--p-bg` 글자 + 700(기본 판에서는 먹 알약에 흰 글자, 진한 판에서는 흰 알약에 판 색 글자). 바뀜은 180ms.
- **그룹 색 점:** 이름 앞 8, 판 색 1.5px 테. "전체"에는 점이 없다.
- **그룹 관리:** 줄 끝 38 원 버튼(눌림 44), `--p-btn` 바탕 + `--p-fg` 조절 아이콘 18. 이름은 "그룹 관리"(낭독기·툴팁).
- **접근성:** `role="tablist"`/`tab` + `aria-selected`. 선택은 기기에만 저장(`mc.selectedGroupKey`).

### Month Summary (요약)
- **숫자:** 수입 · 지출 · 월간 합계 · 연간 합계 중 켠 것만, 늘 이 순서. 라벨 13/500 `--p-sec` 위, 금액(숫자 글꼴 500, `--p-fg`) 아래. 금액은 한 줄, 넘치면 말줄임.
- **개수별 배치:** 4개 = 2×2(왼쪽 줄 수입·지출, 오른쪽 줄 월간·연간 합계, 오른쪽 줄은 오른쪽 정렬) 21px / 3개 = 한 줄 세 칸(왼쪽·가운데·오른쪽) 18px / 2개 = 한 줄 두 칸(왼쪽·오른쪽) 21px / 1개 = 큰 숫자 하나 34px. 칸 사이 12.
- **iOS:** `DashboardView(visibility:detached:)`, 같은 크기 규칙.

### Budget Bar (예산 막대)
- **문구 줄:** 왼쪽 "남은 예산 31,750원"(15/700 `--p-fg`, 금액+원만 숫자 글꼴 17/600), 오른쪽 사용률 "예산 97% 사용"(13/500 `--p-sec`). 그룹 탭이면 "생활비 예산 64% 사용". 좁으면 두 줄로 감긴다.
- **막대:** 높이 8, 반경 4, 트랙 `--p-track`, 채움 `--p-fill`(기본 판은 먹, 진한 판은 흰색). 채움 폭 변화 240ms. 떨어진 요약 띠에서는 높이 6.
- **예산 초과:** 막대 전체가 사용액이 된다. 예산만큼(예산 ÷ 사용액)을 채우고 2px 틈 뒤 넘친 만큼을 `--p-warn` 빗금(-45°, 4px / 3px 70%)으로 잇는다. 문구는 느낌표 아이콘(16, `--p-warn`) + "예산보다 N원 더 썼어요". 색·빗금·아이콘·문구가 함께 바뀐다(`role="progressbar"`, `aria-valuetext`에 같은 문구).
- **예산 없음:** 막대 없이 "예산이 설정되지 않았어요"만. 그룹 탭이면 뒤에 "· 설정" 링크(밑줄, `--p-fg`). 첫 화면 구성에서 예산 막대를 켜 두면 이 안내도 보인다.

### Payment Source Chips (결제수단·분류 칩)
- **Style:** 캡슐 높이 30(웹, 눌림 44) / 32(iOS, 위아래 6 더해 44), 좌우 12, 점과 글자 사이 6, 13.5/600(iOS `.label`). 바탕 surface(바탕 위 흰 캡슐), 칩 사이 7. 판 바로 아래 줄 위 여백 14. 분류 색은 점(8)에만.
- **State:** 켜짐(보임) = 먹 글자 + 분류 색으로 채운 점. 꺼짐(숨김) = ink-soft 글자 + 속 빈 1.5px 고리 점(웹 고리 = 글자색, iOS 고리 = 분류 색). 점 모양으로도 상태를 알린다.
- **"전체":** 점 없음. 모두 보일 때 켜짐 = 먹 채움 + 바탕색 글자. **"미지정":** 점만 rule-strong.
- **첫 화면 구성에서 끄면** 숨김 목록(`mc.hiddenPaymentSourceKeys`)을 비워 "전체"로 되돌린다. 보이지 않는 필터가 숫자를 바꾸지 않게 한다.
- **선택 칩 (웹 `ChipGroup`, 입력·설정 화면):** 같은 캡슐. 선택 = 지정 색 채움 + `readableOn` 글자. 선택 안 됨 = control(또는 `--chip-bg`) + ink-soft.

### Calendar (씀씀이 지도)
- **격자:** 7열, 좌우 여백 16, 주 사이 선 없음. 요일 머리 12/600 ink-soft, 일요일 `--sunday`, 토요일 `--saturday`. 4~5주 달은 다음 달만 있는 마지막 주를 뺀다.
- **칸:** 위에서 아래로 날짜 → 금액 줄 → 씀씀이 원. 높이는 첫 화면 구성에 따라 금액+원 68 / 금액만 52 / 원만 54 / 둘 다 끔 40(데스크톱 76 / 58 / 60 / 46). iOS는 원이 있으면 테가 아래 칸에 닿지 않을 여유 4를 더하고 `@ScaledMetric`으로 함께 커진다.
- **날짜:** 24 원 안에 14/500 숫자 글꼴(데스크톱 28 원 / 15, iOS 25). 선택 = accent-fill 원 + on-accent + 700, 오늘 = 1.5px 먹 안쪽 테두리 + 700(선택되면 채움만), 다른 달 = 칸 전체 투명도 45%, hover = 날짜 원에 control.
- **금액:** 10.5/500 숫자 글꼴, 수입 "+" `--income`, 지출 "-" `--expense`, 1,000 이상 K, 1,000,000 이상 M. 있는 것만 수입 → 지출 순으로 날짜 바로 아래부터 쌓는다.
- **씀씀이 원:** 지름 = 6 + 9 × √(그날 지출 ÷ 하루 예산), 최대 24. 하루 예산 = 월 예산 ÷ 그 달 일수(그룹 탭이면 그 그룹 예산). 예산이 없으면 그 달 지출이 있는 날들의 지출 중앙값. 24에서 멈춘 날(하루 예산의 약 4배 초과)은 1.5px 틈 + 1.5px 바깥 테. 색 `--spend`, 수입에는 원이 없다. 원은 글자 아래 남은 자리에만 그려 금액을 덮지 않는다. 주간 달력에서도 기준은 한 달 전체라 펼쳐도 크기가 같다. 웹 `spendDot.ts`, iOS `SpendingDisc`.
- **주간 달력:** 격자 위 줄에 ‹ 11월 29일 – 12월 5일 ›(13/600, `NumberedText`, 화살표 44×44)와 오른쪽 "한 달 보기 ⌄" / "한 주 보기 ⌃"(13/600 accent). 밀기는 한 주씩.
- **달 넘기기:** 좌우 밀기(웹 `touch-action: pan-y`, iOS `DragGesture`), 데스크톱은 마우스 휠도. 새 격자가 180ms 투명도로 나타난다.

### Selected Day List (선택한 날 목록)
- **Style:** 한 열에서는 바탕 위 surface 묶음 하나(반경 18, 안쪽 4·14·6), 2열에서는 오른쪽 패널 안에 그대로. 머리: 날짜 15/700 + 바로 뒤 건수 13/500 ink-soft(오른쪽 끝은 떠 있는 버튼 자리라 비움). "선택한 날짜" 머리말은 낭독기 이름으로만 둔다.

### Transaction Row
- **Style:** 최소 높이 60, 안쪽 8·12, 반경 12(눌림 면). 왼쪽 카테고리 원 38, 카테고리 이름 15/700 + 배지, 그 아래 "● 분류, 메모"(12.5, ink-soft, 점은 분류 색), 오른쪽 금액 16/500(종류 색 + 부호, "원"은 한 단계 작게) 위, 날짜 11.5/400 아래.
- **배지:** micro, 반경 4, 안쪽 1·5. "반복" recurring, "고정" fixed, 바탕은 같은 색 8% 틴트(iOS 12%).
- **State:** hover 먹 4%, 누름 먹 6%. 휴대폰은 왼쪽으로 밀어 삭제, 마우스 환경은 행 끝 휴지통.

### Floating Buttons
- **"내역 추가" (주 동작):** 58 원, accent-fill + on-accent 연필 아이콘, `--shadow-accent`.
- **"영수증" (보조):** 48 원, surface + accent 아이콘, `--shadow-2`. 웹은 OCR 인식 데이터를 받는 동안 가장자리에 accent 진행 고리(받은 비율만큼, 모르면 4분의 1 호가 돎, 움직임 줄이기면 돌지 않음, `Fabs` `OcrProgressRing`). iOS는 진행 표시 없음.
- **위치:** 오른쪽 16, 사이 12. 웹 아래 26 + 안전 영역, iOS 아래 14. 데스크톱/iPad는 오른쪽 패널 안 오른쪽 아래.

### Sheets
- **웹 (`Sheet`):** 바탕 ground, 휴대폰은 아래에서 올라오는 시트(위 모서리 20, 손잡이 36×5 faded, 최대 높이 화면 - 24), 768px 이상은 가운데 480 대화상자(반경 20, 최대 760). `--shadow-3`, 덮개 `--backdrop`. 제목 heading. 닫기 원 36(control). 본문 좌우 20.
- **iOS:** 시스템 시트 + 내비게이션 바. 계산기는 `.presentationDetents([.fraction(0.55)])`.
- **확인 대화상자:** surface, 폭 300, 반경 20. 아래 1px rule로 나눈 두 버튼(위험은 danger).
- **토스트:** 위 가운데, surface + 1px rule + `--shadow-1`, 반경 12, body 15/500. 오류는 danger 테두리 + 앞 아이콘. 닫기 원 32.

### Inputs / Fields
- **Style:** 높이 48, 반경 12, surface + 1px rule, 웹 16px, 자리표시 ink-soft. 금액 칸은 오른쪽에 단위.
- **Focus:** 테두리 accent + 바깥 2px 링. 웹 전역 `caret-color`·`accent-color`·`::selection`(accent 24%)도 동작 파랑.
- **Switch:** 51×31 캡슐. 꺼짐 control + rule-strong 안쪽 테두리, 켜짐 accent-fill(또는 지정 색), 손잡이 25 surface.
- **Segmented control:** 트랙 control, 반경 12, 안쪽 4. 칸 높이 40, 반경 8. 채움형 = 선택 칸이 지정 색, 알약형 = 선택 칸이 surface + 1px rule, 높이 32, label.
- **iOS 세그먼트 (`MCSegmentedPicker`):** 웹 알약형과 같은 모양(트랙 control, 칸 38 + 눌림 44, 선택 칸 surface + 1pt rule).
- **Calculator pad:** 표시부 surface, 키 54 높이·반경 12·control. 지우기 danger, 연산자 fixed 글자, "=" fixed 채움, "입력 완료" accent-fill.

### Chart (그래프)
- **도넛:** 조각 사이 2px 틈은 놓인 면의 색(`--donut-gap`, iOS `SectorMark(angularInset:)`). 안쪽 지름 60%. 가운데 caption(ink-soft) + 합계 heading.
- **범례:** 행 최소 48, 행 사이 1px rule. 색 점 + 아이콘 + 이름 + 퍼센트·금액 두 열(각각 오른쪽 정렬).

### Settings Lists
- **웹 (`Settings.module.css`):** 묶음 제목 13/600 ink-soft(좌우 16) + 카드(surface, 반경 16, 안쪽 4, 테두리 없음). **행 최소 높이 58**, 안쪽 10·12, 반경 12, 요소 사이 14: [아이콘 타일 32(반경 9, ground 바탕, 먹 아이콘)] 제목 16/500(한 줄) + 부제 13/400 ink-soft … 값 15 ink-soft(최대 45%, 오른쪽) + 갈매기 화살표(투명도 0.6). 행 사이 들여쓴 1px rule(아이콘이 있으면 왼쪽 58부터). hover 먹 5%, 누름 8%. 꼬리말 12/500 ink-soft.
- **iOS (`SettingsManagementViews.swift` `SettingsTheme`):** `.insetGrouped` 목록, 바탕 ground, 행 바탕 surface, **행 최소 높이 56**(사용자 요청 "56 이상"), 아이콘 칸 28, 행 좌우 16, 묶음 제목을 크게.
- **설정 첫 목록 순서:** 일반(테마 설정 · 글자 스타일 · 숫자 글꼴) → 상단 색상 카드 → 첫 화면 구성 줄(값 "요약 먼저, 자세히") → 달력과 알림 → 관리 → 예산 → 계정 → 백업 → 개인정보 → 앱 정보. 캘린더 설정에는 시작 요일만 남았다("연간 합계 표시"는 첫 화면 구성으로 옮김).
- **상단 색상 카드 (`SettingsHeaderColorCard`, iOS `HeaderColorSettingsSection`):** 제목 "상단 색상", 설명 "첫 화면 맨 위와 요약 칸에 쓰여요. 테마와 따로 정하고, 어두운 화면에서는 같은 색이 어둡게 바뀌어요.", 이번 달 실제 숫자로 그린 작은 판 미리보기(장식), 이름 붙은 둥근 견본 6개(고른 것에 체크). 라디오 그룹(화살표·Home·End로 이동), 고르면 바로 적용, 저장 버튼 없음.
- **테마 미리보기:** 둥근 견본 안에 그 테마의 바탕색 + 동작색 점(System은 밝은·어두운 바탕을 대각선으로 반씩).
- **저축 총 자산:** 계좌 행 → 1.5px rule-strong 선(웹) / `LedgerTotalRule`(iOS) → "총 자산"(heading) + 금액(웹 amount-xl 28/700, iOS title 20/700). 계좌가 없으면 선 없음.

### 첫 화면 구성 설정 (`SettingsHomeLayoutPage`, iOS `HomeLayoutSettingsView`)
위에서 아래로, 모두 바로 적용되고 기기에만 저장된다.
1. **미리보기:** 실제 메인 화면 기둥(`HomeColumn` / `HomeColumnView`)을 아이폰 폭 390으로 그려 줄인 것(웹 표시 폭 220, 높이 780 기준). 지금 테마·화면 모드·상단 색상·글자 스타일·숫자 글꼴·배치·스위치와 이번 달 실제 데이터를 그대로 따라간다. 눌리지 않고(`inert`), 낭독기에는 "첫 화면 미리보기, 달력 먼저, 보통" 한 줄로 읽힌다. iOS 미리보기는 기기 글자 크기와 무관하게 기본 크기로 그린다.
2. **화면 배치:** 그림 카드 3장(요약 먼저 "처음 설정" / 달력 먼저 "달력이 위로" / 주간 달력 "내역을 크게"), 라디오. 꼬리말 "그룹 고르기는 늘 맨 위 색 판 안에, 결제수단 칩은 늘 달력 바로 위에 있어요."
3. **순서:** 블록 3개(요약 / 달력 / 선택한 날 목록) 목록. 오른쪽 손잡이를 끌거나 위/아래 화살표 버튼(키보드·낭독기용)으로 바꾼다. 템플릿과 같지 않으면 "직접 배치". 꼬리말 "요약이 맨 위면 색 판 안에 들어가고, 다른 자리면 같은 색 띠로 보여요."
4. **보이는 항목:** 간단 / 보통 / 자세히 세그먼트 + 스위치 8개(요약 숫자: 수입·지출·월간 합계·연간 합계 / 예산: 남은 예산 막대 / 달력: 결제수단 칩·날짜별 금액·지출 원).

| 항목 | 간단 | 보통 | 자세히 (처음 설정) |
|---|---|---|---|
| 수입 · 월간 합계 | 끔 | 켬 | 켬 |
| 지출 · 남은 예산 막대 · 날짜별 금액 | 켬 | 켬 | 켬 |
| 연간 합계 | 끔 | 끔 | 켬 |
| 결제수단 칩 · 지출 원 | 끔 | 켬 | 켬 |

   - 프리셋은 저장하지 않고 스위치에서 계산한다. 어느 프리셋과도 같지 않으면 선택이 풀리고 "직접 구성: 보통에서 1개를 바꿨어요 / 보통으로 되돌리기" 안내가 나온다(기준 = 마지막으로 누른 프리셋 `homeLastPreset`, 없으면 차이가 가장 적은 것).
   - 요약 숫자는 하나 이상 켜 두어야 한다. 하나만 남으면 그 스위치를 흐리게 해 끌 수 없게 하고, 저장 값이 모두 꺼져 있으면 지출을 켠다.
5. **처음 상태로 되돌리기:** 요약 먼저 + 자세히.

### Empty States
- **Style:** 최소 높이 96, 가운데 정렬. 장식 아이콘(웹 lucide 24 / iOS SF Symbol, faded, 낭독기가 읽지 않음) + 문구(ink-soft, 해요체).
- **플랫폼 차이:** iOS는 메인·목록·그래프·검색·반복 모두 `MCEmptyState`. 웹은 메인 선택한 날(`DayList`)에만 아이콘이 있고, 목록·그래프 시트는 문구 한 줄.

### Desktop / iPad Two-Column Panel
- **Style:** surface, 반경 20, 테두리·그림자 없음, 넘침 잘라냄. 위 보기 전환: 웹은 control 트랙(반경 12, 안쪽 3) 안 34 높이 칸(13/600), 선택 칸 surface + 1px rule. iOS는 `MCSegmentedPicker`.
- **Content:** 아래 여백 90~96(떠 있는 버튼 자리).

### Icons
- 웹은 lucide-react, iOS는 SF Symbols. 한 화면에서 세트를 섞지 않는다. 맨 위 아이콘: 웹 검색 `Search`·그래프 `ChartNoAxesColumn`·목록 `List`·설정 `Settings`(22, 굵기 2), 월 화살표 20/2.4, 제목 ⌄ 16/2.8, 그룹 관리 `SlidersHorizontal` 18/2. 그 밖은 1.75~2.5.

### Motion
- 시간: 누름 120ms(`--dur-press`, `MCMotion.press`), 상태 180ms(`--dur-state`, `.state`), 시트·팝오버·막대 채움 240ms(`--dur-sheet`, `.sheet`). 곡선 `cubic-bezier(0.22, 1, 0.36, 1)`(`--ease-out`).
- **움직임 줄이기:** 웹은 `prefers-reduced-motion: reduce`에서 `--dur-*`를 0ms로, 전역 애니메이션·전환을 0.01ms로. iOS는 `withMCAnimation`·`View.mcAnimation(_:value:)`이 `accessibilityReduceMotion`이면 바로 바꾼다. 화면 코드에서 `withAnimation`·`.animation`을 직접 쓰지 않는다.

## Do's and Don'ts

### Do:
- **Do** 색은 역할 변수(`--bg --surface --control --text --text-secondary --faded --rule --rule-strong --accent --accent-fill --on-accent --on-ink --income --expense --spend --fixed --danger --recurring --sunday --saturday`)와 iOS `Theme.*`로만 쓴다. hex는 `themes.css`·`DesignTokens.swift`(테마)와 `headerColors.ts`·`HeaderColor.swift`(상단 색상)에만 둔다.
- **Do** 색 판·요약 띠 안의 부품은 `--p-*` / `headerPanelStyle`만 쓴다.
- **Do** 금액·날짜·건수는 숫자 글꼴(`--font-amount`, `NumberedText` / `mcNumberFont`, `MCMoneyText`, `MCNumberedText`)로, 금액에는 "+"/"-" 부호를 색과 함께 붙인다.
- **Do** 카드·패널은 surface를 바탕 위에 평평하게 놓는다(테두리·그림자 없이).
- **Do** 사용자 색으로 채운 면 위 글자는 `readableOn`으로 고른다.
- **Do** 누르는 것은 눌림 영역 44 이상으로 만들고(보이는 모양이 작으면 `::before`나 패딩으로 늘림), 키보드 포커스 링을 준다.
- **Do** 애니메이션은 `--dur-*` + `--ease-out`, iOS는 `withMCAnimation`/`mcAnimation`으로 걸어 움직임 줄이기를 따르게 한다.
- **Do** 새 테마·상단 색상 값을 넣으면 웹(`themes.css`의 Dark 블록과 System 어둡게 블록 둘 다 / `headerColors.ts`)과 iOS(`MCPalette` / `HeaderColor`)를 같은 값으로 고친다.
- **Do** 새 기기 설정은 웹 `mc.` + iOS 키 이름으로 저장하고 동기화 데이터(household)에 넣지 않는다.

### Don't:
- **Don't** 컴포넌트 css나 SwiftUI 화면에 hex·rgba를 직접 쓰지 않는다(Google/Apple 로그인 버튼 규격색만 예외).
- **Don't** 숫자 글꼴을 문장 전체나 `--font`에 넣지 않는다. 문장 속 "만·원·일·월·년·건·억"이 숫자 글꼴로 튀어나온다.
- **Don't** 색 판에 둥근 아래 모서리·그림자를 주지 않고, 떨어진 요약을 흰 카드로 바꾸지 않는다.
- **Don't** 맨 위 막대에 동그라미 바탕 버튼을 다시 넣지 않는다(활성·hover만 캡슐).
- **Don't** 카드에 그림자·테두리를 넣거나 카드 안에 카드를 넣지 않는다.
- **Don't** 둥근 상자 한쪽에 색 띠를 붙이지 않는다(오류는 전체 테두리 + 아이콘).
- **Don't** 제목 위에 작은 머리말을 얹지 않는다("선택한 날짜"는 접근성 이름으로만 둔다).
- **Don't** 크림·베이지 종이 바탕, 줄 쳐진 종이, 장부 겹줄 장식, 그라데이션 글자, 종이 질감을 쓰지 않는다.
- **Don't** 11px(pt) 미만 글자(달력 칸 금액 10.5 하나는 예외), iOS 고정 pt 글자(`.font(.system(size:))`), 4.5:1 미만 본문 대비를 쓰지 않는다.
- **Don't** 동작 파랑·데이터 색을 장식으로 칠하지 않는다. spend는 글자로 쓰지 않는다.
- **Don't** 분류·카테고리 24색 팔레트와 기본 카테고리 색을 바꾸지 않는다(동기화 계약).
- **Don't** 상단 색상 프리셋에 빨강·주황 계열 판을 더하지 않는다(지출 빨강과 겹침).

## Platform Mapping

| 의미 | 웹 (CSS 변수 / 코드) | iOS (Swift API) |
|---|---|---|
| 바탕 ground | `--bg` | `Theme.background` (`MCPalette.paper`, `Color.appBackground`) |
| 면 surface | `--surface` | `Theme.surface` (`Color.appSurface`) |
| 컨트롤 control | `--control` | `Theme.control` |
| 먹 / 옅은 먹 / 바랜 먹 | `--text` / `--text-secondary` / `--faded` | `Theme.text` / `.textSecondary` / `.faded` |
| 선 / 진한 선 | `--rule` / `--rule-strong` | `Theme.rule` / `Theme.ruleStrong` |
| 동작 글자 / 채움 / 채움 위 글자 | `--accent` / `--accent-fill` / `--on-accent` | `Theme.accent` / `Theme.actionFill` / `Theme.onActionFill` |
| 수입·지출·씀씀이·고정 | `--income` `--expense` `--spend` `--fixed` | `Theme.income` `.expense` `.spendMark` `.fixed` |
| 위험·반복 | `--danger` `--recurring` | `Theme.danger` `.recurring` |
| 일요일·토요일 | `--sunday` `--saturday` | `Theme.sunday` `.saturday` |
| 카드 테두리 | 없음 | `Theme.cardEdge` (Light·Dark는 투명) |
| 테마 값 정의 | `[data-theme='…']` 블록, `@media (prefers-color-scheme: dark)` | `MCPalette.light/.dark/.pink/.blackPink`, `.system = .dynamic(light:dark:)` |
| 상단 색상 | `data/headerColors.ts` `HEADER_PALETTES`, `headerPanelVars()` → `--p-*` | `HeaderColor.colors(for:)` → `HeaderPanelStyle`, `\.headerPanelStyle` |
| 상태 표시줄 색 | `data/statusBar.ts` (`--status-bar-bg`, `theme-color`) | `HeaderPanelColors.isDarkPanel` → 상태 표시줄 글자색 |
| 첫 화면 구성 | `data/homeLayout.ts`, `useHomeLayout()`, `components/HomeColumn.tsx` | `HomeLayout.swift` (`HomeLayout`, `HomeBlock`, `HomeVisibility`, `HomeLayoutKeys`), `HomeColumnView` |
| 첫 화면 미리보기 | `screens/settings/HomeScreenPreview.tsx` | `HomeScreenPreview` |
| 맨 위 막대 | `components/TopBar.tsx` (`IconButton`) | `MainView.topAppBar`, `TopBarMetrics`, `TopBarIconLabel`, `TopBarMonthArrow`, `TopBarMonthTitle` |
| 그룹 캡슐 | `components/GroupTabs.tsx` | `GroupTabBar` |
| 요약·예산 막대 | `components/Dashboard.tsx` | `DashboardView` |
| 씀씀이 원 | `components/spendDot.ts` (`spendDotSize`, `dailySpendBasis`) | `SpendingDisc` (`CustomCalendarView.swift`) |
| 글자 크기 | `--fs-amount-xl/-title/-heading/-input/-body/-label/-caption/-micro` | `MCTextRole` + `View.mcFont(_:)` |
| 숫자 글꼴 | `--font-amount` (`--font-num`, `<html data-num>`), `NumberedText`, `numberRuns`, `styles/numerals.css` | `NumberFontChoice`, `mcNumberFont`, `MCMoneyText`, `MCNumberedText`, `NumberFontCascade` |
| 글자 스타일 | `<html data-font>` → `--font-text` / `--font`, `--font-weight-base` | `ThemeManager.fontName` → `AppFontStyle` |
| 내려받는 글꼴 | `data/fontLoader.ts` (`WEB_FONTS`) | `FontDownloadManager` |
| 간격 | `--sp-1 … --sp-8` | `MCSpace.xxs … .xxl`, `.screen` `.sheet` `.minTap` |
| 반경 | `--r-xs --r-sm --r-md --r-lg --r-full` (+ 리터럴 16·18) | `MCRadius.xs .sm .md .lg .list`, `Circle()`/`Capsule()` |
| 그림자 | `--shadow-1 --shadow-2 --shadow-3 --shadow-accent` | `View.mcShadow(.popover / .floating / .sheet, in:)`, 추가 버튼은 `.shadow` 직접 |
| 카드 | surface 면 (설정 `.card` 반경 16, `DayList` 반경 18) | `View.mcCard(radius:)` |
| 총 자산 선 | `.totalRuled` (1.5px rule-strong) | `LedgerTotalRule()` |
| 빈 상태 | `.empty` (아이콘 + 문구, 최소 96) | `MCEmptyState(systemImage:message:)` |
| 사용자 색 위 글자 | `readableOn(hex)` (`web/src/domain/palette.ts`) | `Color.readableOn(_:)` |
| 움직임 | `--dur-press --dur-state --dur-sheet --ease-out` | `MCMotion.press/.state/.sheet`, `withMCAnimation`, `View.mcAnimation(_:value:)` |
| 2열 배치 | `DESKTOP_QUERY` `(min-width: 1024px)`, `RightPanel` | `horizontalSizeClass == .regular`, `MainView.regularLayout` + `sidePanel` |
| 아이콘 | lucide-react | SF Symbols |

## Plan Deviations

시안·계획과 출시된 코드, 그리고 웹과 iOS가 서로 다른 곳. 코드가 정본이다.

### 2026-12-12 재개편(시안 D·G·L·L2·T) 대비

- **색 판 아래 모서리:** 시안 D 26pt 둥근 모서리 → 직각, 그림자 없음(사용자 요청).
- **떨어진 요약:** 시안 L2 "요약이 판에서 떨어지면 흰 카드(숫자 16.5, 막대 6)" → 같은 상단 색상의 직각 띠(사용자 요청). 숫자 크기는 개수별 18 / 16.5 / 19 / 28.
- **순서 바꾸기:** 시안 L·L2는 "끌어서 순서 바꾸기는 넣지 않음" → 사용자 요청으로 설정의 블록 목록에서 끌기 + 위/아래 버튼을 넣고 배치 `custom`("직접 배치")을 더했다.
- **저장 키:** 시안 README의 `mc.home.layout`, `mc.home.income` 등 → 코드는 iOS 키에 `mc.`만 붙인 `mc.homeLayout`, `mc.homeShowIncome`, `mc.homeBlockOrder`, `mc.homeLastPreset`(DECISIONS.md에 기록).
- **설정 첫 목록 값:** 시안 L "7개 표시" → "요약 먼저, 자세히"처럼 배치·프리셋 이름(시안 L2 기준).
- **프리셋 고르기:** 시안 L2 캡슐 세 칸 → 웹 `SettingsSegmented`(세그먼트).
- **글꼴:** 시안 D "숫자 Futura + 한글 Apple SD Gothic Neo" → 숫자는 직접 만든 숫자 글꼴(기본 동글)이 맡고, Futura는 기본 글자 스타일 스택의 맨 앞(라틴 글자)과 숫자 글꼴 선택지 하나로 남았다.
- **숫자 글꼴 범위(웹):** 처음엔 웹이 숫자 글꼴을 모든 글자 앞에 두어 문장 속 "만·원·일" 등이 숫자 글꼴로 그려졌다 → 숫자 요소(`--font-amount`)와 `NumberedText`에만 쓰도록 고쳐 iOS `MCNumberedText`와 같아졌다.
- **맨 위 막대:** 시안 D [목록][그래프] ‹ 12월 › [검색][설정] 동그라미 버튼 4개 → T-1안: 월 왼쪽, 오른쪽 아이콘 4개(검색·그래프·목록·설정) 동그라미 없음. 웹 `CircleButton`은 삭제. 활성 표시도 파란 채움 → `--p-btn` 캡슐.
- **연·월 팝업 정렬:** 가운데 → 월 묶음 왼쪽 정렬.
- **iOS 백업:** 상단 색상·숫자 글꼴·첫 화면 구성은 iOS 백업에만 들어가고, 웹은 복원할 때 읽기만 한다(웹 내보내기에는 기기 설정을 넣지 않음).

### 웹과 iOS가 다른 값 (코드 확인, 2026-12-12)

- **Pink 테마:** 웹 바탕 #FCEDF2 / control #F6DDE6 / income #8E3570 / expense #B8322F / spend #F0587E, iOS 바탕 #FFF5F7 / control #FCE8EE / income #9E3C7A / expense #C2255A / spendMark #EC5F86.
- **BlackPink 테마:** 웹 control #27242B / ink-soft #A8979F / income #5CA4FF / expense·danger #FF7A72 / sunday #FF7A72 / saturday #5CA4FF / spend #FF453A, iOS control #2A272E / textSecondary #9E8C99 / income #4C9AFF / expense·danger #FF453A / sunday #FF5C5C / saturday #5C8FF0 / spendMark #FF5C5C.
- **Light·Dark 세부:** rule-strong 웹 #8A919D·#7A828F, iOS #9AA2AE·#6E7581. Light recurring 웹 #1F7A55, iOS #2A7354. 어둡게 accent 위 글자: 웹은 accent를 채우지 않고 accent-fill(#2F6BDB) 위 흰 글자, iOS `onAccent`는 #1D2025(글자용 파랑 위 어두운 글자), `onActionFill`이 흰색.
- **카드 테두리:** iOS Pink·BlackPink는 `cardEdge` 1pt 테두리(카드·칩), 웹은 모든 테마에서 없음.
- **총 자산 선:** 웹 1.5px rule-strong 한 줄, iOS `LedgerTotalRule` 1pt 두 줄(겹줄) 그대로.
- **설정 행 높이:** 웹 최소 58(아이콘 타일 32), iOS 최소 56(아이콘 칸 28).
- **결제수단 칩:** 웹 높이 30·13.5px, iOS 32·`.label`(13). 꺼짐 고리 색: 웹 글자색, iOS 분류 색.
- **달력 날짜 원:** 웹 24(데스크톱 28), iOS 25(`@ScaledMetric`).
- **떠 있는 버튼 아래 여백:** 웹 26 + 안전 영역, iOS 14.
- **배지 틴트:** 웹 8%(micro 글자 4.5:1 유지), iOS 12%.

### 1차 개편 계획(`docs/design-redesign-plan.md` 2장) 대비, 아직 남은 것

- **연·월 팝업:** 웹 폭 272 + 1px rule, iOS 시스템 팝오버 폭 264.
- **영수증 버튼 진행 표시:** 계획에 없던 표시. 웹만 있다.
- **달 넘김:** 계획 "180ms 교차 페이드" → 웹은 새 격자만 투명도 0 → 1, iOS `.transition(.opacity)` + `.state`.
- **빈 상태:** iOS는 전부 아이콘 + 문구, 웹은 메인 선택한 날에만 아이콘.
- **그림자 예외:** 로그인 화면 앱 아이콘 타일에 `--shadow-1`.
- **웹 옛 변수 별칭:** `--accent-2 --divider --track --emerald --shadow`가 `themes.css`에 남아 있지만 새 컴포넌트는 쓰지 않는다.
