# MoneyCheck 서버·웹·아이폰 설정 안내

아이폰 앱과 웹이 같은 가계부를 쓰도록 Supabase(서버), Google 로그인, Vercel(웹 주소)을 연결하는 순서입니다.
메뉴 이름은 2026년 12월 기준입니다. 화면 문구가 조금 다르면 비슷한 이름의 메뉴를 찾으면 됩니다.

> 이 문서에는 실제 키가 없습니다. `<...>`로 표시된 곳에 자기 값을 넣으세요.
> 키를 GitHub에 올리거나 다른 사람에게 보내지 마세요. 웹 키는 `web/.env.local`(Git에 올라가지 않음)과 Vercel에만 넣습니다.

---

## 1. 준비물과 전체 순서

**준비물**
- Google 계정(Gmail) - Google Cloud 설정용. 가족들도 각자 Gmail 계정이 필요합니다.
- GitHub 계정(이 저장소가 올라가 있어야 함) - Vercel 배포용
- Mac + Xcode - 아이폰 앱 빌드용
- Node.js 20 이상 - 웹을 내 컴퓨터에서 실행해 볼 때

**먼저 할 일: 아이폰 데이터 백업**
새 버전 앱을 설치하기 **전에**, 지금 쓰는 아이폰 앱에서 **설정 → 수동 백업/복원 → 데이터 백업**을 눌러 백업 파일을 저장해 두세요(파일 앱이나 iCloud Drive).
업데이트 중 문제가 생겨도 이 파일로 되살릴 수 있습니다.

**전체 순서** (아래 번호 그대로 진행)
1. Supabase 프로젝트 만들기 → URL·키 복사 (2장)
2. SQL 실행으로 표·권한 만들기 (3장)
3. Google Cloud에서 로그인용 클라이언트 만들기 (4장)
4. Supabase에 Google 로그인 켜기 (5장)
5. Supabase 주소 허용 목록 설정 (6장)
6. 웹을 내 컴퓨터에서 실행해 보기 (7장, 선택)
7. Vercel 배포 → 웹 주소를 6장에 추가 (8장)
8. 아이폰 앱에 URL·키 넣고 빌드 (9장)
9. 가계부 만들고 가족 초대 (10장)

**값 메모장** - 진행하면서 아래 값을 메모해 두면 편합니다.

| 이름 | 예시 모양 | 어디서 얻나 |
|---|---|---|
| Project URL | `https://abcdefghijklmnop.supabase.co` | 2장 |
| project-ref | `abcdefghijklmnop` (URL의 앞부분) | 2장 |
| 공개 키 (Publishable 또는 anon) | `sb_publishable_...` 또는 `eyJ...` | 2장 |
| Google Client ID | `1234...apps.googleusercontent.com` | 4장 |
| Google Client Secret | `GOCSPX-...` | 4장 |
| Vercel 도메인 | `moneycheck-xxxx.vercel.app` | 8장 |

---

## 2. Supabase 프로젝트 만들기

1. https://supabase.com/dashboard 에 접속해 로그인(GitHub 계정으로 로그인 가능).
2. **New project** 클릭.
   - **Organization**: 기본값
   - **Project name**: `moneycheck` (아무 이름)
   - **Database Password**: **Generate a password**로 만들고 따로 보관(앱에는 쓰지 않음)
   - **Region**: **Northeast Asia (Seoul)** (`ap-northeast-2`). 지역을 큰 단위로 고르는 화면이면 Asia-Pacific을 고른 뒤 Seoul을 고릅니다.
   - **Create new project** 클릭 → 1~2분 기다림.
3. **Project URL과 공개 키 복사**
   - 프로젝트 화면 위쪽의 **Connect** 버튼을 누르면 URL과 키가 함께 보입니다.
   - 또는 왼쪽 아래 톱니바퀴 **Project Settings → API Keys**:
     - **Publishable key** (`sb_publishable_...`로 시작) - 이것을 "공개 키"로 씁니다.
     - 예전 프로젝트에는 **Legacy API Keys** 탭에 **anon / public** 키(`eyJ...`로 시작)가 있습니다. 이것도 쓸 수 있지만 Supabase가 없애는 중이라 Publishable key를 권합니다.
     - **secret** 키나 **service_role** 키는 **절대 앱·웹에 넣지 마세요.**
   - **Project URL**은 Connect 창, 또는 **Project Settings → Data API**(화면에 따라 General)에 있습니다. `https://<project-ref>.supabase.co` 모양입니다.

