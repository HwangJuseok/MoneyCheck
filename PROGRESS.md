# PROGRESS

## ▶ 이어서 할 때 여기부터 (2026-12-13 기준)

> 2026-12-13 밤: 사용자 취침 중 자율 진행(추천안으로 결정, DECISIONS.md에 [자동 추천] 표시). 배포는 아침에 확인.
> 2026-12-13 아침: 사용자 "한글이 다 너무 비슷하다" → 글꼴 작업 배포 보류. 뚱글·말랑·쓱싹·콩알 한글을 뼈대부터 다른 A/B 시안으로 다시 → 폰으로 보내 고르기 → 11,172자 다시 제작(동글은 그대로). 시안: ~/Desktop/MoneyCheck-디자인-시안/글꼴/다시/
> → 사용자 "추천안으로 다시 만들어"(다시 취침). 뚱글 통통 튀기·말랑 둥근 사각·쓱싹 펜 손글씨·콩알 픽셀로 다시 만들어 커밋 6a536b0(웹 798·lint·tsc·빌드, iOS 빌드 경고 0, 웹 390px 4종 화면 확인, macOS CoreText로 회전 음절 확인). → 사용자 승인으로 main 3443a84 배포(약 110초 뒤 반영). 운영에서 글꼴 파일 200·크기 일치, 동글·뚱글·쓱싹 적용 화면 확인(오류 없음). → 맨 위 흐림 1안(상단 안전 영역 있으면 맨 위 줄 18px 더 아래(처음 28px → 사용자 "조금 덜"), `--top-blur-gap` in HomeColumn.module.css) main aa78398 배포·운영 CSS 반영 확인, 실제 폰 확인은 사용자 몫(부족하면 값 키우거나 2안 상태 표시줄 불투명). 남은 것: 실제 아이폰에서 뚱글·쓱싹 표시와 iOS 명조체(고운바탕) 내려받기 확인(GUI 필요), 스토어 스크린샷 재촬영(마지막 마무리 때만), 프로필 카드 테스트 수(798).

> 2026-12-13 오후: 사용자 "기본 글꼴을 주아로" → 커밋 8a65e3f(주아 앱·웹 기본 포함, 설정 맨 위 주아(기본), 직접 고른 값은 유지). 웹 802·lint·tsc·빌드, iOS 빌드 경고 0, 새 설치 시뮬레이터·웹 390px에서 주아 확인. 사용자 승인으로 main b375fde 배포, 운영에서 data-font=jua·MC Jua 로드 확인. vercel.json /fonts·/assets 404 처리 커밋 fb1f40c(배포 확인 대기). 스토어 스크린샷 주아로 재촬영 완료(~/Desktop/MoneyCheck-App-Store-스크린샷-2026-12/, 예전 것은 이전-동글/). 아이폰 1·5번에서 연필 버튼이 첫 줄 금액을 가려 수정(167e4b8, 사용자: 지금 방식 유지) → 버튼 수정+vercel.json main c687c6b 배포, 운영에서 없는 /fonts·/assets 404·나머지 200 확인. 아이폰 1·5번 재촬영은 사용자 지시로 중단(마지막 마무리 전까지 스토어 사진 안 찍음). iOS 맨 위 "N월"의 월을 숫자 크기로 맞춤(웹은 원래 같음, 시뮬레이터 확인) → main 배포. 앞으로 작업 끝나면 확인 없이 main 배포(사용자 지시).

> 2026-12-13 저녁: 완료·배포 — 주아 숫자 같은 폭(MoneyCheck Jua), 주아 없는 글자 0자, 무료 글꼴 6종(도현·감자꽃·나눔펜·하이멜로디·해바라기·베이글), 글꼴 순서(무료→시스템→직접 만든 글꼴), 그래프가 고른 그룹 따르기, Pretendard 미리보기 이름 수정. 웹 809·lint·tsc·빌드, iOS 빌드. 남은 것: iOS에서 새 글꼴 6종 실제 내려받기·주아 실행 화면 확인(시뮬레이터 저장 값이 동글이라 못 봄).

