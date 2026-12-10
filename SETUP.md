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
10. 영수증 AI 인식 켜기 (12장, 선택)
11. 외부에 공개하기 전: 약관·계정 삭제·AI 동의 적용, Apple 로그인, 만 14세 미만 법정대리인 동의 (13장)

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
| `AI_CONSENT_REQUIRED` | `off` | AI 이용 동의 확인을 끔(기본은 켜짐, 13장) |

모델별 단가는 `web/api/_lib/pricing.ts` 한 곳에 있습니다. 모델별 정확도·비용 비교는 `docs/model-benchmark.md`를 보세요(`cd web` → `node scripts/model-benchmark.mjs --dry-run`으로 예상 비용 확인, `--yes`로 실제 실행. 유료 호출입니다).

---

## 13. 외부 공개 준비: 약관·탈퇴·AI 동의·Apple 로그인

이 버전에 들어간 것:
- 웹 `/privacy`(개인정보처리방침), `/terms`(이용약관) 페이지와 로그인 화면·설정의 링크
- AI 인식 동의: 처음 AI 인식을 쓸 때 동의 창이 뜨고, 서버(`user_consents` 표)에 기록합니다. 동의하지 않은 사용자의 사진은 서버가 거절(403 `consent_required`)하고 앱은 기기 안 인식을 씁니다.
- 계정 삭제(웹·아이폰 **설정 → 계정 및 가족 공유 → 계정 삭제**): 내 계정만 지우고, 가족이 남아 있으면 가계부와 내역은 가족에게 그대로 남습니다. 마지막 1명이면 가계부와 내역을 모두 지웁니다. 소유자가 나가면 가장 먼저 들어온 가족이 소유자가 됩니다.
- **가계부 나가기**도 같은 규칙입니다: 마지막 1명이 나가면 가계부를 서버에서 지우고, 소유자가 나가면 가장 먼저 들어온 가족이 소유자가 됩니다.
- Apple 로그인: 코드만 준비돼 있고 버튼은 숨겨 둡니다(13-5).
- 만 14세 미만 법정대리인 동의: 로그인할 때 만 14세 이상인지 묻고, 만 14세 미만은 보호자가 동의한 뒤 받은 자녀 초대 코드로만 가입합니다(0005, 13-7).

### 13-1. 적용 순서

**아래 순서를 꼭 지키세요.**

1. Supabase → **SQL Editor** → `supabase/migrations/0004_account_consent.sql` **전체**를 붙여 넣고 **Run**. 다시 실행해도 안전합니다.
2. 13-2의 확인 쿼리로 표·함수·권한을 확인합니다.
3. 새 코드를 main에 올려 배포합니다. 웹과 서버(`/api`)가 함께 배포되므로 동의 화면과 서버의 동의 확인이 같이 나갑니다.
4. 아이폰 앱 새 버전을 빌드해 설치합니다.

0005(만 14세 미만 동의)도 함께 적용한다면 1번 뒤에 13-7의 순서를 따릅니다(0004 → 0005를 모두 실행한 뒤 배포).

순서가 틀리면 생기는 일:
- 1번 전에 3번을 하면: 동의 저장과 계정 삭제가 실패합니다(서버에 함수가 없음).
- 3번 전에 4번을 하면: 아이폰의 계정 삭제가 실패합니다(웹 서버에 `/api/account-delete`가 아직 없음).
- 3번 뒤 아직 업데이트하지 않은 **예전 아이폰 앱**은 서버가 403으로 거절해 AI 인식 대신 기기 안 인식을 씁니다. 새 버전을 설치하고 동의하면 다시 AI 인식을 씁니다.
- 지금 쓰고 있는 사용자도 모두 **한 번은 동의**해야 AI 인식을 씁니다.

동의 확인을 잠시 미루려면 Vercel 환경 변수 `AI_CONSENT_REQUIRED` = `off`를 넣고 **Redeploy** 하세요. 다시 켜려면 이 변수를 지우고 Redeploy 합니다.

> 나중에 `0001_init.sql`이나 `0003_ai_usage.sql`을 다시 실행했다면 `0004_account_consent.sql`도 꼭 다시 실행하세요. 0001·0003이 `leave_household`, `join_household`, `ai_usage_reserve`를 예전 모양(동의 확인 없음, 빈 가계부를 남김)으로 되돌립니다. 0005를 적용했다면 0004 다음에 0005도 다시 실행하세요(13-7).

### 13-2. 확인 쿼리

SQL Editor에서 하나씩 실행합니다. 모두 읽기만 하는 쿼리입니다.

```sql
-- 1) 동의 표: true
select to_regclass('public.user_consents') is not null as consents_table;

-- 2) 함수와 실행 권한: 8줄
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('service_role', p.oid, 'execute')  as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_ai_consent', 'set_ai_consent', 'mc_delete_account_data',
                     'mc_delete_household_if_empty', 'mc_promote_owner_if_none',
                     'ai_usage_reserve', 'leave_household', 'join_household')
 order by 1;

-- 3) 동의 표 정책: user_consents_select / SELECT / {authenticated} 한 줄
select policyname, cmd, roles from pg_policies where tablename = 'user_consents';

-- 4) 동의 표 권한: authenticated는 SELECT만
select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'user_consents'
 order by 1, 2;
```

2)의 기대값:

| 함수 | anon | authenticated | service_role |
|---|---|---|---|
| `my_ai_consent`, `set_ai_consent` | false | **true** | true |
| `leave_household`, `join_household` | false | **true** | true |
| `mc_delete_account_data`, `mc_delete_household_if_empty`, `mc_promote_owner_if_none` | false | **false** | true |
| `ai_usage_reserve` | false | **false** | true |

`authenticated`가 표와 다르거나, 같은 이름이 두 줄 이상 나오면 0004를 다시 실행하세요.

**멤버가 없는 가계부(선택)**: 0004 전에는 마지막 멤버가 나가도 가계부가 서버에 남았습니다. 그때 남은 가계부를 확인하는 쿼리입니다.

```sql
select h.id, h.name, h.created_at
  from public.households h
 where not exists (select 1 from public.household_members m where m.household_id = h.id)
 order by h.created_at;
```

지우지 않아도 앱 동작에는 문제가 없습니다. 지우면 **그 가계부의 내역·분류·예산이 모두 영구 삭제**되고 되살릴 수 없습니다. 지우려면 위 목록의 가계부가 정말 아무도 쓰지 않는 것인지 확인한 뒤 아래 주석을 풀어 실행하세요.

```sql
-- 주의: 되돌릴 수 없습니다. 위 목록을 확인한 뒤에만 실행하세요.
-- delete from public.households h
--  where not exists (select 1 from public.household_members m where m.household_id = h.id);
```

### 13-3. 배포 후 확인

웹(`https://<vercel-domain>`)에서:
1. `/privacy`, `/terms` 주소가 열리는지 확인합니다. 로그인 화면과 **설정 → 개인정보 및 약관**에도 링크가 있습니다.
2. 로그인 → 영수증 버튼 → 사진 선택 → **동의 창이 한 번** 뜨는지 확인합니다. 동의하면 AI 인식이 진행되고, 다음부터는 묻지 않습니다.
3. SQL Editor에서 `select * from user_consents;` → 내 행이 있고 `revoked_at`이 비어 있어야 합니다.
4. **설정 → 개인정보 및 약관 → AI 영수증 인식**을 끕니다 → 같은 쿼리에서 `revoked_at`에 시각이 들어가면 정상입니다. (아이폰은 **설정 → 계정 및 가족 공유**의 같은 스위치)

