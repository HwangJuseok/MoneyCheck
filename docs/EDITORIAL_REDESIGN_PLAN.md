# 웹 전체 디자인 개편 계획 — 따뜻한 에디토리얼 (2026-12-11)

사용자 요청은 웹 앱 전체 모습을 바꾸고 첫 화면(로그인)을 서비스 소개 랜딩으로 넓히는 것입니다. **기능은 하나도 바꾸지 않습니다.** 타깃은 혼자 쓰는 사람과 가족 모두이고, iOS는 이번 범위가 아닙니다. 결정 기록은 DECISIONS.md "디자인 개편"에 있습니다.

컨셉은 **"크림색 종이 + 블루블랙 잉크"** 입니다. 색 면과 그림자 대신 가는 선과 글자 크기 대비로 위계를 만듭니다. 텍스처 이미지, 그라데이션, 유리 효과, 이모지 아이콘은 쓰지 않습니다.

## 0. 먼저 알아둘 사실

- **테스트**
  - 마크업을 렌더하는 테스트는 3개이고 모두 문자열 검사입니다: `src/legal/legal.test.tsx`, `src/legal/guardianConfirm.test.tsx`, `src/screens/settings/SettingsPlanPage.test.tsx`.
  - LoginScreen 테스트는 없습니다.
- **테마**
  - 이름은 5개, 모습은 6개입니다: System(밝음), System(OS 다크), Light, Dark, Pink, BlackPink. 정의는 `src/styles/themes.css`에 있습니다.
- **수입·지출·고정 색**
  - `src/hooks/useThemeEffect.ts`가 `<html>`의 인라인 스타일로 덮어씁니다. CSS에서 `--income`을 바꿔도 반영되지 않습니다.
  - `categories.test.ts`가 `#007AFF`로 고정하고 있습니다.
- **`--bg` 값은 바꾸지 않습니다.** 아래 곳들이 `#F7F2E6` / `#2B2E33`에 맞춰져 있습니다.
  - `index.html`의 `#launch-splash`
  - `public/splash/*`
  - `public/manifest.webmanifest`
  - `useThemeEffect.ts`의 `META_COLORS`
  - `scripts/make-og.mjs`
- **외부 요청**
  - 처리방침(`src/legal/privacy.ts` 5번)은 jsDelivr·GitHub(기기 안 인식 데이터)만 고지합니다.
  - 글꼴·이미지는 같은 출처에서만 받습니다. 제3자 CDN은 쓰지 않습니다.
- **`AuthScreens.module.css`**
  - 6개 화면이 같이 씁니다: LoginScreen, AgeQuestion, AgeGateScreen, AgeSuspendedScreen, Onboarding, Splash.
  - 랜딩 전용 스타일은 새 파일로 분리합니다.
- **`AgeQuestion.tsx`의 `id="age-question"`**
  - 로그인 블록은 한 번만 렌더합니다. 다른 버튼은 `#start` 앵커로 이동합니다.
- **스크린샷 스크립트**
  - `shots.mjs`·`shots-settings.mjs`는 기본 출력 폴더가 예전 임시 폴더라 `SHOTS_DIR`를 반드시 지정합니다.
  - `web/.env.local`이 있으면 개발 서버가 "설정됨" 상태로 뜹니다. "서버 설정 필요" 화면은 Vite `envDir`를 빈 폴더로 돌려 찍습니다.
- **로그인 세션이 있어야 보이는 화면**
  - 나이 확인·정지·온보딩 화면은 로그인 세션이 있어야 보여 데모로 찍을 수 없습니다.
  - 개발 전용 미리보기 페이지(`style-preview.html`)로 찍습니다. 빌드 결과물에는 넣지 않습니다.
- **지금도 대비가 부족한 색** (크림 배경 기준)
  - 보조 글자 약 3.2:1
  - 파랑 `#007aff` 3.6:1
  - 빨강 `#ff3b30` 3.2:1
  - 주황 `#ff9500` 2.0:1
  - 에메랄드 2.3:1
  - 일·토요일 색 3.4:1

