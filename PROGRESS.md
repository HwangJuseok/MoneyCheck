# PROGRESS

## 끝난 단계
- 저장소 클론, 전체 코드 검토 (SwiftUI + SwiftData iOS 앱, Swift 파일 24개)
- 사용자 결정 수집 (DECISIONS.md Q1~Q7)
- A. iOS 버그 수정 + 디자인 정리 완료, 검수 완료 (12개 파일, 빌드 검증은 불가)
- 전체 계획(planner) 완료 → docs/SYNC_CONTRACT.md, .gitignore 작성(T0)
- S1·S2 완료: supabase/migrations/0001_init.sql (PGlite 테스트 17/17 통과, 직접 재실행 확인), SETUP.md. 실제 Supabase에서는 미검증
- W1 완료: web/ 기반 + 공통 로직(테스트 70/70, 빌드·린트 통과 직접 확인)
- I1 완료: iOS 모델·뷰모델 확장(결제수단, 사용자 카테고리 키, 동기화 메타데이터, 필터 범위, 반복 결정적 id + 묘비 확인). 컴파일 미검증
- I2 완료: iOS 결제수단 필터 칩, 입력 폼 결제수단·사용자 카테고리, 결제수단 관리, 설정 화면 VM 연동. 설정 스타일 헬퍼 공개 범위 확대. 컴파일 미검증
- W2+W3 완료: 웹 데이터·로그인·온보딩·메인 화면·테마·반응형·데모 모드(테스트 91/91, 빌드·린트 직접 확인, 스크린샷 확인)
- I3 완료: iOS 인증(Google PKCE)·REST·동기화 서비스. 컴파일 미검증
- 서버: 삭제된 행 되살리기 금지 규칙 추가(테스트 18/18)
- I4 완료: 로그인·동기화 앱 연결, 계정 및 가족 공유 화면, 메인 동기화 표시, 로그인 중 백업 병합 복원, OCR 결제수단·카테고리 유지. 컴파일 미검증
- I5 완료: iOS 35개 파일 전체 교차 검토. 확정 컴파일 오류 없음. 로그인 콜백 이중 재개 크래시, 삭제된 모델 쓰기 크래시 방지, 로그인 중 복원은 항상 병합. 남은 불확실 5건(보고서 참고) → GitHub Actions 빌드로 확인 필요
- W5 완료: 웹 설정 전체(테마·글꼴·캘린더·카테고리·결제수단·반복·저축·예산·계정/가족·백업 병합). 테스트 142, 클릭 점검 16/16, 스크린샷 확인
- 계정별 데이터 분리(iOS): 처음 연결 때만 기기 내역 업로드, 로그아웃·나가기·전환 시 기기의 가계부 데이터 삭제(올리지 못한 변경은 먼저 업로드 시도·경고). 컴파일 미검증

- W4 완료: 웹 입력(계산기·여러 날짜)·목록·그래프(도넛)·검색, 데스크탑 오른쪽 패널. 테스트 142, 클릭 점검 29/29, 빌드·린트 직접 확인
- 루트 README 갱신(결제수단 필터, 가족 공유 동기화, 웹 버전, 반복·백업 설명, 새 폴더 구조)

- W6 완료: 웹 PWA(아이콘·매니페스트), 반복 프리셋, 백업 저축 id·삭제 행 미복원, 해요체 통일, 오프라인 배너·스플래시 재시도, 보안 헤더, 로그아웃 시 브라우저 캐시 삭제, web/README. 테스트 통과(직접 확인 164)
- iOS 앱 아이콘 3종(기본/다크/틴트) 추가

- W7 완료: 웹 영수증 인식(tesseract.js best 모델, 미리 받기·캐시, 이미지 보정, iOS 파서 이식+보강). 합성 평가 금액·날짜 16/16, 가맹점 10/16. 메인 번들 증가 +1.9kB(gzip). 테스트 172 통과(직접 확인)

- 최종 검토(planner) 완료: MUST-FIX 1 + SHOULD-FIX 5 반영. 웹 수정 완료(테스트 182, 직접 확인), iOS 수정 완료(컴파일 미검증), SETUP.md 보완, 계약서 §5 갱신

- 웹 반복 생성 낮은 수정 시각 규칙(iOS와 일치) 완료. 최종: 웹 테스트 185, 서버 테스트 18, 빌드·린트 통과(직접 확인)

- 공개·수익화 점검 보고서 완료(2026-12-08): docs/monetization-review.md

