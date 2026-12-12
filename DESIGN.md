---
name: MoneyCheck
description: 달력이 첫 화면인 가족 공용 가계부. 따뜻한 종이 위에 먹과 세 가지 잉크로 쓴 장부 한 장.
colors:
  # Light 테마(= System 밝게). 웹 web/src/styles/themes.css, iOS MCPalette.light
  paper: "#f7f2e6"
  paper-fresh: "#fffcf5"
  paper-pressed: "#ede6d6"
  ink: "#2a2520"
  ink-soft: "#6b6257"
  ink-faded: "#a39a8c"
  rule: "#e3dac7"
  rule-strong: "#8a7f6e"
  pen-blue: "#2b4fa0"
  on-accent: "#fffcf5"
  red-ink: "#b93a2a"
  ochre-ink: "#8f5a0a"
  green-ink: "#2a7354"
  backdrop: "rgba(33, 30, 26, 0.4)"
  # Dark 테마(= System 어둡게). iOS MCPalette.dark
  paper-night: "#211e1a"
  paper-fresh-night: "#2b2722"
  paper-pressed-night: "#37322b"
  ink-night: "#f2ecdf"
  ink-soft-night: "#b3a998"
  ink-faded-night: "#6f675b"
  rule-night: "#3a352e"
  rule-strong-night: "#8c8273"
  pen-blue-night: "#8fb0f0"
  on-accent-night: "#1b1916"
  red-ink-night: "#f08a7c"
  ochre-ink-night: "#e2b15b"
  green-ink-night: "#7fc8a4"
  backdrop-night: "rgba(0, 0, 0, 0.55)"
typography:
  amount-xl:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  title:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  heading:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  input:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  body-strong:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
    fontFeature: "tnum"
  label:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
  micro:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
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
  button-primary:
    backgroundColor: "{colors.pen-blue}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    height: "48px"
    width: "100%"
  button-secondary:
    backgroundColor: "{colors.paper-pressed}"
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "44px"
  button-text:
    textColor: "{colors.pen-blue}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "0 8px"
  button-destructive:
    textColor: "{colors.red-ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "44px"
  circle-button:
    backgroundColor: "{colors.paper-pressed}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    size: "40px"
  circle-button-active:
    backgroundColor: "{colors.pen-blue}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.full}"
    size: "40px"
  fab-add:
    backgroundColor: "{colors.pen-blue}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.full}"
    size: "56px"
  fab-receipt:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    size: "48px"
  top-bar-title:
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
    height: "40px"
  month-picker-popover:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    width: "272px"
    padding: "8px 12px 12px"
  month-picker-month:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "44px"
  month-picker-month-selected:
    backgroundColor: "{colors.pen-blue}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.sm}"
    height: "44px"
  ledger-line-label:
    textColor: "{colors.ink-soft}"
    typography: "{typography.body}"
  ledger-line-amount:
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
  ledger-total:
    textColor: "{colors.ink}"
    typography: "{typography.heading}"
  ledger-yearly:
    textColor: "{colors.ink-soft}"
    typography: "{typography.caption}"
  budget-bar-track:
    backgroundColor: "{colors.paper-pressed}"
    rounded: "{rounded.full}"
    height: "6px"
  budget-bar-fill:
    backgroundColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: "6px"
  budget-bar-fill-over:
    backgroundColor: "{colors.red-ink}"
    rounded: "{rounded.full}"
    height: "6px"
  group-tab:
    textColor: "{colors.ink-soft}"
    typography: "{typography.body}"
    height: "44px"
    padding: "0 12px"
  group-tab-selected:
    textColor: "{colors.ink}"
    height: "44px"
    padding: "0 12px"
  chip:
    backgroundColor: "{colors.paper-pressed}"
    textColor: "{colors.ink-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    height: "34px"
    padding: "0 12px"
  calendar-day:
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    width: "36px"
    height: "28px"
  calendar-day-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    width: "36px"
    height: "28px"
  calendar-day-outside:
    textColor: "{colors.ink-faded}"
  calendar-amount-income:
    textColor: "{colors.pen-blue}"
    typography: "{typography.micro}"
  calendar-amount-expense:
    textColor: "{colors.red-ink}"
    typography: "{typography.micro}"
  transaction-row:
    textColor: "{colors.ink}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "56px"
    padding: "8px 12px"
  category-circle:
    rounded: "{rounded.full}"
    size: "44px"
  badge:
    typography: "{typography.micro}"
    rounded: "{rounded.xs}"
    padding: "1px 5px"
  card:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "16px"
  input:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "0 12px"
  segmented-track:
    backgroundColor: "{colors.paper-pressed}"
    rounded: "{rounded.md}"
    padding: "4px"
  segmented-segment:
    textColor: "{colors.ink-soft}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.sm}"
    height: "40px"
  segmented-pill-selected:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "32px"
  switch:
    backgroundColor: "{colors.paper-pressed}"
    rounded: "{rounded.full}"
    width: "51px"
    height: "31px"
  switch-on:
    backgroundColor: "{colors.pen-blue}"
    rounded: "{rounded.full}"
    width: "51px"
    height: "31px"
  sheet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0 20px 20px"
  sheet-title:
    textColor: "{colors.ink}"
    typography: "{typography.heading}"
  dialog:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    width: "300px"
  toast:
    backgroundColor: "{colors.paper-fresh}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "12px 8px 12px 16px"
  keypad-key:
    backgroundColor: "{colors.paper-pressed}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "54px"
  keypad-key-equals:
    backgroundColor: "{colors.ochre-ink}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    height: "54px"
  keypad-key-done:
    backgroundColor: "{colors.pen-blue}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.md}"
    height: "54px"
  settings-card:
    backgroundColor: "{colors.paper-fresh}"
    rounded: "{rounded.md}"
    padding: "4px"
  settings-row:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "52px"
    padding: "8px"
  side-panel:
    backgroundColor: "{colors.paper-fresh}"
    rounded: "{rounded.lg}"
  empty-state:
    textColor: "{colors.ink-soft}"
    typography: "{typography.body}"
    height: "96px"
---

# Design System: MoneyCheck