---

## 3. SQL 실행(표·권한·함수 만들기)

1. 왼쪽 메뉴 **SQL Editor** → **+** (New query / New SQL snippet).
2. 이 저장소의 `supabase/migrations/0001_init.sql` 파일을 메모장 등으로 열어 **전체**를 복사해 붙여넣기.
3. 오른쪽 아래 **Run** (또는 Ctrl+Enter / Cmd+Enter).
   - "destructive operation(삭제 작업)" 확인 창이 뜨면 **Run this query**를 누르세요. 정책을 다시 만들기 위한 `drop policy if exists` 때문이며 데이터는 지워지지 않습니다.
   - 아래에 **Success. No rows returned**가 나오면 성공입니다.
   - 이 SQL은 여러 번 실행해도 안전합니다.
4. 확인
   - **Table Editor**: `households`, `household_members`, `transactions`, `categories`, `payment_sources`, `monthly_configs`, `savings_accounts` 7개 표가 있고, 각 표에 RLS 사용 중 표시(자물쇠, "RLS enabled")가 있음.
   - **Authentication → Policies** (화면에 따라 **Database → Policies**): 데이터 표 5개에 각각 `_select`, `_insert`, `_update` 정책 3개, `households`·`household_members`에 `_select` 1개씩. delete 정책은 없는 것이 정상입니다.
   - **Database → Publications** → `supabase_realtime` 옆 테이블 수 클릭: 위 데이터 표 5개 + `household_members`가 켜져 있음.

### 그룹 기능 업데이트(0002)

그룹 기능이 들어간 웹·아이폰 새 버전을 배포하기 **전에 먼저** 해야 합니다(먼저 하지 않으면 새 버전에서 분류 저장이 실패합니다). 처음 설치하는 경우에도 위 `0001_init.sql` 다음에 이어서 실행하세요.

1. Supabase → **SQL Editor** → **+** (New query).
2. 이 저장소의 `supabase/migrations/0002_groups.sql` 파일 **전체**를 붙여넣고 **Run**. ("destructive operation" 확인 창이 뜨면 **Run this query**. 데이터는 지워지지 않습니다.)
3. **Success. No rows returned**가 나오면 성공입니다. 여러 번 실행해도 안전합니다.
4. 확인: **Table Editor**에 `payment_groups`, `group_budgets`, `household_settings` 표가 보이면 됩니다(`payment_sources` 표에는 `group_id` 열이 생깁니다).

나중에 `0001_init.sql`을 다시 실행했다면 `0002_groups.sql`도 꼭 다시 실행하세요(0001이 동기화 함수를 예전 모양으로 되돌립니다).

---

## 4. Google Cloud: 로그인 클라이언트 만들기

1. https://console.cloud.google.com 접속 → 위쪽 프로젝트 선택 → **새 프로젝트(New Project)** → 이름 `moneycheck` → **만들기**. 만든 프로젝트가 선택됐는지 확인.
2. 왼쪽 메뉴(☰) → **API 및 서비스 → OAuth 동의 화면** (새 화면 이름: **Google Auth Platform**). 처음이면 **시작하기(Get started)**:
   - **앱 정보**: 앱 이름 `MoneyCheck`, 사용자 지원 이메일 = 내 Gmail
   - **대상(Audience)**: **외부(External)** 선택. (Personal은 나 혼자만 로그인 가능해서 가족 공유가 안 됩니다.)
   - **연락처 정보**: 내 Gmail → 동의 → **만들기**