계정 삭제는 **테스트용 계정으로만** 확인합니다. 실제로 쓰는 계정으로 하면 되돌릴 수 없습니다. (Google 테스트 상태라면 테스트 계정 Gmail도 4장 테스트 사용자에 추가)
1. 테스트 계정으로 로그인 → 가계부 만들기 → 내역 몇 개 입력 → AI 인식 한 번 사용.
2. 삭제 전에 SQL Editor에서 테스트 계정의 user id와 가계부 id를 적어 둡니다.
   ```sql
   select user_id, household_id from public.household_members where email = '<테스트 계정 이메일>';
   select count(*) from public.ai_usage where user_id = '<user id>';
   ```
3. 웹 **설정 → 계정 및 가족 공유 → 계정 삭제** → "계정 삭제" 입력 → 삭제.
4. 확인:
   ```sql
   select count(*) from public.household_members where user_id = '<user id>';  -- 0
   select count(*) from public.user_consents     where user_id = '<user id>';  -- 0
   select count(*) from public.households        where id = '<household id>';  -- 0 (혼자였던 가계부)
   select count(*) from public.transactions      where household_id = '<household id>';  -- 0
   select count(*) from public.ai_usage          where user_id = '<user id>';  -- 0 (기록은 남고 사용자 연결만 끊김)
   ```
   - **Authentication → Users** 목록에서 테스트 계정이 사라졌는지 확인합니다.
   - AI 사용량 기록은 지우지 않고 `user_id`, `household_id`만 비웁니다(비용 집계용). 2번에서 센 건수만큼 `select count(*) from public.ai_usage where user_id is null;`이 늘어나 있으면 정상입니다.
5. (선택) 테스트 계정 2개로 같은 가계부에 들어간 뒤 한 명을 삭제하면, 가계부와 내역은 남고 남은 사람이 소유자가 되는지 확인합니다.

### 13-4. 약관 빈칸 채우기

`web/src/legal/operator.ts`의 두 값은 지금 이렇게 들어가 있습니다(2026-12-09).
- `contactEmail`: `'연락처 준비 중'` — 문의 이메일이 정해지지 않아 처리방침·약관·`/support`에 이 문구가 보입니다. **이메일을 정하면 이 값을 바꾸고 배포하세요.** 개인정보 보호책임자의 연락처는 법으로 밝혀야 하고, App Store 지원 URL(`https://mnck.vercel.app/support`)도 실제 연락처가 보여야 하므로 외부 홍보·App Store 제출 전에 꼭 채웁니다.
- `effectiveDate`: `'2026-12-09'` — 시행일(공개일). 처리방침·약관 내용을 바꿔 다시 배포할 때는 그 배포일로 바꿉니다.

그 밖에 공개 전에 확인할 것(사업자 정보, 국외 이전 근거, 법정대리인 확인 방법의 전문가 검토 등)은 `docs/legal-notes.md`의 "3. 공개 전 확인할 것" 목록을 보세요. 처리방침·약관은 초안이며 **법률 자문이 아닙니다.** 공개 전에 전문가 검토를 받으세요.

### 13-5. Apple 로그인 켜기 (유료 Apple Developer Program 가입 후에만)

무료 개인 팀은 Apple 로그인 권한으로 서명할 수 없어서, 지금은 버튼을 숨겨 두었습니다. 가입(연 $99)을 마친 뒤 아래 순서로 켭니다.

**값 메모장**

| 이름 | 예시 모양 | 어디서 얻나 |
|---|---|---|
| Team ID | `ABCDE12345` | developer.apple.com → Account → Membership details |
| Services ID | `com.juseok.Money-Check.web` | 2번 |
| Key ID | `XYZ9876543` | 3번 |
| .p8 키 파일 | `AuthKey_XYZ9876543.p8` | 3번 |

1. **App ID에 Apple 로그인 켜기**: https://developer.apple.com/account → **Certificates, Identifiers & Profiles → Identifiers** → `com.juseok.Money-Check`(없으면 **+ → App IDs**로 이 번들 ID를 만듦) → **Capabilities**에서 **Sign in with Apple** 체크 → **Save**.
2. **Services ID 만들기**(웹 로그인용): **Identifiers → + → Services IDs** → Identifier 예: `com.juseok.Money-Check.web` → 만든 뒤 열어서 **Sign in with Apple** 체크 → **Configure**:
   - **Primary App ID**: `com.juseok.Money-Check`
   - **Domains and Subdomains**: `<project-ref>.supabase.co`
   - **Return URLs**: `https://<project-ref>.supabase.co/auth/v1/callback`
   - **Next → Done → Continue → Save**
3. **Key 만들기**: **Keys → +** → 이름(예: `MoneyCheck Sign in with Apple`) → **Sign in with Apple** 체크 → **Configure**에서 Primary App ID `com.juseok.Money-Check` → **Continue → Register → Download**.
   - `.p8` 파일은 **한 번만** 내려받을 수 있습니다. **저장소 폴더 밖**(예: 개인 문서 폴더)에 보관하세요. GitHub에 올리면 안 됩니다.
   - 화면의 **Key ID**를 메모합니다.
4. **Supabase에 넣을 비밀값(JWT) 만들기**: 저장소 폴더에서
   ```
   node web/scripts/apple-client-secret.mjs --team-id <Team ID> --key-id <Key ID> --client-id <Services ID> --key-file <.p8 파일 경로>
   ```
   화면에 나온 긴 문자열(JWT)을 복사합니다. 만료일도 함께 나옵니다.
5. **Supabase에 Apple 로그인 켜기**: **Authentication → Sign In / Providers → Apple**
   - **Enable Sign in with Apple** 켜기
   - **Client IDs**: `<Services ID>,com.juseok.Money-Check` (**Services ID를 맨 앞**에, 쉼표로 구분, 띄어쓰기 없이)
   - **Secret Key (for OAuth)**: 4번의 JWT
   - **Save**
   > **이 비밀값은 6개월마다 만료됩니다.** 만료되면 웹 Apple 로그인이 멈추니, 만료 전에 4번을 다시 실행해 새 값으로 바꾸세요. 달력에 알림(예: 5개월 뒤)을 걸어 두기를 권합니다.
6. **Vercel 환경 변수**(**Production**과 **Preview**) → 추가 후 **Redeploy**:

   | 이름 | 값 |
   |---|---|
   | `APPLE_TEAM_ID` | Team ID |
   | `APPLE_KEY_ID` | Key ID |
   | `APPLE_PRIVATE_KEY` | `.p8` 파일 내용 전체(`-----BEGIN PRIVATE KEY-----`부터 `-----END PRIVATE KEY-----`까지, 여러 줄 그대로 붙여 넣어도 됨) |
   | `APPLE_CLIENT_ID_IOS` | `com.juseok.Money-Check` |
   | `APPLE_CLIENT_ID_WEB` | Services ID |
   | `VITE_APPLE_SIGN_IN` | `1` (로그인 화면에 "Apple로 계속하기" 표시) |

   `APPLE_*` 값은 계정 삭제 때 Apple 연결을 끊는 데 씁니다. 없어도 계정 삭제는 되지만 Apple 연결은 사용자가 직접 끊어야 합니다. `APPLE_PRIVATE_KEY`는 비밀값이라 `VITE_`로 시작하는 이름이나 파일·앱에 넣지 마세요.