## 확정된 결정 (2026-12-11)
- 포인트 색 `--accent` = **`#1f4e8c`** (블루블랙 잉크). Dark·System 다크 accent는 `#0a84ff` 그대로.
- 제목 글꼴 = **자체 호스팅 한글 명조**(T0-c 진행, 용량 예산 초과 시 시스템 글꼴로 되돌림).
- 랜딩 h1 = **"달력에 적는 우리 집 가계부"**. 나머지 문구는 3-3 초안대로.
- 데모 링크는 **추가하지 않음**(지금처럼 서버 미설정일 때만 보임).

## 1. 화면·CSS 묶음 (CSS 37개, 약 4,600줄)

| 묶음 | 파일 (`web/src/` 기준) |
|---|---|
| 기준 | `styles/themes.css`, `index.css` |
| A 랜딩·인증 | `screens/AuthScreens.module.css`(LoginScreen·AgeQuestion·AgeGateScreen·AgeSuspendedScreen·Onboarding·Splash). `Splash.module.css`는 **수정 금지**. 새로 만들 것: `screens/landing/LandingPage.tsx`, `Landing.module.css`, `landingContent.ts` |
| B 메인 | `screens/MainScreen.module.css`, `components/` 안 TopBar, CircleButton, Dashboard, GroupTabs, PaymentSourceChips, ChipGroup, Calendar, DayList, TransactionRow, SwipeActionRow, Fabs, RightPanel의 `.module.css`, `TransactionRow.tsx`(금액 글자색 변수만) |
| C 공통 틀·컨트롤·법률 | `components/` 안 Sheet, Overlay, ConfirmDialog, Toasts, SegmentedControl, Switch, AmountField의 `.module.css`, `sheets/Placeholder.module.css`, `legal/LegalPage.module.css`, `legal/GuardianConfirmPage.module.css`, `screens/ChildIntroNotice.tsx`(인라인 스타일 정리만) |
| D 입력 | `screens/TransactionForm.module.css`, `OcrImport.module.css`, `components/CalculatorPad.module.css`, `MultiDatePicker.module.css`, TSX: TransactionForm·TransactionForm.logic·OcrImport·OcrImportEdit·OcrImport.logic·AiConsentDialog |
| E 조회 | `screens/ListSheet.module.css`, `GraphSheet.module.css`, `SearchSheet.module.css`, `components/DonutChart.module.css`, `PeriodNavigator.module.css`, `ListSheet.tsx`(인라인 수입·지출 색) |
| F 설정 | `screens/settings/Settings.module.css`(1,030줄) + 같은 폴더 TSX 15개의 인라인 스타일. **한 사람이 맡습니다** |

## 2. 디자인 시스템

### 2-1. 글꼴 역할
| 역할 | 토큰 | 비고 |
|---|---|---|
| 큰 제목 | `--font-display` (새로 추가) | 랜딩 h1/h2, 인증·법률 h1/h2, 메인 월 제목, 시트 제목에만 씁니다 |
| 본문 | `--font` (기존) | 사용자가 고른 글꼴을 그대로 씁니다 |
| 숫자·금액 | `--font-num: var(--font)` + `font-variant-numeric: tabular-nums` | 세리프를 쓰지 않습니다 |

- 사용자가 system이 아닌 글꼴을 고르면 `--font-display: var(--font)`로 둡니다. 제목에도 사용자 선택이 적용됩니다.
- `--font-display` 기본값은 결정 2를 따릅니다.
  - 자체 호스팅 한글 세리프로 정하면: 제목에만, `font-display: swap`, 같은 출처, 굵기 1~2개만 씁니다.
  - 용량 예산: 랜딩 첫 화면 500KB, 메인 화면 300KB 이하. 넘으면 서브셋을 만들거나 시스템 글꼴로 되돌립니다.
- 입력창 글자는 16px 이상으로 둡니다(iOS Safari 확대 방지).

### 2-2. 글자 크기 토큰 (px, 모바일 → 1024 이상)
| 토큰 | 크기/줄높이 | 굵기 | 쓰는 곳 |
|---|---|---|---|
| `--fs-display-xl` | clamp 38/1.18 → 64/1.08 | 700, 자간 -0.02em | 랜딩 h1 |
| `--fs-display-l` | 28/1.25 → 40/1.15 | 600~700 | 랜딩 섹션 h2 |
| `--fs-headline` | 26/1.3 → 32/1.25 | 700 | 인증·법률 h1 |
| `--fs-title-l` | 20/1.3 | 700 | 월 제목, 시트 제목 |
| `--fs-title` | 17/1.4 | 600 | 카드 제목, 선택한 날짜 |
| `--fs-body-l` | 16/1.75 → 17/1.75 | 기본 | 랜딩·법률 본문 |
| `--fs-body` | 15/1.6 | 기본 | 앱 본문 |
| `--fs-label` | 14/1.45 | 600 | 버튼, 탭 |
| `--fs-caption` | 12/1.5 | 500 | 보조 설명 |
| `--fs-micro` | 10~11/1.1 | 600 | 달력 칸 금액, 배지 |