3. **대상(Audience)** 메뉴에서 둘 중 하나를 합니다.
   - **(권장, 가족만 쓸 때) 테스트 상태 유지 + 테스트 사용자 추가**: **테스트 사용자(Test users) → + Add users** → 나와 가족의 Gmail 주소 모두 입력 → 저장. 등록하지 않은 계정은 로그인 시 `access_denied` 오류가 납니다.
     (테스트 상태에서는 Google 쪽 승인이 7일마다 만료되지만, 앱은 로그인 후 Supabase 세션을 쓰므로 평소 사용에는 영향이 거의 없습니다. 다시 로그인할 때 Google 동의 화면이 또 나올 수 있습니다.)
   - **또는 앱 게시**: 게시 상태(Publishing status)의 **앱 게시(Publish app)** → 확인. 이메일·프로필 같은 기본 권한만 쓰므로 보통 별도 심사 없이 누구나 로그인할 수 있게 됩니다.
4. **데이터 액세스(Data Access)**: 기본으로 email·profile이 들어 있습니다. **범위 추가 또는 삭제(Add or remove scopes)**에서 `openid`를 체크해 추가하고 저장(Supabase 문서 권장).
5. **클라이언트(Clients)** → **+ 클라이언트 만들기(Create client)** (예전 화면: 사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID):
   - **애플리케이션 유형**: **웹 애플리케이션(Web application)**
   - **이름**: `MoneyCheck Supabase`
   - **승인된 JavaScript 원본**: 비워도 됩니다(넣는다면 `https://<vercel-domain>`, `http://localhost:5173`).
   - **승인된 리디렉션 URI** → **+ URI 추가**:
     `https://<project-ref>.supabase.co/auth/v1/callback`
     (5장의 Supabase Google 설정 화면에 나오는 **Callback URL**을 그대로 복사해 넣는 것이 가장 정확합니다.)
   - **만들기** → 뜨는 창의 **클라이언트 ID**와 **클라이언트 보안 비밀번호(Client secret)**를 복사해 메모. (Secret은 나중에 다시 볼 수 없을 수 있으니 바로 메모하세요.)

> 아이폰 앱도 이 "웹 애플리케이션" 클라이언트 하나로 충분합니다. 아이폰은 Supabase를 거쳐 로그인하므로 iOS용 클라이언트를 따로 만들 필요가 없습니다.

---

## 5. Supabase에 Google 로그인 켜기

1. Supabase 대시보드 → **Authentication → Sign In / Providers** (화면에 따라 **Authentication → Providers**).
2. 목록에서 **Google** 클릭.
   - **Enable Sign in with Google** 켜기
   - **Client IDs**: 4장의 클라이언트 ID
   - **Client Secret (for OAuth)**: 4장의 클라이언트 보안 비밀번호
   - 화면 아래 **Callback URL (for OAuth)** 값이 4장에 넣은 리디렉션 URI와 **완전히 같은지** 확인
   - **Save**

---

## 6. Supabase 주소 허용 목록

**Authentication → URL Configuration**

- **Site URL**: `https://<vercel-domain>` (예: `https://moneycheck-xxxx.vercel.app`)
  - 아직 Vercel 배포 전이면 임시로 `http://localhost:5173`을 넣고, 8장 배포 후 바꿉니다.
- **Redirect URLs** → **Add URL**로 하나씩 추가 후 저장:
  - `https://<vercel-domain>/**`
  - `http://localhost:5173/**`
  - `http://localhost:5173` (끝에 `/**` 없는 주소도 함께 넣어 두면 로컬 로그인 후 돌아오는 문제가 줄어듭니다)
  - `moneycheck://auth-callback` ← 아이폰 앱 로그인용. 빠뜨리면 아이폰 로그인 후 앱으로 돌아오지 못합니다.

---

## 7. 웹을 내 컴퓨터에서 실행(선택)

1. `web/.env.example` 파일을 같은 폴더에 `web/.env.local` 이름으로 복사.
2. `web/.env.local`을 열어 값 입력:
   ```
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<2장의 공개 키(Publishable 또는 anon)>
   ```
3. 터미널에서:
   ```
   cd web
   npm install
   npm run dev
   ```
