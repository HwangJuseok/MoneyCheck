# 디자인 개편 계획 (웹 + iOS, 2026-12-12)

> planner가 Impeccable 스킬 문서(`~/.claude/plugins/cache/impeccable/impeccable/4.13.1/skills/impeccable/`)를 직접 읽고 세운 계획. 실행기(launcher)는 쓰지 않음.
> 사용자 결정: 웹+iOS 둘 다, "따뜻한 종이·장부 느낌 다듬기". 결정·답은 `DECISIONS.md`.
> 구현 담당은 UI를 고치기 직전에 스킬의 `reference/craft-floor.md`(iOS 단계는 `reference/ios.md`도)를 읽는다.

## 0. Impeccable 적용 판단

- 분류: 이미 일관된 시각 정체성이 코드에 있는 상태(new-work.md의 "Established world")이고, 사용자가 방향을 직접 정함. 그래서 시각 세계를 새로 고르지 않고 지금 것을 다듬는다. 방향 기록은 `seed: none (pinned)`.
- 모드: **Operate**(앱 화면). 장부 세계에서는 글자·팔레트·밀도와 시그니처 하나만 빌려 온다. 줄 쳐진 종이 배경, 세리프 제목, 테라코타 강조색 같은 흉내는 쓰지 않는다.
- DESIGN.md 최종본과 `.impeccable/design.json`은 구현이 끝난 뒤 실제 토큰에서 다시 뽑는다(document.md Scan mode). 2장은 작업 계약(초안).

## 1. PRODUCT.md 초안

- Platform: adaptive (웹 + 네이티브 iOS)
- Users: 가족 단위로 생활비를 관리하는 한국어 사용자. 하루에 여러 번 짧게 열어 방금 쓴 돈을 적고 이번 달 남은 예산을 확인한다. (추정 — 사용자 확인 필요: 휴대폰 한 손 사용 중심, 웹은 집 PC·태블릿에서 정리할 때)
- Purpose: 달력 위에서 수입·지출을 기록하고 그룹·분류별로 모아 보는 가계부. 기록이 몇 초 안에 끝나고, 이번 달 상태를 첫 화면에서 바로 읽는다.
- Positioning: 달력이 첫 화면인 가족 공용 가계부. 웹과 iPhone/iPad 앱이 같은 가계부로 동기화.
- 용어 고정: 수입 / 지출 / 고정 지출, 그룹, 분류(결제수단), 카테고리, 월간 합계 / 연간 합계.
- 사용자 설정: 테마 5종(System, Light, Dark, Pink, BlackPink), 글자 스타일 5종(시스템 폰트, 명조체, 둥근 고딕, 고정폭 폰트, 얇은 캡션), 달력 시작 요일, 연간 합계 표시.
- 분류·카테고리 24색 팔레트와 기본 카테고리 색은 두 플랫폼 공용 데이터(동기화 계약) — 바꾸지 않음.
- Brand: 이름 MoneyCheck, 해요체. 베이지 종이 바탕 #F7F2E6이 정체성. 앱 아이콘은 파란 바탕 + 금색 동전 + 체크.
- 원칙: ① 기록이 먼저 ② 숫자가 주인공(정렬·비교) ③ 두 플랫폼은 같은 가계부(색·용어·위계 동일, 조작은 플랫폼 방식) ④ 사용자가 고른 테마·글자 스타일 존중.
- 접근성: WCAG AA 대비, 키보드 포커스, 움직임 줄이기, iOS Dynamic Type·VoiceOver 라벨 유지.

## 2. DESIGN.md 초안 (작업 계약)

### 2-1. 토큰

