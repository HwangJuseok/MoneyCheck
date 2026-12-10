#!/bin/bash
# MoneyCheck — Mac 첫 설정 스크립트 (docs/MAC_HANDOFF.md 2장).
# Mac의 Claude Code가 실행합니다. 비밀값은 화면에 출력하지 않습니다.
#
# 사용:  bash scripts/mac-setup.sh [--bundle <이전 꾸러미 폴더>] [--repo <저장소 위치>] [--branch <브랜치>] [--skip-ios]
#   --bundle  Windows에서 만든 "MoneyCheck-Mac-이전" 폴더. 없으면 ~/Desktop, ~/Downloads, ~/Documents에서 찾습니다.
#   --repo    저장소를 둘 위치(기본 ~/project/money_check). 이미 있으면 clone 대신 pull.
#   --branch  체크아웃할 브랜치(기본: 꾸러미의 BRANCH.txt, 없으면 main).
#   --skip-ios  iOS 시뮬레이터 빌드·캡처 확인을 건너뜀.
# 종료 코드: 0 성공, 2 사용자가 먼저 설치해야 할 도구가 없음, 1 그 밖의 실패.
# macOS 기본 bash(3.2)에서 돌도록 연관 배열 등은 쓰지 않습니다.

set -u
REPO_URL="https://github.com/HwangJuseok/MoneyCheck.git"
REPO_DIR="$HOME/project/money_check"
BUNDLE=""
BRANCH=""
SKIP_IOS=0

while [ $# -gt 0 ]; do
  case "$1" in
    --bundle) BUNDLE="$2"; shift 2 ;;
    --repo) REPO_DIR="$2"; shift 2 ;;
    --branch) BRANCH="$2"; shift 2 ;;
    --skip-ios) SKIP_IOS=1; shift ;;
    *) echo "알 수 없는 옵션: $1"; exit 1 ;;
  esac
done

ok()   { echo "  [완료] $*"; }
warn() { echo "  [주의] $*"; }
fail() { echo "  [실패] $*"; }
step() { echo; echo "== $* =="; }

# ---------------------------------------------------------------------------
step "1. 필요한 도구 확인"
MISSING=""
need() {
  if command -v "$1" >/dev/null 2>&1; then ok "$1 있음"; else fail "$1 없음 — $2"; MISSING="$MISSING $1"; fi
}
need xcodebuild "App Store에서 Xcode를 설치하고 한 번 실행해 추가 구성요소를 설치하세요."
need git "터미널에서: xcode-select --install"
need brew "터미널에서 https://brew.sh 의 설치 명령을 실행하세요(Mac 비밀번호 필요)."
need node "터미널에서: brew install node"
need gh "터미널에서: brew install gh && gh auth login"
if command -v xcodebuild >/dev/null 2>&1; then
  if ! xcodebuild -version >/dev/null 2>&1; then
    fail "xcodebuild가 동작하지 않음 — 터미널에서: sudo xcode-select -s /Applications/Xcode.app && sudo xcodebuild -license accept"
    MISSING="$MISSING xcode-license"
  fi
fi
if command -v gh >/dev/null 2>&1 && ! gh auth status >/dev/null 2>&1; then
  fail "GitHub 로그인 안 됨 — 터미널에서: gh auth login (브라우저로 로그인)"
  MISSING="$MISSING gh-auth"
fi
if [ -n "$MISSING" ]; then
  echo
  echo "먼저 사용자가 해야 할 것:$MISSING"
  echo "위 [실패] 줄의 명령을 터미널에서 실행한 뒤 이 스크립트를 다시 실행하세요."
  exit 2
fi

# ---------------------------------------------------------------------------
step "2. 이전 꾸러미 찾기"
if [ -z "$BUNDLE" ]; then
  for d in "$HOME/Desktop" "$HOME/Downloads" "$HOME/Documents" "$HOME"; do
    for c in "$d"/MoneyCheck-Mac-*; do
      if [ -d "$c" ] && [ -f "$c/MAC_HANDOFF.md" ]; then BUNDLE="$c"; break 2; fi
    done
  done
fi
if [ -z "$BUNDLE" ] || [ ! -d "$BUNDLE" ]; then
  fail "이전 꾸러미 폴더(MoneyCheck-Mac-이전)를 찾지 못함. --bundle <경로>로 알려 주세요."
  exit 1
fi
ok "꾸러미: $BUNDLE"
if [ -z "$BRANCH" ] && [ -f "$BUNDLE/BRANCH.txt" ]; then BRANCH="$(tr -d '[:space:]' < "$BUNDLE/BRANCH.txt")"; fi
[ -z "$BRANCH" ] && BRANCH="main"

# ---------------------------------------------------------------------------
step "3. 저장소 받기 ($REPO_DIR, 브랜치 $BRANCH)"
if [ -d "$REPO_DIR/.git" ]; then
  git -C "$REPO_DIR" fetch -q origin || { fail "git fetch 실패"; exit 1; }
  ok "이미 있음 → fetch"