> 2026-12-13 밤: ①주아 기호 13종(r3) ②무료 글꼴 5종 숫자 같은 폭 ③iOS 글꼴 내려받기 크기 줄이기 ④첫 로딩 코드 나누기(첫 화면 JS gzip 228→190kB, 느린 환경 4.0→2.6초) + 나눔펜 표시 이름 → 펜 손글씨 — 합쳐서 웹 816·lint·tsc·빌드, iOS 빌드 → main 배포. 다음: ⑤글꼴 16종 화면 점검(웹 390px 밝은·어두운).

> 2026-12-14: 배포 완료 — 손글씨 크기 보정, CSV 내보내기, 개구 숫자 폭, 서비스 워커(운영에서 오프라인 열림 확인, Chromium·WebKit). 진행 중 — ④로그인 화면 코드 분리(worktree). 그다음 ②아이폰 앱 시뮬레이터 실제 확인. 웹 857 통과.

### 지금 상태
- **진행 중인 작업 없음.** (2026-12-12 디자인 개편·연월 팝업·크론 보완까지 main 배포 완료) 시뮬레이터 최종 스크린샷 1~5번(iPhone·iPad)까지 끝. 6번 가족 공유만 사용자 몫(아래 "다음 할 일" 맨 위). 웹·서버는 main에 배포된 상태.
- 운영: 웹·서버 https://mnck.vercel.app (Vercel, main에 푸시하면 자동 배포). Supabase(Tokyo)에 **0001~0008 모두 적용됨**(사용자 확인). Vercel Production에 `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET` 설정됨.
- 기능 플래그: 결제 꺼짐(`PAYMENTS_ENABLED`·`VITE_PAYMENTS_ENABLED`·iOS `AppConfig.paymentsEnabled`), Apple 로그인 숨김(`VITE_APPLE_SIGN_IN`, iOS `AppConfig.appleSignInEnabled=false`), AI 동의·나이 확인 켜짐.
- 테스트 기준: 웹 667, DB(PGlite) 119, iOS는 GitHub Actions 빌드(최근 main 48662527023 성공, Swift 경고 0).
- 작업 환경(2026-12-12 확인): 이제 **Mac**(Xcode 26.3, 시뮬레이터 있음, Node 26)에서 작업합니다. 로컬 iOS 빌드·시뮬레이터 스크린샷이 가능해졌습니다. 이 Mac에는 `gh`가 없고 `node_modules`도 아직 설치 전입니다(`npm ci` 필요). 아래 PowerShell 안내는 예전 Windows 기준입니다.

### 새 작업 시작하는 법
1. `git checkout main && git pull` → `git checkout -b feature/<이름>`
2. 검증 명령 (PowerShell에서 실행. Git Bash에서는 vitest가 가끔 실행기를 못 찾음):
   - 웹: `cd web; npx vitest run; npm run lint; npx tsc -b; npm run build`
   - DB: `cd supabase; npx vitest run`
   - iOS: 브랜치를 푸시하면 `.github/workflows/ios-build.yml`이 시뮬레이터 빌드(로컬은 Windows라 컴파일 불가)
3. 끝나면 PROGRESS.md·DECISIONS.md 갱신 → 브랜치 푸시 → iOS Actions 확인 → main fast-forward 병합·푸시 → 운영 확인

### 지켜야 할 규칙 (사용자 지시)
- DB 변경은 새 마이그레이션 파일(다음 번호 **0009**)로만 만듭니다. 운영 DB 적용은 **사용자가 직접** 합니다. 실행할 파일과 확인 쿼리(하나씩 실행하라는 안내 포함)를 보내고, 사용자가 "적용 완료"라고 답하기 전에는 main에 병합하지 않습니다. DB 변경이 없으면 테스트 통과 후 바로 병합·배포해도 됩니다.
- 유료 API 호출, 실제 결제 키, 외부 서비스 가입·설정 변경은 하지 않습니다(사용자에게 클릭 단위로 안내만). `web/.env.local` 등 키 파일 내용은 출력·커밋하지 않습니다.
- 사용자는 Supabase·Vercel 화면 조작에 익숙하지 않습니다. 설정 안내는 메뉴 이름까지 단계별로 씁니다.

