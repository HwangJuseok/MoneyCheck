<div align="center">

# 💰 MoneyCheck

### 달력으로 보는 우리 집 가계부 — iOS 앱 + 웹, 가족 공유 동기화, Claude AI 영수증 인식

**"사진 한 장이면 끝" — 영수증·카드 내역 캡처를 올리면 AI가 내역을 골라 기록합니다.**

🌐 **웹 바로가기: [mnck.vercel.app](https://mnck.vercel.app)** (계정 없이 둘러보기: [mnck.vercel.app/?demo=1](https://mnck.vercel.app/?demo=1))

[![Platform](https://img.shields.io/badge/Platform-iOS%2026.2%2B-000000?style=for-the-badge&logo=apple&logoColor=white)](#-5-getting-started-설치-및-실행-가이드)
[![Swift](https://img.shields.io/badge/Swift-5.0-F05138?style=for-the-badge&logo=swift&logoColor=white)](#-2-사용-기술-및-라이브러리-tech-stack--dependencies)
[![SwiftUI](https://img.shields.io/badge/SwiftUI-Declarative%20UI-blue?style=for-the-badge&logo=swift&logoColor=white)](#-2-사용-기술-및-라이브러리-tech-stack--dependencies)
[![SwiftData](https://img.shields.io/badge/SwiftData-Persistence-orange?style=for-the-badge)](#-2-사용-기술-및-라이브러리-tech-stack--dependencies)
[![Xcode](https://img.shields.io/badge/Xcode-26-1575F9?style=for-the-badge&logo=xcode&logoColor=white)](#-5-getting-started-설치-및-실행-가이드)
[![React](https://img.shields.io/badge/Web-React_19_%2B_Vite-61DAFB?style=for-the-badge&logo=react&logoColor=black)](#2-4--웹--서버-web--backend)
[![Supabase](https://img.shields.io/badge/Sync-Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](#2-4--웹--서버-web--backend)
[![Claude](https://img.shields.io/badge/AI_OCR-Claude_Opus_5.5-D97757?style=for-the-badge)](#3-1--영수증카드-내역-ai-인식-ocr-import)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://mnck.vercel.app)

</div>

---

## 📸 실행 화면 (Screenshots)

> 배포된 웹([mnck.vercel.app](https://mnck.vercel.app))의 데모 모드 화면입니다. 아이폰 앱도 같은 구성입니다.

| 메인 (전체) | 그룹 탭 (주석) | 다크 테마 |
|:---:|:---:|:---:|
| <img src="docs/screenshots/01-main-all.png" width="240" alt="메인 화면 전체 탭"> | <img src="docs/screenshots/02-main-group.png" width="240" alt="그룹 탭을 고른 메인 화면"> | <img src="docs/screenshots/03-main-dark.png" width="240" alt="다크 테마 메인 화면"> |
| 수입·지출·예산 막대, 그룹 탭, 분류 칩, 달력 | 그룹을 고르면 달력·합계·그룹 예산이 그 그룹 기준 | 테마 5종(시스템·라이트·다크·핑크·블랙핑크) |

| 내역 입력 | 그래프 | 그룹 관리 |
|:---:|:---:|:---:|
| <img src="docs/screenshots/04-form.png" width="240" alt="내역 입력 화면"> | <img src="docs/screenshots/05-graph.png" width="240" alt="카테고리 도넛 그래프"> | <img src="docs/screenshots/06b-group-edit.png" width="240" alt="그룹 수정 화면"> |
| 계산기·카테고리 63종 아이콘·분류·여러 날짜·반복 | 주간·월간·연간 카테고리 비율 도넛 | 그룹 이름·색·소속 분류 |

| 그룹 목록 | 설정 · 재정 목표 | 홈 화면 앱 시작 화면 |
|:---:|:---:|:---:|
| <img src="docs/screenshots/06-groups.png" width="240" alt="그룹 목록"> | <img src="docs/screenshots/07-budget.png" width="240" alt="설정과 예산 기간 기준"> | <img src="docs/screenshots/09-splash.png" width="240" alt="홈 화면 앱 시작 화면"> |
| 그룹별 분류 수·이번 달 예산 | 예산 기간 기준(월급날 / 달력 한 달) | 아이폰 홈 화면에 추가하면 앱처럼 시작 |

**데스크탑** — 왼쪽 달력, 오른쪽 패널(선택한 날 / 월 목록 / 그래프)

<img src="docs/screenshots/08-desktop.png" width="820" alt="데스크탑 화면">

---

## 📖 목차

- [실행 화면 (Screenshots)](#-실행-화면-screenshots)
- [1. 프로젝트 심층 소개 (Overview)](#-1-프로젝트-심층-소개-overview)
- [2. 사용 기술 및 라이브러리 (Tech Stack & Dependencies)](#-2-사용-기술-및-라이브러리-tech-stack--dependencies)
- [3. 핵심 기능 및 상세 로직 (Key Features & Logic)](#️-3-핵심-기능-및-상세-로직-key-features--logic)
- [4. 프로젝트 구조 및 파일 설명 (Directory Structure)](#-4-프로젝트-구조-및-파일-설명-directory-structure)
- [5. Getting Started (설치 및 실행 가이드)](#-5-getting-started-설치-및-실행-가이드)
- [6. Troubleshooting & Dev Log (트러블슈팅 및 개발 일지)](#️-6-troubleshooting--dev-log-트러블슈팅-및-개발-일지)
- [7. 업데이트 기록 (Changelog)](#-7-업데이트-기록-changelog)

---

## 🔍 1. 프로젝트 심층 소개 (Overview)

### 1-1. 어떤 문제를 해결하고 싶었나?

가계부 앱의 가장 큰 진입 장벽은 **"입력의 번거로움"** 입니다. 카드를 긁을 때마다, 혹은 현금 영수증을 받을 때마다 앱을 열어 날짜·금액·카테고리를 일일이 타이핑해야 한다면 3일을 못 넘기고 기록을 포기하게 됩니다.

**MoneyCheck**는 이 문제를 두 가지 축으로 해결합니다.

- **입력 마찰 최소화**: 영수증·카드 앱·다른 가계부 앱 캡처를 올리면 **Claude(Haiku 5.5)**가 개별 내역만 골라 금액·날짜·가맹점명·수입/지출·카테고리·분류까지 채워 후보 목록으로 제시합니다(월 합계·달력 칸 숫자 같은 요약은 제외). 사용자는 체크박스로 확인만 하면 됩니다. 서버를 쓸 수 없을 때는 기기 안 인식(아이폰 `Vision`, 웹 tesseract.js)으로 자동 대체됩니다.
- **가족이 함께, 사람·용도별로**: Google 로그인과 초대 코드로 가족이 같은 가계부를 쓰고, **그룹(예: 주석 / 예주) → 분류(예: 예주 데이트, 예주 아빠카드)** 로 나눠 달력과 예산을 따로 봅니다.
- **월급 기준 예산 관리**: 대한민국 직장인의 현실적인 소비 패턴(매월 1일이 아니라 "월급날"을 기준으로 한 달 예산을 관리)을 반영해, `salaryDay`(월급날)를 기준으로 한 **정산 주기(Budget Period)** 를 계산하고 그 기간 동안의 예산 소진율을 추적합니다.

### 1-2. 전체 작동 흐름 (Architecture Flow) — 시나리오로 보기

**시나리오: 사용자가 카페에서 결제 후 영수증 사진으로 지출을 기록하는 과정**

```
[1] 앱 실행
     └─ MoneyCheckApp.init()
         ├─ SwiftData ModelContainer 생성 (Transaction, MonthlyConfig, UserSettings, CategoryDefinition, SavingsAccount)
         ├─ BudgetViewModel(modelContext:) 초기화
         │    ├─ fetchData() → 저장된 트랜잭션/설정/월간 설정 불러오기
         │    └─ processRecurringTransactions() → 반복 지출 자동 복제 체크
         └─ ThemeManager 초기화 (테마 상태를 앱 전역에 주입)

[2] MainView 진입
     └─ DashboardView (이번 달 수입/지출/월간·연간 합계)
     └─ CustomCalendarView (달력에 일별 수입/지출 요약 뱃지 표시)
     └─ 하단 플로팅 버튼: [🧾 영수증 OCR] [✏️ 수동 입력]

[3] 사용자가 "영수증" 버튼 탭 → OCRImportView present
     └─ PhotosPicker로 영수증·카드 내역 캡처 최대 5장 선택
          └─ (로그인 상태) CloudOCRService → POST https://mnck.vercel.app/api/ocr
               ├─ 사진을 긴 변 1600px JPEG로 줄여 전송 + Supabase 로그인 토큰
               ├─ 서버 함수(Vercel)가 로그인 확인 후 Claude API 호출
               │    → 개별 거래만 추출(합계·잔액·달력 칸 숫자 제외), 구조화 JSON 응답
               └─ 날짜·금액·가맹점·카테고리 키·결제 표시(체크카드 등)를 분류에 자동 연결
          └─ (실패·비로그인) 기기 안 인식으로 자동 대체
               ├─ OCRService: VNRecognizeTextRequest (Vision, ko-KR/en-US)
               └─ OCRParserService: 좌표 행 묶기 + 정규식 후보 + 가중치 점수로 금액 선택
     └─ 결과가 OCRItem 리스트로 화면에 표시 → 사용자가 체크/수정
     └─ "N개 내역 선택하여 추가하기" 탭
          └─ BudgetViewModel.addTransactions() (한 번에 저장 → 반복 처리 → 동기화 예약)

[4] MainView 로 복귀
     └─ 캘린더의 해당 날짜 셀에 지출 합계가 즉시 반영 (SwiftData 관찰 기반 자동 갱신)
     └─ DashboardView 의 이번 달 지출 총액 갱신
     └─ 설정 "예산 관리"의 이번 달 예산 대비 소진율 계산에도 반영
          (Date.budgetPeriod(for:salaryDayNumber:) 로 월급날 기준 정산 구간을 계산)
```

이 흐름에서 알 수 있듯, MoneyCheck는 **"사진 → Claude 인식(실패 시 기기 안 OCR) → SwiftData 저장 → Supabase 동기화 → 반응형 UI 갱신"** 이라는 하나의 파이프라인으로 연결되어 있으며, `@Observable` 매크로 기반의 `BudgetViewModel` 이 SwiftUI 뷰 트리 전체에 단일 진실 공급원(Single Source of Truth) 역할을 합니다.

---

## 🧰 2. 사용 기술 및 라이브러리 (Tech Stack & Dependencies)

**iOS 앱은 서드파티 패키지가 하나도 없는(Zero 3rd-party dependency)** 순정 Apple 프레임워크 앱입니다. 서버 통신(Supabase, AI 인식)도 SDK 없이 `URLSession`으로 직접 구현했습니다. 웹과 서버 쪽 기술은 아래 [웹 & 서버](#2-4--웹--서버-web--backend) 표에 있습니다.

### 2-1. 언어 & 아키텍처

| 뱃지 | 용도 |
|---|---|
| ![Swift](https://img.shields.io/badge/Swift-5.0-F05138?style=flat-square&logo=swift&logoColor=white) | 전체 앱 로직 구현 언어 |
| ![SwiftUI](https://img.shields.io/badge/SwiftUI-Declarative_UI-blue?style=flat-square&logo=swift&logoColor=white) | 선언형 UI 프레임워크, 모든 View 계층 구현 |
| ![Observation](https://img.shields.io/badge/Observation-%40Observable_Macro-8A2BE2?style=flat-square) | `BudgetViewModel`의 반응형 상태 관리 (`@Observable`, `@Bindable`) |
| ![MVVM](https://img.shields.io/badge/Architecture-MVVM-4B8BBE?style=flat-square) | Model – ViewModel – View 계층 분리 |

### 2-2. 프레임워크 & 시스템 API

| 뱃지 | 사용처 |
|---|---|
| ![SwiftData](https://img.shields.io/badge/SwiftData-Local_Persistence-FF7F0E?style=flat-square&logo=apple&logoColor=white) | `Transaction`, `MonthlyConfig`, `UserSettings`, `CategoryDefinition`, `SavingsAccount` 모델의 로컬 DB 영속화 (`@Model`, `ModelContainer`, `FetchDescriptor`) |
| ![Vision](https://img.shields.io/badge/Vision-OCR_Engine-2E8B57?style=flat-square&logo=apple&logoColor=white) | `OCRService`의 `VNRecognizeTextRequest` — 영수증 텍스트 인식 (한국어/영어) |
| ![PhotosUI](https://img.shields.io/badge/PhotosUI-PhotosPicker-purple?style=flat-square&logo=apple&logoColor=white) | 영수증 이미지 및 카테고리 아이콘용 사진 선택 (`PhotosPicker`, `PhotosPickerItem`) |
| ![UserNotifications](https://img.shields.io/badge/UserNotifications-Local_Push-red?style=flat-square&logo=apple&logoColor=white) | 매일 지정 시각에 "오늘의 지출을 기록해보세요" 로컬 알림 예약 (`UNUserNotificationCenter`, `UNCalendarNotificationTrigger`) |
| ![ImageIO](https://img.shields.io/badge/ImageIO%20%2F%20CoreGraphics-Image_Decoding-lightgrey?style=flat-square&logo=apple&logoColor=white) | `CGImageSourceCreateWithData` 를 이용한 원본 사진 → `CGImage` 디코딩 |
| ![UniformTypeIdentifiers](https://img.shields.io/badge/UniformTypeIdentifiers-File_I%2FO-lightgrey?style=flat-square&logo=apple&logoColor=white) | JSON 백업 파일 Export/Import 시 `.json` 타입 지정 (`fileExporter`, `fileImporter`) |
| ![Combine](https://img.shields.io/badge/Combine-ObservableObject-9B59B6?style=flat-square&logo=apple&logoColor=white) | `ThemeManager`의 전역 테마/폰트 상태 브로드캐스트 (`ObservableObject`, `@Published`) |
| ![Foundation](https://img.shields.io/badge/Foundation-Core_Utilities-999999?style=flat-square&logo=apple&logoColor=white) | `DateComponents`, `Calendar`, `NumberFormatter`, `NSRegularExpression`, `JSONEncoder/Decoder` 등 |

### 2-3. 개발 환경

| 뱃지 | 값 |
|---|---|
| ![Xcode](https://img.shields.io/badge/Xcode-26-1575F9?style=flat-square&logo=xcode&logoColor=white) | 프로젝트 포맷 `objectVersion 77`, GitHub Actions에서 Xcode 26.6으로 빌드 확인 |
| ![iOS](https://img.shields.io/badge/iOS_Deployment_Target-26.2-000000?style=flat-square&logo=apple&logoColor=white) | `IPHONEOS_DEPLOYMENT_TARGET = 26.2` |
| ![Device](https://img.shields.io/badge/Target_Device-iPhone_%7C_iPad-lightgrey?style=flat-square&logo=apple&logoColor=white) | `TARGETED_DEVICE_FAMILY = "1,2"` (Universal) |
| ![Bundle](https://img.shields.io/badge/Bundle_ID-com.juseok.Money--Check-informational?style=flat-square) | `PRODUCT_BUNDLE_IDENTIFIER` |

### 2-4. 🌐 웹 & 서버 (Web & Backend)

| 구분 | 기술 | 사용처 |
|---|---|---|
| 웹 앱 | React 19 · Vite · TypeScript(strict) · CSS Modules · zustand · lucide-react | `web/` — 아이폰과 같은 화면, 모바일·데스크탑 반응형, PWA(홈 화면 추가·시작 화면) |
| 동기화 서버 | Supabase (Postgres · RLS · Realtime · Google 로그인) | 가족 공유 가계부, 초대 코드, `pull_changes` RPC, 최근 수정 우선·삭제 유지 트리거 |
| 배포 | Vercel | 웹 호스팅 + 서버 함수 `web/api/ocr.ts` |
| AI 인식 | Claude API (`claude-haiku-5-5`, `@anthropic-ai/sdk`, 구조화 출력) | 영수증·카드 내역 캡처 → 개별 거래 JSON |
| 대체 인식 | tesseract.js (웹) / Apple Vision (iOS) | AI를 못 쓸 때 기기 안에서 인식 |
| 테스트·검증 | Vitest(웹 642개) · PGlite(서버 SQL 119개) · Playwright(화면 캡처) · GitHub Actions(iOS 빌드) | |

> ℹ️ 서버를 설정하기 전에는 아이폰 앱이 예전처럼 기기 안(SwiftData)에서만 동작합니다. 서버·로그인·AI 키 설정은 [SETUP.md](SETUP.md)를 보세요.

---

## ⚙️ 3. 핵심 기능 및 상세 로직 (Key Features & Logic)

### 3-1. 📸 영수증/카드 내역 AI 인식 (OCR Import)

- **Claude 이미지 인식**: 사진을 Vercel 서버 함수(`web/api/ocr.ts`)로 보내면 Claude Haiku 5.5가 사진 종류(영수증·카드 앱·가계부 앱)를 판단하고 **개별 거래만** 구조화 JSON으로 돌려줍니다. 월 합계, 달력 칸의 하루 합계, 잔액, 부가세 줄 같은 요약 숫자는 빼도록 지시합니다.
- **실측**: 다른 가계부 앱 캡처 1장에서 기존 방식은 합계를 내역으로 잡고 가게 이름을 틀렸지만, Claude는 3건(컴활비용 21,640 / 감동란 2,700 / 포카리 2,600)과 날짜·체크카드 표시까지 정확히 읽었습니다(약 4.5초).
- **안전장치**: API 키는 서버 환경 변수에만 있고, 로그인한 사용자만 호출할 수 있습니다. 사진은 인식에만 쓰고 저장하지 않습니다. 서버 오류·비로그인·데모에서는 **기기 안 인식**(아이폰 Vision + 좌표 기반 휴리스틱 파서, 웹 tesseract.js)으로 자동 대체됩니다.
- **비용(실측)**: Opus 5.5·Sonnet 5.5·Haiku 5.5를 같은 사진 11장으로 비교한 결과, 영수증·카드 앱 캡처는 세 모델 모두 정확했고 Haiku 5.5가 **장당 약 0.5원**(Opus 약 17.5원)으로 가장 저렴해 기본 모델로 정했습니다. 가격표처럼 영수증이 아닌 사진은 Haiku가 읽지 않습니다. 결과는 [docs/model-benchmark.md](docs/model-benchmark.md), 다시 재려면 `node web/scripts/model-benchmark.mjs --dry-run`으로 예상 비용을 본 뒤 `--yes`로 실행합니다.
- **사용 한도**: 호출마다 사용자·가계부·모델·토큰·비용을 `ai_usage` 표에 기록하고(`web/api/_lib/usageStore.ts`, `supabase/migrations/0003_ai_usage.sql`), 이 기록으로 한 사람 하루 20장·한 달 150장, 가족 하루 40장·한 달 300장, 서비스 전체 하루 5,000원까지 허용합니다. 한도와 모델은 `web/api/_lib/aiConfig.ts` 한 곳에서 정하고, 단가는 `web/api/_lib/pricing.ts`에 있습니다. 한도를 넘으면 "오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. … 기기 안에서 인식했어요."처럼 안내하고 기기 안 인식으로 넘어갑니다.

### 3-2. 🔁 월급날 기준 예산 정산 주기 계산 (`Date.budgetPeriod`)

한국형 가계부의 핵심 로직으로, 달력상의 1일이 아니라 **월급날(`salaryDay`)을 기준으로 한 달을 재정의**합니다.

```swift
// 예: 월급날이 25일이고 대상일이 9/16 → 기간은 8/25 ~ 9/24
// 예: 월급날이 25일이고 대상일이 9/28 → 기간은 9/25 ~ 10/24
static func budgetPeriod(for targetDate: Date, salaryDayNumber: Int) -> (start: Date, end: Date)
```

`targetDate`가 월급날 이전/이후인지에 따라 시작·종료일을 다르게 계산하며, 월말 보정(예: 31일이 없는 2월)도 처리합니다. `BudgetViewModel.budgetProgress(for:)`가 이 기간에 발생한 지출 합계를 `MonthlyConfig.budget`과 나누어 **예산 소진율(%)**을 산출합니다.

### 3-3. 🔂 반복 지출 자동 생성 엔진 (`processRecurringTransactions`)

- 반복 시리즈의 "현재 템플릿"(`isRecurring && !isAppliedRecurring`)에서 출발해 **오늘 기준 다음 달 말일까지만** 매달 같은 일자의 내역을 만듭니다. 빠진 달은 한 번에 채우고, 그 이후 회차는 나중에 만듭니다.
- 회차 id는 `UUID v5("yyyy-MM", 시리즈 id)`로 **결정적으로** 계산합니다. 아이폰과 웹이 동시에 만들어도 같은 id라 서버에서 하나로 합쳐집니다.
- 시리즈의 첫 내역 일자를 기준일로 삼아 **31일 → 2월 28일 → 3월 31일**처럼 말일 보정 후에도 원래 일자로 돌아옵니다.
- 삭제한 회차는 다시 만들지 않습니다(아이폰 묘비 기록 + 서버의 "삭제 유지" 규칙).

### 3-4. 🗓️ 커스텀 42칸 캘린더 (`generateCalendarDates`)

- 매월 항상 6주(42일) 그리드를 생성해 캘린더 UI 높이가 달마다 흔들리지 않도록 고정합니다.
- 사용자 설정(`calendarStartWeekday`: 일요일/월요일 시작)에 따라 그리드 시작 오프셋을 동적으로 계산합니다.
- 각 날짜 셀에는 해당일의 수입/지출 합계가 `+1.2K`, `-500K`처럼 **K/M 단위로 축약 표기**되어 렌더링됩니다(`formatCompact`).
- 달력을 좌/우로 밀면(`DragGesture`) 월이 바뀝니다. 세로 드래그는 화면 스크롤에 쓰입니다.

### 3-5. 🧮 인앱 계산기 키패드 (`CalculatorPad`)

금액 입력 시 표준 키보드 대신 **사칙연산이 가능한 커스텀 계산기 시트**(`presentationDetents([.fraction(0.55)])`)를 제공합니다. 연산자 입력 시 `addOperator()`가 즉시 이전 계산을 `calculate()`로 반영한 뒤 새 수식을 시작하는 **연쇄 계산(chained calculation)** 방식으로 동작합니다.

### 3-6. 🎨 5종 테마 & 5종 폰트 시스템

- `Theme` enum(`system`/`light`/`dark`/`pink`/`blackPink`)이 배경색·카드색·강조색을 전역 정적 프로퍼티로 제공하며, `CategoryType.color` / `TransactionType.color`가 활성 테마(`Theme.activeTheme`)에 따라 분기 렌더링됩니다.
- `AppFontStyle`은 `UIFont.familyNames.contains(family)`로 폰트 설치 여부를 런타임 체크한 뒤, 없으면 SwiftUI 시스템 디자인(`serif`/`rounded`/`monospaced`)으로 안전하게 폴백합니다.
- `ThemeManager`(`ObservableObject`)가 `.environmentObject()`로 앱 전역에 주입되고, `MainView`는 `.id(themeManager.theme)`로 테마 변경 시 **뷰 트리를 강제 재생성**하여 즉시 반영합니다.

### 3-7. 💾 JSON 백업/복원 (`makeBackupData` / `restoreBackup`)

- SwiftData 모델을 `Codable` DTO(`Backup*`)로 매핑해 `JSONEncoder(.iso8601)`로 저장합니다. 예산 설정·그룹·분류·반복 시리즈 정보도 함께 저장하며, 새 필드는 모두 옵셔널이라 **예전 백업 파일도 그대로 읽힙니다**.
- 로그인하지 않은 상태에서는 전체 교체, **로그인 상태에서는 병합**(id 기준, 삭제 없음)으로 복원해 가족이 함께 쓰는 데이터를 실수로 지우지 않습니다.
- 웹 버전도 같은 형식을 읽고 써서 아이폰 ↔ 웹 간에 백업 파일을 주고받을 수 있습니다.

### 3-8. 🔍 다중 조건 검색/필터링 (`SearchView`)

메모 텍스트 검색 + 커스텀 기간(시작일~종료일) + 금액 범위(최소~최대) + 카테고리 다중 선택 + 분류 다중 선택을 **AND 조건**으로 조합해 `viewModel.transactions` 배열을 순수 클라이언트 사이드 필터링(`filter`)으로 처리합니다.

### 3-9. 🗂️ 그룹 → 분류로 나눠 보기 (예: 주석 / 예주)

- **분류**(예전 이름: 결제수단): 내역마다 "예주 데이트", "예주 아빠카드", "신용카드"처럼 분류를 고릅니다. 빠른 추가로 신용카드·체크카드·현금을 넣을 수 있습니다.
- **그룹**: 분류를 묶는 상위 단위입니다(예: 주석, 예주). 메인 화면의 **[전체][주석][예주] 탭**을 고르면 그 그룹의 분류 칩만 나오고, 달력 금액·수입/지출·예산 막대·선택한 날 목록이 모두 그 그룹 기준으로 바뀝니다. 그룹을 만들지 않으면 예전 화면과 같습니다.
- **칩 켜고 끄기**: 분류 칩을 끄면 그 분류가 화면에서 빠지고, **"전체" 칩**으로 모두 끄기·모두 켜기를 오갈 수 있습니다. 칩 상태와 선택한 탭은 기기마다 저장됩니다.
- **예산 관리**: 설정의 "예산 관리" 한 곳에서 **예산 기간 기준**(월급날 기준 / 달력 1일~말일, 가족 모두에게 적용)과 예산을 정합니다. 그룹이 있으면 그룹마다 기본 월 예산을 두고 특정 달만 따로 정할 수 있으며("생활비 예산 39% 사용 · 남은 금액 368,700원"), **전체 예산은 그룹별 예산과 "그룹 없는 지출" 예산을 더한 값**이라 그룹 예산과 전체 예산이 어긋나지 않습니다. 그룹이 없으면 전체 월 예산 하나를 정합니다.

### 3-10. 👨‍👩‍👧 가족 공유 동기화 (Supabase)

- 설정 → **계정 및 가족 공유**에서 Google로 로그인하고, 가계부를 만들거나 **초대 코드(8자리, 7일 유효)**로 가족의 가계부에 참여합니다.
- 아이폰은 기기 안의 데이터를 그대로 쓰면서(오프라인 동작), 앱을 켤 때·20초마다·수정 후 1.5초 뒤에 서버와 맞춥니다. 웹은 실시간으로 반영됩니다.
- 충돌은 "가장 최근에 고친 것 우선", 삭제는 되돌아오지 않게 처리합니다. 서버 보안 규칙(RLS)으로 내 가계부 데이터만 읽고 쓸 수 있습니다.
- 서버 설정 전에는 앱이 예전처럼 기기 안에서만 동작합니다. 설정 방법은 [SETUP.md](SETUP.md)를 보세요.

### 3-11. 🌐 웹 버전 (모바일 웹 + 데스크탑) — [mnck.vercel.app](https://mnck.vercel.app)

- [`web/`](web/) 폴더의 React 앱이 아이폰과 같은 화면(달력, 그룹 탭, 분류 칩, 계산기 입력, 목록, 그래프, 검색, 설정)을 제공합니다.
- 휴대폰에서는 1열(아래로 스크롤하면 선택한 날 목록), 데스크탑에서는 왼쪽 달력 + 오른쪽 패널(선택한 날 / 월 목록 / 그래프). 달력을 **좌우로 밀면** 달이 바뀝니다.
- **홈 화면 앱(PWA)**: Safari "홈 화면에 추가" → 앱 아이콘(동전 + 체크 로고)과 **시작 화면**(기종 13개 크기 × 라이트/다크)이 나옵니다.
- 카카오톡·문자로 링크를 보내면 로고 이미지가 있는 **미리보기**가 붙습니다.
- 계정 없이 둘러보려면 [`?demo=1`](https://mnck.vercel.app/?demo=1). 실행·배포 방법은 [web/README.md](web/README.md).

### 3-12. ✏️ 편하게 고치기

- 내역을 누르면 편집 화면 **맨 위에 [삭제] [저장]** 버튼이 있습니다.
- 카테고리 추가 시 **아이콘 63종·색상 24색**에서 고릅니다(음식·교통·공과금·건강·여가·가족/반려동물·금융 등).
- 그룹 수정 화면에서 그룹 이름·색·소속 분류를 한 번에 정하고, 새 분류도 바로 만들 수 있습니다. 그룹 예산은 예산 관리에서 정합니다.

### 3-13. 🔐 개인정보 보호와 계정 관리 (약관 · AI 동의 · 계정 삭제)

- **약관 페이지**: 개인정보처리방침([/privacy](https://mnck.vercel.app/privacy))과 이용약관([/terms](https://mnck.vercel.app/terms))은 앱을 띄우지 않고 바로 열리는 공개 페이지입니다(`web/src/legal/`). 본문은 실제 코드가 수집·전송하는 데이터를 근거로 썼고, 로그인 화면·설정·아이폰 앱에서 연결됩니다. 자주 묻는 질문과 문의처는 도움말 페이지([/support](https://mnck.vercel.app/support), `web/src/legal/support.ts`)에 있고, 설정의 '도움말 및 문의'에서 열립니다.
- **AI 전송 동의**: 영수증 사진을 Anthropic으로 처음 보내기 전에 무엇이 어디로 가는지 보여 주고 동의를 받습니다. 동의 여부와 시각은 서버(`user_consents`, `set_ai_consent`)에 저장해 웹·아이폰이 함께 쓰고, 설정에서 끌 수 있습니다. 동의가 없으면 서버도 AI 인식을 거절(403)하고 기기 안 인식만 씁니다.
- **계정 삭제**: 설정 → 계정 및 가족 공유 → 계정 삭제에서 '계정 삭제'를 입력하면 서버 함수(`web/api/account-delete.ts`)가 권한을 확인한 뒤 `mc_delete_account_data`로 데이터를 정리하고 로그인 계정을 지웁니다. 가족이 남아 있으면 가계부는 남고 가장 먼저 들어온 가족이 소유자가 되며, 마지막 1명이면 가계부와 모든 내역이 삭제됩니다. AI 사용 기록은 누구의 것인지 알 수 없게 바꿔 비용 통계로만 남깁니다.
- **Apple 로그인(준비만)**: 아이폰은 Apple 기본 로그인 + Supabase ID 토큰, 웹은 Supabase OAuth로 동작하도록 코드를 넣었고, 탈퇴할 때 Apple 연결 해지(`web/api/_lib/appleAuth.ts`)까지 처리합니다. 유료 Apple Developer 가입 전이라 버튼은 숨겨 두었습니다(웹 `VITE_APPLE_SIGN_IN`, 아이폰 `AppConfig.appleSignInEnabled`). 켜는 방법은 [SETUP.md](SETUP.md) 13장에 있습니다.

### 3-14. 🧒 만 14세 미만 가입과 법정대리인 동의

만 14세 미만은 법정대리인(보호자)의 동의가 있어야 가입할 수 있어서, **동의를 먼저 받고 가입은 나중에** 하도록 만들었습니다. 동의가 끝나기 전에는 초대 코드가 없으니 자녀 계정 자체가 생기지 않습니다.

```text
[로그인 화면] "만 14세 이상인가요?"  (AgeQuestion.tsx, ageGate.ts)
   ├─ 네      → 로그인 → confirm_age_14_plus (연령 기록)
   └─ 아니요  → 자녀 초대 코드 10자리 → /api/child-invite-check → 로그인 → /api/child-claim

[보호자] 설정 → 계정 및 가족 공유 → 자녀 계정 (SettingsChildrenPage.tsx)
   자녀 추가(SettingsChildConsentForm.tsx) → POST /api/child-consent {action:'request'}
   → 보호자 계정 이메일로 확인 링크 (Resend, web/api/_lib/notifier.ts)
   → /guardian-confirm (GuardianConfirmPage.tsx) "동의 확인" → POST /api/child-consent-confirm
   → 초대 코드 발급(7일, 1회용) → 자녀에게 알려 줌
```

- **DB(`supabase/migrations/0005_child_consent.sql`)**: 연령 기록 `user_age_checks`, 동의 진행 상태 `child_links`(`email_pending` → `confirmed` → `active` → `ended`), 가린 주소만 남기는 발송 기록 `notification_log`. 앱이 부르는 함수는 `my_age_status`, `confirm_age_14_plus`, `my_children`, `set_child_ai_consent`, `reissue_child_invite`이고, 동의 요청·확정·가입·철회(`mc_child_consent_request`, `mc_child_consent_confirm`, `mc_child_claim`, `mc_child_end`)는 서버 비밀 키로만 실행됩니다.
- **확인 링크**: 서버가 32바이트 토큰을 만들어 메일에 넣고 DB에는 sha256 해시만 저장합니다. 같은 링크를 다시 눌러도 `already: true`로 안전하게 끝납니다. 메일 발송 설정 전에는 "확인 메일 발송 대기"로 남고 자녀는 가입할 수 없습니다.
- **기존 사용자**: 새 버전을 처음 열면 한 번 나이를 묻습니다(웹 `AgeGateScreen.tsx`, 아이폰 `SyncService`의 연령 확인 시트). "만 14세 미만"인데 코드가 없을 때, 방금 만든 새 계정은 바로 지우지만 **이미 쓰던 계정(가계부 구성원이거나 기록이 있음)은 7일 동안 이용을 멈춥니다**(동기화·AI 인식 중지, 데이터는 보관). 정지 화면에서 "잘못 눌렀어요, 만 14세 이상이에요"로 정정하거나 보호자 초대 코드를 넣으면 복구되고, 7일 안에 아무것도 없으면 삭제됩니다. 판정과 정지는 서버(`/api/child-claim` → `mc_age_suspend`)가 하고, 기한이 지난 계정은 매일 KST 03시 Vercel Cron(`/api/cron/purge-suspended`, `CRON_SECRET` 필요)과 앱을 열 때 지웁니다. 정지 중인 사용자는 `is_household_member`에서 빠져 가계부를 읽고 쓸 수 없고, 직접 API를 불러도 가계부 정보·나가기·초대 코드·AI 동의가 `age_suspended`로 거절됩니다(`0008_suspension_guards.sql`)(`supabase/migrations/0007_age_suspension.sql`, 설계 [docs/AGE_SUSPENSION_PLAN.md](docs/AGE_SUSPENSION_PLAN.md)). 만 14세 이상으로 확인된 계정은 이 과정에서 서버가 절대 지우지 않습니다.
- **자녀 계정**: 보호자의 가계부 구성원이 되고 처음 한 번 쉬운 말 안내(`ChildIntroNotice.tsx`)가 뜹니다. 초대 코드 만들기·다른 가계부 참여·나가기는 막히고, AI 영수증 인식은 보호자가 켜야 씁니다(서버 `ai_usage_reserve`가 `guardian_ai_consent_required`로 거절). 만 14세가 된 달의 다음 달 1일부터는 본인이 확인해 일반 계정으로 바뀝니다.
- **철회와 탈퇴**: 보호자가 "동의 철회 및 자녀 계정 삭제"를 하면 자녀 계정이 바로 지워지고 자녀가 적은 내역은 가계부에 남습니다. 동의 중인 자녀가 있는 보호자는 나가기·계정 삭제가 막힙니다(409 `guardian_has_children`). 아이폰의 보호자 메뉴는 웹의 자녀 계정 화면으로 연결합니다.
- 이메일 확인 링크 방식이 법이 정한 확인 방법에 해당하는지는 공개 전 전문가 검토가 필요합니다([docs/legal-notes.md](docs/legal-notes.md) 5장). 설정 순서는 [SETUP.md](SETUP.md) 13-7, 서버 계약은 [docs/SYNC_CONTRACT.md](docs/SYNC_CONTRACT.md) 9장에 있습니다.


### 3-15. 💳 구독 요금제 구조 (결제 연결 전, 기능 꺼짐)

- **요금제**: 가족(가계부) 단위 '플러스' 월 4,900원 / 연 49,000원, 무료는 AI 영수증 인식 월 30장(가족 합산), 플러스는 월 200장. 금액과 장수는 아직 확정 전입니다([docs/monetization-review.md](docs/monetization-review.md)).
- **기능 플래그**: 서버 `PAYMENTS_ENABLED`, 웹 `VITE_PAYMENTS_ENABLED`, 아이폰 `AppConfig.paymentsEnabled`가 모두 꺼져 있으면 지금과 완전히 같게 동작합니다(요금제 화면·결제 버튼 없음, 한도는 기존 `AI_LIMITS`).
- **DB(`supabase/migrations/0006_subscriptions.sql`)**: 가계부별 구독 `household_subscriptions`(구성원은 읽기만), 결제 이벤트 기록 `payment_events`, 결제사 참조 `subscription_provider_refs`(서버만). 앱은 `my_subscription`만 부르고, 반영은 서버 비밀 키로만 합니다.
- **서버**: `web/api/_lib/billingConfig.ts`가 요금제별 한도를 기존 한도와 합치고, `/api/billing`·`/api/billing-webhook`은 꺼져 있으면 404입니다. 결제사 연동은 공통 인터페이스(`web/api/_lib/payments/types.ts`)와 토스페이먼츠·StoreKit 2 자리(`toss.ts`, `appstore.ts`, 지금은 '준비 중' 응답)만 있고, 실제 키와 상품 ID는 없습니다.
- **유료화 절차**: 사업자등록 → 토스 가맹 → 통신판매업 신고 → Apple 유료 앱 계약 순서와 켜는 방법은 [docs/payments-setup.md](docs/payments-setup.md)에 있습니다.

---

## 📁 4. 프로젝트 구조 및 파일 설명 (Directory Structure)

```text
MoneyCheck/
├── MoneyCheck.xcodeproj/            # Xcode 프로젝트 설정 파일 (빌드 타겟, 서명, 배포 설정)
│
└── MoneyCheck/                      # 앱 소스 루트
    │
    ├── MoneyCheckApp.swift          # @main 진입점. SwiftData ModelContainer 생성,
    │                                 #   BudgetViewModel·ThemeManager 초기화, 최상위 WindowGroup 구성
    │
    ├── Models/                      # SwiftData @Model 엔티티 및 도메인 Enum 정의
    │   ├── Transaction.swift        #   지출/수입 1건을 나타내는 핵심 모델 (날짜, 금액, 카테고리,
    │   │                             #     메모, 사진, 반복 여부). enum은 rawValue 문자열로 저장 후
    │   │                             #     연산 프로퍼티로 안전하게 래핑(SwiftData 호환성 확보)
    │   ├── TransactionType.swift    #   거래 유형 Enum: 수입 / 지출 / 고정 지출 (+ 테마별 색상)
    │   ├── CategoryType.swift       #   10종 기본 카테고리 Enum (식비, 교통, 의료, 문화, 마트,
    │   │                             #     교육, 구독, 월급, 보너스, 기타) + 아이콘/색상 매핑
    │   ├── MonthlyConfig.swift      #   "yyyy-MM" 키 기준 월별 예산·월급날 설정 모델
    │   └── UserSettings.swift       #   앱 전역 설정(테마, 폰트, 알림, 캘린더 시작요일, 보안 등),
    │                                 #     사용자 정의 카테고리(CategoryDefinition), 저축 계좌(SavingsAccount)
    │
    ├── ViewModels/
    │   └── BudgetViewModel.swift    #   @Observable 기반 단일 진실 공급원(SSOT).
    │                                 #     CRUD, 반복 거래 엔진, 예산 계산, 백업/복원, OCR 저장 로직 총괄
    │
    ├── Services/                    # 순수 비즈니스 로직 (UI 의존성 없음)
    │   ├── OCRService.swift         #   Vision 프레임워크 래퍼. 이미지 Data → [OCRLine] 비동기 변환
    │   └── OCRParserService.swift   #   OCRLine 배열 → 거래 후보(ParsedOCRResult) 추출 휴리스틱 파서
    │                                 #     (좌표 클러스터링, 정규식 매칭, 스코어링 알고리즘의 핵심)
    │
    ├── Views/
    │   ├── Main/                    # 앱의 메인 홈 화면을 구성하는 뷰
    │   │   ├── MainView.swift       #   최상위 NavigationStack. 상단 앱바, 대시보드, 캘린더,
    │   │   │                         #     선택일 거래 목록, 플로팅 액션 버튼 및 모든 sheet 라우팅
    │   │   ├── DashboardView.swift  #   이번 달 수입/지출/월간·연간 합계 4분할 요약 카드
    │   │   └── CustomCalendarView.swift  # 42칸 고정 그리드 캘린더. 일별 수입/지출 축약 표시,
    │   │                             #     스와이프 제스처 기반 월 전환
    │   │
    │   └── Detail/                  # 세부 기능별 하위 화면 (Sheet로 present)
    │       ├── TransactionFormView.swift    # 거래 추가/수정 폼. 타입 선택, 카테고리 그리드,
    │       │                                 #   계산기 연동, 다중 날짜 선택, 반복/사진 첨부 옵션
    │       ├── OCRImportView.swift          # 사진 선택 → OCR 실행 → 인식 결과 체크리스트 → 일괄 저장
    │       ├── ListView.swift               # 월별 전체 거래 리스트(스와이프 삭제) +
    │       │                                 #   공용 컴포넌트 TransactionListRow 정의
    │       ├── GraphView.swift              # 주간/월간/연간 기간별 카테고리 지출·수입 비율 리포트
    │       ├── SearchView.swift             # 텍스트/기간/금액/카테고리 다중 조건 검색 화면
    │       ├── SettingView.swift            # 설정 화면 진입점 (SettingsHubView 래핑)
    │       └── SettingsManagementViews.swift # 설정 허브 + 하위 화면 총 12종
    │                                          #   (테마/폰트/캘린더 설정, 카테고리·저축·반복 관리,
    │                                          #    화면 잠금, 계정 및 가족 공유, 백업/복원 등)
    │
    ├── Helpers/                     # 재사용 유틸리티 & 공용 UI 컴포넌트
    │   ├── AppAppearance.swift      #   ThemeManager, AppFontStyle, Theme(색상 팔레트),
    │   │                             #     Color 확장(.appBackground 등) 정의
    │   ├── DateExtension.swift      #   Date 확장: 연/월/일 접근자, 한국어 포맷, 캘린더 그리드 생성,
    │   │                             #     월급날 기준 정산 주기 계산(budgetPeriod)
    │   ├── CalculatorPad.swift      #   금액 입력용 사칙연산 커스텀 키패드 바텀시트
    │   ├── CircularBackButton.swift #   원형 뒤로가기 버튼 공용 컴포넌트
    │   └── DetailHeader.swift       #   하위 화면 공통 상단 헤더(뒤로가기 + 타이틀) 컴포넌트
    │
    └── Assets.xcassets/             # 앱 아이콘, 강조색 등 이미지/컬러 에셋 카탈로그
```

이번 확장으로 추가된 부분:

```text
MoneyCheck/MoneyCheck/
├── Models/PaymentSource.swift, PaymentGroup.swift, SyncSupport.swift, ResolvedCategory.swift
│                                     # 분류(결제수단), 그룹·그룹 예산·가계부 설정, 동기화 메타데이터·삭제 기록
├── Helpers/ColorPalette.swift, DeterministicUUID.swift   # 24색 팔레트, 반복 회차용 UUID v5
├── Services/SupabaseConfig.swift     # ← 서버 주소·키를 넣는 곳 (SETUP.md 9번)
│   AuthService.swift, SupabaseREST.swift, SyncDTOs.swift, SyncService.swift, KeychainStore.swift
│   CloudOCRService.swift             # AI 영수증 인식 호출(실패 시 Vision으로 대체)
└── Views/
    ├── Main/PaymentSourceFilterBar.swift, GroupTabBar.swift
    └── Detail/PaymentSourceManagementView.swift, PaymentGroupManagementView.swift, AccountSettingsView.swift

supabase/migrations/0001_init.sql     # 서버 테이블·보안 규칙·초대 코드 함수
supabase/migrations/0002_groups.sql   # 그룹·그룹 예산·가계부 설정 표 (테스트: supabase/tests)
supabase/migrations/0003_ai_usage.sql # AI 사용량 기록 표·한도 확인/기록 함수 (서버 전용)
supabase/migrations/0004_account_consent.sql # AI 동의 표·계정 삭제 함수, 마지막 구성원 나가기 시 가계부 삭제
supabase/migrations/0005_child_consent.sql # 연령 확인·법정대리인 동의·자녀 초대 코드 표와 함수 (0001·0003·0004를 다시 실행하면 이것도 다시)
supabase/migrations/0006_subscriptions.sql # 가계부 구독·결제 이벤트 표 (결제 플래그를 켜기 전에 적용)
supabase/migrations/0007_age_suspension.sql # 기존 계정 '만 14세 미만' 답변 시 7일 사용 정지와 기한 후 정리 함수
supabase/migrations/0008_suspension_guards.sql # 정지 중 직접 호출 막기(가계부 정보·나가기·초대 코드·AI 동의), 0001~0007을 다시 실행하면 마지막에 다시
web/api/_lib/payments/                # 결제사 공통 인터페이스와 토스·App Store 자리(미구현), 테스트용 mock
docs/payments-setup.md                # 유료화 행정 절차와 결제 연동·켜는 순서
web/                                  # 웹 버전 (React + Vite), web/README.md 참고
web/api/ocr.ts                        # Claude AI 영수증 인식 서버 함수 (Vercel)
web/api/_lib/aiConfig.ts              # AI 모델·한도 설정 한곳 (환경 변수로 덮어쓰기)
web/api/_lib/pricing.ts               # 모델별 단가와 비용(원) 계산
web/api/_lib/usageStore.ts            # 사용량 예약·확정 (서버 비밀 키 사용)
web/api/account-delete.ts             # 계정 삭제 서버 함수 (확인 문구 → Apple 해지 → 데이터 정리 → 계정 삭제)
web/api/_lib/appleAuth.ts             # Apple 로그인 연결 해지용 서명·요청
web/api/child-consent.ts              # 보호자 동의 요청·확인 메일 다시 보내기·동의 철회(자녀 계정 삭제)
web/api/child-consent-confirm.ts      # 메일의 확인 링크로 동의 확정 → 자녀 초대 코드 발급 (로그인 없음)
web/api/child-invite-check.ts         # 로그인 전에 자녀 초대 코드 확인 (로그인 없음)
web/api/child-claim.ts                # 자녀 계정을 보호자의 가계부에 가입 (코드가 없으면 새 계정은 삭제, 기존 계정은 7일 정지)
web/api/cron/purge-suspended.ts       # 7일 정지가 끝난 계정을 매일 정리하는 Vercel Cron (로직: _lib/suspendPurge.ts)
web/api/_lib/childConsent.ts          # 위 네 서버 함수의 로직과 오류 코드 (테스트: childConsent.test.ts)
web/api/_lib/notifier.ts              # 보호자 메일 발송(Resend). 키가 없으면 보내지 않고 '발송 대기'
web/src/data/ageGate.ts               # 로그인 뒤 연령 확인 순서와 저장 키(mc.ageGate, 30분)
web/src/data/children.ts              # 자녀 계정 목록·AI 동의·초대 코드·동의 요청 호출
web/src/screens/AgeGateScreen.tsx, AgeQuestion.tsx, ChildIntroNotice.tsx  # 연령 질문, 기존 사용자 연령 확인, 자녀 첫 안내
web/src/screens/settings/SettingsChildrenPage.tsx, SettingsChildConsentForm.tsx  # 보호자의 자녀 계정 화면과 동의 화면
web/src/legal/                        # 개인정보처리방침·이용약관·도움말 본문과 공개 페이지(/privacy, /terms, /support), AI 동의 문구
web/src/legal/GuardianConfirmPage.tsx # 보호자 확인 링크 공개 페이지(/guardian-confirm), 문구는 guardianConsentText.ts
web/scripts/apple-client-secret.mjs   # Supabase Apple 로그인용 6개월 서명 키(JWT) 만들기
web/scripts/model-benchmark.mjs       # 모델별 정확도·비용 실측 도구 (유료 호출, --dry-run 먼저)
web/scripts/shots-store.mjs           # App Store 스크린샷 시안 캡처 (데모 데이터, npm run shots:store)
docs/SYNC_CONTRACT.md                 # 아이폰·웹·서버가 공유하는 동기화 규칙
docs/GROUPS_PLAN.md                   # 그룹 기능 설계서
docs/CHILD_CONSENT_PLAN.md            # 만 14세 미만 법정대리인 동의 설계서
docs/AGE_SUSPENSION_PLAN.md           # 기존 계정 7일 사용 정지 설계서
docs/SUSPENSION_GUARDS_PLAN.md        # 정지 중 API 빈틈 막기(0008) 설계서
docs/launch-checklist.md              # 출시 전 외부 설정 체크리스트 (Google·Resend·Apple·Supabase)
docs/store-screenshots.md             # App Store 스크린샷 화면·문구와 찍는 방법
docs/model-benchmark.md               # AI 모델 실측 결과와 선택 근거
docs/monetization-review.md           # 외부 공개·수익화 점검 보고서
docs/legal-notes.md                   # 약관 작성 근거·출처와 공개 전 확인 목록 (법률 자문 아님)
MoneyCheck.entitlements               # 아이폰 Apple 로그인 권한 (유료 가입 후 연결, SETUP.md 13장)
docs/screenshots/                     # README 화면 캡처
SETUP.md                              # Supabase · Google 로그인 · Vercel · AI 키 설정 안내
.github/workflows/ios-build.yml       # GitHub Actions에서 iOS 컴파일 확인
```

---

## 🚀 5. Getting Started (설치 및 실행 가이드)

> **아이폰 앱만 기기 안에서 쓸 때**는 키 설정 없이 아래 단계만 따라 하면 됩니다. **가족 공유 동기화·Google 로그인·AI 영수증 인식·웹**까지 쓰려면 [SETUP.md](SETUP.md) 순서대로 Supabase(SQL 0001 → 0002 → 0003 → 0004 → 0005 실행), Google 로그인, Vercel(환경 변수 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, 보호자 확인 메일용 `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL`, `APP_BASE_URL`, 선택 `AGE_CHECK_REQUIRED`)을 설정하고, `MoneyCheck/Services/SupabaseConfig.swift`에 주소와 공개 키를 넣으세요. **키를 넣은 파일은 커밋하지 마세요.**

### 5-1. 사전 준비물 (Prerequisites)

| 항목 | 요구 사항 |
|---|---|
| macOS | Sequoia 이상 권장 (Xcode 16 구동 가능한 버전) |
| Xcode | **26 이상** (iOS 26.2 SDK) (SwiftData, `@Observable` 매크로, Swift 5.0 지원 버전) |
| iOS 시뮬레이터 / 실기기 | **iOS 26.2 이상** (`IPHONEOS_DEPLOYMENT_TARGET`) |
| Apple 계정 | 실기기 실행 시 코드 서명을 위한 Apple ID (무료 개발자 계정으로도 가능) |

### 5-2. 저장소 클론

```bash
git clone <이 저장소의 Git URL>
cd MoneyCheck
```

### 5-3. 프로젝트 열기

이 프로젝트는 **SwiftPM/CocoaPods 등 외부 패키지 의존성이 전혀 없으므로**, `pod install` 이나 `xcodebuild -resolvePackageDependencies` 같은 별도의 의존성 설치 과정이 필요 없습니다. Xcode에서 프로젝트 파일을 열기만 하면 됩니다.

```bash
open MoneyCheck.xcodeproj
```

### 5-4. 서명(Signing) 설정 (실기기 실행 시에만 필요)

1. Xcode 좌측 네비게이터에서 **`MoneyCheck` 프로젝트 → `MoneyCheck` 타겟** 선택
2. **Signing & Capabilities** 탭 이동
3. **Team**을 본인의 Apple ID(개인 팀)로 변경
4. 번들 식별자가 중복될 경우 `PRODUCT_BUNDLE_IDENTIFIER`(기본값 `com.juseok.Money-Check`)를 본인만의 고유 식별자로 수정

> 시뮬레이터에서만 실행한다면 이 단계는 건너뛰어도 됩니다.

### 5-5. 실행 (Run)

1. Xcode 상단 스킴 선택기에서 **`MoneyCheck`** 스킴과 원하는 **iOS 26.2+ 시뮬레이터**(또는 연결된 실기기)를 선택합니다.
2. `Cmd + R` 을 누르거나 ▶️ Run 버튼을 클릭합니다.
3. 앱이 최초 실행되면 `MoneyCheckApp.init()`에서 SwiftData `ModelContainer`가 자동으로 생성되고, `UserSettings` 기본값(테마: 시스템, 폰트: 시스템)이 자동 삽입됩니다. 로그인은 선택이며, 설정 → **계정 및 가족 공유**에서 Google로 로그인합니다.
4. ⚠️ 이전 버전에서 업데이트한다면 **앱의 수동 백업을 먼저** 해 두세요(데이터 구조가 바뀌었습니다).

### 5-6. (선택) 실기기에서 OCR 기능 테스트하기

- OCR(영수증 인식) 기능은 **Vision 프레임워크**를 사용하므로 시뮬레이터에서도 동작하지만, 실제 사진 라이브러리에 저장된 영수증 이미지로 테스트하려면 **실기기**에서 확인하는 것을 권장합니다.
- 별도의 카메라 권한 설정(`Info.plist`)이 필요 없는 이유는, 이 프로젝트가 카메라를 직접 호출하지 않고 iOS 표준 `PhotosPicker`(제한적 라이브러리 접근 방식)만 사용하기 때문입니다.

---

## 🛠️ 6. Troubleshooting & Dev Log (트러블슈팅 및 개발 일지)

> 실제 커밋 히스토리와 코드에 남은 흔적을 바탕으로, 개발 과정에서 마주쳤을 법한 기술적 난관과 그 해결 접근을 정리했습니다.

### 6-1. 🧵 Vision의 콜백 기반 API를 `async/await`로 브릿징하기

**문제**: `VNRecognizeTextRequest`는 완료 핸들러(closure) 기반의 구식 API입니다. SwiftUI의 `Task { }` / `async` 문법과 자연스럽게 어우러지려면 콜백을 그대로 노출해서는 안 됩니다.

**해결**: `withCheckedThrowingContinuation`으로 콜백을 감싸고, `VNImageRequestHandler.perform()` 자체는 `DispatchQueue.global(qos: .userInitiated)`에서 실행해 **메인 스레드 블로킹을 방지**했습니다. `@preconcurrency import Vision`을 명시한 것으로 보아, Swift Concurrency 엄격성 검사(Strict Concurrency Checking)에서 Vision의 델리게이트/콜백 타입이 `Sendable`을 완전히 만족하지 못해 경고가 발생했고, 이를 우회하기 위한 결정으로 보입니다.

### 6-2. 🧮 "영수증마다 레이아웃이 다 다르다" — OCR 결과에서 진짜 결제 금액 찾기

**문제**: 단순히 "영수증에서 가장 큰 숫자를 찾는" 방식으로는 실패율이 매우 높습니다. 할인 전 금액, 할부 개월 수, 카드 뒷자리 번호, 매장 전화번호, 시간(`14:30`), 날짜(`2026.09.27`)까지 모두 "숫자"이기 때문입니다.

**해결**: 단일 기준이 아닌 **다요소 가중치 스코어링**(`score(_:)`)을 설계했습니다. Y좌표(하단에 위치할수록 총액일 확률↑), 폰트 크기(강조된 숫자일수록↑), 통화 기호/키워드 동반 여부, 부호(+/-) 유무, 우측 정렬 여부를 종합 점수화하여 가장 유력한 후보 하나를 고르는 방식입니다. 동시에 `isTimeOrDate()` 필터로 `14:30`, `20260927` 같은 **날짜/시간 오탐을 사전에 배제**하는 방어 로직을 별도로 두었습니다. 이 부분은 실제 다양한 영수증 샘플로 반복 튜닝이 필요했을 것으로 추정되는, 이 프로젝트에서 **가장 복잡도가 높은 로직**입니다.

### 6-3. 🔁 "반복 지출"이 무한 증식하지 않도록 막기

**문제**: 예전 방식은 복제본도 다시 반복 대상이 되어, 앱을 켤 때마다 한 달씩 미래 내역이 끝없이 생기고 메모에는 `[반복] [반복] …` 접두사가 계속 붙었습니다.

**해결**: 생성 범위를 "오늘 기준 다음 달 말일"로 제한하고, 회차 id를 시리즈 id와 연월로 결정적으로 계산하도록 바꿨습니다. 같은 회차가 이미 있으면 새로 만들지 않고 이어 가며, 예전 방식으로 만들어진 `[반복] ` 내역도 같은 회차로 인식해 중복을 만들지 않습니다.

### 6-4. 🗃️ SwiftData 모델에 `enum`을 안전하게 저장하기

**문제**: `@Model` 매크로가 붙은 SwiftData 클래스에 Swift `enum` 프로퍼티를 직접 선언하면, 스키마 마이그레이션이나 `Codable` 직렬화 과정에서 예기치 못한 크래시나 데이터 유실이 발생할 수 있는 것으로 알려져 있습니다.

**해결**: `Transaction.type`, `Transaction.category`, `UserSettings.theme`, `CategoryDefinition.kind`, `SavingsAccount.kind` 등 모든 enum 프로퍼티를 **`private var xxxRawValue: String`으로 저장**하고, `public var xxx: EnumType { get { ... ?? 기본값 } set { ... } }` 형태의 **연산 프로퍼티로 감싸는 패턴**을 일관되게 적용했습니다. `rawValue`로 디코딩 실패 시(`?? .expense`, `?? .etc` 등) **항상 안전한 기본값으로 폴백**하도록 하여, 향후 enum case가 추가/변경되어도 기존 저장 데이터가 깨지지 않도록 방어했습니다.

### 6-5. 💾 SwiftData 모델을 JSON으로 백업/복원하기

**문제**: `@Model` 클래스는 기본적으로 `Codable`을 채택하지 않으며, `PersistentModel`을 직접 `JSONEncoder`로 인코딩하려 하면 컴파일 에러 또는 순환 참조 문제가 발생합니다.

**해결**: `BudgetViewModel.swift` 상단에 `BackupTransaction`, `BackupCategory`, `BackupSavingsAccount`, `BackupSettings`를 **순수 `Codable` struct(DTO)로 별도 정의**하고, `makeBackupData()`에서 SwiftData 모델 → DTO로 매핑 후 인코딩하는 **어댑터 패턴**을 적용했습니다. 복원 시(`restoreBackup`)에는 기존 데이터를 전량 삭제 후 재삽입하는 방식을 택해 **부분 병합으로 인한 정합성 문제를 원천 차단**했습니다. 다만 이 방식은 복원 중간에 오류가 나면 데이터가 비어버릴 위험이 있어, 추후 트랜잭션 원자성 보장(예: 임시 컨텍스트에서 검증 후 커밋)이 개선 과제로 남아있습니다.

### 6-6. 🎨 다크모드/핑크 테마 등 5종 테마를 SwiftUI `Color` 시스템과 공존시키기

**문제**: SwiftUI의 `@Environment(\.colorScheme)`만으로는 "핑크 테마"처럼 시스템 다크/라이트 모드와 무관한 **브랜드 커스텀 테마**를 표현하기 어렵습니다.

**해결**: `Theme` enum을 **static 프로퍼티 저장소**로 만들어 `Theme.activeTheme`이라는 전역 상태에 따라 `backgroundColor`, `accentColor` 등이 분기되도록 설계했습니다. 다만 이 방식은 SwiftUI의 선언형 갱신 흐름과 완전히 자동으로 연동되지 않는 한계가 있어, `MainView`에서 `.id(themeManager.theme)`를 통해 **테마 변경 시 뷰 계층을 강제로 재생성**시키는 절충안으로 즉시 반영을 보장했습니다.

### 6-7. 🤖 규칙 기반 OCR의 한계 → Claude 이미지 인식으로 교체

**문제**: 좌표·정규식 휴리스틱 파서는 영수증 한 장에는 그럭저럭 맞지만, 다른 가계부 앱이나 카드 앱 캡처처럼 **합계·달력 칸 숫자·개별 내역이 섞인 화면**에서는 합계를 내역으로 잡고 가게 이름 글자도 자주 틀렸습니다.

**해결**: 사진을 이해하는 모델(Claude Opus 5.5)에게 "개별 거래만, 요약 숫자는 제외"를 지시하고 **구조화 출력(JSON 스키마)**으로 받도록 바꿨습니다. 키는 Vercel 서버 함수에만 두고 로그인 사용자만 호출하게 했으며, 실패하면 기존 기기 안 인식으로 자동 대체해 오프라인에서도 기능이 사라지지 않게 했습니다.

### 6-8. 🔑 "들어갈 때마다 로그인해야 해요"

**문제**: 웹에서 한 번 로그아웃하면, 다른 PC·휴대폰·홈 화면 앱의 로그인이 1시간 안에 모두 풀렸습니다.

**해결**: Supabase `auth.signOut()`의 기본값이 **모든 기기 로그아웃(`scope: 'global'`)**이었기 때문입니다. `scope: 'local'`로 바꿔 그 기기에서만 로그아웃되게 했습니다.

### 6-9. 📱 모바일에서 선택한 날의 내역이 안 보임

**문제**: 주소창 때문에 화면 높이가 짧은 휴대폰에서, 고정 높이(100dvh) 화면 안의 달력이 공간을 다 차지해 목록 높이가 0px로 눌렸습니다.

**해결**: 휴대폰 화면은 페이지 전체가 스크롤되게 바꾸고, 떠 있는 버튼이 마지막 줄을 가리지 않게 아래 여백을 두었습니다. 세로 드래그가 스크롤과 겹치지 않도록 달 넘기기는 좌우 밀기로 바꿨습니다.

### 6-10. 💸 "AI 인식 비용이 한 사람에게 폭주할 수 있었다"

**문제**: 외부 공개를 검토하면서 보니, 한 계정이 AI 인식을 반복 호출하면 하루 수십만 원이 나갈 수 있었습니다.

**원인**: 호출 횟수 제한(10분에 20번)이 Vercel 서버 함수의 **메모리에만** 있어서, 함수가 여러 개 뜨거나 다시 시작되면 초기화됐습니다. 사진 장수가 아니라 요청 수만 셌고, 실제 사용량도 기록하지 않았습니다.

**해결**: 호출 전에 DB(`ai_usage_reserve`)에서 사람·가족·서비스 전체 한도를 한 번에 확인하고 사진 장수만큼 '예약' 행을 남긴 뒤, 호출이 끝나면 실제 토큰·비용으로 확정(`ai_usage_finalize`)합니다. 두 함수는 서버의 비밀 키로만 부를 수 있고, 사용자는 자기 기록만 볼 수 있습니다. 서버 함수가 중간에 멈춰 남은 예약도 한도에 계속 셉니다(비용이 이미 나갔을 수 있으므로). 이어서 모델별 실측으로 기본 모델을 Haiku 5.5로 바꿔 장당 비용을 약 35분의 1로 줄였습니다.

**남은 과제**: 실측 표본이 11장으로 작습니다. 운영 중 `ai_usage` 기록과 사용자 수정 빈도를 보고 모델을 다시 판단해야 합니다.

### 6-11. 🔒 화면 잠금은 왜 아직 "준비 중"인가?

`ScreenLockSettingsView`는 아직 "준비 중"입니다. Face ID/Touch ID(`LocalAuthentication`)는 실기기 테스트가 필요한 영역이라 후속 작업으로 남겼습니다. 기기 간 동기화는 iCloud 대신 **Supabase 기반 가족 공유 동기화**(위 3-10)로 구현했습니다.

---

## 📝 7. 업데이트 기록 (Changelog)

| 날짜 | 내용 |
|---|---|
| 2026-12-07 | 버그 수정(반복 내역 무한 생성·백업 복원·정산 기간 등), 디자인 정리(예산 막대·달력 색·도넛 그래프), 새 로고·앱 아이콘 |
| 2026-12-07 | 결제수단(분류) 필터, Supabase 가족 공유 동기화·Google 로그인·초대 코드, 계정별 데이터 분리 |
| 2026-12-07 | 웹 버전(모바일·데스크탑·PWA) 배포 — [mnck.vercel.app](https://mnck.vercel.app), 카카오톡 링크 미리보기 |
| 2026-12-07 | 카테고리 아이콘 63종·색 24색, 빠른 추가(신용카드/체크카드/현금), 편집 화면 위쪽 저장·삭제, "전체" 칩 모두 끄기 |
| 2026-12-07 | Claude Opus 5.5 AI 영수증 인식(기기 안 인식으로 자동 대체), 로그인 유지 문제 수정, 모바일 목록 표시 수정 |
| 2026-12-07 | 그룹(큰 분류) 기능: 그룹 탭·그룹 예산·예산 기간 기준, 홈 화면 앱 시작 화면 |
| 2026-12-08 | AI 사용량 기록과 DB 기준 한도(사람·가족 하루·한 달 장수, 서비스 전체 하루 비용 상한), 모델 실측 후 영수증 인식을 Claude Haiku 5.5로 변경(장당 약 0.5원) |
| 2026-12-08 | 외부 공개 준비: 개인정보처리방침·이용약관 페이지, 영수증 AI 전송 동의(설정에서 철회), 웹·아이폰 계정 삭제, Apple 로그인 코드 준비(유료 가입 후 켬) |
| 2026-12-08 | 만 14세 미만 가입: 로그인 때 연령 확인, 보호자 동의 + 이메일 확인 링크 → 자녀 초대 코드로 가입, 자녀 AI 인식은 보호자 동의, 동의 철회 시 자녀 계정 삭제(DB 0005, 배포 전) |
| 2026-12-08 | App Store 제출 준비(개인정보 매니페스트·라벨 답안·심사 체크리스트), 구독 요금제 구조와 결제 연동 뼈대(DB 0006, 기능 꺼짐) |
| 2026-12-11 | 공개 데모·입력 안내 예시를 중립 이름으로(생활비·개인·가족), 정지 중 직접 API 호출 막기(DB 0008) |
| 2026-12-09 | 기존 계정이 실수로 '만 14세 미만'을 골라도 바로 지우지 않고 7일 정지 후 정정·보호자 코드로 복구(DB 0007, 매일 정리 크론), 도움말 페이지 [/support](https://mnck.vercel.app/support), 출시 체크리스트·스크린샷 안내 |

진행 기록과 결정 사항은 [PROGRESS.md](PROGRESS.md), [DECISIONS.md](DECISIONS.md)에 있습니다.

---

<div align="center">

Made with SwiftUI · React · Supabase · Claude

<sub>Made by <a href="https://github.com/HwangJuseok">황주석 (HwangJuseok)</a> · <a href="https://github.com/HwangJuseok?tab=repositories">다른 프로젝트 보기</a></sub>

</div>