7. **아이폰 앱**:
   - 권한 파일 연결: `MoneyCheck.xcodeproj/project.pbxproj`의 MoneyCheck 타깃 **Debug**와 **Release** 설정에 `CODE_SIGN_ENTITLEMENTS = MoneyCheck.entitlements;`를 넣습니다. 또는 Xcode → MoneyCheck 타깃 → **Signing & Capabilities → + Capability → Sign in with Apple**을 추가한 뒤 권한 파일을 저장소 루트의 `MoneyCheck.entitlements`로 지정합니다.
   - `MoneyCheck/Services/CloudOCRService.swift`의 `AppConfig.appleSignInEnabled`를 `true`로 바꿉니다.
   - 서명한 빌드를 **실기기**에 설치해 확인합니다. 서명 없는 시뮬레이터 빌드(CI 빌드 포함)에서는 Apple 로그인을 시험할 수 없습니다.
8. 확인: 웹 로그인 화면에 "Apple로 계속하기", 아이폰 **설정 → 계정 및 가족 공유**에 Apple 로그인 버튼이 보이고, 로그인 후 Supabase **Authentication → Users**에 Provider가 apple인 사용자가 생기면 정상입니다.

**같은 사람의 Google·Apple 계정**: 이메일이 같으면 Supabase가 자동으로 한 계정으로 연결합니다(같은 가계부가 보임). Apple 로그인에서 **이메일 가리기**를 고르면 다른 이메일로 들어오므로 **별도 계정**이 됩니다. 이때는 초대 코드로 같은 가계부에 참여하면 됩니다.

### 13-6. 주의

- 사용자를 Supabase 대시보드(**Authentication → Users → Delete user**)에서 직접 지우면 가계부 정리(마지막 멤버면 가계부 삭제, 소유자 넘기기)가 **일어나지 않습니다.** 계정 삭제는 앱의 **계정 삭제**로 하세요.
- App Store 심사 제출 시 심사 메모에 계정 삭제 위치를 적습니다: **설정 → 계정 및 가족 공유 → 계정 삭제**.
- 심사 제출 준비: 개인정보 매니페스트는 `MoneyCheck/PrivacyInfo.xcprivacy`, App Store Connect 개인정보 라벨 답안은 `docs/app-store-privacy-label.md`, 연령 등급·심사 메모·체크리스트는 `docs/app-store-submission.md`에 있습니다.

### 13-7. 만 14세 미만 법정대리인 동의(0005)

이 버전에 들어간 것:
- 로그인 화면이 먼저 "만 14세 이상인가요?"를 묻습니다. 만 14세 미만을 고르면 보호자에게 받은 **자녀 초대 코드 10자리**를 넣어야 로그인할 수 있습니다.
- 보호자(만 14세 이상 확인 + 가계부 구성원)는 웹 **설정 → 계정 및 가족 공유 → 자녀 계정 → 자녀 추가**에서 동의합니다 → 보호자 계정 이메일로 확인 메일이 갑니다 → 메일의 링크를 누르면 동의가 끝나고 초대 코드(7일, 1회용)가 나옵니다. 아이폰의 **자녀 계정** 메뉴는 이 웹 화면으로 연결합니다.
- 자녀는 보호자의 가계부 구성원이 됩니다. 자녀는 초대 코드 만들기·다른 가계부 참여·가계부 나가기를 할 수 없고(계정 삭제는 가능), AI 영수증 인식은 보호자가 켜고 끕니다.
- **동의 철회 = 자녀 계정 즉시 삭제**입니다. 자녀가 적은 내역은 가계부에 남습니다.
- 열린 자녀(동의 진행 중이거나 사용 중)가 있는 보호자는 가계부 나가기·다른 가계부로 옮기기·계정 삭제를 할 수 없습니다(`guardian_has_children`). 먼저 자녀 계정 화면에서 동의를 철회해야 합니다.

**적용 순서** (꼭 지키세요)

1. 0004가 적용돼 있는지 확인합니다(13-1, 13-2).
2. Supabase → **SQL Editor** → `supabase/migrations/0005_child_consent.sql` **전체**를 붙여 넣고 **Run**. 다시 실행해도 안전합니다.
3. 아래 확인 쿼리로 표·함수·권한을 확인합니다.
4. Resend를 설정하고(아래) Vercel 환경 변수를 넣습니다.
5. 새 코드를 main에 올려 배포합니다(웹과 서버 `/api`가 함께 나감).
6. 아이폰 앱 새 버전을 빌드해 설치합니다.

순서가 틀리면 생기는 일:
- 2번 전에 5번을 하면: 연령 확인 함수가 없어 앱은 연령 확인을 건너뛰고(다음 실행 때 다시 시도), 자녀 계정 화면과 자녀 가입은 오류가 납니다(서버 함수는 503).
- 2번 뒤 5번 전까지(그리고 아직 업데이트하지 않은 **예전 아이폰 앱**): 연령 확인을 하지 않은 사용자는 가계부를 새로 만들거나 초대 코드로 참여할 수 없습니다(`age_check_required`). 이미 가계부에 있는 사용자의 동기화는 그대로 됩니다.
- 5번 뒤: 연령 확인을 하지 않은 사용자의 AI 인식은 서버가 403(`age_check_required`)으로 거절하고 기기 안 인식을 씁니다. 연령 질문에 답하면 다시 AI 인식을 씁니다.

> 나중에 `0001_init.sql`, `0003_ai_usage.sql`, `0004_account_consent.sql` 중 하나라도 다시 실행했다면 **0005도 꼭 다시 실행**하세요(0001·0003을 다시 실행했다면 0004 → 0005 순서). 0005가 `ai_usage_reserve`, `set_ai_consent`, `create_household`, `create_invite_code`, `join_household`, `leave_household`를 같은 이름으로 다시 정의하므로, 앞 파일을 다시 실행하면 연령·자녀 확인이 빠진 예전 모양으로 돌아갑니다.

**기존 사용자에게 보이는 것**: 새 버전을 처음 열면 **모든 기존 사용자**가 "만 14세 이상인가요?"에 한 번 답해야 합니다(웹은 연령 확인 화면, 아이폰은 닫을 수 없는 시트). 답하기 전에는 가계부 화면으로 넘어가지 않습니다. 가족에게 미리 알려 주세요.
- "네, 만 14세 이상이에요" → 서버에 기록되고 다시 묻지 않습니다.
- "아니요, 만 14세 미만이에요" → 보호자의 자녀 초대 코드를 넣어야 합니다. 0007을 적용한 뒤에는 기존 계정이 **"코드가 없어요"를 확인하면 가계부가 7일 동안 멈추고**, 그 안에 풀지 않으면 계정이 지워집니다(13-10). 방금 가입해서 쓰던 내용이 없는 계정은 바로 지워집니다. 잘못 누르지 않도록 알려 주세요.
- 서버에 연결하지 못하면 이번 실행은 그냥 넘어가고 다음에 다시 묻습니다.