### 진행 중 (2026-12-11)
- [x] Q1 웹 데모·입력 안내 실명 정리: feature/demo-names(웹 630·lint·tsc·빌드 통과, iOS Actions 48655431965 성공·경고 0) → main 병합·배포(DB 변경 없음)
- [x] Q2 정지 중 API 빈틈 막기(0008): 사용자 적용 완료 → main c9dfa77 배포. 운영 확인: 공개 페이지 4곳 200, billing 404 payments_disabled, 로그인 필요 API 401, cron 401, child-invite-check 200, 번들에 age_suspended 문구. 브랜치 iOS Actions 48658471311 성공(경고 0), main iOS Actions 48662527023 성공(Swift 경고 0, 2026-12-12 확인)

### ▶ 진행 중: 디자인 재개편 (2026-12-12, 사용자 "더 구려진 것 같다")
- frontend-design 플러그인 설치(user scope). SKILL.md 직접 따름. 진단: 현재 디자인이 AI 군집 1(크림 바탕)·3(가는 선 신문 지면)에 해당.
- [x] 시안 A 동전 / B 일력 / C 씀씀이 지도 → 사용자: 혼합(위=A 짜임, 기본색=C, 위쪽 색 따로 설정, 아래=C, 예산은 막대) → 시안 D 확정. 원본은 `docs/design-comps/`(README D 섹션이 기준).
- 브랜치 feature/redesign-d (main 34cf3dc + 기록 커밋)
- [x] D 적용 커밋 f75f059(웹 678·빌드 / iOS 빌드 성공): 상단 색 판(직각), 상단 색상 설정, 지출 원 달력, 설정 목록 행 56~58px
- [~] 글꼴: ①무료 한글 4종(Pretendard·주아·개구·고운돋움) web/public/fonts + 첫 선택 때 내려받기(웹 FontFace, iOS URLSession+CTFontManager) ②직접 만든 귀여운 숫자 글꼴 'MoneyCheck Dongle'(fontTools, 결과 ~/Desktop/MoneyCheck-디자인-시안/글꼴/) — 동시 진행 중
- 사용자 지시: 실제 앱 화면 스크린샷은 폰으로 보내지 않음(시안·글꼴 견본만)
- [x] 무료 한글 글꼴 4종 연결(웹 688 통과, iOS 빌드·시뮬레이터 확인, 미커밋) — 처리방침 한 줄 보완 필요(글꼴 받을 때 접속 기록), 웹 먼저 배포해야 iOS가 받음
- [x] iOS: 그룹 1안, 무료 글꼴 내려받기, 숫자 글꼴 4종(동글 기본·cascade), 첫 화면 구성(배치 3+직접 배치 끌기·프리셋·스위치 8·실시간 미리보기·떨어진 요약 색 띠), 후속 3가지 — 커밋함(빌드 성공·경고 0). 아이폰 화면은 아직 직접 못 봄(시뮬레이터 사용 중이었음).
- [x] 웹 1단계: 그룹 1안(판 안 캡슐) + 맨 위 흐림 수정(상태 표시줄 스타일을 상단 판 밝기로) + 숫자 글꼴 4종·설정 + 무료 글꼴 내려받기 + 처리방침 한 줄 — 웹 704·lint·tsc·빌드 통과, 스크린샷 확인, 커밋
- [x] 웹 2단계: 첫 화면 구성(배치 3+직접 배치 끌기·위아래 버튼, 프리셋, 스위치 8, 실시간 축소 미리보기, 떨어진 요약 색 띠) — 웹 745·lint·tsc·빌드, 배치별 스크린샷 확인, 커밋
- [x] 웹 3단계: 숫자 글꼴을 숫자 칸에만(문장 속 '만·원' 튐 수정) + iOS 백업 복원 시 첫 화면 구성 읽기 — 웹 754 통과, 스크린샷 확인, 커밋
- 숫자 글꼴 4종(동글·콩알·말랑·쓱싹) 직접 제작 → 생성 스크립트 tools/numeral-fonts/
- [x] 맨 위 버튼 배치: 1안 선택. iOS 적용(빌드 성공·경고 0, 시뮬레이터 확인, 커밋)
- [x] 웹 맨 위 1안 적용(웹 759 통과, 폰·데스크톱 스크린샷 확인, 커밋)
- [x] 웹 배포(2026-12-12 사용자 승인): main 5513ea5 fast-forward → Vercel 약 2분 뒤 반영, 운영에서 글꼴 파일(숫자·주아) 200 확인, 운영 스크린샷 확인
- [x] DESIGN.md 갱신(재개편 기준, 커밋)
- [x] iOS 테마 값을 웹에 맞춤 + 옛 CSS 주석 일부 정리(커밋). 남은 옛 주석: TransactionForm·OcrImport·AuthScreens·SearchSheet·GraphSheet·ListSheet·Settings.module.css (동작 무관)
- [ ] iOS GitHub Actions 결과 확인(이 Mac에는 gh 없음 → GitHub 화면 또는 로컬 빌드로 대신, 로컬 빌드는 성공)
- [ ] 스토어 스크린샷 재촬영(docs/store-screenshots.md 기준, 시뮬레이터에 데모 데이터 필요) — 사용자: 나중에(맥 앞에 있을 때)
- [x] 아이폰 웹 맨 위 흐림 원인 확인·수정(커밋 478992b, 시뮬레이터 Safari에서 맨 위 색 = 판 색 측정). main 478992b 배포, 운영에서 시뮬레이터 Safari 맨 위 #FFFFFF 확인
- [x] 글꼴 미리보기(이름을 그 글꼴로, 미리보기 부분 글꼴 1~2KB) + '글자 스타일'→'글꼴' + 맨 위 견본 문장 삭제(웹 769·iOS 빌드 성공, 웹 화면 확인). 남은 것: iOS 명조체 행이 Georgia라 한글이 고딕으로 보일 수 있음 → 글꼴 합치기 I5에서 처리
- [~] 글꼴 합치기 + 직접 만든 한글 글꼴(계획 docs/font-merge-plan.md): F0·F1 동글 Regular 완료·승인(2차). 동글 R·B·F2, 뚱글 R 승인. 통합 I1~I5 완료·커밋 3d5c707(웹 795, iOS 빌드, 시뮬레이터에서 동글 이전 확인). 5종 R·B 완성·복사, I6 웹 점검, I7 문서, 명조체→고운바탕, 웹 내려받기 글꼴 woff2, 방침 문장, iOS '원'·모르는 값 정리 — 모두 커밋(HEAD 4dd5893+), 최종 검토 '웹 배포해도 됨'. 남은 것: ①배포(사용자 확인) ②배포 직후 iOS 시뮬레이터에서 명조체(고운바탕) 내려받기·적용 확인 ③iOS에서 말랑·쓱싹·콩알·뚱글 화면 확인(화면 조작 필요) ④스토어 스크린샷 재촬영 ⑤vercel.json rewrite 정리(선택)
- 운영(main 5513ea5)은 재개편 디자인으로 배포됨.