- 줄높이: `--lh-display` 1.12, `--lh-heading` 1.3, `--lh-body` 1.6, `--lh-prose` 1.75
- 굵기
  - `--fw-regular: var(--font-weight-base)` — '얇은' 글꼴이 300을 쓰므로 고정값을 쓰지 않습니다.
  - `--fw-medium` 500, `--fw-semibold` 600, `--fw-bold` 700. 800은 쓰지 않습니다.
- 금액: 입력 28/700, 대시보드 20/600, 내역 행 15/700
- 눈썹글(섹션 번호 "01 달력"): 12px, 600, 자간 0.08em, 보조 글자색

### 2-3. 여백·모서리·선·그림자
- **여백**
  - `--space-1`~: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96
  - `--gutter`: 20px(768 미만) / 32px(768~1023) / 48px(1024 이상, 랜딩·법률만)
  - `--measure: 34em`
- **메인 화면의 세로 여백은 늘리지 않습니다.** 달력 아래 선택한 날의 목록이 화면에 보여야 합니다(README 6장의 과거 문제).
- **모서리**
  - `--radius-xs` 4(배지), `-sm` 8(입력·작은 버튼·달력 날짜), `-md` 12(카드·알림·큰 버튼), `-lg` 16(시트·모달·오른쪽 패널), `-xl` 24(랜딩 그림 틀), `-pill` 999px
  - 지금 쓰는 9, 10, 14, 18, 20, 22, 24는 가까운 토큰으로 맞춥니다.
- **선**
  - `--hairline: 1px solid var(--divider)`
  - `--border-strong: color-mix(in srgb, var(--text) 50%, transparent)` — 입력 테두리용, 3:1 이상
- **파생 색**: `--accent-soft`(accent 12%), `--bg-sunken`(surface 45% + bg)
- **그림자**
  - 카드에는 그림자를 쓰지 않고 가는 선만 씁니다.
  - `--shadow-1: 0 1px 2px rgba(31,27,22,.08)`
  - `--shadow-2: 0 6px 20px rgba(31,27,22,.12)` (FAB, 토스트)
  - `--shadow-3: 0 20px 48px rgba(31,27,22,.20)` (시트, 모달)
  - 다크 계열은 검정 기준 .3/.4/.5로 덮어씁니다. 기존 `--shadow`는 이름을 유지합니다.

### 2-4. 기본 테마(System 밝음, Light) 색
| 토큰 | 지금 | 새 값 | 대비(크림 / `#ebe3d4`) |
|---|---|---|---|
| `--bg` | `#f7f2e6` | 유지 | — |
| `--surface` | System `#ebe3d4`, Light `#ffffff` | 유지 | — |
| `--text` | `#000000` | `#1f1b16` | 15.3 / 13.4 |
| `--text-secondary` | `rgba(60,60,67,.6)` | `#655c51` | 5.9 / 5.1 |
| `--faded` | `rgba(60,60,67,.3)` | `rgba(31,27,22,.32)` | — |
| `--divider` | `rgba(60,60,67,.13)` | `rgba(31,27,22,.14)` | — |
| `--track` | `rgba(60,60,67,.11)` | `rgba(31,27,22,.10)` | — |
| `--accent` | `#007aff` | **결정 1** (권장 `#1f4e8c`) | 7.4 / 6.5, 흰 글자 8.3 |
| `--accent-2` | `rgba(0,122,255,.7)` | accent 70% | — |
| `--danger` | `#ff3b30` | `#b42318` | 5.9 / 5.2 |
| `--emerald` | `#10b981` | `#0a6e4d` | 5.6 / 4.9 |
| `--sunday` | `#e64d4d` | `#b83232` | 5.3 / 4.7 |
| `--saturday` | `#4d80e6` | `#2f62c4` | 5.1 / 4.5 |
| `--backdrop` | `rgba(0,0,0,.35)` | `rgba(31,27,22,.4)` | — |