else
  mkdir -p "$(dirname "$REPO_DIR")"
  git clone -q "$REPO_URL" "$REPO_DIR" || { fail "git clone 실패"; exit 1; }
  ok "clone 완료"
fi
cd "$REPO_DIR" || exit 1
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  warn "작업 트리에 커밋 안 된 변경이 있어 브랜치를 바꾸지 않습니다."
else
  git checkout -q "$BRANCH" 2>/dev/null || git checkout -q -b "$BRANCH" "origin/$BRANCH" || { fail "브랜치 $BRANCH 체크아웃 실패"; exit 1; }
  git pull -q --ff-only origin "$BRANCH" || warn "pull 실패(로컬과 원격이 갈라졌을 수 있음)"
  ok "브랜치 $(git branch --show-current) @ $(git log --oneline -1)"
fi

# ---------------------------------------------------------------------------
step "4. 비밀값 넣기 (내용은 출력하지 않음)"
if [ -f web/.env.local ]; then
  ok "web/.env.local 이미 있음(덮어쓰지 않음)"
elif [ -f "$BUNDLE/secrets/web.env.local" ]; then
  cp "$BUNDLE/secrets/web.env.local" web/.env.local && chmod 600 web/.env.local
  ok "web/.env.local 복사"
else
  warn "꾸러미에 secrets/web.env.local이 없음 — 웹 로그인·AI 테스트가 안 될 수 있음"
fi
if git check-ignore -q web/.env.local; then ok "web/.env.local은 git이 무시함"; else fail "web/.env.local이 git 무시 대상이 아님 — 커밋하지 마세요"; fi

# iOS SupabaseConfig.swift: .env.local의 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY로 자리표시자를 채움.
CFG="MoneyCheck/Services/SupabaseConfig.swift"
if [ -f web/.env.local ] && [ -f "$CFG" ]; then
  node - "$CFG" web/.env.local <<'NODE'
const fs = require('fs')
const [cfgPath, envPath] = process.argv.slice(2)
const env = {}
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
}
let src = fs.readFileSync(cfgPath, 'utf8')
const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY
if (!src.includes('YOUR-')) { console.log('  [완료] SupabaseConfig.swift 이미 채워져 있음'); process.exit(0) }
if (!url || !key) { console.log('  [주의] .env.local에 VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY가 없어 iOS 설정을 채우지 못함'); process.exit(0) }
src = src.replace('"https://YOUR-PROJECT-REF.supabase.co"', JSON.stringify(url))
         .replace('"YOUR-ANON-OR-PUBLISHABLE-KEY"', JSON.stringify(key))
fs.writeFileSync(cfgPath, src)
console.log(src.includes('YOUR-') ? '  [주의] 자리표시자 일부가 남음 — 파일 형식이 바뀌었는지 확인' : '  [완료] SupabaseConfig.swift 채움(값은 출력하지 않음)')
NODE
  git update-index --skip-worktree "$CFG" && ok "SupabaseConfig.swift 변경은 커밋되지 않게 설정(skip-worktree)"
fi

# ---------------------------------------------------------------------------
step "5. Claude 설정 옮기기"
mkdir -p "$HOME/.claude/agents" "$HOME/.claude/hooks"
STAMP="$(date +%Y%m%d%H%M%S)"
if [ -f "$BUNDLE/claude/CLAUDE.md" ]; then
  [ -f "$HOME/.claude/CLAUDE.md" ] && cp "$HOME/.claude/CLAUDE.md" "$HOME/.claude/CLAUDE.md.bak-$STAMP"
  cp "$BUNDLE/claude/CLAUDE.md" "$HOME/.claude/CLAUDE.md" && ok "~/.claude/CLAUDE.md"
