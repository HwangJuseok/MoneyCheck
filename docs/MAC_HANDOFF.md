# Mac으로 옮겨서 이어서 하기

> **이 문서를 읽는 Mac의 Claude에게:** 사용자가 "이 문서 읽고 해줘"라고 했다면, 아래 2장을 순서대로 끝까지 진행하세요. 사용자에게는 무조건 한글로만 답합니다. 비밀값(`.env.local`, 키)은 출력하거나 커밋하지 않습니다. 사용자는 Supabase·Vercel·터미널 조작에 익숙하지 않으니, 사용자가 직접 해야 하는 단계는 메뉴 이름까지 한 줄씩 안내합니다.

## 1. 사용자가 할 일 (Windows → Mac)

1. Windows 바탕화면의 **`MoneyCheck-Mac-이전`** 폴더를 Mac으로 옮깁니다. USB, AirDrop, 본인 클라우드 중 편한 방법을 쓰면 됩니다. 옮길 곳은 Mac의 **바탕화면**이나 **다운로드** 폴더입니다.
   - 이 폴더에는 비밀값(웹 설정 파일)이 들어 있습니다. 공개된 곳에 올리지 말고, 옮긴 뒤에는 지웁니다.
2. Mac에서 Xcode를 설치하고 한 번 실행합니다. 추가 구성요소 설치 창이 뜨면 설치합니다.
3. Claude Code를 실행하고 이렇게 말합니다: **"바탕화면의 MoneyCheck-Mac-이전 폴더에 있는 MAC_HANDOFF.md 읽고 해줘"**

## 2. Mac의 Claude가 할 일

### 2-1. 설치 스크립트 실행
- 꾸러미 폴더의 `mac-setup.sh`를 실행합니다. 저장소를 받은 뒤라면 `scripts/mac-setup.sh`와 같은 파일입니다.
  ```bash
  bash ~/Desktop/MoneyCheck-Mac-이전/mac-setup.sh --bundle ~/Desktop/MoneyCheck-Mac-이전
  ```
- 종료 코드 **2**는 사용자가 먼저 설치해야 할 도구가 있다는 뜻입니다. `[실패]` 줄을 보고 아래 표대로 **선택 창(AskUserQuestion)으로 한 번에 안내**한 뒤, 사용자가 끝냈다고 하면 다시 실행합니다. Mac 비밀번호나 브라우저 로그인이 필요해서 Claude가 대신할 수 없는 단계입니다.

  | 없는 것 | 사용자에게 안내할 것 |
  |---|---|
  | Homebrew (`brew`) | **터미널** 앱 열기 → https://brew.sh 첫 화면의 설치 명령 한 줄을 붙여 넣고 Enter → Mac 비밀번호 입력 → 끝에 나오는 "Next steps"의 두 줄도 실행 |
  | node, gh | 터미널에서 `brew install node gh` |
  | GitHub 로그인 | 터미널에서 `gh auth login` → GitHub.com → HTTPS → "Login with a web browser" → 화면의 코드를 브라우저에 입력 |
  | Xcode 라이선스 | 터미널에서 `sudo xcode-select -s /Applications/Xcode.app` 그리고 `sudo xcodebuild -license accept` (Mac 비밀번호) |
  | iOS 시뮬레이터 | Xcode → Settings → Components → iOS 다운로드 |

- 종료 코드 **1**이면 `[실패]` 줄의 원인을 직접 고친 뒤 다시 실행합니다. 꾸러미를 못 찾았으면 사용자에게 폴더 위치를 묻습니다.
- 스크립트가 하는 일
  1. 도구 확인
  2. 저장소를 `~/project/money_check`에 clone. 브랜치는 꾸러미의 `BRANCH.txt`를 따릅니다.
  3. `web/.env.local` 복사
  4. iOS `SupabaseConfig.swift`를 `.env.local` 값으로 채우고 커밋 제외(skip-worktree)
  5. Claude 설정 복사: `~/.claude/CLAUDE.md`, `agents/`, 알림 훅, 메모 폴더
  6. `npm ci`
  7. 웹·DB 테스트
  8. iOS 시뮬레이터 빌드 → 설치 → 첫 화면 캡처(`build/ios-first-launch.png`)