- 대비 수치는 손으로 계산한 근삿값입니다. T0-b에서 스크립트로 다시 계산합니다.
- 수입·지출·고정 색은 런타임 방식과 원래 값을 그대로 둡니다. 글자용 파생 토큰만 `:root`에 더합니다.
  - `--income-ink: color-mix(in srgb, var(--income) 66%, var(--text))`
  - `--expense-ink: color-mix(in srgb, var(--expense) 66%, var(--text))`
  - `--fixed-ink: color-mix(in srgb, var(--fixed) 50%, var(--text))`
  - 금액·배지 같은 글자에는 `-ink`를, 세그먼트·저장 버튼 같은 채움에는 원래 변수를 씁니다.

### 2-5. 다른 테마
- 크기·여백·모서리 토큰은 모든 테마에 공통입니다. 새 색 토큰은 `color-mix`로 파생합니다.
- **Dark, System 다크, Pink, BlackPink의 색 값은 바꾸지 않습니다.**
  - `:root`에만 있던 값(`--danger`, `--emerald`, `--sunday`, `--saturday`, `--shadow`, `--on-accent`, Pink `--backdrop`)은 각 테마 블록에 옛 값을 명시해 고정합니다.
  - 그래서 T0-b 뒤 이 네 모습의 스크린샷은 개편 전과 픽셀 단위로 같아야 합니다.
- 결정 1이 그린이면 Dark와 System 다크의 accent도 그린 계열로 맞춥니다.
- `src/screens/settings/SettingsGeneralPages.tsx`의 `THEME_PREVIEW`에 accent 값이 들어 있으니 System·Light 값을 같이 바꿉니다.

### 2-6. 컴포넌트 모양
- **카드**: 채움 유지, 모서리 12, 가는 선, 그림자 없음
- **시트·모달**: 모서리 16, 위쪽 가는 선, `--shadow-3`, 제목은 display 20px
- **메인 상단**: 월 제목 display 20~22px. 원형 버튼은 가는 선이나 아이콘만
- **대시보드**: 위아래 가는 선. 라벨 12px, 금액 20/600, 예산 막대 4px
- **달력**
  - 오늘: 1px 본문색 테두리
  - 선택한 날: 본문색 채움 + 배경색 글자(요일 색보다 우선)
  - 칸 금액: `-ink` 색
- **칩·그룹 탭**: 알약 모양 + 가는 선. 선택 색 채움은 지금처럼 인라인
- **입력**: `--border-strong`, 모서리 8, 포커스 시 accent
- **버튼**: 주 버튼은 accent 채움 + `--on-accent`, 높이 48, 모서리 12. 보조 버튼은 가는 선
- **토스트**: 본문색 배경 + 배경색 글자, 모서리 12
- **법률 페이지**: 섹션 카드 대신 가는 선. h1 display 32, h2 display 20, 본문 16/1.75, 폭 680. **DOM은 그대로 두고 CSS만** 바꿉니다
- **인증 화면**(나이 확인·정지·가계부 연결): 왼쪽 정렬 한 열(최대 440), 위에 작은 로고와 이름, h1 display 26

## 3. 랜딩 페이지

### 3-1. 구성

**로그인 블록**
- `LoginScreen.tsx`의 상태·로직을 그대로 `LoginPanel`로 옮깁니다.
- `LoginScreen`은 이름을 유지해 `App.tsx`를 고치지 않습니다. `LandingPage` 안에 `LoginPanel`을 **한 번만** 넣습니다.
- 그대로 둘 것(문구·순서·role·disabled 조건 모두): 삭제 안내(`role="status"`), 나이 질문, Google/Apple 버튼, 약관 문장, 서버 미설정 안내(`role="note"` + "데모로 둘러보기").

**섹션 순서**
1. 머리띠: 로고와 "MoneyCheck" / "도움말"(`/support`)과 "시작하기"(`#start`)
2. 히어로: 눈썹글, h1, 리드
3. 로그인 블록 `<section id="start">`: h2 "시작하기" + 기존 블록 전부
4. 혼자 쓸 때 / 가족과 쓸 때 두 칸
5. 기능 01~04: 번호 + h2 + 문단 + 그림
6. 그 밖에(정의 목록)
7. 개인정보
8. 맺음 CTA(`#start`) + 바닥글(이용약관, 개인정보처리방침, 도움말)