fi
for f in "$BUNDLE"/claude/agents/*.md; do
  [ -f "$f" ] || continue
  cp "$f" "$HOME/.claude/agents/" && ok "~/.claude/agents/$(basename "$f")"
done
if [ -f "$BUNDLE/claude/hooks/notify.mjs" ]; then
  cp "$BUNDLE/claude/hooks/notify.mjs" "$HOME/.claude/hooks/notify.mjs" && ok "~/.claude/hooks/notify.mjs"
  # settings.json에 선택창 알림 훅만 더함(다른 설정은 그대로).
  node - "$HOME/.claude/settings.json" <<'NODE'
const fs = require('fs')
const p = process.argv[2]
let s = {}
try { s = JSON.parse(fs.readFileSync(p, 'utf8')) } catch {}
s.hooks = s.hooks || {}
const list = s.hooks.PreToolUse = s.hooks.PreToolUse || []
const cmd = 'node "$HOME/.claude/hooks/notify.mjs" 2>/dev/null || true'
if (!JSON.stringify(list).includes('notify.mjs')) {
  list.push({ matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: cmd, timeout: 10 }] })
  fs.writeFileSync(p, JSON.stringify(s, null, 2) + '\n')
  console.log('  [완료] ~/.claude/settings.json에 선택창 알림 훅 추가')
} else console.log('  [완료] 선택창 알림 훅 이미 있음')
NODE
fi
# 메모: Claude Code는 프로젝트 경로의 영문·숫자 외 글자를 '-'로 바꾼 폴더를 씁니다.
ENCODED="$(cd "$REPO_DIR" && pwd -P | sed 's/[^A-Za-z0-9]/-/g')"
MEM="$HOME/.claude/projects/$ENCODED/memory"
if [ -d "$BUNDLE/claude/memory" ]; then
  mkdir -p "$MEM"
  for f in "$BUNDLE"/claude/memory/*.md; do
    [ -f "$f" ] || continue
    if [ -f "$MEM/$(basename "$f")" ]; then warn "메모 $(basename "$f") 이미 있음(덮어쓰지 않음)"; else cp "$f" "$MEM/"; fi
  done
  ok "메모 폴더: $MEM"
  if [ -d "$HOME/.claude/projects" ]; then
    OTHER="$(ls -d "$HOME"/.claude/projects/*money*check* 2>/dev/null | grep -v "/$ENCODED\$" | head -1)"
    [ -n "$OTHER" ] && warn "다른 이름의 프로젝트 폴더가 있음: $OTHER — Claude Code가 그 이름을 쓰면 메모를 그쪽에도 복사하세요"
  fi
fi

# ---------------------------------------------------------------------------
step "6. 패키지 설치"
( cd web && npm ci --no-audit --no-fund >/dev/null 2>&1 ) && ok "web npm ci" || { fail "web npm ci 실패 — cd web && npm ci 로 오류 확인"; exit 1; }
( cd supabase && npm ci --no-audit --no-fund >/dev/null 2>&1 ) && ok "supabase npm ci" || { fail "supabase npm ci 실패"; exit 1; }
( cd web && npx playwright install chromium >/dev/null 2>&1 ) && ok "Playwright chromium(화면 캡처용)" || warn "Playwright 브라우저 설치 실패 — 화면 캡처 스크립트만 영향"

# ---------------------------------------------------------------------------
step "7. 테스트"
WEB_RESULT="$(cd web && npx vitest run 2>&1 | grep -E 'Tests +[0-9]' | tail -1)"
DB_RESULT="$(cd supabase && npx vitest run 2>&1 | grep -E 'Tests +[0-9]' | tail -1)"
echo "  웹: $WEB_RESULT"
echo "  DB: $DB_RESULT"
case "$WEB_RESULT$DB_RESULT" in *failed*) fail "실패한 테스트가 있음";; *) ok "테스트 통과";; esac

# ---------------------------------------------------------------------------
if [ "$SKIP_IOS" = "0" ]; then
  step "8. iOS 시뮬레이터 빌드와 화면 캡처"
  BUILD_LOG="$(mktemp -t mc-ios-build)"
  if xcodebuild -project MoneyCheck.xcodeproj -target MoneyCheck -configuration Debug -sdk iphonesimulator \
       SYMROOT="$REPO_DIR/build" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build >"$BUILD_LOG" 2>&1; then
    ok "BUILD SUCCEEDED (경고 $(grep -cE '\.swift:[0-9]+:[0-9]+: warning' "$BUILD_LOG")개)"
    APP="$(ls -d "$REPO_DIR"/build/Debug-iphonesimulator/*.app 2>/dev/null | head -1)"
    DEVICE="$(xcrun simctl list devices available | grep -E 'iPhone 1[6-9] Pro( |\()' | head -1 | sed -E 's/^ *(.*) \(([0-9A-F-]{36})\).*/\2/')"
    [ -z "$DEVICE" ] && DEVICE="$(xcrun simctl list devices available | grep -E 'iPhone' | head -1 | sed -E 's/^ *(.*) \(([0-9A-F-]{36})\).*/\2/')"
    if [ -n "$APP" ] && [ -n "$DEVICE" ]; then
      xcrun simctl boot "$DEVICE" >/dev/null 2>&1
      xcrun simctl bootstatus "$DEVICE" -b >/dev/null 2>&1
      BID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")"
      xcrun simctl install "$DEVICE" "$APP" && xcrun simctl launch "$DEVICE" "$BID" >/dev/null
      sleep 4
      SHOT="$REPO_DIR/build/ios-first-launch.png"
      xcrun simctl io "$DEVICE" screenshot "$SHOT" >/dev/null 2>&1 && ok "첫 화면 캡처: $SHOT" || warn "캡처 실패"
      open -a Simulator >/dev/null 2>&1 || true
    else
      warn "앱 파일이나 아이폰 시뮬레이터를 찾지 못함 — Xcode → Settings → Components에서 iOS 시뮬레이터를 설치하세요"
    fi
  else
    fail "iOS 빌드 실패 — 로그: $BUILD_LOG"
    grep -E "error:" "$BUILD_LOG" | sort -u | head -20
  fi
fi

step "끝"
echo "저장소: $REPO_DIR ($(git branch --show-current))"
echo "다음: Claude Code를 이 폴더에서 열고 '이어서 해'라고 하면 PROGRESS.md부터 읽고 진행합니다."
echo "꾸러미 폴더($BUNDLE)에는 비밀값이 들어 있습니다. 설정이 끝났으면 지우세요."