## 진행 중
- AI 비용 안전장치 + 모델 실측 (보고서 "다음에 할 작업" 1번·4번, 2026-12-08 시작)
  - [x] P0 계획(planner) — 설계는 DECISIONS.md "AI 비용 안전장치" 참고
  - [x] C1 사용량 기록 테이블·RLS 마이그레이션(0003) 작성(서버 테스트 39 통과) — 실제 DB 적용은 사용자 승인 후
  - [x] C2 서버 한도(DB 기준) + 입력 검증 + 사용량 기록 연동 (웹 테스트 311, 빌드·린트 통과)
  - [x] C3 웹·iOS 한도 메시지 (웹 테스트 273 통과, iOS 컴파일 미검증)
  - [x] B1 모델 실측 완료(66회 호출, 약 562원) → docs/model-benchmark.md
  - [x] B2 기본 모델 Haiku 5.5 단독(사용자 선택) 적용, 테스트 311 통과
  - [x] F1 수치 갱신, SETUP.md 12-1, planner 최종 검토(MUST-FIX 0, SHOULD-FIX 3 반영, 테스트 314) 
  - [x] D0 사용자 작업 완료(2026-12-08): 0003 실행, Vercel SUPABASE_SECRET_KEY 등록, Anthropic 키 교체(로컬 web/.env.local 포함), Console 한도 확인. CLAUDE_OCR_MODEL/EFFORT 없음
  - [x] D1 DB 적용 확인(공개 키로 표·함수 존재, 비로그인 거부 확인)
  - [x] D2 feature 브랜치 푸시(1b130b7) · Vercel Preview 성공(Vercel 인증 보호라 외부 호출 불가) · iOS Actions 48034591073 BUILD SUCCEEDED(기존 deprecated 경고만)
  - [x] D3 원격 main의 README 형식 정리 커밋(ffbbab9) 병합, README에 이번 변경 반영, main 푸시(4fd0f06), Vercel Production 성공, 운영 /api/ocr 응답(401/405)과 새 안내 문구 번들 확인
  - [x] D4 main iOS 빌드(48035143070) 성공. 남은 확인(사용자): 로그인 상태 실제 인식 1건 → ai_usage에 success·claude-haiku-5-5·토큰·비용 기록, RLS 정책 SQL 확인
- 다음 후보(사용자 결정): 약관·처리방침 + AI 전송 동의 → 회원 탈퇴 → Apple 로그인 (docs/monetization-review.md "다음에 할 작업" 2·3·9번)
  - (이전 메모) 배포 대기: 커밋 ee55ee0(브랜치 feature/ai-usage-limits, 푸시 안 함). 사용자가 ① Supabase SQL Editor에서 0003 실행 ② Vercel에 SUPABASE_SECRET_KEY 등록(기존 CLAUDE_OCR_MODEL/EFFORT 있으면 삭제)을 마치면 → main에 병합·푸시(자동 배포) → ai_usage에 success 행 확인

- 외부 공개 준비 (브랜치 feature/launch-readiness, 2026-12-08 시작, 커밋까지만·푸시는 승인 후)
  - [x] L0 계획(planner) + 사용자 결정 Q23~Q29(DECISIONS.md). 구현 T1 SQL·T2 서버·T3 웹·T4 iOS 병렬 진행 중
  - [x] L1 처리방침·약관(/privacy, /terms, 로그인·설정·iOS 링크). 휴대폰에서 표 카드형 표시
  - [x] L2 회원 탈퇴(0004 + /api/account-delete + 웹·iOS). 나가기·옮기기·탈퇴 모두 소유자 승계·빈 가계부 삭제, 탈퇴자 AI 기록 익명화
  - [x] L3 Apple 로그인 코드 준비(웹 VITE_APPLE_SIGN_IN, iOS AppConfig.appleSignInEnabled로 숨김, 권한 파일 미연결). 켜는 절차 SETUP.md 13-5(유료 가입 후)
  - [x] L4 영수증 AI 동의(웹·iOS·서버 확인·DB). 웹 테스트 391, DB 64
  - [x] L5 최종 검토 반영(MUST 2·SHOULD 5). DB 65·웹 395 테스트, 빌드·린트 통과. iOS 컴파일 미검증 → 푸시 후 Actions
  - [ ] L6 사용자 승인 후 푸시 → iOS Actions 확인 → 0004 적용(사용자) → main 병합·배포

- 야간 무인 작업 (2026-12-08 밤 시작, 선택 창 없이 진행, 임시 결정은 DECISIONS.md "[야간 임시 결정 — 아침 확인 필요]")
  - 금지: main 병합·푸시, 운영 DB 적용, 유료 API·결제 키·외부 서비스 설정, 삭제·강제 푸시. 0004는 고치지 않고 0005부터
  - [x] N1 launch-readiness 보완: 6de9f7f 푸시, iOS Actions 48051596194 BUILD SUCCEEDED(기존 deprecated 경고 1종만). DB 86·웹 516
  - [x] N2 feature/app-store-prep: 51684b1 푸시, iOS Actions 48051657378 BUILD SUCCEEDED(Swift 경고 0, PrivacyInfo.xcprivacy 번들 복사 확인)
  - [x] N3 feature/subscription-plans: fe9970b 푸시, iOS Actions 48055075873 BUILD SUCCEEDED(Swift 경고 0). DB 96·웹 587
  - [x] N4 docs/overnight-report.md 작성 + 폰 알림 1회. 아침 할 일은 그 문서 3장