### ✅ 첫 디자인 개편 (2026-12-12, 배포됨, 사용자 불만족 → 재개편)
- 사용자 결정: 웹+iOS 둘 다, '따뜻한 종이·장부 느낌 다듬기'. Impeccable 스킬은 이 세션에 안 켜져 있어 문서를 직접 따름(실행기 미사용).
- [x] planner 계획 → `docs/design-redesign-plan.md`(토큰·규칙·진단·단계 W1~W6, I1~I7). PRODUCT.md 저장. 사용자 답: 강조색 #2B4FA0, Pink 유지+글자색 보정, iPad 2열 포함.
- 브랜치: feature/redesign (feature/month-picker 위. main 병합은 사용자 승인 대기 중인 cron·picker 커밋 포함)
- [x] W1 웹 토큰(커밋 1082453): 웹 659·lint·tsc·빌드 통과, 글자 토큰 대비 전 테마 4.5:1 이상(최저 4.55). Pink 강조색 #FF6B8B→#C2255A(대비), BlackPink 버튼 글자 검정. 다크 스플래시 13장 #211E1A로(밝은 스플래시·워드마크는 원본 유지 — Mac에서 make-splash.mjs를 그대로 돌리면 워드마크 글꼴이 바뀜).
- [x] I1 iOS 토큰(미커밋, I2+I3와 함께 커밋 예정): DesignTokens.swift, System 동적 색으로 다크 결함 해결(시뮬레이터 확인).
- [x] I1~I3 iOS 커밋 af2e775(빌드 성공, 밝게·어둡게·큰 글자 시뮬레이터 확인)
- [x] W2+W3 웹 커밋 38302e3(웹 666·lint·tsc 통과, 390/1440 화면 확인)
- [x] I4+I5 iOS 커밋 cb22ac1(빌드 성공, 메인이 시뮬레이터에서 입력·그래프·설정·테마·핑크·편집 시트 확인)
- [x] W4+W5 웹 커밋 c0c6367(웹 666·lint·tsc·빌드, shots·shots:store 통과)
- [x] I6 iPad 2열 커밋 ce09407(세로 밝게·어둡게·큰 글자 확인)
- [~] W6 웹 마무리 점검 / I7 iOS 마무리(접근성 이름, 루트 글꼴 Dynamic Type, 남은 하드코딩 정리, 작은 화면) 동시 진행 중
- [x] I7 iOS 커밋 5bddcae(검색·설정 접근성 이름은 메인이 추가)
- [x] 스토어 스크린샷 재촬영(새 디자인, 2026-12-12): `~/Desktop/MoneyCheck-App-Store-스크린샷-2026-12/`에 아이폰 1320×2868·아이패드 2064×2752 각 5장(알파 없음), 예전 것은 '이전-디자인/'. 아이패드 1·4·5는 2열(패널: 선택한 날/그래프/선택한 날).
- [x] W6 웹 커밋 269db51(대비 전 화면 4.5 이상, 테마×글자 스타일 배치 점검, 키보드·움직임 줄이기)
- [x] DESIGN.md 최종본 커밋 54838c8(코드 기준, 계획과 다른 17곳 기록), .impeccable/design.json
- [x] Impeccable 마무리 검토: recapture ×2(캡처 문제) → disposition: fix(7건) → iOS 72c0cfd, 웹 07f9882로 반영(웹 667 통과)
- [~] 후속: iOS 예산 캡션 중복 제거, 따뜻한 세그먼트 공용화(그래프·설정), DESIGN.md 반영, iOS 캡처 재촬영 진행 중
- [x] 후속 fcd16d1(예산 문구 중복 제거·색 통일, iOS 공용 따뜻한 세그먼트 MCSegmentedPicker, DESIGN.md 반영)
- [x] Impeccable verdict pass: 7건 resolved, disposition: ship
- [x] 스토어 스크린샷 최종 재촬영(검토 수정 반영된 모습): ~/Desktop/MoneyCheck-App-Store-스크린샷-2026-12/ 아이폰·아이패드 각 5장, 알파 없음
- [x] main 병합·푸시 cd13600(2026-12-12, 사용자 '병합하고 다 올려줘'). Supabase 변경 없음(마이그레이션 0008까지 그대로, 운영 적용 완료 상태). Vercel 자동 배포 75초 만에 반영 확인: 번들에 '남은 예산'·'연도와 월 선택', 운영 ?demo=1 화면이 새 디자인. 공개 페이지 4곳 200, billing POST 404 payments_disabled, ocr·cron 401, child-invite-check POST 200. iOS Actions 결과는 gh가 없어 미확인(로컬 빌드는 성공).
- 관찰(개편과 무관, 원래 동작): 그래프는 그룹 선택과 상관없이 전체 내역 기준(웹·iOS 동일). iPad 2열에서 그룹 탭과 나란히 보여 헷갈릴 수 있음 → 다음 할 일 후보.
- [ ] 다음: I6 iPad 2열 → W6+I7 마무리 점검·스토어 스크린샷 재촬영·DESIGN.md 최종본·마무리 검토
- [ ] W2 → W3 → W4 → W5 → W6 / I2 → I3 → I4 → I5 → I6(iPad 2열) → I7(스크린샷 재촬영, DESIGN.md 최종본, 마무리 검토)