**확인 쿼리** (SQL Editor, 모두 읽기만)

```sql
-- 1) 표 3개: 모두 true
select to_regclass('public.user_age_checks')  is not null as user_age_checks,
       to_regclass('public.child_links')      is not null as child_links,
       to_regclass('public.notification_log') is not null as notification_log;

-- 2) 함수와 실행 권한: 26줄
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('service_role', p.oid, 'execute')  as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and (p.proname in ('my_age_status', 'confirm_age_14_plus', 'my_children', 'set_child_ai_consent',
                      'reissue_child_invite', 'set_ai_consent', 'create_household', 'create_invite_code',
                      'join_household', 'leave_household', 'ai_usage_reserve',
                      'mc_guardian_open_children', 'mc_notification_log', 'mc_is_child', 'mc_is_adult', 'mc_iso_utc')
        or p.proname like 'mc_child%')
 order by 1;

-- 3) 정책: 3줄, 모두 SELECT / {authenticated}
--    child_links_select, notification_log_select, user_age_checks_select
select tablename, policyname, cmd, roles
  from pg_policies
 where tablename in ('user_age_checks', 'child_links', 'notification_log')
 order by 1;

-- 4) 표 권한: authenticated는 세 표 모두 SELECT만, anon은 없음
select table_name, grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public'
   and table_name in ('user_age_checks', 'child_links', 'notification_log')
   and grantee in ('anon', 'authenticated')
 order by 1, 2, 3;

-- 5) 실시간 발행에 들어가지 않았는지: 0줄
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime'
   and tablename in ('user_age_checks', 'child_links', 'notification_log');

-- 6) 보호자 계정을 지우면 발송 기록도 지워지는지: c (cascade)
select confdeltype from pg_constraint where conname = 'notification_log_user_id_fkey';
```

2)의 기대값:

| 함수 | anon | authenticated | service_role |
|---|---|---|---|
| `my_age_status`, `confirm_age_14_plus`, `my_children`, `set_child_ai_consent`, `reissue_child_invite` | false | **true** | true |
| `set_ai_consent`, `create_household`, `create_invite_code`, `join_household`, `leave_household` | false | **true** | true |
| `ai_usage_reserve` | false | **false** | true |
| `mc_child_`로 시작하는 함수 10개, `mc_guardian_open_children`, `mc_notification_log`, `mc_is_child`, `mc_is_adult`, `mc_iso_utc` | false | **false** | true |

`authenticated`가 표와 다르거나(특히 `mc_*`가 true), 같은 이름이 두 줄 이상 나오면 0005를 다시 실행하세요.

**Vercel 환경 변수** (**Production**과 **Preview**, 넣은 뒤 **Redeploy**). 기존 `SUPABASE_SECRET_KEY`도 있어야 합니다(없으면 자녀 계정 기능이 503).

| 이름 | 값 | 없으면 |
|---|---|---|
| `RESEND_API_KEY` | Resend API 키(`re_`로 시작). 비밀값이라 `VITE_` 이름이나 파일·앱에 넣지 마세요 | 메일을 보내지 않음 → 동의가 "확인 메일 발송 대기"로 남고 자녀는 가입할 수 없음 |
| `NOTIFY_FROM_EMAIL` | 보내는 주소. 예: `MoneyCheck <no-reply@<인증한 도메인>>` | 위와 같음(두 값이 모두 있어야 보냄) |
| `APP_BASE_URL` | 메일 속 확인 링크의 웹 주소. 예: `https://<vercel-domain>` | `https://mnck.vercel.app` 사용. 웹 주소가 다르면 꼭 넣기 |
| `AGE_CHECK_REQUIRED` | `off`를 넣으면 AI 인식(`/api/ocr`)의 연령·보호자 동의 확인을 끕니다 | 확인함(기본) |

`AGE_CHECK_REQUIRED` = `off`는 AI 인식의 확인만 미룹니다. 앱의 연령 질문, 가계부 만들기·참여의 연령 확인(DB)은 꺼지지 않습니다. 다시 켜려면 변수를 지우고 Redeploy 합니다.

**Resend 설정** (보호자 확인 메일 발송)

1. https://resend.com 에 가입합니다.
2. **Domains → Add Domain**에서 내가 가진 도메인(예: `mail.<내 도메인>`)을 넣고, 화면에 나온 DNS 레코드를 도메인 관리 화면에 그대로 추가한 뒤 **Verify**를 눌러 상태가 Verified가 될 때까지 기다립니다. DNS를 고칠 수 있는 내 도메인이 필요합니다(`vercel.app` 주소로는 인증할 수 없음).
3. **API Keys → Create API Key**(권한: Sending access) → 키는 한 번만 보이므로 바로 Vercel `RESEND_API_KEY`에 넣습니다.
4. `NOTIFY_FROM_EMAIL`을 2번에서 인증한 도메인의 주소로 넣고 Redeploy 합니다.

> **발송 도메인을 인증하기 전에는** Resend 무료 구간이 **Resend 가입 계정 주인의 이메일로만** 보냅니다. 다른 보호자에게 가는 확인 메일은 모두 실패해 자녀 계정 화면에 **"확인 메일 발송 대기"**로 남고, 링크를 받을 수 없으니 **자녀는 가입할 수 없습니다.** 도메인을 인증한 뒤 보호자가 자녀 계정 화면에서 **확인 메일 다시 보내기**를 누르면 됩니다.
> 발송 결과는 `select kind, to_masked, provider, status, error_code, created_at from public.notification_log order by created_at desc limit 20;`로 볼 수 있습니다(주소는 가려서 저장). `provider`가 `none`이면 두 환경 변수가 없고, `status`가 `failed`이면 `error_code`(예: `http_403`)를 보고 Resend 설정을 확인합니다.

**배포 후 시험** (**테스트용 계정으로만**. 마지막 단계에서 자녀 계정이 실제로 삭제됩니다. Google 테스트 상태라면 테스트 계정 Gmail도 4장 테스트 사용자에 추가)

준비: 보호자 테스트 계정 A, 자녀 테스트 계정 B. 도메인 인증 전이라면 A의 이메일이 Resend 가입 주소와 같아야 메일이 옵니다.