**배치**
- **모바일(390)**: 한 열이고 히어로 바로 아래에 로그인 블록이 옵니다. 390×844에서 스크롤 없이 나이 질문과 Google 버튼까지 보여야 합니다. 히어로는 머리띠를 포함해 약 280px 이내로 잡습니다.
- **태블릿(768~1023)**: 한 열, 로그인 카드 최대 480
- **데스크톱(1024 이상)**
  - 최대 폭 1200, 12칸, 왼쪽 정렬
  - 왼쪽 7칸에 히어로와 기능 섹션
  - 오른쪽 4칸에 로그인 카드를 `position: sticky`(top 32)로 고정
- **홈 화면 앱(`display-mode: standalone`)**: 기능 섹션을 숨기고 히어로·로그인·바닥글만 보입니다.
- **제목**: h1은 히어로 문구 하나입니다. 지금의 h1 "MoneyCheck"는 머리띠의 브랜드 표기로 옮깁니다.

### 3-2. 그림
- 데모 데이터로 찍은 실제 앱 화면을 정적 스크린샷으로 씁니다.
  - 새 스크립트 `scripts/shots-landing.mjs`가 `?demo=1`에서 찍어 `src/assets/landing/`에 저장합니다.
- 그림 처리
  - 폰 목업 대신 가는 선 틀과 캡션을 씁니다(예: "그림 1 — 달력과 선택한 날의 내역 (데모 데이터)").
  - `width`/`height`를 명시하고, 첫 화면 밖 그림은 `loading="lazy"`, alt는 필수입니다.
  - 5장 합계가 600KB를 넘으면 WebP로 바꿉니다.
- 장면 5개: 달력 메인, 영수증 인식 결과(없으면 가져오기 화면), 계정 및 가족 공유, 그룹 탭 + 예산 막대, 데스크톱 전체
- 그림은 밝은 테마로만 만들고, 앱 화면 개편이 끝난 뒤(3단계) 다시 찍습니다.

### 3-3. 문구 초안 (결정 3에서 확정)
- **눈썹글**: 가계부 · 웹과 아이폰
- **h1**
  - A "한 달의 돈을, 달력 한 장으로." (권장)
  - B "달력에 적는 우리 집 가계부"
  - C "쓴 날에 적고, 한 달로 읽는 가계부."
- **리드**: "수입과 지출을 달력에 적어 두면 한 달이 한눈에 보여요. 혼자 써도 좋고, 가족과 같은 가계부를 함께 써도 좋아요. 아이폰 앱과도 자동으로 맞춰져요."
- **로그인 블록 머리**: "시작하기" / "로그인하기 전에 나이를 먼저 확인해요."
- **혼자 쓸 때**: "영수증 사진으로 빠르게 적고, 달력으로 이번 달 흐름을 봐요. 예산 막대로 남은 돈을 확인해요."
- **가족과 쓸 때**: "초대 코드로 같은 가계부를 쓰고, 그룹으로 지출을 나눠 봐요. 누가 적어도 모두의 화면에 반영돼요."
- **01 달력 — 쓴 날에 적고, 한 달로 읽어요**
  - 본문: "날짜 칸마다 그날의 수입과 지출 합계가 보여요. 날짜를 누르면 그날 내역이 펼쳐지고, 달력을 좌우로 밀면 달이 바뀌어요."
  - 항목: 월급날 기준 또는 달력 한 달 기준 예산 기간 / 계산기 자판 / 반복 내역
- **02 영수증 — 영수증은 사진으로 올려요**
  - 본문: "영수증이나 카드 내역 캡처를 올리면 AI가 내역을 골라 입력 후보로 보여 줘요. 맞는지 확인하고 고친 뒤 저장하면 돼요. 한 번에 5장까지 올릴 수 있어요."
  - 주석: "AI 인식은 처음 쓸 때 동의를 받아요. 동의한 경우에만 사진을 Anthropic(미국)의 AI로 보내고, MoneyCheck 서버에는 사진을 저장하지 않아요. 동의하지 않으면 기기 안에서만 읽어요. 인식 결과는 틀릴 수 있고, 하루·한 달 사용량에 한도가 있어요(도움말)."