### ▶ 진행 중: 메인 상단 연·월 선택 팝업 (feature/month-picker, 2026-12-12)
- 브랜치 위치: feature/cron-rotation(622de51, 아직 main 병합 전 — 사용자 승인 대기) 위에서 시작.
- [x] 웹·iOS 구현(implementer): `web/src/components/MonthPicker.tsx`·`monthPickerLogic.ts`(테스트 12개), `MoneyCheck/Views/Main/MonthYearPicker.swift`(popover, 아이폰도 팝오버). 메인 확인: 웹 659·lint·tsc 통과, 웹 라이트·다크 화면 확인, iOS 빌드 성공(새 경고 0) + 시뮬레이터에서 열기·연도 넘기기·2025년 3월 이동·오늘 동작 확인.
- [ ] main 병합(DB 변경 없음) — feature/cron-rotation과 함께, 사용자 승인 대기
- 메모: 웹 vitest는 node 환경이라 DOM 조작 테스트는 Playwright로만 확인(happy-dom 미도입).

### ✅ 2026-12-12 추가 작업 (사용자 '다 해줘')
- [x] 크론 밀림 보완(feature/cron-rotation, DB 변경 없음): `mc_suspended_due`에 후보 200명 요청 → crypto 난수로 섞어 20명 처리. `due`=받은 후보 수, 처리 안 한 후보는 skipped. 웹 647(+5)·lint·tsc·빌드 통과. implementer 구현, 메인 검토.
- [x] 데모 데이터: 월세를 사용자 카테고리 '주거'로(`web/src/data/demo.ts`). 웹 시안·백업 다시 생성, iOS 2·4번 재촬영.
- [x] 외부 설정 클릭 안내: 이미 `docs/launch-checklist.md` 1~3장에 단계별로 있음 → 지난 현황 문구만 갱신.