<!-- 2026-12-12 디자인 개편(웹 W1~W6, iOS I1~I7)이 끝난 코드에서 뽑은 최종본(Impeccable document, Scan mode).
     값의 출처: web/src/styles/themes.css, web/src/index.css, web/src/components/*.module.css,
     MoneyCheck/Helpers/DesignTokens.swift, MoneyCheck/Helpers/AppAppearance.swift.
     계획(docs/design-redesign-plan.md 2장)과 코드가 다르면 코드 값을 적고 맨 아래 "Plan Deviations"에 남겼다. -->

## Overview

**Creative North Star: "잘 쓴 가계부 한 장"**

새 종이 위에 먹과 세 가지 잉크(청·적·황토)로 또박또박 적은 장부 한 장이다. 화면의 구조와 컨트롤은 각 플랫폼의 표준(웹은 평범한 버튼·시트, iOS는 시스템 시트·내비게이션 바·`.insetGrouped` 목록)을 그대로 쓰고, 장부 느낌은 네 곳에서만 나온다: 따뜻한 베이지 종이 색, 뜻이 있을 때만 쓰는 잉크 색, 고정폭으로 오른쪽 정렬한 숫자, 그리고 합계 행 위의 겹줄. 줄 쳐진 종이 배경, 손글씨, 세리프 제목, 종이 질감 같은 흉내는 쓰지 않는다.

밀도는 "한 손으로 하루에 여러 번 짧게 여는" 사용에 맞춘다. 첫 화면은 위에서부터 상단 바 → 장부식 요약(수입·지출·겹줄·월간 합계) → 예산 막대 → 그룹 탭 → 분류 칩 → 달력 → 선택한 날 내역 순서이고, 주 동작 "내역 추가"는 오른쪽 아래 강조색 원 하나다. 면은 평평하다. 깊이는 종이 3단(바탕·새 종이·눌린 종이)의 색 차이와 1px 선으로 만들고, 그림자는 실제로 떠 있는 것(떠 있는 버튼, 팝오버·토스트, 시트·대화상자)에만 쓴다.

밝게·어둡게 둘 다 1급이다. 어둡게는 차가운 회청색이 아니라 같은 종이를 밤에 본 색(#211E1A 계열)이고, Pink·BlackPink는 분위기를 유지하되 글자로 쓰는 색만 4.5:1 이상으로 보정한 별도 팔레트다. 웹과 iPhone/iPad는 같은 가계부라 색·용어·위계는 같고, 조작 방식만 각 플랫폼을 따른다.

**Key Characteristics:**
- 따뜻한 베이지 종이(#F7F2E6) 바탕, 먹색(#2A2520) 글자, 만년필 청색(#2B4FA0) 강조.
- 종이 3단: 바탕 paper / 내용 면 paper-fresh / 누르는 것 paper-pressed.
- 잉크 색은 수입·지출·고정 지출·반복과 상태에만.
- 금액·날짜·퍼센트는 모두 고정폭 숫자, 금액은 오른쪽 정렬, 부호(+/-)와 색을 함께.
- 카드는 그림자 없이 paper-fresh + 1px rule.
- 시그니처는 합계 겹줄 하나: 메인 요약의 "월간 합계"와 저축의 "총 자산" 위에만.
- 웹폰트 없음. 사용자가 고른 글자 스타일 5종(시스템·명조·둥근 고딕·고정폭·얇은 캡션)이 글꼴을 정한다.

## Colors

따뜻한 종이와 먹 위에, 뜻이 정해진 잉크 세 가지(청·적·황토)와 반복 표시용 녹색 하나를 얹은 팔레트다.

### Primary
- **만년필 청색 (pen-blue)**: 주요 버튼(저장하기), "내역 추가" 떠 있는 버튼, 링크·텍스트 버튼, 포커스 링, 오늘 표시(1.5px 테두리), 연·월 팝업의 선택한 달, 열린 패널의 원형 버튼, 계산기 "입력 완료". 같은 값이 수입(`--income`)과 토요일(`--saturday`)에도 쓰인다. 어둡게는 **pen-blue-night**.
- **강조색 위 글자 (on-accent)**: pen-blue·ochre-ink로 채운 면 위의 글자·아이콘. 밝게는 새 종이색, 어둡게는 **on-accent-night**(짙은 먹)이다. 어두운 강조색 위 흰 글자는 대비가 모자라서다.

### Secondary
- **붉은 잉크 (red-ink)**: 지출 금액, 예산 초과(막대 채움과 남은 예산 행 금액), 삭제·위험 동작(`--danger`), 오류 토스트 테두리, 일요일. 지출에는 늘 "-" 부호가 같이 붙는다. 어둡게는 **red-ink-night**.

### Tertiary
- **황토 잉크 (ochre-ink)**: 고정 지출 금액과 "고정" 배지, 계산기 연산자 글자와 "=" 키 채움. 어둡게는 **ochre-ink-night**.
- **녹색 잉크 (green-ink)**: "반복" 배지 하나에만 쓴다(`--recurring`). 어둡게는 **green-ink-night**.

### Neutral
- **종이 (paper)**: 화면 바탕, 웹 시트·대화상자 바탕, 달력 선택 칸의 숫자색. 브라우저 `theme-color`와 스플래시도 이 색이다.
- **새 종이 (paper-fresh)**: 카드, 팝오버, 입력칸, 토스트, 확인 대화상자, 데스크톱/iPad 오른쪽 패널, 보조 떠 있는 버튼(영수증).
- **눌린 종이 (paper-pressed)**: 누르는 것의 바탕. 칩, 원형 버튼, 세그먼트 트랙, 계산기 키, 날짜 알약, 예산 막대 트랙, 보조 버튼, 스위치 꺼짐.
- **먹 (ink)**: 본문, 금액, 요약 합계, 달력 선택 칸 채움, 예산 막대 채움, 그룹 탭 선택 밑줄.
- **옅은 먹 (ink-soft)**: 보조 글자, 요약 왼쪽 라벨, 선택 안 된 탭·칩 글자, 메모, 자리표시 글자. paper 위 5.4:1, paper-pressed 위 4.8:1.
- **바랜 먹 (ink-faded)**: 비활성, 다른 달 날짜와 그 금액, 빈 상태 장식 아이콘, 시트 손잡이, 스크롤바. 읽어야 하는 글자에는 쓰지 않는다.
- **선 (rule)**: 1px 구분선. 카드 테두리, 달력 주 사이, 탭 줄 아래, 목록 행 사이(제목 시작 위치부터).
- **진한 선 (rule-strong)**: 합계 겹줄, 꺼진 스위치의 테두리(1.5px).
- **덮개 (backdrop)**: 시트·대화상자 뒤 덮개. 어둡게는 **backdrop-night**.

### 테마별 값

프론트매터는 Light(= System 밝게)와 Dark(= System 어둡게)를 담는다. System 테마는 웹에서 `prefers-color-scheme`, iOS에서 `UIColor { traits in … }` 동적 색으로 둘 사이를 실시간으로 따라간다. Pink와 BlackPink는 아래 값이 정본이며 웹 `themes.css`와 iOS `MCPalette.pink`/`.blackPink`가 같은 값이다.

| 역할 (웹 변수) | Pink | BlackPink |
|---|---|---|
| paper (`--bg`) | #FFF5F7 | #000000 |
| paper-fresh (`--surface`) | #FFFFFF | #18181C |
| paper-pressed (`--control`) | #FCE8EE | #222026 |
| ink (`--text`) | #2C1A2C | #FFFFFF |
| ink-soft (`--text-secondary`) | #6F5F71 | #9E8C99 |
| ink-faded (`--faded`) | #B09CAA | #6B5E67 |
| rule (`--rule`) | #F0DDE3 | #2C282E |
| rule-strong (`--rule-strong`) | #9E8A98 | #8A7A86 |
| accent (`--accent`) | #C2255A | #FF2A85 |
| on-accent (`--on-accent`) | #FFFFFF | #000000 |
| income (`--income`) | #9E3C7A | #4C9AFF |
| expense (`--expense`) | #C2255A | #FF453A |
| danger (`--danger`) | #B8322F | #FF453A |
| fixed (`--fixed`) | #A34A63 | #FF9500 |
| recurring (`--recurring`) | #2A7354 | #10B981 |
| sunday (`--sunday`) | #B8322F | #FF5C5C |
| saturday (`--saturday`) | #3A66C4 | #5C8FF0 |
| backdrop | rgba(44,26,44,.35) | rgba(0,0,0,.6) |

Pink는 강조색과 지출색이 같고(#C2255A), BlackPink는 강조만 분홍이며 수입·지출·고정 지출은 예전처럼 청·적·주황 계열이다. 옛 연분홍 장식색(`--accent-2`, iOS `Theme.secondaryAccentColor`)은 Pink #FFB7C5, BlackPink #FF85B3이고 글자로는 쓰지 않는다.

측정한 대비(Light, paper 기준): ink 13.6, ink-soft 5.4, pen-blue 6.9, red-ink 5.1(paper-pressed 위 4.6으로 가장 빠듯), ochre-ink 5.2, green-ink 5.1, pen-blue 위 on-accent 7.5. Dark(paper-night 기준): ink 14.1, ink-soft 7.2, pen-blue 7.6, red-ink 6.8, ochre 8.4, green 8.5, pen-blue-night 위 on-accent-night 8.1.

### Named Rules

**The Three Papers Rule.** 바탕은 paper, 내용 면은 paper-fresh, 누르는 것은 paper-pressed다. 한 요소에 두 역할을 섞지 않는다. 카드 안 입력칸이 카드와 같은 색이 되면 iOS처럼 한 단 아래(paper)로 내린다.

**The Ink Means Something Rule.** 청·적·황토·녹 잉크는 수입·지출·고정 지출·반복과 상태(오늘, 포커스, 초과, 삭제)에만 쓴다. 요약의 수입·지출 금액과 합계는 먹색이고, 색은 달력 칸·내역 행처럼 종류를 구별해야 하는 곳에만 들어간다. 장식으로 강조색을 칠하지 않는다.

**The Data Colors Rule.** 분류·카테고리 24색 팔레트(`web/src/domain/palette.ts`, `MoneyCheck/Helpers/ColorPalette.swift`)와 기본 카테고리 색은 두 플랫폼이 동기화하는 사용자 데이터라 바꾸지 않는다. 그 색을 채운 면 위 글자는 `readableOn`(웹 `palette.ts`, iOS `Color.readableOn`)이 먹(#2A2520)과 새 종이(#FFFCF5) 중 대비가 높은 쪽을 고른다. 옅은 틴트로 쓸 때는 12% 섞음(카테고리 원) 위에 원래 색 아이콘을 얹는다.

**The Sign-and-Color Rule.** 금액의 종류는 색만으로 알리지 않는다. 수입은 "+", 지출·고정 지출은 "-" 부호를 색과 함께 붙인다.

## Typography

**Display Font:** 없음(제목도 본문 글꼴)
**Body Font:** 시스템 글꼴 스택 `system-ui, -apple-system, 'Apple SD Gothic Neo', 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif`(웹 `--font-base`), iOS는 시스템 글꼴
**Label/Mono Font:** 따로 없음. 숫자는 같은 글꼴의 고정폭 숫자(`tabular-nums` / `.monospacedDigit()`)

**Character:** 장부 숫자를 위한 중립적인 고딕 한 벌이다. 사용자가 설정에서 고른 글자 스타일이 글꼴을 바꾼다: 명조체(Georgia·Noto Serif KR·AppleMyungjo), 둥근 고딕(Avenir Next·ui-rounded), 고정폭(Menlo·ui-monospace·D2Coding), 얇은 캡션(Helvetica Neue, 본문 300). 웹은 `<html data-font>`로 `--font`를, iOS는 `ThemeManager.fontName` → `AppFontStyle` → `MCTextRole.font(style:)`로 바꾼다. 웹폰트는 싣지 않는다.

### Hierarchy

웹은 `--fs-*` 변수(px), iOS는 `MCTextRole` + `View.mcFont(_:)`이다. iOS 글자는 텍스트 스타일에 묶여 Dynamic Type으로 커진다(`Font.custom(_:size:relativeTo:)` 또는 `.system(_:design:weight:)`).

| 역할 | 웹 | iOS `MCTextRole` (텍스트 스타일, 기준 pt) | 굵기 | 쓰임 |
|---|---|---|---|---|
| amount-xl | `--fs-amount-xl` 28 | `.amountXL` (`.title`, 28) | 700, 숫자 고정폭, 자간 -0.01em / -0.4pt | 입력 금액, 계산기 값, (웹) 저축 총 자산 금액 |
| title | `--fs-title` 20 | `.title` (`.title3`, 20) | 700, 자간 -0.01em / -0.2pt | 상단 월 제목, 로그인 앱 이름, (iOS) 저축 총 자산 금액 |
| heading | `--fs-heading` 17 | `.heading` (`.headline`, 17) | 600, 자간 -0.01em | 시트 제목, 선택한 날짜, 섹션 제목, 월간 합계 행, 도넛 가운데 합계, 연·월 팝업 연도 |
| input | `--fs-input` 16 | `.body` (`.body`, 17) | 400 | 웹 입력칸(iOS Safari 확대 방지로 16 고정), 웹 주요 버튼 글자(700) |
| body | `--fs-body` 15 | `.body` (`.body`, 17) 설정 행·입력칸 / `.subhead` (`.subheadline`, 15) 목록 행 | 400 | 본문, 요약 라벨, 그룹 탭(웹), 빈 상태 문구, 토스트 |
| body-strong | `--fs-body` 15 + 600 | `.bodyStrong` (`.subheadline`, 15) | 600, 숫자 고정폭 | 행 제목, 행 금액, 요약 금액, 텍스트 버튼, 세그먼트 |
| label | `--fs-label` 13 | `.label` (`.footnote`, 13) | 600 | 칩, 탭(iOS 그룹 탭), 작은 버튼, 필드 라벨, 설정 묶음 제목, 내역 건수 |
| caption | `--fs-caption` 12 | `.caption` (`.caption`, 12) | 500 | 메모, 보조 설명, 예산 문구, 연간 합계, 요일 머리 |
| micro | `--fs-micro` 11 | `.micro` (`.caption2`, 11) | 600, 숫자 고정폭 | 달력 칸 금액, 배지, 행 날짜. 11 미만 금지 |

줄 높이: `--lh-tight` 1.25(한 줄 금액·제목), `--lh-label` 1.4(라벨·행), `--lh-body` 1.5(본문, `body` 기본값). 달력 칸 금액은 줄 높이 13px(데스크톱 14px) 두 줄 고정.

정해진 척도 밖의 크기는 웹 두 곳뿐이다: 달력 날짜 숫자 16px/400(iOS는 `.body` 역할에 선택·오늘만 600), 계산기 키 22px/600(iOS 키는 `.title` 역할 20/700 고정폭). 초대 코드 표시는 내용 자체가 코드라 고정폭 글꼴 amount-xl + 자간 0.18em을 쓴다.

### Named Rules

**The Tabular Rule.** 금액·날짜·퍼센트·건수는 고정폭 숫자다(웹 `font-variant-numeric: tabular-nums`, iOS `.monospacedDigit()` 또는 `usesTabularDigits` 역할). 금액은 오른쪽 정렬하고, 두 열(퍼센트·금액)이면 각 열을 따로 오른쪽 정렬한다.

**The Hangul Rule.** 본문 줄 높이 1.5, 라벨 1.4 이상. 자간은 17px 이상(heading·title·amount-xl)에서만 -0.01em(iOS -0.2~-0.4pt)으로 좁힌다. 웹 `body`에 `word-break: keep-all`, 문단 `p`에 `text-wrap: pretty`, 대화상자 제목에 `text-wrap: balance`.

**The Weight Rule.** 700은 amount-xl·title·주요 버튼(저장하기, 계산기 "입력 완료", 로그인 버튼)에만 쓴다. 나머지 강조는 600. "얇은 캡션" 글자 스타일에서도 caption·micro는 400 아래로 내리지 않는다(웹 메모·행 날짜는 `font-weight: 400` 명시, iOS `MCTextRole.weight(for:)`가 `.regular`로 고정).

## Layout

간격은 4px 기반이다: 웹 `--sp-1`~`--sp-8`(4·8·12·16·20·24·32), iOS `MCSpace.xxs`~`.xxl`(같은 값). 화면 좌우 여백 16(`--sp-4`, `MCSpace.screen`), 시트 본문 좌우 20(`--sp-5`, `MCSpace.sheet`), 눌림 영역 최소 44(`MCSpace.minTap`). 그 밖에 6px(칩 안 간격, 요약 행 간격)과 2px(탭 사이) 같은 작은 값이 부분적으로 쓰인다.

**웹 반응형 (`web/src/screens/MainScreen.module.css`, `useMediaQuery.ts`)**
- 휴대폰(< 768px): 한 열, 페이지 전체가 스크롤. 떠 있는 버튼은 화면에 고정, 본문 아래 여백 88px + 안전 영역.
- 태블릿(768~1023px): 같은 한 열을 가운데 560px로. 떠 있는 버튼도 그 열 안에. 시트는 아래에서 올라오는 대신 가운데 480px 대화상자로 바뀐다.
- 데스크톱(≥ 1024px, `DESKTOP_QUERY`): 2열 격자 `minmax(440px, 560px) minmax(380px, 1fr)`, 간격 28, 최대 폭 1320. 왼쪽 열(상단 바·요약·탭·칩·달력)은 따로 스크롤, 오른쪽은 패널(선택한 날 / 월 목록 / 그래프). 목록·그래프 버튼은 시트 대신 패널 보기를 바꾸고, 그때 그 원형 버튼이 강조색으로 채워진다. 달력 칸이 62 → 72로 커진다.
- 좁은 화면: 다른 해 제목("2025년 12월")은 420px 미만에서 heading 크기·화살표 장식 없이, 370px 미만에서 body 크기로 줄인다. 브라우저 막대가 보이는 짧은 화면(높이 ≤ 720)은 달력 칸 58.

**iOS 반응형 (`MainView.swift`)**
- 가로 `.compact`(iPhone, iPad 분할 좁은 쪽): 한 열 스크롤, 오른쪽 아래 떠 있는 버튼 둘.
- 가로 `.regular`(iPad): `horizontalSizeClass`로만 판단(기기 모델 검사 없음). 왼쪽 열 320~560 + 오른쪽 패널(나머지 폭), 간격 16, 최대 폭 1320. 패널 위 따뜻한 세그먼트(`MCSegmentedPicker`)로 "선택한 날 / 월 목록 / 그래프" 전환(웹 `RightPanel`과 같은 문구). 패널 스크롤 끝 여백 88.
- 달력 격자와 원형 버튼 아이콘은 `.dynamicTypeSize(...DynamicTypeSize.xxLarge)`에서 멈추고, 달력 칸 금액은 `.lineLimit(1).minimumScaleFactor(0.7)`. 좁은 화면(iPhone SE)에서 다른 해 제목은 `ViewThatFits`로 연도를 위 작은 줄(caption)로 올린다.

## Elevation & Depth

평평한 종이가 기본이다. 깊이는 종이 3단의 색 차이(paper → paper-fresh → paper-pressed)와 1px rule 선으로 만든다. 그림자는 화면 위에 실제로 떠 있는 세 가지에만 쓰고, 각각 정해진 한 단계를 쓴다. 밝게는 따뜻한 갈색 두 겹, 어둡게는 검정 한 겹 + 1px rule 윤곽(어두운 바탕에서 그림자만으로는 윤곽이 안 보여서)이다.

### Shadow Vocabulary
- **팝오버·토스트 (`--shadow-1`, iOS `MCShadow.popover`)**: `box-shadow: 0 2px 6px rgba(58,44,20,.10), 0 8px 24px rgba(58,44,20,.12)`. 연·월 팝업, 토스트, 로그인 화면 앱 아이콘 타일.
- **떠 있는 버튼 (`--shadow-2`, iOS `MCShadow.floating`)**: `box-shadow: 0 2px 4px rgba(58,44,20,.14), 0 6px 16px rgba(58,44,20,.18)`. "내역 추가"와 "영수증" 버튼.
- **시트·대화상자 (`--shadow-3`, iOS `MCShadow.sheet`)**: `box-shadow: 0 16px 48px rgba(40,30,12,.24)`. 웹 시트, 오버레이 대화상자, 설정 안 대화상자. iOS 시트는 시스템 시트라 이 값을 직접 쓰지 않는다.
- **어둡게(Dark·System 어둡게)**: 세 단계 모두 `0 0 0 1px var(--rule)` + 같은 거리의 `rgba(0,0,0,.4)` 한 겹(예: `--shadow-2` = `0 0 0 1px var(--rule), 0 6px 16px rgba(0,0,0,.4)`). BlackPink는 검정 60%. Pink는 자두색 그림자(`rgba(44,26,44,…)`, 투명도 .08/.10, .12/.16, .22).
- **iOS 변환**: `MCShadow`는 CSS blur의 절반을 SwiftUI `radius`로 쓴다(예: 24px → 12). `View.mcShadow(_:in:)`가 화면 모드를 보고 어둡게에서는 모양을 따라 1pt rule 테두리를 덧그린다.

### Named Rules

**The Flat Paper Rule.** 카드·패널·목록 묶음에는 그림자를 쓰지 않는다. 카드는 paper-fresh + 1px rule + 반경 12(웹 `.card`, iOS `View.mcCard()`), 오른쪽 패널은 같은 처리에 반경 20. 카드 안에 카드를 넣지 않는다.

**The Only-What-Floats Rule.** 그림자가 있다는 것은 "이것은 종이 위에 떠 있다"는 뜻이다. 떠 있는 버튼·팝오버·토스트·시트·대화상자 밖에서는 그림자를 쓰지 않는다(예외: 로그인 화면 앱 아이콘 타일의 `--shadow-1`).

## Shapes

모서리는 다섯 단계로 고정한다: `--r-xs` 4(배지), `--r-sm` 8(달력 날짜 표시, 연·월 칸, 작은 텍스트 버튼, 설정 행 눌림 면, 세그먼트 한 칸), `--r-md` 12(카드, 버튼, 입력칸, 계산기 키, 토스트, 팝오버, 세그먼트 트랙), `--r-lg` 20(시트, 대화상자, 오른쪽 패널), `--r-full`(칩, 원형 버튼, 떠 있는 버튼, 예산 막대, 스위치, 점). iOS는 `MCRadius.xs/sm/md/lg`(같은 값)에 `style: .continuous`를 쓰고, 완전한 원은 `Circle()`·`Capsule()`이다. 웹 시트는 휴대폰에서 위 두 모서리만 20, 768px 이상에서 네 모서리 20.

선은 1px(iOS 1pt) 한 굵기다. 예외는 세 가지: 합계 겹줄(웹 `border-top: 3px double`, iOS 1pt 선 두 개 + 2pt 간격), 오늘 표시의 1.5px 강조색 테두리, 선택한 그룹 탭의 2px 먹색 밑줄. 목록 행 사이 선은 제목이 시작하는 위치(웹 68px = 행 안쪽 12 + 원 44 + 간격 12)부터 긋는다.

### Named Rules

**The Ledger Double Rule (signature).** 합계 행 위의 rule-strong 겹줄은 이 시스템의 유일한 장식이다. 메인 요약의 "월간 합계"와 저축 계좌 목록 끝의 "총 자산" 두 곳에만 쓴다(웹 `.line[data-kind='total']`, `.totalRuled`; iOS `LedgerTotalRule`). 더할 행이 없으면(계좌 0개) 겹줄도 긋지 않는다.

## Components

모든 컴포넌트는 역할 변수만 쓴다(웹 컴포넌트 css에 hex·rgba 없음, Google/Apple 로그인 버튼의 규격색만 예외). 공통 상태: hover는 먹 6% 덧칠(`color-mix(in srgb, var(--text) 6%, …)`, 행은 4~5%), 누름은 `scale(0.98)`(원형·떠 있는 버튼 0.94), 키보드 포커스는 `:focus-visible` 2px pen-blue 외곽선 + 2px 간격(좁은 곳은 안쪽 -2px), 비활성은 투명도 0.4. hover 효과는 `@media (hover: hover)` 안에서만.

### Buttons
- **Shape:** 반경 12(`--r-md`), 높이 48(주요) / 44(보조·위험·텍스트).
- **Primary:** pen-blue 채움 + on-accent 글자, 16/700(웹 `.save`), iOS는 heading + bold. 전체 폭. 웹은 진짜로 비활성화하지 않고 0.4로 흐리게 두어 누르면 검증 문구가 나오고, iOS는 `.disabled` + 0.4.
- **Hover / Focus:** 먹 6% 덧칠, 누름 0.98, 포커스 링 2px + 2px.
- **Secondary:** paper-pressed + 먹 글자, 15/600(연·월 팝업 "오늘").
- **Text:** pen-blue 15/600, 배경 없음, hover 시 강조색 10% 덧칠(설정 "뒤로", 시트 상단 "저장").
- **Destructive:** red-ink 글자(삭제, 확인 대화상자 위험 버튼), hover red-ink 8%.

### Circle Buttons (상단 바)
- **Style:** 보이는 원 40, paper-pressed, 먹색 아이콘 20, 눌림 영역 44(iOS `CircleIconLabel`).
- **Active:** 데스크톱/iPad에서 그 버튼의 보기가 오른쪽 패널에 열려 있으면 pen-blue 채움 + on-accent 아이콘(웹 `data-active`, iOS `.isSelected`).

### Top Bar
- **구성:** [목록][그래프] ‹ 월 제목 › [검색][설정]. 원형 버튼 넷 + 가운데 월 묶음.
- **월 제목:** title(20/700, 고정폭 숫자), 높이 40, 반경 8. 올해면 "12월", 다른 해면 "2025년 12월". 누르면 연·월 팝업이 열리고, 옆의 작은 아래 화살표(16, ink-soft)는 장식이며 열려 있으면 180° 돈다. 열린 동안 제목 바탕 paper-pressed.
- **이전/다음 화살표:** 웹은 28 폭으로 그리고 눌림 영역 44×44(`::before`), iOS 44×44. ink-soft, hover 시 먹.
- **데모 표시 (웹):** 데모 모드면 상단 바 아래(상태 배너가 있으면 그 다음) 요약 위, 페이지 흐름 안에 "데모 모드" 작은 알약을 둔다: 왼쪽 정렬, 좌우 여백 16, 안쪽 2·10, `--r-full`, paper-fresh + 1px rule, micro(11/600) ink-soft. 떠 있지 않아 아무것도 가리지 않는다(`MainScreen` `DemoBadge`).

### Month Picker (연·월 팝업)
- **Style:** paper-fresh + 1px rule + `--shadow-1`, 반경 12, 폭 272(iOS 264, 시스템 팝오버 테두리만). 위: 연도(heading, 고정폭) + 44×44 원형 화살표. 아래: 3열 월 칸(높이 44, 반경 8, 15/500, 간격 6). 맨 아래: "오늘" 보조 버튼(44).
- **State:** 이번 달 = 1.5px pen-blue 안쪽 테두리 + 600, 선택한 달 = pen-blue 채움 + on-accent, 범위 밖 화살표 = ink-faded. 비모달 팝오버라 포커스를 가두지 않는다.

### Ledger Summary (메인 요약) — 시그니처
- **구조:** 장부 행 네 줄: 수입 → 지출 → [합계 겹줄] → 월간 합계 → (설정에서 켠 경우) 연간 합계.
- **행:** 왼쪽 라벨(body 15/400, ink-soft) / 오른쪽 금액(body-strong 15/600, 먹, 고정폭, 오른쪽 정렬). 수입·지출 금액도 먹색이다.
- **월간 합계:** 겹줄 아래 heading(17/600) 라벨·금액 모두 먹. 연간 합계는 caption(12/500) ink-soft.
- **예산 막대:** 높이 6, 트랙 paper-pressed, 채움 먹, 초과면 채움 red-ink. 채움 폭 변화는 240ms.
- **남은 예산 행:** 예산이 있으면 막대 바로 아래 장부 행 하나: 왼쪽 "남은 예산"(ink-soft), 오른쪽 금액(body-strong 15/600, 먹, 고정폭). 초과면 금액이 "N원 초과"로 바뀌고 red-ink. 웹은 요약 행과 같은 `.line`(라벨 body 15/400), iOS는 라벨 `.label`(13/600).
- **예산 문구:** 그 아래 caption(12/500)으로 사용률만: "예산 97% 사용", 그룹 탭이면 "생활비 예산 64% 사용"(웹 `budgetUsageText`, iOS `DashboardView.budgetCaption`). 남은 금액·초과 금액은 문구에 넣지 않고 위 행에만 둔다. 예산이 0이면 "예산이 설정되지 않았어요"(웹 그룹 탭은 뒤에 "· 설정" 링크). 문구는 두 플랫폼 모두 늘 ink-soft(초과 신호는 막대와 남은 예산 행이 맡는다).
- **iOS:** `DashboardView`의 `ledgerRow` + `LedgerTotalRule`, 금액은 `.lineLimit(1).minimumScaleFactor(0.6)`.

### Group Tabs
- **Style:** 글자 탭 + 선택한 탭 아래 2px 먹 밑줄, 탭 줄 아래 1px rule. 그룹 색은 이름 앞 점(웹 8, iOS 7). 탭 높이 44, 많으면 가로 스크롤. 끝에 "그룹 관리"(label, ink-soft, 아이콘 16).
- **State:** 기본 ink-soft, 선택 먹 + 600, 밑줄이 `scaleX`로 180ms에 나타난다.
- **글자 크기:** 웹 15px(500, 선택 600), iOS `.label`(13/600). 분류 칩(캡슐)과 모양으로 구별된다.

### Chips (분류 필터, 선택 칩)
- **분류 필터 Style:** 캡슐, 높이 34(iOS는 위아래 5를 더해 눌림 44), 좌우 12, 점과 글자 사이 6, label(13/600). 바탕은 켜짐·꺼짐 모두 paper-pressed이고, 분류 색은 점(8)에만 들어간다(웹 `PaymentSourceChips`, iOS `PaymentSourceFilterBar`).
- **분류 필터 State:** 켜짐(보임) = 먹 글자 + 분류 색으로 채운 점(웹은 옅은 색도 보이게 점 안쪽에 먹 18% 1px 테두리). 꺼짐(숨김) = ink-soft 글자 + 속 빈 1.5px 고리 점(웹 고리 색 = 글자색 ink-soft, iOS 고리 색 = 분류 색). 상태를 색만이 아니라 점 모양으로도 알린다. hover(웹, 꺼짐) 먹 글자, 누름 0.98.
- **"전체":** 점 없음. 모든 분류가 보일 때 켜짐 = 먹 글자 + 안쪽 1.5px pen-blue 고리, 하나라도 숨기면 보통 꺼짐 모양. **"미지정":** 보통 분류 칩과 같고 점만 중립색 rule-strong.
- **선택 칩 (웹 `ChipGroup`, 입력·설정 화면):** 같은 캡슐. 선택 = 지정 색 채움(기본 pen-blue) + 대비 글자(`textOnFill`), 점 없음. 선택 안 됨 = paper-pressed + ink-soft 글자 + 색 점(있을 때).

### Calendar
- **격자:** 7열, 주(행) 사이 1px rule(첫 주 위는 없음). 요일 머리 caption(12/500) ink-soft, 일요일 red-ink, 토요일 pen-blue(투명도 낮추지 않음).
- **칸:** 웹 높이 62(짧은 화면 58, 데스크톱 72). 날짜 표시 36×28(데스크톱 40×32), 반경 8, 16/400 고정폭.
- **State:** 선택 = 먹 채움 + 종이색 숫자 + 600, 오늘 = 1.5px pen-blue 안쪽 테두리 + 600(오늘이 선택되면 먹 채움만), 다른 달 = ink-faded(금액도), hover = paper-pressed.
- **금액:** micro(11/600, 고정폭, 자간 -0.01em) 두 줄 고정 — 수입 "+" pen-blue, 지출 "-" red-ink, 1,000 이상은 K, 1,000,000 이상은 M. 두 플랫폼 모두 날짜 바로 아래부터 있는 금액만 수입 → 지출 순으로 붙여 쌓는다(지출만 있는 날은 지출이 첫 줄, iOS `CustomCalendarView.amountLines`). 남는 줄은 아래에 빈 줄로 두어 칸 높이가 고르다.
- **달 넘기기:** 좌우 밀기(웹 `touch-action: pan-y`, iOS `DragGesture`) 또는 화살표. 격자는 180ms 투명도 전환으로 바뀐다.

### Transaction Row
- **Style:** 최소 높이 56, 안쪽 8·12, 반경 12(눌림 면). 왼쪽 카테고리 원 44(카테고리 색 12% 틴트 + 그 색 아이콘), 제목 body-strong(먹), 메모 caption(400, ink-soft), 오른쪽 금액 body-strong(종류 잉크 + 부호), 그 아래 날짜 micro(ink-soft).
- **배지:** micro, 반경 4, 안쪽 1·5. "반복" green-ink, "고정" ochre-ink, 바탕은 같은 잉크 틴트(웹 8%, iOS 12%). 분류 배지는 paper-pressed + ink-soft + 색 점 6.
- **State:** hover 먹 4%, 누름 먹 6%. 휴대폰은 왼쪽으로 밀어 삭제(red-ink 면 + on-accent 글자), 마우스 환경은 행 끝 원형 휴지통(hover 때 나타남).
- **구분선:** 행 사이 1px rule, 제목 시작 위치부터.

### Floating Buttons
- **"내역 추가" (주 동작):** 56 원, pen-blue + on-accent, 연필 아이콘 24, `--shadow-2`.
- **"영수증" (보조):** 48 원, paper-fresh + 1px rule + 먹 아이콘 22, `--shadow-2`. 웹은 사진 인식(OCR) 데이터를 받는 동안 버튼 가장자리(1px rule 위)에 진행 고리를 그린다: pen-blue 2px 호(끝 둥글게)가 12시에서 시작해 받은 비율만큼 자라고(240ms), 비율을 모르면(0%) 4분의 1 호가 1.2초에 한 바퀴 돈다. 움직임 줄이기면 돌지 않는다. 받는 중에는 접근성 이름에 "(인식 데이터 내려받는 중)"이 붙고, 다 받으면 고리가 사라진다(`Fabs` `OcrProgressRing`). iOS 버튼에는 진행 표시가 없다.
- **위치:** 오른쪽 아래, 오른쪽 16, 아래 14 + 안전 영역, 사이 12. 데스크톱/iPad는 오른쪽 패널 안 오른쪽 아래.

### Sheets
- **웹 (`Sheet`):** 바탕 paper, 휴대폰은 아래에서 올라오는 시트(위 모서리 20, 손잡이 36×5 ink-faded, 최대 높이 화면 - 24), 768px 이상은 가운데 480 대화상자(반경 20, 최대 760). `--shadow-3`, 덮개 `--backdrop`. 제목 heading(17/600). 닫기 원 36(paper-pressed, ink-soft). 본문 좌우 20. 편집 화면은 가운데 제목 + 양쪽 텍스트 버튼(`SheetTopBar`).
- **iOS:** 시스템 시트 + 내비게이션 바(`.navigationTitle`, 바 바탕 paper). 계산기는 `.presentationDetents([.fraction(0.55)])`.
- **확인 대화상자:** paper-fresh, 폭 300, 반경 20. 제목 heading 가운데, 설명 label(ink-soft), 아래 1px rule로 나눈 두 버튼(48, 15/600, pen-blue / 위험은 red-ink).
- **토스트:** 위 가운데, paper-fresh + 1px rule + `--shadow-1`, 반경 12, body 15/500. 오류는 red-ink 테두리 + 앞 아이콘(왼쪽 색 띠 아님). 닫기 원 32.

### Inputs / Fields
- **Style:** 높이 48, 반경 12, paper-fresh + 1px rule, 웹 16px(input), 자리표시 ink-soft. 금액 칸은 오른쪽에 단위(label, ink-soft). iOS 입력 화면의 메모 칸은 paper-fresh 카드 안에 있어 바탕을 paper로 한 단 내린다.
- **Focus:** 테두리 pen-blue + 바깥 2px 링(pen-blue 35%). 웹 전역 `caret-color`·`accent-color`·`::selection`(pen-blue 24%)도 강조색.
- **날짜 알약:** 높이 40, 반경 8, paper-pressed, 16/500(iOS compact 날짜 선택기와 같은 모양).
- **Switch:** 51×31 캡슐. 꺼짐 paper-pressed + 1.5px rule-strong 안쪽 테두리(paper 위 3:1 이상), 켜짐 pen-blue(또는 지정 색) 채움, 손잡이 25 paper-fresh. iOS는 `SwitchToggleStyle(tint: Theme.accent)`.
- **Segmented control:** 트랙 paper-pressed, 반경 12, 안쪽 4. 칸 높이 40, 반경 8, body-strong. 채움형 = 선택 칸이 지정 색(수입/지출 종류색), 알약형 = 선택 칸이 paper-fresh + 1px rule, 높이 32, label.
- **iOS 세그먼트 (`MCSegmentedPicker`):** 시스템 `.pickerStyle(.segmented)`는 어둡게에서 선택 칸이 차가운 회색이라 쓰지 않고 웹 알약형과 같은 모양으로 그린다: 트랙 paper-pressed(반경 12, 안쪽 3, 칸 사이 2), 칸 높이 38(트랙과 합쳐 눌림 44), 반경 8, `.label`(13/600). 선택 칸 = paper-fresh + 1pt rule + 먹 글자, 나머지 = ink-soft. 묶음 접근성 이름은 기존 Picker 제목, 선택 칸에 `.isSelected`. 쓰는 곳: iPad 패널 보기, 그래프 지출/수입, 설정 예산 기간 기준·카테고리 관리 종류·반복 내역 추가 종류.
- **Category picker (입력 화면):** 원 48(iOS 50), 선택 안 됨 = 12% 틴트 + 색 아이콘, 선택 = 색 채움 + `readableOn` 아이콘 + 1.05배. 이름 caption(선택 600).
- **Calculator pad:** 표시부 paper-fresh + 1px rule(값 amount-xl), 키 54 높이·반경 12·paper-pressed, 4열 간격 8. 지우기 red-ink, 연산자 ochre-ink 글자, "=" ochre-ink 채움, "입력 완료" pen-blue 채움(15/700).

### Chart (그래프)
- **도넛:** 조각 사이 2px 종이색 틈(놓인 면의 색: 시트에서는 paper, 패널에서는 paper-fresh — 웹 `--donut-gap`, iOS `SectorMark(angularInset:)`). 안쪽 지름 60%(iOS `innerRadius: .ratio(0.6)`), iOS 높이 220. 가운데 caption(ink-soft) + 합계 heading(먹, 고정폭).
- **범례:** 행 최소 48, 행 사이 1px rule. 색 점 10 + 아이콘 + 이름(먹) + 퍼센트(label 600, ink-soft, 5ch) + 금액(600, 먹, 최소 104) — 퍼센트와 금액은 각각 오른쪽 정렬한 두 열.
- **기간 메뉴:** paper-pressed 캡슐, 높이 40, label.

### Settings Lists
- **웹:** iOS 묶음 목록 모양. 묶음 제목 label(ink-soft) + 카드(paper-fresh + 1px rule, 반경 12, 안쪽 4) 안에 행(최소 52, 반경 8, 안쪽 8)과 행 사이 들여쓴 1px rule(좌우 12). 묶음 사이 24. 아래 설명 caption(ink-soft). 페이지 머리는 붙박이(뒤로 = pen-blue 텍스트 버튼, 가운데 heading 제목).
- **iOS:** `.listStyle(.insetGrouped)` + `.scrollContentBackground(.hidden)`, 행 바탕 `.listRowBackground(Theme.surface)`, 행 최소 52, 아이콘 칸 24(`SettingsTheme`).
- **테마 미리보기:** 둥근 견본 안에 그 테마의 바탕색 + 강조색 점(System은 밝은·어두운 종이를 대각선으로 반씩).
- **저축 총 자산:** 계좌 행 → 합계 겹줄 → "총 자산"(heading) + 금액(웹 amount-xl 28/700, iOS title 20/700, 고정폭, 오른쪽 정렬). 계좌가 없으면 겹줄 없음.

### Empty States
- **Style:** 최소 높이 96, 가운데 정렬. 장식 아이콘(웹 lucide 24 선 1.75 / iOS SF Symbol `.title2`, ink-faded, 스크린 리더가 읽지 않음) + 기존 문구(웹 body / iOS subhead, ink-soft, 해요체 "작성된 내역이 없어요", "등록된 내역이 없어요.").
- **플랫폼 차이:** iOS는 메인·목록·그래프·검색·반복 모두 `MCEmptyState(systemImage:message:)`(메인은 같은 모양의 자체 뷰). 웹은 메인 선택한 날(`DayList`)에만 아이콘이 있고, 목록·그래프 시트의 빈 상태는 아이콘 없는 문구 한 줄(위아래 88px 여백)이다.

### Desktop / iPad Two-Column Panel
- **Style:** paper-fresh + 1px rule, 반경 20, 그림자 없음, 넘침 잘라냄. 위 보기 전환: 웹은 paper-pressed 트랙(반경 12, 안쪽 3) 안 34 높이 칸(label), 선택 칸 paper-fresh + 1px rule. iOS는 같은 모양의 `MCSegmentedPicker`(칸 38, 눌림 44). 보기: "선택한 날 / 월 목록 / 그래프".
- **Content:** 아래 여백 88~96(떠 있는 버튼 자리). 그래프가 패널 안에 있으면 도넛 틈 색이 paper-fresh.

### Icons
- 웹은 lucide-react, iOS는 SF Symbols. 한 화면에서 세트를 섞지 않는다. 웹 선 굵기는 대부분 1.75(닫기, 토스트, 그룹 관리, 영수증), 화살표·연필은 2, 연·월 팝업 화살표는 2.5. 크기 16/20/22/24.

### Motion
- 시간: 누름 120ms(`--dur-press`, `MCMotion.press`), 상태 180ms(`--dur-state`, `.state`), 시트·팝오버 240ms(`--dur-sheet`, `.sheet`). 곡선 `cubic-bezier(0.22, 1, 0.36, 1)`(`--ease-out`, iOS `.timingCurve(0.22, 1, 0.36, 1)`).
- 웹 시트는 아래에서 미끄러져 오르고(휴대폰), 768px 이상 대화상자는 0.96 → 1 크기 + 투명도로 나타난다. 팝오버는 위로 4px, 토스트는 위로 8px 내려오며 나타난다.
- **움직임 줄이기:** 웹은 `prefers-reduced-motion: reduce`에서 `--dur-*`를 0ms로, 전역 애니메이션·전환을 0.01ms로 줄이고 JS 부드러운 스크롤도 끈다. iOS는 `withMCAnimation`·`View.mcAnimation(_:value:)`이 `accessibilityReduceMotion`이면 애니메이션 없이 바로 바꾼다. 화면 코드에서 `withAnimation`·`.animation`을 직접 쓰지 않는다.

## Do's and Don'ts

### Do:
- **Do** 색은 역할 변수(`--bg --surface --control --text --text-secondary --faded --rule --rule-strong --accent --on-accent --income --expense --fixed --danger --recurring --sunday --saturday`)와 iOS `Theme.*`로만 쓴다. hex는 `themes.css`와 `DesignTokens.swift`에만 둔다.
- **Do** 금액·날짜·퍼센트는 고정폭 숫자로, 금액은 오른쪽 정렬하고 "+"/"-" 부호를 색과 함께 붙인다.
- **Do** 카드·패널은 paper-fresh + 1px rule(반경 12, 패널 20)로 평평하게 만든다(웹 `.card`, iOS `mcCard()`).
- **Do** 사용자 색으로 채운 면 위 글자는 `readableOn`으로 고른다.
- **Do** 새 글자는 정해진 역할(`--fs-*` / `mcFont(.역할)`)에서 고르고, iOS는 텍스트 스타일에 묶어 Dynamic Type을 따르게 한다.
- **Do** 누르는 것은 눌림 영역 44 이상으로 만들고, 키보드 포커스에 2px pen-blue 링 + 2px 간격을 준다.
- **Do** 애니메이션은 `--dur-*` + `--ease-out`, iOS는 `withMCAnimation`/`mcAnimation`으로 걸어 움직임 줄이기를 따르게 한다.
- **Do** 새 테마 값을 넣으면 웹 `themes.css`(Dark 블록과 System 어둡게 블록 둘 다)와 iOS `MCPalette`를 같은 값으로 고친다.

### Don't:
- **Don't** 컴포넌트 css나 SwiftUI 화면에 hex·rgba를 직접 쓰지 않는다(Google/Apple 로그인 버튼 규격색만 예외).
- **Don't** 카드에 그림자를 넣거나 카드 안에 카드를 넣지 않는다.
- **Don't** 둥근 상자 한쪽에 색 띠를 붙이지 않는다(오류는 전체 테두리 + 아이콘).
- **Don't** 제목 위에 작은 머리말을 얹지 않는다("선택한 날짜"는 접근성 이름으로만 둔다).
- **Don't** 그라데이션 글자, 줄 쳐진 종이 배경, 손글씨 글꼴, 종이 질감 이미지를 쓰지 않는다.
- **Don't** 11px(pt) 미만 글자, iOS 고정 pt 글자(`.font(.system(size:))`), 4.5:1 미만 본문 대비를 쓰지 않는다.
- **Don't** 강조색·잉크 색을 장식으로 칠하지 않는다. 수입·지출·고정 지출·반복과 상태가 아니면 먹과 종이로 해결한다.
- **Don't** 합계 겹줄을 월간 합계·저축 총 자산 밖에 쓰지 않는다.
- **Don't** 분류·카테고리 24색 팔레트와 기본 카테고리 색을 바꾸지 않는다(동기화 계약).
- **Don't** ink-faded를 읽어야 하는 글자에 쓰지 않는다.

## Platform Mapping

| 의미 | 웹 (CSS 변수 / 코드) | iOS (Swift API) |
|---|---|---|
| 바탕 paper | `--bg` | `Theme.background` (`.backgroundColor`, `Color.appBackground`) |
| 새 종이 paper-fresh | `--surface` | `Theme.surface` (`.cardBackgroundColor`, `Color.appSurface`) |
| 눌린 종이 paper-pressed | `--control` | `Theme.control` |
| 먹 ink | `--text` | `Theme.text` (`.primaryTextColor`, `Color.appPrimary`) |
| 옅은 먹 ink-soft | `--text-secondary` | `Theme.textSecondary` (`.secondaryTextColor`, `Color.appSecondary`) |
| 바랜 먹 ink-faded | `--faded` | `Theme.faded` |
| 선 / 진한 선 | `--rule` / `--rule-strong` | `Theme.rule` (`Color.appDivider`) / `Theme.ruleStrong` |
| 강조 / 강조 위 글자 | `--accent` / `--on-accent` | `Theme.accent` (`.accentColor`) / `Theme.onAccent` |
| 수입·지출·고정 지출 | `--income` `--expense` `--fixed` | `Theme.income` `.expense` `.fixed` |
| 위험·반복 | `--danger` `--recurring` | `Theme.danger` `.recurring` |
| 일요일·토요일 | `--sunday` `--saturday` | `Theme.sunday` `.saturday` |
| 덮개 | `--backdrop` | 시스템 시트 덮개 |
| 테마 값 정의 | `[data-theme='…']` 블록, `@media (prefers-color-scheme: dark)` | `MCPalette.light/.dark/.pink/.blackPink`, `.system = .dynamic(light:dark:)`, `Theme.activeTheme` |
| 글자 크기 | `--fs-amount-xl/-title/-heading/-input/-body/-label/-caption/-micro` | `MCTextRole` + `View.mcFont(_:)` |
| 줄 높이 | `--lh-tight` `--lh-label` `--lh-body` | 텍스트 스타일 기본값 |
| 고정폭 숫자 | `font-variant-numeric: tabular-nums` | `.monospacedDigit()`, `MCTextRole.usesTabularDigits` |
| 글자 스타일 | `<html data-font>` → `--font`, `--font-weight-base` | `ThemeManager.fontName` → `AppFontStyle` |
| 간격 | `--sp-1 … --sp-8` | `MCSpace.xxs … .xxl`, `.screen` `.sheet` `.minTap` |
| 반경 | `--r-xs --r-sm --r-md --r-lg --r-full` | `MCRadius.xs .sm .md .lg`, `Circle()`/`Capsule()` |
| 그림자 | `--shadow-1 --shadow-2 --shadow-3` | `View.mcShadow(.popover / .floating / .sheet, in:)` |
| 카드 | `.card` (paper-fresh + 1px rule + `--r-md`) | `View.mcCard(radius:)` |
| 합계 겹줄 | `border-top: 3px double var(--rule-strong)` | `LedgerTotalRule()` |
| 빈 상태 | `.empty` (아이콘 + 문구, 최소 96) | `MCEmptyState(systemImage:message:)` |
| 사용자 색 위 글자 | `readableOn(hex)` (`web/src/domain/palette.ts`) | `Color.readableOn(_:)` |
| 움직임 | `--dur-press --dur-state --dur-sheet --ease-out` | `MCMotion.press/.state/.sheet`, `withMCAnimation`, `View.mcAnimation(_:value:)` |
| 움직임 줄이기 | `@media (prefers-reduced-motion: reduce)` | `@Environment(\.accessibilityReduceMotion)`, `UIAccessibility.isReduceMotionEnabled` |
| 2열 배치 | `DESKTOP_QUERY` `(min-width: 1024px)`, `RightPanel` | `horizontalSizeClass == .regular`, `MainView.regularLayout` + `sidePanel` |
| 원형 버튼 | `CircleButton` (40) | `CircleIconLabel` (40 + 눌림 44) |
| 아이콘 | lucide-react | SF Symbols |

## Plan Deviations

`docs/design-redesign-plan.md` 2장(작업 계약)과 출시된 코드가 다른 곳. 코드가 정본이다.

- **배지 틴트:** 계획 12% → 웹 8%(micro 글자가 월 목록에서 4.5:1 아래로 떨어져서). iOS는 12% 그대로라 두 플랫폼이 다르다.
- **행 날짜 굵기:** 계획 micro 11/600 → 웹 행 날짜는 400, iOS는 `.micro`(600). 달력 칸 금액은 두 플랫폼 모두 600.
- **그룹 탭 글자:** 계획은 크기 미지정(label 계열로 읽힘) → 웹 15px(500/선택 600), iOS `.label`(13/600). 그룹 점도 웹 8, iOS 7.
- **요약 금액 색:** 계획 "요약 합계는 ink" → 수입·지출 금액까지 모두 먹색(구현 때 결정, DECISIONS.md W2+W3).
- **저축 총 자산 금액:** 계획에 크기 없음 → 웹 amount-xl(28/700), iOS title(20/700).
- **달력 날짜 숫자:** 계획 16/400 → 웹은 토큰 밖 리터럴 `16px`, iOS는 `.body` 역할(기준 17pt) + 선택·오늘 600.
- **연·월 팝업:** 계획 "paper-fresh + 1px rule + 팝오버 그림자" → 웹은 그대로(폭 272), iOS는 시스템 팝오버 테두리만(폭 264, 안쪽 선 생략), 월 칸 글자 iOS `.subhead`(400) / 웹 15/500.
- **아이콘 선 굵기:** 계획 1.75 하나 → 화살표·연필 2, 연·월 팝업 화살표 2.5가 섞여 있다.
- **주요 버튼 글자:** 계획 16/700 → 웹 16/700, iOS heading(17) + bold.
- **iOS 입력 화면 메모 칸:** 계획 "paper-fresh + 1px rule" → 카드 안이라 paper 바탕 + 1pt rule.
- **iPad 패널 보기 전환·세그먼트:** 두 플랫폼 모두 paper-pressed 알약형(iOS `MCSegmentedPicker`)이지만 칸 높이가 다르다: 웹 패널 34·알약형 32, iOS 38(눌림 44를 칸 안에서 채움). iOS는 시스템 세그먼트를 더 쓰지 않는다.
- **분류 칩 꺼짐 고리 색:** 웹은 글자색(ink-soft) 고리, iOS는 분류 색 고리. 켜짐 점에 먹 18% 테두리를 두르는 것도 웹만.
- **남은 예산 행·예산 문구:** 행 라벨이 웹 body(15/400), iOS `.label`(13/600).
- **영수증 버튼 진행 표시:** 계획에 없던 표시. 웹만 OCR 데이터 진행 고리가 있다(전에 쓰던 깜빡이는 점을 대신함). iOS는 표시 없음.
- **어두운 그림자:** 계획 "검정 40% + 1px night-rule 테두리" → 웹은 테두리를 `0 0 0 1px var(--rule)` 그림자 고리로 구현, 한 겹만. Pink(자두색)·BlackPink(검정 60%) 그림자는 계획에 없던 값.
- **달 넘김:** 계획 "180ms 교차 페이드" → 웹은 새 격자만 투명도 0 → 1로 나타남(옛 격자는 즉시 사라짐), iOS는 `.transition(.opacity)` + `.state`.
- **700 굵기:** 계획 "amount-xl·title·주요 버튼만" → 로그인 보조 버튼, 설정 대화상자 버튼, 초대 코드 표시에도 700이 남아 있다.
- **빈 상태:** 계획 "아이콘 24 + 문구, 최소 96" → iOS는 전부 적용, 웹은 메인 선택한 날에만 아이콘이 있고 목록·그래프 시트는 문구 한 줄.
- **그림자 예외:** 로그인 화면 앱 아이콘 타일(72, 반경 22)에 `--shadow-1`.
- **웹 옛 변수 별칭:** `--accent-2 --divider --track --emerald --shadow`가 `themes.css`에 아직 정의돼 있지만 컴포넌트는 더 이상 쓰지 않는다(`--accent-2`의 Pink·BlackPink 값만 iOS `secondaryAccentColor`와 짝).
- **Pink·BlackPink 값:** 계획 2-1 표에 없었고 사용자 결정("분위기 유지 + 글자색만 보정")에 따라 구현에서 정했다. 위 "테마별 값" 표가 정본.