1. 웹에서 A로 로그인("네, 만 14세 이상이에요") → 가계부 만들기.
2. A: **설정 → 계정 및 가족 공유 → 자녀 계정 → 자녀 추가** → 자녀 생년월(만 14세 미만), 필수 확인 2개, (선택) AI 동의 → 동의. "○○ 주소로 확인 메일을 보냈어요"가 나오고 상태가 **메일 확인 필요**면 정상입니다. **확인 메일 발송 대기**면 Resend 설정과 환경 변수를 확인합니다.
3. A의 메일함에서 링크를 엽니다 → `/guardian-confirm` 화면 → **동의 확인** → "동의가 확인됐어요" 문구. 같은 링크를 다시 누르면 "이미 동의가 확인됐어요"가 나와야 합니다(오류 아님).
4. A의 자녀 계정 화면이 **초대 코드 발급됨**과 10자리 코드를 보여 줍니다.
5. 다른 브라우저(또는 시크릿 창)에서 로그인 화면 → "아니요, 만 14세 미만이에요" → 코드 입력 → B로 로그인. A의 가계부가 열리고 자녀 첫 안내가 한 번 뜨면 정상입니다. B의 설정에는 초대·참여·나가기가 없고 "AI 영수증 인식은 보호자가 정해요"가 보입니다.
6. AI 동의: A가 자녀 계정 화면의 **자녀의 AI 영수증 인식**을 끄면 B의 영수증 인식은 기기 안 인식으로 바뀌고, 켜면 AI 인식을 씁니다.
7. B로 내역을 몇 개 입력 → A의 화면에 "자녀가 입력한 내역 N건"과 상태 **사용 중**이 보입니다.
8. A가 **계정 삭제**를 시도하면 "자녀 계정을 먼저 정리해 주세요."로 막혀야 합니다(409 `guardian_has_children`).
9. 철회: A가 **동의 철회 및 자녀 계정 삭제** → "자녀 계정 삭제" 입력 → 확인. 확인:
   ```sql
   select status, ended_reason, child_user_id from public.child_links where guardian_id = '<A user id>';
   -- ended / withdrawn / null (자녀 계정이 지워져 연결이 비워짐)
   select kind, status from public.notification_log where user_id = '<A user id>' order by created_at;
   -- guardian_consent_confirm → guardian_consent_done → guardian_consent_withdrawn
   ```
   - **Authentication → Users**에서 B가 사라졌는지, B가 적은 내역이 A의 가계부에 남아 있는지 확인합니다.
   - 상태가 **삭제 마무리 필요**로 남으면 자녀 계정 삭제가 중간에 실패한 것입니다. 같은 화면의 **자녀 계정 삭제 다시 시도**를 누릅니다.

자녀 계정 관련 운영 쿼리(정리 후보 찾기, 성인을 자녀로 잘못 바꾼 경우 되돌리기)는 13-8에 있습니다.

### 13-8. 자녀 계정 관련 운영 쿼리

`0005_child_consent.sql`을 적용한 뒤 관리자가 가끔 쓰는 쿼리입니다. SQL Editor에서 실행합니다. **(a)는 읽기만 하고, (b)는 데이터를 바꾸므로 관리자만, 대상 사용자를 확인한 뒤에만 실행하세요.**

**(a) 정리 후보: 연령 확인도 가계부도 없는 1일 넘은 계정(읽기만)**

만 14세 미만으로 로그인했는데 앱이 그 자리에서 계정을 지우지 못한 경우(네트워크 오류 등)가 여기에 남을 수 있습니다. 다만 **가입만 하고 앱을 닫은 성인**이나 **새 버전을 아직 열지 않은 예전 사용자**도 같은 조건이라, 이 목록만 보고 아동이라고 단정하면 안 됩니다.

```sql
select u.id, u.email, u.created_at, u.last_sign_in_at
  from auth.users u
 where u.created_at < now() - interval '1 day'
   and not exists (select 1 from public.user_age_checks a where a.user_id = u.id)
   and not exists (select 1 from public.household_members m where m.user_id = u.id)
 order by u.created_at;
```

- SQL로 `auth.users`를 직접 지우지 마세요.
- 지워야 할 계정이면 본인이 앱의 **계정 삭제**를 하게 하거나, 관리자가 목록의 계정을 하나씩 확인한 뒤 Supabase **Authentication → Users → Delete user**로 지웁니다. 이 목록의 계정은 가계부가 없어서 13-6의 가계부 정리 문제는 생기지 않습니다.
- 다음에 로그인하면 앱이 나이를 다시 묻기 때문에, 그냥 두어도 동작에는 문제가 없습니다.

**(b) 성인을 실수로 자녀로 바꾼 경우 되돌리기(관리자만)**

성인(만 14세 이상)이 자녀 초대 코드를 잘못 써서 자녀 계정이 된 경우입니다. 본인 확인(예: 계정 이메일로 연락)을 마친 뒤에만 하세요.

> **주의**
> - 되돌릴 수 없는 것: 자녀가 되면서 원래 혼자 쓰던 가계부를 떠났다면 **그 가계부와 내역은 이미 삭제**됐습니다. 이 쿼리로 되살아나지 않습니다. 본인의 AI 인식 동의 기록도 지워졌으므로 다시 동의해야 합니다.
> - 순서를 지키세요. **연령 행을 먼저** 14세 이상으로 바꿔야, 그 사이에 보호자가 "동의 철회 및 자녀 계정 삭제"를 눌러도 이 계정이 지워지지 않습니다(서버는 14세 이상으로 확인된 계정을 절대 지우지 않습니다).
> - `mc_child_end` 함수는 쓰지 마세요. 그 함수는 가계부 구성원 행도 지웁니다. 아래 쿼리는 구성원 행을 그대로 둡니다.

1) 대상 확인(읽기만). `<user id>`는 Authentication → Users에서 확인한 사용자 id입니다.

```sql
select l.id as link_id, l.status, l.ended_reason, l.guardian_id, l.household_id, a.is_14_plus, a.source
  from public.child_links l
  left join public.user_age_checks a on a.user_id = l.child_user_id
 where l.child_user_id = '<user id>';
```

`is_14_plus`가 `false`이고 `status`가 `active`인 한 줄이 나오면 대상이 맞습니다.

2) 되돌리기. 두 `<user id>`를 같은 값으로 바꾼 뒤 블록 전체를 한 번에 실행합니다.

```sql
begin;
-- ① 먼저 14세 이상으로 확인된 계정으로 바꾼다
update public.user_age_checks
   set is_14_plus = true, confirmed_at = now(), source = 'admin_fix', updated_at = now()
 where user_id = '<user id>' and not is_14_plus;
-- ② 자녀 연결을 끝낸다(사유: cancelled). 보호자의 자녀 목록에서 빠진다.
update public.child_links
   set status = 'ended', ended_reason = 'cancelled', ended_at = now(),
       confirm_token_hash = null, updated_at = now()
 where child_user_id = '<user id>' and status <> 'ended';
commit;
```

실행한 뒤 1)을 다시 실행해 `is_14_plus`가 `true`, `status`가 `ended`, `ended_reason`이 `cancelled`인지 확인합니다. `<user id>`를 잘못 넣었다면 아무 줄도 바뀌지 않으니 1)부터 다시 확인하세요.

3) 결과: 사용자는 일반 계정이 되고, 보호자의 가계부에 **구성원으로 남습니다**. 다른 가계부로 가려면 본인이 앱에서 **가계부 나가기** 또는 초대 코드로 참여하면 됩니다. 보호자에게도 바뀐 사실을 알려 주세요. 앱은 다음에 열 때(또는 설정 화면을 열 때) 새 상태를 읽습니다.

### 13-9. 구독 요금제 구조(0006)

이 버전에 들어간 것: 가계부 단위 "플러스" 구독의 표·함수, 서버의 요금제별 AI 한도, 웹·아이폰의 요금제 상태 화면. **실결제는 연결되지 않았고**, 플래그(`PAYMENTS_ENABLED`, `VITE_PAYMENTS_ENABLED`, 아이폰 `AppConfig.paymentsEnabled`)가 모두 꺼져 있으면 지금과 똑같이 동작합니다. 결제 행정(사업자등록, PG, 통신판매업, Apple)과 켜는 순서 전체는 `docs/payments-setup.md`에 있습니다.