4. 브라우저에서 http://localhost:5173 → Google 로그인 확인.

---

## 8. Vercel 배포(웹 주소 만들기)

1. https://vercel.com 에 GitHub 계정으로 로그인.
2. **Add New… → Project** → GitHub 저장소 목록에서 이 저장소 **Import**.
   (저장소가 안 보이면 **Adjust GitHub App Permissions**로 접근 권한을 줍니다.)
3. **Configure Project** 화면:
   - **Root Directory**: **Edit** → `web` 선택
   - **Framework Preset**: **Vite** (자동으로 잡히지 않으면 직접 선택)
   - **Environment Variables** 펼치기 → 2개 추가:
     - `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co`
     - `VITE_SUPABASE_ANON_KEY` = 2장의 공개 키
   - **Deploy**
4. 완료되면 **Continue to Dashboard** → **Domains**에 보이는 주소(예: `moneycheck-xxxx.vercel.app`)가 Vercel 도메인입니다.
5. **6장으로 돌아가** Site URL을 `https://<vercel-domain>`으로 바꾸고, Redirect URLs에 `https://<vercel-domain>/**`가 있는지 확인.
6. 나중에 환경 변수를 바꾸면 Vercel **Settings → Environment Variables**에서 고친 뒤 **Deployments → (최근 배포) ⋯ → Redeploy** 해야 반영됩니다.

---

## 9. 아이폰 앱 설정

1. Mac에서 `MoneyCheck.xcodeproj`를 Xcode로 열기.
2. `MoneyCheck/Services/SupabaseConfig.swift` 파일에서 자리표시자 두 곳에 값 붙여넣기:
   - `url` → `https://<project-ref>.supabase.co`
   - `anonKey` → 2장의 공개 키 (웹과 같은 값)
3. 아이폰을 연결하고 Xcode에서 실행(▶) 또는 평소 방식대로 빌드·설치.
4. 앱 **설정 → 계정 및 가족 공유 → Google로 로그인**.
   - 값을 안 넣으면 이 화면에 "설정 필요"만 나오고, 앱은 지금처럼 기기 안에서만 동작합니다.

> 이 파일에 키를 넣은 채로 GitHub에 올리지 않도록 주의하세요. 공개 키라도 저장소가 공개라면 노출됩니다(데이터는 로그인+권한으로 보호되지만 습관적으로 피하는 것이 좋습니다).

---

## 10. 첫 사용

1. **가계부를 만드는 사람(1명)**: 아이폰 또는 웹에서 Google 로그인 → **가계부 만들기** → 이름 입력.
   - 아이폰에서 만들면 그 아이폰의 기존 내역이 새 가계부로 올라갑니다.
2. 같은 화면에서 **초대 코드 발급** → 8자리 코드(예: `A1B2C3D4`)를 가족에게 전달. 코드는 **7일 동안** 유효하고, 새로 발급하면 이전 코드는 못 씁니다.
3. **가족**: 자기 기기(아이폰 앱 또는 웹)에서 **자기 Google 계정**으로 로그인 → **초대 코드 입력** → 참여.
   - 아이폰에서 **처음** 참여하면 "이 기기의 N건이 합쳐집니다" 안내가 나옵니다. 그 기기에 있던 내역이 공유 가계부에 **합쳐집니다**(지워지지 않음). 합치기 싫은 내역이 있으면 참여 전에 정리하세요. 합치기는 기기마다 처음 한 번만 일어납니다.
   - 4장에서 테스트 상태로 뒀다면 가족 Gmail이 테스트 사용자로 등록돼 있어야 합니다.
4. **설정 → 결제수단 관리**에서 **신용카드 / 체크카드 / 현금** 빠른 추가 버튼으로 결제수단을 만듭니다. 그 밖의 결제수단은 오른쪽 위 **+** 버튼으로 직접 추가합니다. 한 사람이 만들면 가족 모두에게 보입니다.
5. 메인 화면 위쪽 결제수단 칩으로 달력에 보일 결제수단을 고릅니다(기기마다 따로 저장).