| 토큰 | 밝게 | 어둡게 | 쓰임 |
|---|---|---|---|
| paper (`--bg`) | #F7F2E6 | #211E1A | 바탕 |
| paper-fresh (`--surface`) | #FFFCF5 | #2B2722 | 카드·팝오버·입력칸 |
| paper-pressed (`--control`) | #EDE6D6 | #37322B | 칩·원형 버튼·세그먼트 트랙·키패드 |
| ink (`--text`) | #2A2520 | #F2ECDF | 본문 |
| ink-soft (`--text-secondary`) | #6B6257 | #B3A998 | 보조 글자 |
| ink-faded (`--faded`) | #A39A8C | #6F675B | 비활성·다른 달 날짜 전용 |
| rule (`--rule`) | #E3DAC7 | #3A352E | 1px 구분선 |
| rule-strong (`--rule-strong`) | #8A7F6E | #8C8273 | 합계 겹줄 |
| pen-blue (`--accent`, `--income`, 토요일) | #2B4FA0 | #8FB0F0 | 주요 버튼·링크·포커스·오늘·수입 |
| on-accent | #FFFCF5 | #1B1916 | 강조색 위 글자 |
| red-ink (`--expense`, `--danger`, 일요일) | #B93A2A | #F08A7C | 지출·초과·삭제 |
| ochre-ink (`--fixed`) | #8F5A0A | #E2B15B | 고정 지출 |
| green-ink (`--recurring`) | #2A7354 | #7FC8A4 | "반복" 표시 |

의도한 대비(손계산, 구현 후 재측정): ink/paper 13.6:1, ink-soft/paper 5.4:1(paper-pressed 위 4.8), pen-blue/paper 6.9, red-ink/paper 5.1(paper-pressed 위 4.6 — 가장 빠듯), ochre 5.2, green 5.1, on-accent/pen-blue 7.5. 어둡게: night-ink 14, ink-soft 7.1, pen-blue 7.6, red 6.8.

글자 척도(웹 px / iOS 텍스트 스타일):
- amount-xl 28/700 ↔ `.title` bold — 입력 금액, 계산기 값
- title 20/700 ↔ `.title3` bold — 상단 월 제목, 로그인 제목
- heading 17/600 ↔ `.headline` — 시트 제목, 선택한 날짜, 섹션 제목
- body 15/400 ↔ `.subheadline`(목록 행) / `.body`(설정 행, 입력칸). 웹 입력칸 16px(iOS 확대 방지)
- body-strong 15/600 tnum — 행 제목·행 금액·합계
- label 13/600 ↔ `.footnote` — 칩·탭·작은 버튼·필드 라벨
- caption 12/500 ↔ `.caption` — 메모·보조 설명·예산 문구
- micro 11/600 tnum ↔ `.caption2` — 달력 칸 금액·배지·행 날짜. 11 미만 금지

반경: xs 4(배지), sm 8(달력 날짜 표시·작은 버튼), md 12(카드·버튼·입력칸·키패드), lg 20(시트·대화상자·오른쪽 패널), full. 간격 4px 기반(4·8·12·16·20·24·32). 화면 좌우 16, 시트 본문 20.

그림자(떠 있는 것만): 팝오버·토스트 `0 2px 6px rgba(58,44,20,.10), 0 8px 24px rgba(58,44,20,.12)` / 떠 있는 버튼 `0 2px 4px rgba(58,44,20,.14), 0 6px 16px rgba(58,44,20,.18)` / 시트·대화상자 `0 16px 48px rgba(40,30,12,.24)`. 어둡게는 검정 40% + 1px night-rule 테두리.

움직임: 누름 120ms, 상태 180ms, 시트·팝오버 240ms, `cubic-bezier(0.22, 1, 0.36, 1)`. 달 넘김 180ms 교차 페이드. 움직임 줄이기에서는 즉시.

### 2-2. 규칙