**적용 순서**

1. 0005가 적용돼 있는지 확인합니다(13-7). 0006은 0005의 함수를 씁니다.
2. Supabase → **SQL Editor** → `supabase/migrations/0006_subscriptions.sql` **전체**를 붙여 넣고 **Run**. 다시 실행해도 안전합니다.
3. 아래 확인 쿼리로 표·함수·권한을 확인합니다.
4. 새 코드를 배포합니다. 플래그를 켜지 않으면 화면과 동작은 바뀌지 않습니다.

0006은 기존 함수를 다시 정의하지 않으므로, 0001~0005를 다시 실행해도 0006을 다시 실행할 필요는 없습니다(다시 실행해도 안전).

**확인 쿼리** (SQL Editor, 모두 읽기만)

```sql
-- 1) 표 3개: 모두 true
select to_regclass('public.household_subscriptions')    is not null as household_subscriptions,
       to_regclass('public.subscription_provider_refs') is not null as subscription_provider_refs,
       to_regclass('public.payment_events')             is not null as payment_events;

-- 2) RLS가 켜져 있는지: 3줄 모두 true
select relname, relrowsecurity
  from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('household_subscriptions', 'subscription_provider_refs', 'payment_events')
 order by 1;

-- 3) 정책: 1줄만. household_subscriptions_select / SELECT / {authenticated} / is_household_member(household_id)
--    subscription_provider_refs, payment_events에는 정책이 없어야 합니다.
select tablename, policyname, cmd, roles, qual
  from pg_policies
 where tablename in ('household_subscriptions', 'subscription_provider_refs', 'payment_events')
 order by 1;

-- 4) 표 권한(anon·authenticated): 1줄만. household_subscriptions / authenticated / SELECT
select table_name, grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public'
   and table_name in ('household_subscriptions', 'subscription_provider_refs', 'payment_events')
   and grantee in ('anon', 'authenticated')
 order by 1, 2, 3;

-- 5) 로그인 사용자가 결제 정보 표를 읽을 수 없는지: 모두 false
select has_table_privilege('authenticated', 'public.payment_events', 'select')             as events_select,
       has_table_privilege('authenticated', 'public.subscription_provider_refs', 'select') as refs_select,
       has_table_privilege('authenticated', 'public.household_subscriptions', 'insert')    as subs_insert,
       has_table_privilege('authenticated', 'public.household_subscriptions', 'update')    as subs_update;

-- 6) 함수와 실행 권한: 5줄
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('service_role', p.oid, 'execute')  as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_subscription', 'mc_subscription_for_user', 'mc_subscription_apply',
                     'mc_payment_event_record', 'mc_payment_event_finish')
 order by 1;

-- 7) 실시간 발행에 들어가지 않았는지: 0줄
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime'
   and tablename in ('household_subscriptions', 'subscription_provider_refs', 'payment_events');

-- 8) 가계부 삭제 시 동작: 구독·결제사 연결은 c(cascade), 결제 이벤트는 n(set null)
select conname, confdeltype
  from pg_constraint
 where conname in ('household_subscriptions_household_id_fkey', 'subscription_provider_refs_household_id_fkey',
                   'payment_events_household_id_fkey', 'payment_events_user_id_fkey')
 order by 1;
```

6)의 기대값:

| 함수 | anon | authenticated | service_role |
|---|---|---|---|
| `my_subscription` | false | **true** | true |
| `mc_subscription_for_user`, `mc_subscription_apply`, `mc_payment_event_record`, `mc_payment_event_finish` | false | **false** | true |

`authenticated`가 표와 다르거나(특히 `mc_*`가 true), 4)에 SELECT 말고 다른 권한이 나오거나, 3)에 정책이 더 있으면 0006을 다시 실행하세요.

(선택) **구성원은 자기 가계부 행만 보는지** 확인. `<user id>`는 Authentication → Users의 실제 사용자 id입니다. 마지막에 되돌리므로 데이터는 바뀌지 않습니다.

```sql
begin;
select set_config('request.jwt.claims', json_build_object('sub', '<user id>', 'role', 'authenticated')::text, true);
set local role authenticated;
select household_id from public.household_subscriptions;  -- 내 가계부 행만(없으면 0줄). 다른 가계부 행이 보이면 안 됨
select public.my_subscription();                           -- 내 가계부 구독 상태
rollback;
```

**`PAYMENTS_ENABLED`는 0006 적용 뒤에만 켭니다.** 0006 없이 켜면 서버가 구독을 조회하지 못해 **AI 인식이 모두 503**(`usage_unavailable`)이 됩니다.

**켜기 전에 가족에게 manual 플러스를 부여합니다.** 켜는 순간 무료 한도(가족 합산 월 30장)가 적용돼 지금 쓰는 가족의 월 한도가 크게 줄어듭니다. 먼저 가족 가계부에 플러스를 넣어 두세요(결제 없이 관리자가 넣는 구독이라 `source`는 `'manual'`).

```sql
-- ① 가족 가계부 id 찾기(읽기만)
select household_id, email, role from public.household_members where email = '<가족 이메일>';

-- ② 플러스 부여: <household id>를 ①의 값으로 바꿔 실행. 기간 끝을 넉넉히(예: 10년) 잡습니다.
select public.mc_subscription_apply(
  '<household id>'::uuid,   -- 가계부
  'active',                 -- 상태
  'manual',                 -- 출처: 관리자 부여
  'yearly',                 -- 표시용 주기
  now(),                    -- 시작
  now() + interval '10 years', -- 끝
  false,                    -- 해지 예약 아님
  null                      -- 구매자 없음
);

-- ③ 확인: plan = plus, entitled = true
select public.mc_subscription_for_user('<가족 중 한 명의 user id>'::uuid);
```

- 같은 가계부에 다시 실행하면 행을 바꿉니다(중복으로 쌓이지 않음).
- 거두려면: `delete from public.household_subscriptions where household_id = '<household id>' and source = 'manual';`
- 켠 뒤 웹 **설정 → 요금제**에서 "플러스 이용 중"이 보이면 정상입니다.

플래그를 켜는 전체 순서(유료 약관·환불·사업자 정보 표시, 테스트 결제)는 `docs/payments-setup.md` 9장을 따릅니다.

### 13-10. 나이 확인 7일 정지(0007)

이 버전에 들어간 것(설계 `docs/AGE_SUSPENSION_PLAN.md`, 계약 `docs/SYNC_CONTRACT.md` §11):
- **기존 계정**(가계부 구성원이거나 직접 쓴 내역이 있는 계정)이 나이 확인에서 "만 14세 미만"을 고르고 보호자 초대 코드 없이 계속하면, 바로 지우지 않고 **가계부를 7일 동안 멈춥니다**. 내역은 그대로 두고, 멈춘 동안에는 가계부를 보거나 고칠 수 없습니다.
- 7일 안에 "잘못 눌렀어요, 만 14세 이상이에요" 또는 보호자 초대 코드를 넣으면 다시 씁니다. 7일이 지나면 계정을 지웁니다(매일 새벽 Vercel Cron, 또는 그 사용자가 앱을 열 때).
- 방금 가입해서 쓰던 내용이 없는 계정은 지금처럼 바로 지웁니다.