- **03 가족 — 가족과 같은 가계부를 함께 써요**
  - 본문: "초대 코드를 보내면 가족이 같은 가계부에 들어와요. 누가 적든 모두의 화면에 반영되고, 아이폰 앱에서 적은 내역도 같은 가계부로 맞춰져요."
  - 항목: 초대 코드 8자리·7일 유효 / 만 14세 미만 자녀는 보호자 동의를 거쳐 참여
- **04 그룹·예산 — 그룹으로 나눠 보고, 예산을 확인해요**
  - 본문: "카드·현금·용돈처럼 분류를 만들고 그룹으로 묶으면, 탭 하나로 그 그룹의 달력과 합계만 볼 수 있어요. 그룹마다 월 예산을 정하면 쓴 비율과 남은 금액이 막대로 보여요."
- **그 밖에**: 그래프(주간·월간·연간 카테고리 비율) / 검색(메모·기간·금액·카테고리·분류) / 백업과 복원(아이폰 앱과 같은 형식) / 테마 5종·글꼴 5종 / 홈 화면에 추가 / 넓은 화면에서는 달력 옆에 목록과 그래프
- **개인정보 — 기록은 조심해서 다뤄요**
  - 광고·분석용 추적 도구 없음
  - 같은 가계부 구성원만 열람
  - AI 학습에 쓰지 않음
  - 설정에서 언제든 계정 삭제
  - 링크 3개(개인정보처리방침, 이용약관, 도움말)
- **바닥글**: "MoneyCheck — 달력으로 보는 우리 집 가계부"
- 숫자(5장, 8자리, 7일)는 `landingContent.test.ts`로 코드 상수와 묶습니다. AI 한도 숫자는 랜딩에 쓰지 않고 도움말로 연결합니다.

## 4. 구현 단계

### 공통 규칙 (모든 구현 지시에 붙입니다)

**작업 범위**
- 작업 폴더는 `web/`입니다. 지정된 소유 파일만 고칩니다. 다른 파일을 고쳐야 하면 고치지 말고 보고합니다.
- 디자인만 바꿉니다. 아래는 바꾸지 않습니다.
  - 상태·핸들러·데이터 흐름·라우트
  - 문구의 뜻
  - `role`, `aria-*`, `id`, `title`, label
  - 포커스 순서와 키보드 동작
  - `data-*` 속성: `data-layout`, `data-kind`, `data-weekday`, `data-selected`, `data-today`, `data-outside`, `data-over`, `data-custom`, `data-side`, `data-placement`, `data-launch`

**수정 금지**
- `src/domain/**`, `src/data/**`, `api/**`, `src/legal/*.ts` 본문
- `index.html`, `public/splash/**`, `public/manifest.webmanifest`, `src/screens/Splash.module.css`
- 저장소 루트의 `supabase/`, `MoneyCheck/`, `README.md`, `docs/`
- 모든 테마의 `--bg`, `transactionTypeColor`와 `useThemeEffect.ts`의 런타임 색

**스타일 규칙**
- 기존 CSS 변수 이름은 지우거나 바꾸지 않습니다.
- 새 색은 토큰으로만 씁니다. 사용자가 고른 그룹·분류·카테고리 인라인 색은 그대로 둡니다.
- 외부 네트워크 요청을 만들지 않습니다. 승인된 글꼴 패키지 외에 새 의존성을 넣지 않습니다.
- 입력 글자 16px 이상, 터치 영역 44px 이상을 지키고, `prefers-reduced-motion` 처리를 유지합니다.

**문자열 테스트가 보는 것**
- 법률 페이지: `<h1 class`, `<td data-label="…">`(속성 추가 금지), `<th scope="col">`, `<li>…</li>`, `<h2` 개수, 도움말의 `/privacy`·`/terms` 링크 각 2개
- 보호자 확인 페이지: 마크업에 "disabled" 문자열이 없어야 합니다(클래스 이름 포함). 버튼 글자 바로 뒤에 `</button>`이 옵니다.
- 설정 허브: 결제가 꺼져 있으면 "요금제" 문자열이 없어야 합니다.