### 2-2. 확인
- 출력의 테스트 수가 PROGRESS.md "테스트 기준"과 같은지 확인합니다.
- `build/ios-first-launch.png`를 직접 열어 앱 첫 화면(로그인 또는 메인)이 보이는지 확인합니다.
- 메모 폴더가 Claude Code가 실제로 쓰는 폴더인지 확인합니다. `~/.claude/projects/` 아래 이 저장소 이름의 폴더에 `memory/MEMORY.md`가 있어야 합니다. 스크립트가 다른 이름의 폴더를 경고했다면 그쪽에도 복사합니다.
- **Claude Code를 저장소 폴더(`~/project/money_check`)에서 다시 열어야** 프로젝트 `CLAUDE.md`와 메모가 적용됩니다. 지금 세션이 다른 폴더에서 열렸다면 사용자에게 그렇게 해 달라고 안내합니다. Xcode 안의 Claude라면 Xcode에서 `MoneyCheck.xcodeproj`를 열면 됩니다.

### 2-3. 이어서 하기
- PROGRESS.md 맨 위 "이어서 할 때 여기부터"와 DECISIONS.md를 읽고 멈춘 곳에서 이어갑니다.
- 작업 규칙은 CLAUDE.md와 PROGRESS.md "지켜야 할 규칙"에 있습니다.
  - DB 마이그레이션은 사용자가 직접 적용합니다.
  - "적용 완료"라고 답하기 전에는 main에 병합하지 않습니다.
  - 외부 서비스 설정은 안내만 합니다.
- Windows와 번갈아 쓰면 작업 시작 전에 `git pull`을 합니다.

## 3. Mac에서 iOS 화면 보기

```bash
# 빌드 (서명 없이 시뮬레이터용)
xcodebuild -project MoneyCheck.xcodeproj -target MoneyCheck -configuration Debug -sdk iphonesimulator \
  SYMROOT="$PWD/build" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
# 시뮬레이터 켜기·설치·실행
xcrun simctl list devices available | grep iPhone          # 기기 UDID 고르기
xcrun simctl boot <UDID>; open -a Simulator
xcrun simctl install <UDID> build/Debug-iphonesimulator/*.app
xcrun simctl launch <UDID> com.juseok.Money-Check
# 화면 캡처 → Read 도구로 열어서 확인
xcrun simctl io <UDID> screenshot build/shot.png
# 다크 모드, 상태 막대 정리(스토어 스크린샷용)
xcrun simctl ui <UDID> appearance dark
xcrun simctl status_bar <UDID> override --time 9:41 --batteryLevel 100 --cellularBars 4 --wifiBars 3
```

- **화면 이동:** simctl에는 탭 명령이 없습니다. 방법은 셋 중 하나입니다.
  - XCUITest UI 테스트로 자동 조작
  - Claude 데스크톱 앱의 컴퓨터 사용 기능
  - 사용자가 직접 원하는 화면으로 이동
- **로그인:** Google 로그인은 시뮬레이터에서 사용자가 처음 한 번 직접 합니다.
- **데모 데이터:** `npm run shots:store`가 만드는 `ios-inputs/MoneyCheck-Demo-Backup.json`을 앱의 설정 → 보안 및 백업 → 데이터 복원으로 넣습니다. 방법은 `docs/store-screenshots.md`에 있습니다.
- **App Store 최종 스크린샷:** iPhone 6.9형과 iPad 13형으로 찍습니다(`docs/store-screenshots.md`).
- **실기기 설치·TestFlight:** Apple Developer 가입 뒤에 합니다(`docs/launch-checklist.md` 4장).

## 4. 꾸러미 구성 (Windows에서 만든 것)

| 경로 | 내용 | 저장소에 없는 이유 |
|---|---|---|
| `MAC_HANDOFF.md` | 이 문서 | — |
| `mac-setup.sh` | 설치 스크립트(`scripts/mac-setup.sh`와 같음) | 저장소를 받기 전에 실행하기 위해 |
| `BRANCH.txt` | 이어서 작업할 브랜치 이름 | — |
| `secrets/web.env.local` | 웹 설정(Supabase 주소·공개 키, Anthropic 키) | 비밀값이라 커밋 금지 |
| `claude/CLAUDE.md` | 사용자 전역 규칙(한글 답변, 작업 방식) | 저장소가 공개라 넣지 않음 |
| `claude/agents/planner.md`, `implementer.md` | 서브에이전트 정의 | 같음 |
| `claude/hooks/notify.mjs` | 선택 창 알림(Windows·Mac 공통) | 같음 |
| `claude/memory/*.md` | Claude 메모(작업 방식·DB 적용 절차) | 같음 |