**계정·가계부를 바꿀 때 알아 둘 것(계정마다 따로)**
- 아이폰에서 **로그아웃**하거나 **가계부 나가기**를 하면 그 가계부 내역을 아이폰에서 지웁니다. 서버에는 그대로 있어서 다시 로그인하면 받아옵니다. 서버에 아직 안 올라간 변경은 먼저 올리고, 인터넷이 끊겨 못 올리면 한 번 더 묻습니다.
- **영수증 사진은 아이폰에만** 저장돼 있어 로그아웃·나가기 때 함께 지워집니다(수동 백업 파일에도 사진은 들어가지 않습니다).
- 다른 Google 계정으로 로그인하면 그 계정의 가계부만 보입니다. 웹도 로그아웃하면 브라우저에 저장된 내역을 지웁니다.
- 가계부에 **혼자 남은 상태에서 나가면** 그 가계부에 다시 들어올 방법이 없습니다. 먼저 **수동 백업**을 해 두세요.
- 한 번 **삭제한 내역은 백업 파일로 복원해도 다시 살아나지 않습니다**(여러 기기에서 지운 내역이 되살아나는 것을 막기 위한 규칙).

---

## 11. 문제 해결

| 증상 | 원인과 해결 |
|---|---|
| Google 화면에 **오류 400: redirect_uri_mismatch** | 4장 **승인된 리디렉션 URI**가 5장 **Callback URL**과 다릅니다. `https://<project-ref>.supabase.co/auth/v1/callback`을 글자 하나 틀리지 않게(끝에 `/` 없음, `https`) 다시 넣고 저장. 반영까지 몇 분 걸릴 수 있습니다. |
| Google 화면에 **access_denied** / "앱이 테스트 중이며 승인된 테스터만…" | 그 Gmail이 4장 **테스트 사용자**에 없습니다. 추가하거나 앱을 게시하세요. |
| 로그인 후 엉뚱한 주소(localhost 등)로 이동하거나 "redirect not allowed" | 6장 **Site URL / Redirect URLs** 확인. 웹은 `https://<vercel-domain>/**`, 아이폰은 `moneycheck://auth-callback`이 있어야 합니다. |
| 초대 코드 입력 시 **코드가 올바르지 않음**(invalid_code) | 오타이거나, 그 뒤에 새 코드가 발급돼 이전 코드가 무효가 됐습니다. 최신 코드를 다시 받으세요. |
| 초대 코드 **만료**(expired_code) | 발급 후 7일이 지났습니다. 가계부 주인이 새 코드를 발급하세요. |
| **이미 가계부가 있음**(already_member) | 한 계정은 가계부 1개만 가질 수 있습니다. 웹에서는 설정 → 계정 및 가족 공유의 "초대 코드로 다른 가계부에 참여"로 바로 옮길 수 있고, 아이폰에서는 먼저 **가계부 나가기**를 한 뒤 초대 코드로 참여하세요. |
| 동기화가 안 됨 | 아이폰: **설정 → 계정 및 가족 공유**의 상태 표시(오프라인/오류 내용)와 **지금 동기화** 버튼. 웹: 화면의 동기화 상태 표시. 서버 쪽: Supabase 대시보드 **Logs**(왼쪽 메뉴 **Logs & Analytics** → **API** / **Postgres** / **Auth**)에서 빨간 오류 확인. |
| 웹에서 내역이 안 보이고 로그인만 반복 | Vercel 환경 변수 2개가 맞는지 확인 후 **Redeploy**. |
| 아이폰 **홈 화면에 추가**한 웹앱에서 Google 로그인 | 홈 화면 웹앱은 Safari와 따로 동작해서 로그인 창이 Safari로 열리거나 로그인 후 돌아오지 않을 수 있습니다. **실제 아이폰에서 꼭 확인**하세요. 안 되면 Safari에서 웹 주소로 직접 쓰거나 아이폰 앱을 쓰세요. |

**처음부터 다시 하고 싶을 때**: SQL은 다시 실행해도 데이터가 지워지지 않습니다. 데이터를 지우는 작업은 Supabase에서 직접 해야 하므로 신중히 하세요(지우기 전 아이폰 백업 권장).