- 야간 작업 마무리 (2026-12-09)
  - [x] M1 빈칸: 시행일 2026-12-09(배포일), 문의 이메일은 미정 → '연락처 준비 중' 표시(외부 홍보 전 필수), Supabase 지역 Tokyo → 처리방침 수정
  - [x] M2 임시 결정 29건 확정(iPad 지원 유지 외 추천안). 브랜치별 반영: launch-readiness d84f044, app-store-prep 문서, subscription-plans 기록
  - [x] M3 사용자가 0004 → 0005 → 0006 적용·확인 쿼리 정상(2026-12-09)
  - [x] M4 main c4c7346 배포: iOS Actions 48197119094 BUILD SUCCEEDED(Swift 경고 0), Vercel Production 성공. 운영 확인: 공개 페이지 4곳 200, /api/billing·billing-webhook 404 payments_disabled(결제 꺼짐), 로그인 필요 API 401, child-invite-check 200(0005 동작), 처리방침 새 문구 반영
  - [x] M5 마무리 보고. 남은 일: 사용자 배포 후 확인(본인 계정 나이 확인·AI 동의·영수증 1장, 계정 삭제·자녀 가입은 테스트 계정), 문의 이메일 채우기(외부 홍보 전)

- 공개 후 보완 (브랜치 feature/post-launch-fixes, 2026-12-09 시작)
  - [x] P1 기존 계정 오삭제 방지: 설계 docs/AGE_SUSPENSION_PLAN.md. A(0007, DB 109)·B(서버·크론)·C1(웹)·D(iOS) 완료. planner 최종 검토 MUST 0, SHOULD 3 반영(deleteUser 재시도, 기한 뒤 저장 코드 먼저, 삭제 직전 나이 재확인). 웹 630·DB 109·빌드·린트·tsc 통과
  - [x] P2 문의 이메일: 아직 없음 → '연락처 준비 중' 유지
  - [x] P3 /support 지원 페이지(FAQ 7개, 설정 링크) + 처리방침·약관 7일 정지 문구·정지 기록 항목
  - [x] P4 docs/store-screenshots.md(6장 문구·찍는 법·데모 백업), npm run shots:store 시안 12장 생성 확인, SETUP 13-4 현행화·13-10(0007 적용·확인 쿼리·CRON_SECRET 필수), SYNC_CONTRACT §11, CHILD_CONSENT_PLAN §7, README 갱신
  - [x] P5 docs/launch-checklist.md 작성(Google 게시·Resend·Apple·Supabase Pro·정기 점검, 미확인 항목 표시). SETUP 13-4 현행화는 P3·문서 정리 때
  - [x] P6 0007 사용자 적용·확인 정상, CRON_SECRET 설정 → main 56519ae 배포. iOS Actions 48204968368 BUILD SUCCEEDED(Swift 경고 0). 운영 확인: /, /support, /privacy, /terms 200 / billing·billing-webhook POST 404 payments_disabled / child-claim·ocr·account-delete·child-consent 401 / cron 인증 없음·틀린 값 401(CRON_SECRET 설정됨, 없으면 503) / child-invite-check 200 / 배포 번들에 정지 화면·도움말·'연락처 준비 중'·처리방침 7일 정지 문구 확인
  - [x] P7 마무리 보고. 남은 일: 문의 이메일, Google 게시·도메인, Resend 도메인, Apple Developer, Supabase Pro, 법률 검토, 웹 데모 이름(demo.ts) 정리, 테스트 계정으로 오클릭 흐름 확인

## 다음 할 일 (사용자 확인 필요)
- (완료) feature/sync-web 브랜치 푸시, GitHub Actions iOS 빌드 성공(Xcode 26.6). 수정: 워크플로 YAML, SwiftData import 누락 1건, 동시성 경고 4건. 남은 경고 1건(iOS 26 deprecated, 무해)
- (완료) Supabase 프로젝트·SQL·Google 로그인 설정 확인(권한 차단 정상, google 활성화), web/.env.local·.env 작성(git 무시 확인), PR #1 main 병합
- (완료) Vercel 배포: https://mnck.vercel.app (로그인 화면·아이콘·보안 헤더·환경 변수 반영 확인)
1. Supabase Site URL·Redirect URLs에 Vercel 주소 추가 → 로그인 확인. 아이폰은 SupabaseConfig.swift에 값 넣고 Mac에서 빌드(키 넣은 파일은 커밋 금지)
2. 실기기 확인: SwiftData 마이그레이션(업데이트 전 수동 백업), 아이폰 Google 로그인, 아이폰↔웹 동기화, 반복 내역, 계정 전환, 웹 OCR 첫 다운로드
3. Supabase 공개 키를 저장소에 커밋할지 결정