**완료 확인**
- `npx vitest run`(642개 이상, 줄어들면 안 됨), `npm run lint`, `npx tsc -b`, `npm run build`
- 지정된 스크린샷을 `SHOTS_DIR`(저장소 밖)에 찍고 직접 열어 글자 잘림·겹침·대비·줄바꿈을 확인합니다.
- 커밋·푸시·배포는 하지 않습니다.
- 스크린샷 조건
  - 크기: 모바일 390×844(@2x), 데스크톱 1440×900
  - 6모습 = System 밝음, System 다크, Light, Dark, Pink, BlackPink
  - 3모습 = System 밝음, Dark, Pink

### 0단계 (차례대로)

**T0-a. 스크린샷 도구와 개편 전 기록** (결정과 무관)
- 새로 만들 파일: `scripts/shots-redesign.mjs`, `style-preview.html`, `src/dev/StylePreview.tsx`
- 스크립트
  - `SHOTS_DIR` 필수. `SHOTS_SET`으로 묶음을 고릅니다: `landing`, `auth`, `main`, `overlays`, `form`, `browse`, `ocr`, `settings`, `legal`
  - `landing`은 설정됨(기본·성인 선택·미성년 선택)과 미설정(`envDir` 빈 폴더)을 전체 페이지와 첫 화면으로 각각 찍습니다.
  - `main`은 360×640도 찍습니다.
  - `legal`은 `/privacy`, `/terms`, `/support`, `/guardian-confirm`(토큰 없음, `?token=x`)을 찍습니다.
- 미리보기 페이지
  - `?screen=`으로 AgeGateScreen, AgeSuspendedScreen, Onboarding(일반·자녀), Splash 오류, ConfirmDialog, AiConsentDialog, 토스트, 삭제 안내가 있는 로그인 블록을 실제 컴포넌트로 렌더합니다.
  - 개발 전용이고 빌드 결과물에 들어가지 않아야 합니다.
- 완료 기준
  - 개편 전 상태를 전 묶음 × 6모습 × 2뷰포트로 `before/`에 저장합니다.
  - 렌더되지 않는 화면은 목록으로 보고합니다.

**T0-b. 토큰과 기본 팔레트**
- 소유 파일: `styles/themes.css`, `styles/tokens.css`(새로 만들고 `index.css`에서 import), `index.css`, `SettingsGeneralPages.tsx`(`THEME_PREVIEW` accent만)
- 완료 기준
  - Dark, System 다크, Pink, BlackPink의 `main`·`settings` 스크린샷이 개편 전과 픽셀 단위로 같습니다.
  - System 밝음·Light는 색만 바뀌고 배치는 같습니다.
  - 대비표를 스크립트로 계산해 보고합니다. 본문 글자는 4.5 이상이어야 합니다.

**T0-c. 제목 글꼴** (결정 2가 세리프일 때만, 1단계와 병행 가능)
- 소유 파일: `styles/fonts.css`, `package.json`, `package-lock.json`, `tokens.css`의 `--font-display` 한 줄
- 완료 기준
  - 모든 요청이 같은 출처이고 `swap`을 씁니다.
  - 대체 글꼴 크기를 보정해 제목 줄 수가 바뀌지 않습니다.
  - 용량(랜딩 500KB, 메인 300KB 이하)과 라이선스를 확인해 보고합니다.

### 1단계 (동시에 3명)
- **T1-A 랜딩·인증**
  - 소유 파일: `LoginScreen.tsx`, `screens/landing/*`, `AuthScreens.module.css`, AgeQuestion·AgeGateScreen·AgeSuspendedScreen·Onboarding·Splash의 TSX(클래스와 감싸는 요소만), `scripts/shots-landing.mjs`, `src/assets/landing/*`
  - 완료 기준
    - 390×844에서 스크롤 없이 나이 질문 두 선택지와 Google 버튼이 보입니다.
    - 1440×900에서 로그인 카드가 오른쪽에 고정됩니다.
    - Tab 순서가 머리띠 → 로그인 → 나머지입니다.
    - `id="age-question"`이 하나뿐이고, 모든 동작이 전과 같습니다.
    - 촬영: `landing` 6모습 × 2뷰포트, `auth` 3모습 × 2뷰포트, 글꼴 설정 serif·light·monospace
  - 금지: `App.tsx`, `signIn` 흐름, `Splash.module.css`