---

## 12. 영수증 AI 인식 설정

로그인한 상태에서 영수증·카드 내역·가계부 앱 캡처 사진을 고르면, 사진을 서버(`/api/ocr`)로 보내 Claude가 내역을 읽습니다(웹과 아이폰 모두).
설정하지 않았거나, 로그인하지 않았거나(데모 모드 포함), 서버 호출이 실패하면 지금처럼 **기기 안에서** 인식합니다. 사진은 인식에만 쓰이고 서버에 저장하지 않습니다.
사용한 만큼 Anthropic에 요금이 나가므로 아래 2번의 월 한도를 꼭 걸어 두세요.

1. https://console.anthropic.com 에 가입하고 로그인.
2. **Settings → Limits**에서 **월 사용 한도(Spend limit)** 를 원하는 금액으로 정합니다. 한도에 닿으면 AI 인식이 멈추고 앱은 기기 안 인식으로 넘어갑니다. **Settings → Billing**에서 결제 수단과 충전(크레딧)도 확인하세요.
3. **Settings → API Keys → Create Key** → 이름(예: `moneycheck-ocr`)을 넣고 만든 뒤, 화면에 한 번만 보이는 키(`sk-ant-...`)를 복사합니다.
4. Vercel 프로젝트 → **Settings → Environment Variables**에 추가합니다. 환경은 **Production**과 **Preview**를 체크합니다.

   | 이름 | 값 |
   |---|---|
   | `ANTHROPIC_API_KEY` | 3번에서 복사한 키 |
   | `SUPABASE_URL` | `VITE_SUPABASE_URL`과 같은 값 |
   | `SUPABASE_PUBLISHABLE_KEY` | `VITE_SUPABASE_ANON_KEY`와 같은 값(공개 키) |
   | `CLAUDE_OCR_MODEL` (선택) | 기본값 `claude-haiku-5-5`(실측으로 결정, `docs/model-benchmark.md`). 가격표처럼 애매한 사진까지 읽게 하려면 `claude-opus-5-5`(장당 약 17.5원) |
   | `CLAUDE_OCR_EFFORT` (선택) | `low` / `medium` / `high` 중 하나, 기본값 `medium`(낮을수록 빠르고 저렴, 높을수록 꼼꼼) |
   | `CLAUDE_OCR_FALLBACKS` (선택) | `off`로 두면 거절 시 다른 모델로 다시 시도하는 기능을 끕니다. 보통은 넣지 않습니다. |

   `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY`가 없으면 서버는 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` 값을 대신 씁니다.
5. **Deployments → (최근 배포) ⋯ → Redeploy**로 다시 배포해야 반영됩니다.
6. 확인: 웹에서 로그인 → 영수증 버튼 → 사진 선택 → "AI가 사진을 읽는 중"이 보이면 정상입니다. "AI 인식에 실패해 기기 안에서 인식했어요"가 뜨면 Vercel **Logs**에서 `[ocr]`로 시작하는 줄을 확인하세요.

> **API 키는 Vercel 환경 변수에만** 넣습니다. `web/.env.local`·`web/.env`에 넣지 마세요. 특히 `VITE_`로 시작하는 이름에 넣으면 브라우저로 그대로 공개됩니다. 아이폰 앱(`SupabaseConfig.swift` 등)에도 넣지 않습니다. 아이폰 앱은 웹 주소(`MoneyCheck/Services/CloudOCRService.swift`의 `AppConfig.webBaseURL`, 기본 `https://mnck.vercel.app`)의 `/api/ocr`을 로그인 토큰으로 부릅니다. 웹 주소가 다르면 이 값을 바꾸세요.
>
> 키가 새어 나갔다고 생각되면 Anthropic Console에서 그 키를 **삭제(Disable/Delete)** 하고 새 키로 바꾼 뒤 Redeploy 하세요.