**적용 순서** (꼭 지키세요)

1. 0006까지 적용돼 있는지 확인합니다(13-9). 0007은 0005·0004의 함수를 씁니다.
2. Supabase → **SQL Editor** → `supabase/migrations/0007_age_suspension.sql` **전체**를 붙여 넣고 **Run**. 다시 실행해도 안전합니다. 옛 코드와 함께 있어도 아무도 정지되지 않으므로 **배포보다 먼저** 실행합니다.
3. 아래 확인 쿼리로 표·함수·권한을 확인합니다.
4. 새 코드를 main에 올려 배포합니다(웹과 서버 `/api`가 함께 나감).
5. 아래 "CRON_SECRET 설정"대로 Vercel에 값을 넣고 **Redeploy** 합니다.
6. 아이폰 앱 새 버전을 빌드해 설치합니다.

순서가 틀리면 생기는 일:
- 2번 전에 4번을 하면: 삭제는 일어나지 않지만(서버가 503 `claim_unavailable`), 그동안 연령 확인 화면의 "코드가 없어요"가 동작하지 않습니다. cron도 503(`purge_unavailable`)입니다.
- 5번을 빼먹으면: cron이 503(`cron_unconfigured`)으로 아무것도 지우지 않습니다. 기한이 지난 계정은 그 사용자가 앱을 열 때만 지워집니다.

> 0007은 0001의 `is_household_member`를 같은 이름으로 다시 정의합니다. 나중에 `0001_init.sql`을 다시 실행했다면 0004 → 0005 → **0007**을 다시 실행하세요(그러지 않으면 정지된 계정도 가계부를 볼 수 있음). 0002~0006만 다시 실행했다면 0007을 다시 실행할 필요는 없습니다(다시 실행해도 안전).

**확인 쿼리** (SQL Editor, 모두 읽기만)

```sql
-- 1) 정지 표: true
select to_regclass('public.user_age_suspensions') is not null as user_age_suspensions;

-- 2) RLS가 켜져 있는지: true
select relrowsecurity from pg_class
 where relnamespace = 'public'::regnamespace and relname = 'user_age_suspensions';

-- 3) 정책과 표 권한(anon·authenticated): 둘 다 0줄
select policyname from pg_policies where tablename = 'user_age_suspensions';
select grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'user_age_suspensions'
   and grantee in ('anon', 'authenticated');

-- 4) 실시간 발행에 들어가지 않았는지: 0줄
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime' and tablename = 'user_age_suspensions';

-- 5) 함수와 실행 권한: 6줄
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       has_function_privilege('service_role', p.oid, 'execute')  as service_role
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_age_suspension', 'is_household_member', 'mc_is_suspended',
                     'mc_age_suspend', 'mc_suspended_due', 'mc_suspended_purge')
 order by 1;

-- 6) is_household_member가 0007 버전인지(정지 확인이 들어 있는지): true
select pg_get_functiondef('public.is_household_member(uuid)'::regprocedure) like '%mc_is_suspended%' as has_suspension_check;
```

5)의 기대값:

| 함수 | anon | authenticated | service_role |
|---|---|---|---|
| `my_age_suspension` | false | **true** | true |
| `is_household_member` | false | **true** (그대로 로그인 사용자가 써야 함) | true |
| `mc_is_suspended`, `mc_age_suspend`, `mc_suspended_due`, `mc_suspended_purge` | false | **false** | true |

`authenticated`가 표와 다르거나(특히 `mc_*`가 true, 또는 `is_household_member`가 false), 3)·4)에 줄이 나오거나, 6)이 false면 0007을 다시 실행하세요. `is_household_member`가 false로 나오면 **모든 사용자가 가계부를 못 보게 되므로** 바로 0007을 다시 실행합니다.

**CRON_SECRET 설정** (기한이 지난 계정을 매일 지우는 Vercel Cron용, **필수**)

> 꼭 넣어야 합니다. 없으면 7일이 지난 계정이 그 사용자가 앱을 다시 열 때만 지워지고, 앱을 다시 열지 않는 계정은 계속 남아서 처리방침 §8의 "7일 뒤 삭제"를 지키지 못합니다.

1. 32자 이상의 무작위 값을 만듭니다. 영문·숫자만 쓰고 줄바꿈·특수문자는 넣지 마세요. 예(내 컴퓨터 터미널, 결과는 화면에만 나옴):
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
   48자짜리 영문·숫자가 나옵니다. 이 값은 비밀값입니다. 저장소·문서·채팅에 적지 마세요.
2. Vercel → 프로젝트 → **Settings → Environment Variables** → **Add**: 이름 `CRON_SECRET`, 값은 1번 값(앞뒤 공백·줄바꿈 없이), 환경은 **Production**만 체크 → **Save**.
3. **Deployments** → 가장 최근 Production 배포 → **⋯ → Redeploy**. 환경 변수는 새 배포부터 적용됩니다.
4. **Settings → Cron Jobs**(또는 프로젝트의 Cron Jobs 화면)에 `/api/cron/purge-suspended`, `0 18 * * *`가 보이면 등록된 것입니다. Vercel이 호출할 때 `Authorization: Bearer <CRON_SECRET>`을 자동으로 붙입니다.

알아 둘 것:
- 일정은 UTC 18시 = **한국 시각 새벽 3시**입니다. **Hobby(무료) 요금제의 cron은 하루 한 번만** 돌고, 정해진 시각의 **그 한 시간 안 어느 때**에 실행됩니다(정각이 아님).
- cron은 **Production 배포에서만** 돕니다. Preview 배포에는 넣지 않아도 됩니다.
- 16자보다 짧으면 설정되지 않은 것으로 보고 503(`cron_unconfigured`)을 돌려주며 아무것도 지우지 않습니다.
- 한 번에 20명까지, 45초가 지나면 남은 사람은 다음 날로 넘깁니다. 응답과 로그에는 사용자 id를 남기지 않습니다.
- cron으로 지운 계정이 Apple 로그인을 썼다면 Apple 토큰은 해지되지 않습니다(남은 과제).

**운영 쿼리** (SQL Editor)

(a) 기한이 지나 지워야 할 계정 수 확인. 이 함수는 연령 확인이 끝나 이미 풀린 정지 행을 정리(삭제)하므로 완전한 읽기 전용은 아니지만, 계정·내역은 건드리지 않습니다.

```sql
select public.mc_suspended_due();   -- {"user_ids": [...]}  기한이 지난 정지 계정
```

(b) 정지된 계정 보기(읽기만):

```sql
select s.user_id, u.email, s.suspended_at, s.delete_after,
       greatest(0, ceil(extract(epoch from (s.delete_after - now())) / 86400))::int as days_left,
       a.is_14_plus, a.source,
       public.mc_is_suspended(s.user_id) as still_suspended   -- false면 이미 풀린 정지(다음 cron 때 정리)
  from public.user_age_suspensions s
  join auth.users u on u.id = s.user_id
  left join public.user_age_checks a on a.user_id = s.user_id
 order by s.delete_after;
```