- **북극성: "잘 쓴 가계부 한 장".** 새 종이 위에 먹과 세 가지 잉크(청·적·황토). 구조·컨트롤은 플랫폼 표준이고, 장부 느낌은 종이 색·잉크 색·숫자 정렬·합계 겹줄에서만 나온다.
- **종이 3단 규칙:** 바탕 paper, 내용 면 paper-fresh, 누르는 것 paper-pressed. 한 요소에 두 역할을 섞지 않는다.
- **잉크는 뜻이 있을 때만:** 청·적·황토는 수입·지출·고정 지출과 상태에만.
- **데이터 색 규칙:** 카테고리 색·24색 팔레트는 사용자 데이터라 그대로. 그 색을 채운 면 위 글자는 밝기를 계산해 ink/on-accent 중 대비 높은 쪽.
- **숫자 규칙:** 금액·날짜·퍼센트는 `tabular-nums` / `.monospacedDigit()`, 금액은 오른쪽 정렬.
- **한글 규칙:** 줄 높이 본문 1.5, 라벨 1.4 이상. 자간은 17px 이상에서만 -0.01~-0.02em. `word-break: keep-all`, 안내 문단 `text-wrap: pretty`.
- **굵기 규칙:** 700은 amount-xl·title·주요 버튼만, 나머지 강조는 600. "얇은 캡션"에서도 caption·micro는 400 이상.
- **평평한 종이 규칙:** 카드에 그림자 금지. paper-fresh + 1px rule.
- **시그니처 — 합계 겹줄:** 합계 행 위에 rule-strong 겹줄(웹 `border-top: 3px double`, iOS 1pt 선 두 개 + 2pt 간격). 메인 요약의 "월간 합계"와 저축 합계 두 곳에만.
- 웹폰트는 싣지 않는다(글자 스타일 설정이 글꼴을 정함, 기본 시스템 글꼴).

컴포넌트:
- 상단 바: 원형 아이콘 버튼 40(paper-pressed, 아이콘 20) + 가운데 월 제목(title, 누르면 연·월 팝업, 옆에 장식용 작은 아래 화살표) + 이전/다음 화살표(눌림 영역 44).
- 연·월 팝업: paper-fresh + 1px rule + 팝오버 그림자, 반경 12. 월 칸 높이 44, 선택한 달 accent 채움, 이번 달 accent 1.5px 테두리, "오늘"은 secondary 버튼.
- 요약: 장부식 행. 왼쪽 label(ink-soft), 오른쪽 금액(body-strong). 수입, 지출, [겹줄], 월간 합계(heading 굵기), 연간 합계(caption, 켠 경우). 아래 예산 막대(6px, 트랙 paper-pressed, 채움 ink, 초과 red-ink) + caption.
- 그룹 탭: 글자 탭 + 선택 탭 아래 2px ink 밑줄, 탭 줄 아래 1px rule. 그룹 색은 이름 앞 점. 분류 칩과 모양으로 구분. 두 플랫폼 동일.
- 칩: 높이 34, full, paper-pressed, label. 선택 = 분류 색 채움 + 계산한 글자색.
- 달력: 주(행) 사이 1px rule. 날짜 16/400 tnum. 선택 = ink 채움 + paper 글자(반경 8), 오늘 = accent 1.5px 테두리 + 600. 일요일 red-ink, 토요일 pen-blue(투명도 낮추지 않음). 금액 micro, 수입 +pen-blue / 지출 -red-ink, 다른 달 ink-faded.
- 금액: 수입 "+", 지출·고정 지출 "-" 부호와 색을 함께(색만으로 구분 금지). 요약 합계는 ink.
- 내역 행: 최소 56, 카테고리 원 44(색 12% + 아이콘), 제목 body-strong, 메모 caption, 금액 body-strong 색, 날짜 micro. 구분선은 제목 시작 위치부터. 배지 micro, 반경 4.
- 카드: paper-fresh, 반경 12, 1px rule, 안쪽 16. 카드 안 카드 금지.
- 시트: 바탕 paper, 위 모서리 20, 제목 heading. iOS는 시스템 시트·내비게이션 바.
- 버튼: primary(accent, 48, 16/700), secondary(paper-pressed + ink), text(accent 15/600), destructive(red-ink). hover ink 6% 덧칠, active 0.98, focus-visible 2px accent 링 + 2px 간격, disabled 0.4.
- 떠 있는 버튼: "내역 추가" = accent 채움 56(주 동작), "영수증" = paper-fresh + 1px rule 48(보조).
- 입력칸: 48, 반경 12, paper-fresh + 1px rule, 16px. 포커스 = accent 테두리 + 2px 링. 자리표시 ink-soft.
- 설정 목록: 묶음 카드 + 안쪽 1px rule, 행 최소 52. iOS `.insetGrouped` 유지.
- 차트: 도넛 조각 사이 2px 종이색 틈, 가운데 caption + 합계(heading, tnum). 범례 퍼센트·금액 두 열 오른쪽 정렬.
- 빈 상태: 아이콘 24(ink-faded, 장식) + 기존 문구(body, ink-soft), 최소 높이 96.
- 아이콘: 웹 lucide(선 1.75, 16/20/22), iOS SF Symbols. 세트를 섞지 않는다.