**내 컴퓨터에서 시험할 때**: `npm run dev`(Vite)는 `/api`를 실행하지 않아서 웹은 자동으로 기기 안 인식을 씁니다. 서버까지 시험하려면 4번 환경 변수에 **Development**도 체크한 뒤 `cd web` → `npx vercel link` → `npx vercel dev`를 씁니다(`vercel dev`가 Development 값을 직접 받아 쓰므로 키를 파일로 저장할 필요가 없습니다).

**제한**: 한 번에 사진 5장까지, 사진은 앱이 긴 변 1600px JPEG로 줄여서 보냅니다(서버는 긴 변 2000px 넘는 사진을 거절). 아주 긴 스크롤 캡처는 글자가 작아져 잘 못 읽을 수 있으니 나눠서 캡처하세요. 사용 한도는 아래 12-1을 보세요.

### 12-1. AI 사용량 기록과 한도(0003)

AI 인식 1장마다 사용자·가계부·모델·토큰 수·비용(원)을 `ai_usage` 표에 기록하고, 이 기록으로 한도를 셉니다. 서버가 재시작되거나 여러 개 떠도 한도가 유지됩니다. 한도를 넘으면 "오늘 쓸 수 있는 AI 인식 20장을 다 썼어요. … 기기 안에서 인식했어요."처럼 안내하고 기기 안 인식으로 넘어갑니다.

**적용 순서(순서가 틀리면 AI 인식이 꺼지고 기기 안 인식만 동작합니다)**

1. Supabase → **SQL Editor** → `supabase/migrations/0003_ai_usage.sql` 내용을 붙여 넣고 **Run**. 다시 실행해도 안전합니다.
2. 확인: **Table Editor**에 `ai_usage` 표가 보이면 됩니다.
3. Supabase → **Project Settings → API Keys** → **Secret keys**의 키(`sb_secret_...`)를 복사해 Vercel 환경 변수 `SUPABASE_SECRET_KEY`로 추가합니다(**Production**과 **Preview**). 이 키는 모든 데이터에 접근할 수 있으므로 **Vercel 환경 변수에만** 넣고, `VITE_`로 시작하는 이름이나 파일·앱에는 절대 넣지 마세요.
4. 새 코드를 main에 올리거나 **Redeploy** 합니다.
5. 확인: AI 인식을 한 번 쓴 뒤 Table Editor의 `ai_usage`에 `success` 행이 생기면 정상입니다.

**한도 기본값**(서버 코드 `web/api/_lib/aiConfig.ts` 한 곳)

| 항목 | 기본값 |
|---|---|
| 한 사람 하루 / 한 달 | 20장 / 150장 |
| 가계부(가족 합산) 하루 / 한 달 | 40장 / 300장 |
| 한 사람 하루 시도(실패 포함) | 60회 |
| 서비스 전체 하루 비용 | 5,000원 (호출 전에는 최악 비용으로 잡았다가 끝나면 실제 비용으로 바뀜) |
| 순간 폭주 | 한 사람 10분에 20번 |

바꾸려면 Vercel 환경 변수를 추가하고 Redeploy 합니다(필요한 항목만 적으면 나머지는 기본값).

| 이름 | 예시 | 설명 |
|---|---|---|
| `AI_LIMITS` | `{"userDailyImages":30,"globalDailyCostKrw":10000}` | 한도 일부 바꾸기. 키: `userDailyImages`, `userMonthlyImages`, `householdDailyImages`, `householdMonthlyImages`, `userDailyAttempts`, `globalDailyCostKrw`. 값을 `null`로 주면 그 한도를 끔 |
| `AI_OCR_DISABLED` | `1` | AI 인식을 즉시 끔(모두 기기 안 인식) |
| `AI_KRW_PER_USD` | `1330` | 비용(원) 계산 환율 |

모델별 단가는 `web/api/_lib/pricing.ts` 한 곳에 있습니다. 모델별 정확도·비용 비교는 `docs/model-benchmark.md`를 보세요(`cd web` → `node scripts/model-benchmark.mjs --dry-run`으로 예상 비용 확인, `--yes`로 실제 실행. 유료 호출입니다).