- `still_suspended`가 true이고 `days_left`가 0이면 다음 cron(또는 그 사용자가 앱을 열 때)에 지워집니다.
- 정지 행을 SQL로 직접 지우거나 `auth.users`를 직접 지우지 마세요. 사용자가 잘못 골랐다고 연락해 오면 본인이 앱의 정지 화면에서 "잘못 눌렀어요, 만 14세 이상이에요"를 누르게 합니다.

(c) cron 수동 실행(바로 정리하고 싶을 때). 비밀값을 명령에 직접 적지 말고, 화면에 보이지 않게 입력받아 씁니다. `<vercel-domain>`은 Production 주소(예: `mnck.vercel.app`)입니다.

Git Bash·macOS 터미널:
```bash
read -rs CRON_SECRET   # 값을 붙여 넣고 Enter (화면에 표시되지 않음)
curl -sS -H "Authorization: Bearer $CRON_SECRET" https://<vercel-domain>/api/cron/purge-suspended
unset CRON_SECRET
```

Windows PowerShell:
```powershell
$s = Read-Host "CRON_SECRET" -AsSecureString
$v = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
curl.exe -sS -H "Authorization: Bearer $v" https://<vercel-domain>/api/cron/purge-suspended
Remove-Variable s, v
```

응답:
- `{"ok":true,"due":N,"purged":N,"skipped":N,"failed":N}` → 정상. `failed`가 계속 1 이상이면 Vercel → **Logs**에서 `/api/cron/purge-suspended`를 확인합니다(정지 행은 남아 있어 다음 실행에서 다시 시도).
- 401 → 값이 Vercel의 `CRON_SECRET`과 다릅니다. 503 `cron_unconfigured` → 값이 없거나 16자 미만이거나 Redeploy 전입니다. 503 `purge_unavailable` → 0007 미적용 또는 `SUPABASE_SECRET_KEY` 없음.

**배포 후 시험** (**테스트용 계정으로만**. 마지막 단계에서 계정이 실제로 삭제됩니다)

준비: 테스트 계정 A(가계부 소유자), 테스트 계정 B. B는 "기존 계정"이어야 정지됩니다(가계부가 없는 새 계정은 바로 삭제).
1. A로 로그인("네, 만 14세 이상이에요") → 가계부 만들기 → 초대 코드 발급. B로 로그인("네, 만 14세 이상이에요") → A의 초대 코드로 참여 → 내역 몇 개 입력 → 로그아웃.
2. 나이 질문을 다시 받도록 **B의 연령 행만** 지웁니다(테스트 계정에만).
   ```sql
   delete from public.user_age_checks where user_id = '<B user id>';
   ```
3. 새 시크릿 창에서 B로 로그인하면 나이 질문이 나옵니다 → "아니요, 만 14세 미만이에요" → "코드가 없어요" → "코드 없이 계속할까요?" → **확인했어요** → "나이 확인이 필요해요" 화면과 "7일 뒤 삭제돼요"가 보이면 정상입니다. (b) 쿼리에 B가 `still_suspended = true`로 나오고, A의 화면에는 B가 적은 내역이 그대로 있습니다.
4. 복구 확인: "잘못 눌렀어요, 만 14세 이상이에요" → 가계부가 다시 열리고 내역이 그대로인지 확인합니다. (b)에서 `still_suspended`가 false가 됩니다.
5. 만료 삭제 확인(선택): 2번(연령 행 삭제)과 3번을 다시 한 뒤 기한을 앞당기고 (c)로 cron을 부릅니다.
   ```sql
   update public.user_age_suspensions set delete_after = now() - interval '1 minute'
    where user_id = '<B user id>';   -- 테스트 계정만
   ```
   응답의 `purged`가 1이고 **Authentication → Users**에서 B가 사라지면 정상입니다. cron 대신 B로 앱을 열면 "나이 확인 기간 7일이 지나서 계정을 지웠어요."가 나와야 합니다.

### 13-11. 정지 중 API 빈틈 막기(0008)

0007은 정지된 계정이 가계부 표를 읽고 쓰지 못하게 막았지만, 몇몇 함수는 직접 부르면 정지 중에도 동작했습니다. 0008은 그 6개를 막습니다(설계 `docs/SUSPENSION_GUARDS_PLAN.md`).

- 정지 중 거절(`age_suspended`): `my_household`(가계부가 있을 때), `leave_household`, `create_invite_code`, `set_ai_consent`
- 정지 중 무료로 답함: `my_subscription`
- 정지 상태에 `membership`(none/sole/shared) 추가: `my_age_suspension` — 정지 화면이 `my_household` 대신 씁니다.

**적용 순서**
1. 0007까지 적용돼 있는지 확인합니다(13-10).
2. Supabase → **SQL Editor** → `supabase/migrations/0008_suspension_guards.sql` **전체**를 붙여 넣고 **Run**. 다시 실행해도 안전합니다. 옛 웹·앱과 함께 있어도 안전하므로 배포보다 먼저 실행합니다.
3. 아래 확인 쿼리를 **하나씩** 실행합니다.
4. 새 코드를 main에 올려 배포합니다. 아이폰 앱은 새 빌드부터 정지 화면 코드 입력이 0008에 맞게 동작합니다(아직 출시 전).

> **재실행 규칙**: 0001·0004·0005·0006·0007 중 하나라도 다시 실행했다면 **마지막에 0008을 다시 실행**하세요. 그러지 않으면 위 6개 함수가 예전 정의(정지 무시)로 돌아갑니다.

**확인 쿼리** (모두 읽기만)

```sql
-- 1) 가드가 들어갔는지: 7줄 모두 ok = true
select p.proname,
       case p.proname
         when 'my_age_suspension' then position('membership' in p.prosrc) > 0
         when 'my_subscription' then position('mc_is_suspended' in p.prosrc) > 0
         when 'is_household_member' then position('mc_is_suspended' in p.prosrc) > 0
         else position('age_suspended' in p.prosrc) > 0
       end as ok
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_household','leave_household','create_invite_code','set_ai_consent',
                     'my_subscription','my_age_suspension','is_household_member')
 order by 1;
```

```sql
-- 2) 권한: 7줄 모두 anon = false, authenticated = true, definer = true
select p.oid::regprocedure as fn,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
       p.prosecdef as definer
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_household','leave_household','create_invite_code','set_ai_consent',
                     'my_subscription','my_age_suspension','is_household_member')
 order by 1;
```

```sql
-- 3) 같은 이름의 함수가 두 개 생기지 않았는지: 0줄
select p.proname, count(*)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('my_household','leave_household','create_invite_code','set_ai_consent',
                     'my_subscription','my_age_suspension')
 group by 1 having count(*) > 1;
```

1)에 false가 있거나 2)가 다르면 0008을 다시 실행합니다. 특히 2)에서 authenticated가 false면 모든 사용자가 그 기능을 못 쓰니 바로 다시 실행합니다.

**정지 중에도 되는 것**(일부러 막지 않음): 나이 상태 조회·만 14세 이상 정정·보호자 코드 가입(`/api/child-claim`)·계정 삭제·로그아웃, 본인 기록만 보는 조회(AI 사용 기록·동의 기록·연령 기록).