### ✅ 시뮬레이터 최종 스크린샷 (2026-12-12)
사용자 선택(DECISIONS.md 2026-12-12): 다음 작업 = 시뮬레이터 최종 스크린샷, 문의 이메일 = 아직 없음(유지). 이미 물었으니 다시 묻지 않습니다.
- [x] S0 Mac 환경 점검(2026-12-12): npm ci(웹·DB), 웹 642·lint·tsc·빌드 통과, DB 119 통과, 로컬 iOS 시뮬레이터 빌드 성공(Swift 경고 0, 나온 경고 2개는 ONLY_ACTIVE_ARCH·AppIntents 메타데이터 안내뿐). 명령: `xcodebuild -project MoneyCheck.xcodeproj -target MoneyCheck -configuration Debug -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO SYMROOT=<임시> OBJROOT=<임시> build`
- [x] S1 데모 자료(2026-12-12): `npx playwright install chromium` 후 shots:store 성공 → 임시 폴더 `ios-inputs/MoneyCheck-Demo-Backup.json`(거래 25건). 가상 상호 영수증 `receipt-fictional.jpg`(하루베이커리 카페 14,500원, 사업자번호 000-00-00000) 별도 생성(스크립트는 저장소 밖 임시 폴더).
- [x] S2·S3·S4(iPhone) 2026-12-12: 백업 복원 성공(로그인 안 함, 전체 교체), 1~5번 촬영 → 임시 폴더 `final/iphone-6.9-0N-*.jpg`(1320×2868, 알파 없음). 메모: Simulator 창이 전체 화면 앱 Space 밖에 있으면 끌기 불가 → 사용자가 일반 데스크톱으로 전환. 영수증 한 장 사진은 기기 안 인식이 줄마다 잡아 부적합 → 가상 상호 "카드 이용내역" 화면 이미지(합계 줄 없음)로 3번 촬영. 2번은 맨 위(금액·식비·신용카드, 메모는 화면 아래라 안 보임). 4번은 처음엔 월세가 '기타'라 회색 67% → 데모에 사용자 카테고리 '주거'(house.fill, #4B7BEC)를 넣고 2·4번을 iPhone·iPad 다시 촬영(2번 카테고리 칸에 '주거'가 보임).
- [x] S4(iPad) 2026-12-12: 같은 순서로 1~5번(2064×2752, 알파 없음). iPad는 시뮬레이터 설정 → 멀티태스킹 및 제스처 → 전체 화면 앱으로 바꿔 창 크기 조절 표시를 없앰.
- [x] 결과물: `~/Desktop/MoneyCheck-App-Store-스크린샷-2026-12/`(jpg 10장 + ios-inputs/ 백업 JSON·card-list-store.png). 재현용으로 `shots:store`가 가상 상호 카드 내역 이미지(`STORE_IMAGES`)를 만들도록 바꿈(평가용 `IMAGES`에는 안 넣음: ocr-eval·model-benchmark가 전부 돎). docs/store-screenshots.md 3장에 맥에서 확인한 방법 반영.
- [ ] S3 백업 넣기: 파일 앱 로컬 저장소(`xcrun simctl get_app_container booted com.apple.DocumentsApp groups`의 `group.com.apple.FileProvider.LocalStorage/File Provider Storage/`)에 JSON 복사 → 앱 설정 → 보안 및 백업 → 데이터 복원(로그인 안 한 상태). 화면 조작은 computer-use 스킬(Simulator 앱 승인 필요). 복원 화면은 `MoneyCheck/Views/Detail/SettingsManagementViews.swift`.
- [ ] S4 1~5번 화면을 `xcrun simctl io <기기> screenshot`으로 찍고 크기·알파 확인(iPhone 1320×2868, iPad 2064×2752, 알파 있으면 JPEG 변환). 화면 목록·주의점은 docs/store-screenshots.md 2장·4장.
- [ ] S5 6번 가족 공유: 데모 계정 로그인 필요 → 사용자 몫(실제 가족 계정 금지). 다음 할 일 0번 참고.
- DB 변경 없음 예상 → 코드 변경이 생기면 테스트 후 main 병합 가능.

### 다음 할 일 (우선순위 순)
0. **[사용자]** 스크린샷 6번(가족 공유): 심사용 데모 계정을 만든 뒤 시뮬레이터에서 로그인해 설정 → 계정 및 가족 공유 화면을 찍기(docs/store-screenshots.md 2장·3-2 4번). 데모 계정이 준비되면 Claude가 시뮬레이터 촬영을 이어서 할 수 있음(비밀번호 입력은 사용자가).
1. **[사용자 확인]** 테스트 계정으로 오클릭 흐름: 가계부 만들기 → 나이 확인 "만 14세 미만" → "코드가 없어요" → "확인했어요" → 정지 화면 → "잘못 눌렀어요, 만 14세 이상이에요" → 가계부 복구. 본인 계정으로 AI 동의·영수증 1장 → Supabase `ai_usage`에 success 행 확인.
2. **[사용자 결정 → 바로 구현 가능]** 문의 이메일 정하기. 받으면 `web/src/legal/operator.ts`의 `contactEmail`만 바꾸고 `web/src/legal/legal.test.tsx` 기대값 확인 → 테스트 → 배포(DB 변경 없음). App Store 지원 URL(/support)과 처리방침 보호책임자 연락처 요건이 이것으로 채워집니다. SETUP 13-4, docs/app-store-submission.md의 해당 줄도 갱신.
3. **(완료 2026-12-11)** 공개 웹 데모 이름 정리: `web/src/data/demo.ts`의 실명처럼 보이는 그룹 이름(주석·예주), '아빠', 학원비·용돈·실제 상호 메모를 중립 문구로(스크린샷 시안 스크립트 `web/scripts/shots-store.mjs`의 이름 바꾸기와 맞추면 그 치환 코드를 지울 수 있음). 데모 관련 테스트 같이 확인.
4. **[사용자, 외부 설정]** `docs/launch-checklist.md` 순서대로: Google OAuth 앱 게시·도메인 확인, Resend 도메인(보호자 확인 메일), Apple Developer 가입(유료), Supabase Pro 전환 검토.
5. **[Apple Developer 가입 뒤]** SETUP.md 13-5로 Apple 로그인 켜기(+ 7일 정지 만료 삭제 크론에서 Apple 토큰 해지가 빠져 있으니 함께 보완), TestFlight, 맥 시뮬레이터에서 최종 스크린샷(`docs/store-screenshots.md`), App Store 제출(`docs/app-store-submission.md`).
6. **[나중, 사용자 결정 필요]** 결제 켜기: `docs/SUBSCRIPTION_PLAN.md`, `docs/payments-setup.md`. 가격(4,900원/49,000원)·한도(30/200장) 사용자 확정 필요.
7. **[알려진 작은 빈틈]** (정지 중 직접 API 호출은 0008로, 크론 밀림은 2026-12-12 후보 200명 무작위 섞기로 해결. 계속 실패하는 계정이 200명을 넘으면 여전히 밀림 — SQL 변경 필요, 지금 규모에선 비현실적) 처리방침·약관·보호자 동의 방식 전문가 검토. 실기기 확인(SwiftData 마이그레이션, 아이폰 Google 로그인, 아이폰↔웹 동기화). Supabase 공개 키 저장소 커밋 여부 결정.
8. README 숫자(테스트 수 등)를 바꾸면 프로필 저장소 HwangJuseok/HwangJuseok 카드(`scripts/build_assets.py`)도 고쳐야 한다고 사용자에게 알립니다. 2026-12-09(웹 587→630, DB 96→109)와 2026-12-11(웹 630→642, DB 109→119) 변경은 이미 알렸습니다.

참고 문서: 설정 전체 `SETUP.md`, 동기화·서버 계약 `docs/SYNC_CONTRACT.md`, 나이 확인 `docs/CHILD_CONSENT_PLAN.md`·`docs/AGE_SUSPENSION_PLAN.md`, 결정 기록 `DECISIONS.md`. 스크린샷 시안은 임시 폴더라 지워질 수 있으니 필요하면 `SHOTS_DIR=<폴더> npm run shots:store`로 다시 만듭니다.

---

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

## 단계별 기록 (모두 끝남, 2026-12-08~09)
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
- (다음 후보였던 약관·AI 동의·회원 탈퇴·Apple 로그인 준비는 아래 '외부 공개 준비'에서 끝남)

- 외부 공개 준비 (브랜치 feature/launch-readiness, 2026-12-08 시작, 커밋까지만·푸시는 승인 후)
  - [x] L0 계획(planner) + 사용자 결정 Q23~Q29(DECISIONS.md). 구현 T1 SQL·T2 서버·T3 웹·T4 iOS 병렬 진행 중
  - [x] L1 처리방침·약관(/privacy, /terms, 로그인·설정·iOS 링크). 휴대폰에서 표 카드형 표시
  - [x] L2 회원 탈퇴(0004 + /api/account-delete + 웹·iOS). 나가기·옮기기·탈퇴 모두 소유자 승계·빈 가계부 삭제, 탈퇴자 AI 기록 익명화
  - [x] L3 Apple 로그인 코드 준비(웹 VITE_APPLE_SIGN_IN, iOS AppConfig.appleSignInEnabled로 숨김, 권한 파일 미연결). 켜는 절차 SETUP.md 13-5(유료 가입 후)
  - [x] L4 영수증 AI 동의(웹·iOS·서버 확인·DB). 웹 테스트 391, DB 64
  - [x] L5 최종 검토 반영(MUST 2·SHOULD 5). DB 65·웹 395 테스트, 빌드·린트 통과. iOS 컴파일 미검증 → 푸시 후 Actions
  - [x] L6 푸시·iOS Actions 확인, 0004 적용(사용자), main 병합·배포(야간 작업 마무리 M3·M4에서 함께 완료)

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

## 초기 설정 메모 (예전 '다음 할 일', 남은 항목은 맨 위 목록 7번으로 옮김)
- (완료) feature/sync-web 브랜치 푸시, GitHub Actions iOS 빌드 성공(Xcode 26.6)
- (완료) Supabase 프로젝트·SQL·Google 로그인 설정, web/.env.local·.env 작성(git 무시 확인), PR #1 main 병합
- (완료) Vercel 배포: https://mnck.vercel.app
- (완료) Supabase Site URL·Redirect URLs에 Vercel 주소(운영 로그인 동작). 아이폰은 SupabaseConfig.swift에 값 넣고 Mac에서 빌드(키 넣은 파일은 커밋 금지)