하지 말 것: 컴포넌트 파일에 hex·rgba 직접 쓰기(Google/Apple 로그인 규격색 제외), 카드 그림자, 둥근 상자 한쪽 색 띠, 제목 위 작은 머리말, 그라데이션 글자, 줄 쳐진 종이 배경, 손글씨 글꼴, 종이 질감 이미지, 11 미만 글자, iOS 고정 pt 글자, 4.5:1 미만 본문 대비.

## 3. 현재 UI 진단 (심각한 순)

1. **[확인됨 2026-12-12] iOS System 테마 + 기기 다크 모드에서 글자가 안 보임.** `Theme.backgroundColor`는 `.system`이면 늘 베이지인데 글자는 `.label`(다크에서 흰색). `MoneyCheck/Helpers/AppAppearance.swift` 66-90행. 시뮬레이터 다크 모드에서 금액·날짜가 거의 안 보이는 것을 확인.
2. 대비 미달: 베이지 위 보조 글자 약 3.3:1, 지출 #FF3B30 약 3.2:1(달력 10px), 고정 지출 #FF9500 약 2.0:1, 강조 #007AFF 약 3.6:1, "반복" #10B981 약 2.3:1. iOS `.gray` 직접 사용(약 2.9:1). Pink 수입색 #FFB7C5 약 1.6:1.
3. 색이 iOS 시스템 기본값 그대로(#007AFF·#FF3B30·#FF9500·#000) — 템플릿처럼 보이는 가장 큰 원인. 강조색과 수입색이 같아 예산 막대가 수입처럼 읽힘.
4. 글자 척도 없음: 웹 `font-size` 179곳, 9~32px 14종. iOS `.font(.system(size:))` 46곳(Dynamic Type 막힘), 9~10pt 글자, `.monospacedDigit()` 0곳.
5. iOS "글자 스타일" 설정이 대부분 글자에 적용 안 됨(루트 `.font` 하나뿐, `AppFontStyle.font`는 크기 17 하나).
6. 면·깊이 정리 안 됨: `--surface` 하나가 카드·컨트롤·선택을 겸함, 떠 있는 버튼 검정 30% 그림자, 입력 화면은 그림자 카드 6장, 반경 13가지.
7. 요약이 "작은 라벨 + 숫자" 4개 격자라 결론이 안 보임.
8. 주 동작 "내역 추가"는 무채색, 보조 "영수증"이 강조색(위계 뒤바뀜).
9. 플랫폼 불일치: 그룹 탭이 웹은 세그먼트, iOS는 분류 칩과 같은 캡슐. System(밝게) 카드색 #EBE3D4, Light #FFFFFF.
10. "선택한 날짜" 작은 머리말이 날짜 제목 위에 있음(craft-floor 금지 항목).
11. 터치 대상·상태 부족: 웹 월 화살표 28×32, iOS 월 화살표 크기 미지정. 입력칸 포커스가 테두리색 변화뿐. 선택 색·커서 색·스크롤바 미지정.
12. 어두운 테마가 차가운 회청색(#2B2E33)이라 밝은 테마의 따뜻함과 끊김.
13. iOS: 색 하드코딩 77곳(14개 파일), Reduce Motion 처리 없음, iPad는 iPhone 화면을 늘린 상태.
14. 사용자 색 위 흰 글자 고정(#FECA57 같은 밝은 색에서 안 읽힘).
15. 빈 상태가 회색 글자 한 줄.
- 범위 밖(알림만): iOS 테마 목록이 영문 rawValue로 보임(`SettingsManagementViews.swift` 352행), "등록된 내역이 없습니다."만 합쇼체.

## 4. 단계별 구현 계획

공통: 기능·흐름·문구·`aria-label`·`role`·`accessibilityLabel` 유지, 새 기능 금지. `web/src/domain/palette.ts` 24색, `categories.ts`의 카테고리 색, `MoneyCheck/Helpers/ColorPalette.swift`, 동기화·저장 코드, `supabase/`는 건드리지 않음. 웹 완료 확인: `npx vitest run && npm run lint && npx tsc -b && npm run build`. 화면: `SHOTS_DIR=<임시> npm run shots`. `web/scripts/shots-store.mjs`가 쓰는 선택자 유지(`section[aria-label="달력"]`, tablist "그룹", 버튼 "내역 추가"·"그래프"·"설정", `button[aria-label^="영수증 OCR 가져오기"]`, `[title^="Supabase 없이"]`, `p[role="note"]`, dialog "내역 추가"·"그래프").

- **W1 웹 토큰과 바탕:** `web/src/styles/themes.css`(2-1 값, 새 변수 `--control --rule --rule-strong --recurring --shadow-1/2/3 --fs-* --lh-* --sp-* --r-* --dur-* --ease-out`, `--on-accent` 전 테마, `--income/--expense/--fixed`를 테마 블록에서 정의, 옛 이름은 별칭 `--divider: var(--rule)` 등), `web/src/index.css`(줄 높이, `::selection`, `caret-color`, `accent-color`, 스크롤바, 포커스 링), `web/src/hooks/useThemeEffect.ts`(색 setProperty 3줄 삭제, 다크 메타색 #211E1A), `web/src/domain/categories.ts`(`transactionTypeColor` 기본 분기)+테스트 39행, `SettingsGeneralPages.tsx` `THEME_PREVIEW`, `web/index.html` 82행, `web/scripts/make-splash.mjs` 21행 + 다크 스플래시 재생성. 밝은 바탕 #F7F2E6과 글자 스타일 `--font` 스택은 유지.
- **W2 웹 공용 컴포넌트:** `CircleButton ChipGroup PaymentSourceChips SegmentedControl Switch Sheet Overlay ConfirmDialog Toasts AmountField CalculatorPad SwipeActionRow PeriodNavigator MultiDatePicker`의 css(+필요한 tsx). `palette.ts`에 `readableOn(hex)` + 테스트, 사용자 색 위 `'#fff'`를 `readableOn`으로. props·동작·DOM·role 유지.
- **W3 웹 메인 화면:** `TopBar MonthPicker(css) Dashboard GroupTabs Calendar(css) DayList TransactionRow Fabs RightPanel`, `MainScreen.module.css`. 4행 장부 요약 + 겹줄, 밑줄 탭, 달력 칸, 떠 있는 버튼 강조 교체. 390/820/1440 × 밝게·어둡게 확인, 375에서 억 단위 금액 안 잘림, `npm run shots:store` 통과. `monthPickerLogic.ts`·`uiText.ts`·`amountText.ts`·달력 이벤트 코드는 그대로.
- **W4 웹 시트:** `TransactionForm ListSheet GraphSheet SearchSheet OcrImport`(css), `DonutChart`. 카드 그림자 제거, amount-xl, 저장 버튼 primary, 도넛 틈·라벨·범례. `*.logic.ts`, `web/src/ocr/`는 그대로.
- **W5 웹 설정·로그인·기타:** `Settings AuthScreens Splash Placeholder LegalPage GuardianConfirmPage`(css). 글자 크기를 역할 토큰으로, 카드 반경 12, 포커스 링, 저축 합계 겹줄. Google/Apple 로그인 규격색 유지.
- **W6 웹 마무리:** `shots.mjs`에 Light·System 다크 추가, 테마 5 × 글자 스타일 5 확인, 대비 재측정, 움직임 줄이기, 키보드 순회.
- **I1 iOS 토큰:** 새 `MoneyCheck/Helpers/DesignTokens.swift`, `AppAppearance.swift`, `Models/TransactionType.swift`. `Theme`에 역할 색 추가, `.system`은 `UIColor { traits in … }` 동적 색(진단 1 해결). 기존 이름(`backgroundColor`, `Color.appBackground` 등) 유지. `MCTextRole` + `View.mcFont(_:)`(ThemeManager의 글꼴 + `relativeTo:` 텍스트 스타일), `LedgerTotalRule`, `MCSpace`, `MCRadius`, `Color.readableOn`, Reduce Motion 애니메이션 헬퍼. `AppTheme`·`AppFontStyle` rawValue는 유지. 완료: 빌드 성공 + System 테마 밝게/어둡게 스크린샷.
- **I2 iOS 공용 뷰:** `CircularBackButton DetailHeader CalculatorPad`, `ListView.swift`의 `TransactionListRow`·`ResolvedCategoryIcon`. 토큰·`mcFont`·`.monospacedDigit()`, 배지 11pt 이상, `.gray` 제거, 눌림 영역 44.
- **I3 iOS 메인:** `MainView MonthYearPicker DashboardView GroupTabBar PaymentSourceFilterBar CustomCalendarView`. W3과 같은 규칙. 달력 칸 금액 `.lineLimit(1).minimumScaleFactor(0.7)`, 달력 격자만 `.dynamicTypeSize(...DynamicTypeSize.xxLarge)`. 큰 글자(접근성 1단계)에서 겹침 없음 확인 필수.
- **I4 iOS 시트:** `TransactionFormView ListView(화면) GraphView SearchView OCRImportView`. 그림자 제거 + 1pt rule, 금액 amountXL, `GraphView` 261행 임의 색 제거, 빈 상태 통일.
- **I5 iOS 설정:** `SettingsManagementViews SettingView AccountSettingsView PaymentGroupManagementView PaymentSourceManagementView`. `SettingsTheme`를 토큰에, `.insetGrouped` 유지, 저축 합계 겹줄.
- **I6 iPad 2열(선택):** `MainView ListView GraphView`. `horizontalSizeClass == .regular`일 때 왼쪽 열(최대 560) + 오른쪽 패널(목록/그래프). 기기 모델 검사 금지.
- **I7 마무리:** iPhone·iPad × 밝게/어둡게 × 테마 5종 점검, 스토어 스크린샷 재촬영(`docs/store-screenshots.md`), 웹 시안 갱신, DESIGN.md 최종본·`.impeccable/design.json` 작성, Impeccable 마무리 검토(`reference/degraded/finish-reviewer.md`를 새 맥락에서).

## 5. 위험

- iOS 테마는 정적 전역값 + `MainView`의 `.id(themeManager.theme)`로 다시 그림. 이 구조는 유지(바꾸면 설정 시트가 닫히는 등 부작용).
- 고정 pt → 텍스트 스타일 전환으로 큰 글자에서 달력·요약이 넘칠 수 있음.
- 다크 스플래시: PNG·`index.html`·`make-splash.mjs` 세 곳을 같이.
- 대비는 손계산. paper-pressed 위 red-ink가 가장 빠듯.
- Impeccable 탐지기(`detect`)·`shot`은 실행기가 없어 못 돌림 → Playwright·시뮬레이터 스크린샷으로 대신.