- **T1-B 메인**
  - 소유 파일: 묶음 B의 CSS 13개와 `TransactionRow.tsx`
  - 완료 기준
    - 390×844와 360×640에서 "선택한 날짜" 제목이 전보다 24px 넘게 내려가지 않고, 내역 첫 줄이 보입니다.
    - 달력 6주가 잘리지 않습니다.
    - 좌우 밀기, ←/→/T 키, 칩, 그룹 탭이 그대로 동작합니다.
    - 촬영: `main` 6모습 × 2 + 360×640, 데스크톱 오른쪽 패널 탭 3개
- **T1-C 공통 틀·컨트롤·법률**
  - 소유 파일: 묶음 C의 CSS 10개와 `ChildIntroNotice.tsx`
  - 완료 기준
    - 시트 끌어내리기, 닫기, 포커스가 그대로입니다.
    - 법률 표의 좁은 화면 카드형 전환이 유지됩니다.
    - 법률·보호자 확인 테스트가 통과합니다.
    - 촬영: `legal` 6모습 × 2, `overlays` 3모습 × 2
  - 금지: `LegalPage.tsx`·`GuardianConfirmPage.tsx`의 DOM, `Sheet.tsx` 로직

### 2단계 (동시에 3명, 1단계 뒤)
- **T2-D 입력**
  - 소유 파일: 묶음 D
  - 할 일: 카드 그림자를 없애고 가는 선, 금액 28/700, 계산기에 박힌 `#ff3b30`·`#ff9500`을 토큰으로, `OcrImport.logic.ts`의 색 함수를 글자용과 채움용으로 나눔
  - 촬영: `form`·`ocr` 3모습 × 2
- **T2-E 조회**
  - 소유 파일: 묶음 E
  - 완료 기준: 도넛 가운데 숫자가 잘리지 않습니다.
  - 촬영: `browse` 3모습 × 2
- **T2-F 설정**
  - 소유 파일: 묶음 F
  - 완료 기준: 허브와 11개 페이지를 모두 확인하고, `SettingsPlanPage.test.tsx`가 통과하며, 테마·글꼴 변경이 바로 반영됩니다.
  - 촬영: `settings` 3모습 × 2

### 3단계 (한 명)
- **T3 정리**
  - 할 일
    - 랜딩 그림을 새 화면으로 다시 찍습니다.
    - 남은 박힌 색·모서리·그림자를 목록으로 보고합니다. Google/Apple 버튼 색, 스위치 손잡이 흰색은 의도대로 남깁니다.
  - 촬영: 전 묶음 × 6모습 × 2를 `after/`에 저장, 글꼴 5종도 점검
  - 완료 기준: 빌드 용량을 전과 비교하고, 콘솔 오류 0, 외부 요청 0(기기 안 인식 데이터 제외)

## 5. 위험
1. **메인 화면 세로 공간**: 여백과 글자를 키우면 달력 아래 목록이 밀려납니다. T1-B에서 위치 비교와 360×640 확인으로 막습니다.
2. **테마 회귀**: 다른 테마는 옛 값을 고정하고 픽셀 동일로 확인합니다. 매 작업마다 3~6모습을 찍습니다.
3. **이번에 고치지 않는 대비 문제**: Pink accent·수입색, 다크의 파랑 글자(약 3.7:1), 저장 버튼의 흰 글자 + 주황(약 2.2:1). 별도 항목으로 남깁니다.
4. **글꼴**: 용량, CLS, 제3자 CDN 금지(개인정보처리방침 문제)
5. **문자열 테스트**: 공통 규칙에 적은 네 가지
6. **스크린샷 선택자**: 기존 스크립트가 `section[aria-label="달력"]`, `[title^="Supabase 없이"]`, `p[role="note"]`, 버튼 이름에 의존합니다. role·label·title을 유지합니다.
7. **영수증 그림**: 데모는 기기 안 인식이라 처음에 jsDelivr에서 인식 데이터를 받습니다. 실패하면 가져오기 화면으로 대체하고, 캡션에 "AI 결과"라고 쓰지 않습니다.
8. **iOS와 달라지는 점**: 색·모서리·제목 글꼴이 달라집니다. README의 "아이폰 앱도 같은 구성"과 `docs/screenshots/*`도 실제와 달라집니다.
9. **검색 노출**: 클라이언트 렌더라 랜딩 본문이 검색 엔진에 잘 보이지 않습니다(범위 밖).
