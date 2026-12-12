# 출시 체크리스트 (운영자가 직접 하는 일)

> 2026-12-09 작성, 2026-12-12 현황 갱신. 운영자(황주석)가 각 서비스 화면에서 **직접** 하는 일을 순서대로 적었습니다. 화면 이름과 메뉴 위치는 자주 바뀌므로 화면이 다르면 같은 뜻의 메뉴를 찾으세요.
> 출처를 링크로 달았고, 이번에 확인하지 못한 내용은 **[미확인]** 으로 표시했습니다. 법률·세무 자문이 아닙니다.
> 자세한 설정은 `SETUP.md`, App Store는 `docs/app-store-submission.md`, 결제는 `docs/payments-setup.md`, 비용·위험은 `docs/monetization-review.md`에 있습니다.

---

## 0. 한눈에 보기

### 0-1. 끝난 것

- 웹 배포: `https://mnck.vercel.app` (Vercel, main 자동 배포)
- DB 0001~0008 적용 완료(0008은 2026-12-11 사용자 적용, `PROGRESS.md`)
- 처리방침·약관 공개(시행일 2026-12-09), 보관 위치 일본(도쿄) 반영
- AI 비용 안전장치(사람·가계부·서비스 전체 한도), Anthropic Console 한도 확인(`PROGRESS.md` D0)
- Apple 로그인 코드 준비(버튼은 숨김), App Store 제출 문서·개인정보 라벨 답안 작성
- 지원 페이지 `/support` 배포, App Store 스크린샷 1~5번(iPhone·iPad) 촬영(2026-12-12, 6번 가족 공유는 데모 계정 필요)

### 0-2. 남은 것

| # | 할 일 | 막히는 것 | 비용 |
|---|---|---|---|
| 1 | 문의 이메일 정하기 | 외부 홍보(검은망고 등), App Store 심사 메모 | 무료(Gmail 등) |
| 2 | Google 로그인 '게시' 전환 | 테스트 사용자 외에는 로그인 불가 | 무료 |
| 3 | 도메인 구매 → Resend 발신 도메인 인증 | 보호자 확인 메일 → 자녀 가입 | **도메인 유료**(연 1~3만 원대 [미확인], `monetization-review.md`는 월 약 2,000원으로 계산). Resend는 무료 구간으로 충분 |
| 4 | Apple Developer 가입 → Apple 로그인 → App Store 제출 | iOS 출시 전체 | **연 $99** |
| 5 | Supabase Pro 전환 | 자동 백업 없음, 1주 비활동 시 일시 정지 | **$25~/월** |
| 6 | 운영 중 정기 점검 | — | 무료 |
| — | 유료화(사업자등록·PG·통신판매업) | 결제 | `docs/payments-setup.md` (이 문서 범위 밖) |

- Vercel은 지금 Hobby(무료)입니다. **Hobby는 비상업적 개인 용도 전용**이라 결제·광고를 붙이면 Pro($20/월)로 바꿔야 합니다([Vercel Hobby](https://vercel.com/docs/plans/hobby), `monetization-review.md` 2장).
- 권하는 순서: **1 → 2 → 3 → 5 → 4**. 1·2는 무료이고 바로 할 수 있습니다. 4는 가입 승인 기간이 걸릴 수 있으니 결정되면 먼저 신청만 해 두어도 됩니다.

---

## 1. 문의 이메일 정하기

지금 `web/src/legal/operator.ts`의 `contactEmail`이 `'연락처 준비 중'`이라 처리방침·약관·지원 페이지에 그렇게 표시됩니다(DECISIONS 2026-12-09). **개인정보 보호책임자 연락처는 법으로 공개해야 하므로, 외부 홍보(검은망고 같은 디렉터리 등록 포함)와 App Store 제출 전에 꼭 채웁니다.**

1. 주소 고르기
   - 바로 쓰기: MoneyCheck 전용 Gmail을 새로 만듭니다(예: `moneycheck.help@gmail.com` 형태). 개인 메일과 분리하는 것을 권합니다.
   - 3장의 도메인을 산 뒤: `help@<내 도메인>` 같은 주소. 도메인 메일 수신은 별도 서비스(메일 호스팅·전달 기능)가 필요합니다. Resend는 **보내기 전용**이라 받는 메일함이 아닙니다 [미확인: Resend의 수신(inbound) 기능 범위].
2. 정한 주소를 메인 세션(Claude)에 알려 주면 `operator.ts`의 `contactEmail`을 바꾸고 배포합니다. 직접 하려면 그 한 줄만 바꿔 main에 올리면 됩니다.
3. 배포 뒤 확인: `https://mnck.vercel.app/privacy` 의 "개인정보 보호책임자", `/terms`, `/support`에 주소가 보이는지.
4. 같은 주소를 쓰는 곳: Google 동의 화면의 사용자 지원 이메일(2장), App Store 심사 메모의 Contact(`docs/app-store-submission.md` 3-3의 `[이메일을 채워 넣기]`).

---

## 2. Google 로그인 '게시(프로덕션)' 전환

지금 상태(테스트/프로덕션)는 저장소로 알 수 없으니 화면에서 먼저 확인합니다. 테스트 상태에서는 **등록한 테스트 사용자(최대 100명)만** 로그인할 수 있고, 테스트 사용자의 동의는 7일 뒤 만료됩니다. **앱 게시(Publish app)** 를 누르면 프로덕션이 되어 Google 계정이 있는 누구나 로그인할 수 있고 테스트 사용자 목록은 더 이상 필요 없습니다([Manage App Audience](https://support.google.com/cloud/answer/15549945)).

**검증(심사)이 필요한가:** MoneyCheck은 `email`, `profile`, `openid`만 씁니다(`SETUP.md` 4장 4번). 이는 비민감 범위라 **앱 검증은 필수가 아닙니다.** 다만 동의 화면에 **앱 이름·로고를 보이게 하려면 가벼운 '브랜드 검증'** 이 필요합니다([OAuth 앱 검증 안내](https://support.google.com/cloud/answer/13463073), [브랜드 검증](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)). 민감 범위를 쓰는 경우에만 수 영업일의 검토가 걸립니다([검증 안내](https://support.google.com/cloud/answer/9110914), [미확인: 기간]).

### 2-1. 순서

1. https://console.cloud.google.com → 위쪽에서 `moneycheck` 프로젝트 선택.
2. 왼쪽 메뉴(☰) → **Google Auth Platform**(예전 이름: API 및 서비스 → OAuth 동의 화면) → **브랜딩(Branding)**:
   - **앱 이름:** `MoneyCheck`
   - **사용자 지원 이메일:** 1장의 문의 이메일(또는 지금 Gmail)
   - **앱 로고:** **비워 두기를 권합니다.** 로고를 넣으면 브랜드 검증을 받아야 하고, 그동안 동의 화면 표시가 제한될 수 있습니다 [미확인: 검증 중 표시 방식].
   - **앱 홈페이지:** `https://mnck.vercel.app`
   - **개인정보처리방침 링크:** `https://mnck.vercel.app/privacy`
   - **서비스 약관 링크:** `https://mnck.vercel.app/terms`
   - **승인된 도메인(Authorized domains):** 아래 2-2를 먼저 읽으세요.
   - **개발자 연락처 정보:** 내 Gmail → **저장**
3. **데이터 액세스(Data Access)**: `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `openid` 세 개만 있는지 확인. 다른 범위가 있으면 빼야 검증 없이 게시됩니다.
4. **대상(Audience)** → 게시 상태(Publishing status) **테스트** 옆 **앱 게시(Publish app)** → 확인. 상태가 **프로덕션 단계(In production)** 로 바뀌면 끝.
5. 확인: 테스트 사용자로 등록하지 **않은** Google 계정으로 시크릿 창에서 `https://mnck.vercel.app` 로그인. `access_denied` 없이 들어가면 정상.

### 2-2. 승인된 도메인 주의

- Google 안내: 프로젝트에서 쓰는 모든 도메인을 승인된 도메인으로 먼저 등록해야 하고, **홈페이지는 내가 소유하고 검증한 도메인에 있어야** 합니다(검증은 Google Search Console). 검증한 도메인이면 그 최상위 비공개 도메인(Top Private Domain)을 등록할 수 있습니다([Manage App Branding](https://support.google.com/cloud/answer/15549049)).
- `mnck.vercel.app`처럼 Vercel이 준 하위 도메인을 승인된 도메인으로 받아 주는지는 **[미확인]** 입니다. `vercel.app`은 공개 접미사 목록에 있어 `mnck.vercel.app` 자체를 하나의 도메인으로 볼 가능성이 있지만, Google 문서는 이런 호스팅 도메인을 따로 다루지 않습니다.
- 실제로 해 볼 순서:
  1. 승인된 도메인에 `mnck.vercel.app`을 넣고 저장해 봅니다. 오류 없이 저장되고, 게시 후 로그인이 되면 그대로 씁니다.
  2. 브랜드 검증을 요구받거나 저장이 안 되면 → 3장에서 산 **내 도메인**을 Vercel에 연결하고(3-3), Search Console에서 그 도메인 소유권을 확인한 뒤 홈페이지·처리방침·약관 주소를 내 도메인으로 바꿉니다.
- 참고: Google 로그인은 Supabase를 거치므로 리디렉션 URI는 `https://<project-ref>.supabase.co/auth/v1/callback` 하나입니다(`SETUP.md` 4장). 로고·브랜드 검증을 하지 않으면 동의 화면에는 앱 이름 대신 이 `supabase.co` 주소가 보일 수 있습니다 [미확인].

---

## 3. 발신 도메인 구매 → Resend 설정

보호자 확인 메일은 Resend로 보냅니다. **도메인을 인증하기 전에는 Resend 가입 계정 주인에게만 메일이 가서, 다른 보호자는 확인 메일을 못 받고 자녀는 가입할 수 없습니다**(`SETUP.md` 13-7). `vercel.app` 주소로는 인증할 수 없으니 DNS를 고칠 수 있는 **내 도메인**이 필요합니다.

### 3-1. 도메인 구매

1. 도메인 등록 업체(가비아, Cloudflare Registrar, Namecheap 등 아무 곳)에서 도메인을 삽니다. 예: `moneycheck.kr`, `mnck.app` 같은 형태(살 수 있는지는 업체 검색으로 확인).
2. 가격은 확장자·업체마다 다릅니다(첫해 할인 뒤 갱신가가 오르는 경우가 많음). 갱신가를 확인하고 **자동 갱신**을 켜 두세요. 도메인이 만료되면 메일 발송이 멈춥니다.

### 3-2. Resend 도메인 인증과 키

출처: [Resend 도메인 추가](https://resend.com/docs/dashboard/domains/add-domain), [Resend + Vercel](https://resend.com/docs/knowledge-base/vercel)

1. https://resend.com 가입(1장의 문의 이메일 권장).
2. 왼쪽 **Domains → Add Domain** → 도메인 입력. **하위 도메인을 권합니다**: 예 `send.<내 도메인>`. 본 도메인의 다른 메일 설정과 섞이지 않습니다. 지역(Region)은 기본값이어도 됩니다 [미확인: 한국 가까운 지역 선택지].
3. 화면의 **Records** 표에 나온 레코드를 **그대로 복사**해 DNS에 추가합니다. 보통 세 종류입니다.
   - **SPF**: `TXT` 레코드(하위 도메인의 `send` 아래)
   - **MX**: 반송 메일 처리용(하위 도메인 아래, 우선순위 값 포함)
   - **DKIM**: `TXT` 레코드(이름이 `resend._domainkey...` 형태)
   - 넣는 곳: 도메인을 산 업체의 **DNS 관리** 화면. 3-3처럼 네임서버를 Vercel로 옮겼다면 Vercel → 프로젝트 → **Settings → Domains**(또는 팀의 Domains) → 그 도메인 → **DNS Records**.
   - 이름 칸 주의: 업체에 따라 도메인 뒷부분을 자동으로 붙입니다. `send.<내 도메인>.<내 도메인>`처럼 두 번 붙지 않게, 화면 안내대로 `send` 부분만 넣는지 확인하세요.
4. Resend로 돌아가 **Verify DNS Records**(또는 Verify). 보통 15분 안에 **Verified**가 됩니다(DNS 반영에 따라 더 걸릴 수 있음).
5. **API Keys → Create API Key** → 이름 `moneycheck-vercel`, 권한 **Sending access**, 도메인은 방금 인증한 것만 → 생성. **키는 한 번만 보이니** 바로 다음 단계에 붙여 넣습니다. 파일·메모·저장소에 남기지 마세요.
6. Vercel → 프로젝트 → **Settings → Environment Variables** → **Production**과 **Preview** 모두에 추가:

   | 이름 | 값 |
   |---|---|
   | `RESEND_API_KEY` | 5번의 키(`re_`로 시작) |
   | `NOTIFY_FROM_EMAIL` | `MoneyCheck <no-reply@send.<내 도메인>>` (2번에서 인증한 도메인과 같아야 함) |

7. **Deployments → 최근 Production 배포 ⋯ → Redeploy**. 환경 변수는 새 배포부터 반영됩니다.
8. 시험: `SETUP.md` 13-7의 "배포 후 시험"을 **테스트 보호자 계정**으로 합니다(마지막 단계에서 자녀 계정이 실제로 지워짐). 이미 "확인 메일 발송 대기"로 남은 보호자가 있으면 자녀 계정 화면의 **확인 메일 다시 보내기**를 누릅니다.
9. 발송 기록 확인(SQL Editor, 읽기만):
   ```sql
   select kind, to_masked, provider, status, error_code, created_at
     from public.notification_log order by created_at desc limit 20;
   ```
   `provider = none`이면 환경 변수가 없는 것, `status = failed`면 `error_code`(예: `http_403`)를 보고 도메인·주소를 확인합니다.

**무료 구간:** 하루 100통, 월 3,000통, 도메인 3개([Resend 요금](https://resend.com/pricing), 2026-12-09 확인; 도메인 3개는 [2026-08 변경](https://resend.com/changelog/three-domains-on-the-free-tier)). 보호자 확인 메일 용도로는 충분합니다. 하루 100통을 넘으면 그날 메일이 실패하고 '발송 대기'로 남습니다.

선택: Resend의 DMARC 권장 설정, 열람·클릭 추적은 켜지 않아도 됩니다(처리방침에 추적이 없다고 적혀 있으므로 **추적은 끈 채로** 두기를 권합니다 [미확인: 기본값이 꺼짐인지]).

### 3-3. (선택) 산 도메인을 웹 주소로도 쓰기

Vercel → 프로젝트 → **Settings → Domains → Add** → 도메인 입력 → 화면의 A/CNAME 레코드를 등록 업체 DNS에 넣거나 네임서버를 Vercel로 옮깁니다. 2-2에서 Google이 `vercel.app`을 받지 않을 때 필요합니다.

**바꾸면 같이 고쳐야 하는 곳** (하나라도 빠지면 로그인·메일 링크·앱 연결이 깨집니다)

| 곳 | 고칠 것 |
|---|---|
| Vercel 환경 변수 | `APP_BASE_URL` = `https://<새 주소>` (보호자 확인 메일 링크, 결제 복귀 주소. 없으면 `https://mnck.vercel.app` 사용) → Redeploy |
| Supabase → **Authentication → URL Configuration** | **Site URL**을 새 주소로, **Redirect URLs**에 `https://<새 주소>/**` 추가(`moneycheck://auth-callback`, 기존 `mnck.vercel.app/**`는 그대로 둠) |
| Google Auth Platform | 브랜딩의 홈페이지·처리방침·약관 링크, 승인된 도메인. Search Console 소유권 확인 |
| iOS 앱 | `MoneyCheck/Services/CloudOCRService.swift`의 `AppConfig.webBaseURL`(지금 `https://mnck.vercel.app`) → 새 빌드 필요. 계정 삭제·AI 인식·자녀 계정 메뉴가 이 주소를 씀 |
| 웹 코드 | `web/index.html`의 `og:url`, `og:image`, `twitter:image` 주소 |
| App Store Connect | 지원 URL, 처리방침 URL, 마케팅 URL. (결제를 켠 뒤라면 App Store 서버 알림 URL, 토스 웹훅 URL도) |
| 문서 | `docs/app-store-submission.md` 설명문의 처리방침·약관 주소 |

- **`mnck.vercel.app`은 지우지 마세요.** 이미 설치된 iOS 앱은 옛 주소를 쓰고, 이미 보낸 확인 메일 링크도 옛 주소입니다. 둘 다 계속 열리게 둡니다.
- 옛 주소를 새 주소로 **강제 이동(리디렉트)** 하면, 로그인하지 않고 쓰던 웹 사용자의 기기 안 데이터(브라우저 저장소)가 새 주소에서는 보이지 않습니다. 브라우저 저장소는 주소(출처)마다 따로이기 때문입니다. 리디렉트를 걸기 전에 "백업 내보내기 → 새 주소에서 불러오기" 안내가 필요합니다.
- Apple 로그인의 Services ID Return URL은 Supabase 주소라 바꿀 필요가 없습니다(`SETUP.md` 13-5).

---

## 4. Apple Developer 가입 후 순서

### 4-1. 가입

- https://developer.apple.com/programs/enroll/ → **Start your enrollment**(웹) 또는 iPhone의 **Apple Developer** 앱. 연 **99 USD**(지역 통화로 표시)([Apple 가입 안내](https://developer.apple.com/programs/enroll/)).
- **개인(Individual)**: 2단계 인증을 켠 Apple 계정, **법적 실명**(별명·회사 이름이면 승인 지연), 실제 주소(사서함 불가).
- **조직(Organization)**: 법인만 가능(상호·DBA 불가), **D-U-N-S 번호** 필요, 조직 도메인 이메일과 공개된 웹사이트 필요(같은 출처). 개인사업자가 조직으로 가입할 수 있는지는 [미확인]입니다. 지금은 **개인 가입을 권합니다**(App Store에 판매자 이름이 실명으로 표시됨 [미확인: 표시 방식]).
- 사업자등록번호(BRN) 주의: 유료 앱·인앱 결제를 위한 **Paid Apps Agreement**의 한국 세금 정보 단계에서 사업자등록번호를 받고, 개인 개발자가 여기서 막힌 포럼 사례가 있습니다([한국 컴플라이언스 정보](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-korea-compliance-information), [포럼 사례](https://developer.apple.com/forums/thread/829386)). **무료 앱만 낼 때는 Paid Apps Agreement가 필요 없습니다**(`docs/app-store-submission.md` 3-5). 무료 앱 배포에도 한국 컴플라이언스 정보 입력을 요구하는지는 [미확인]입니다.
- 가입 승인 뒤 https://developer.apple.com/account → **Membership details**에서 **Team ID**를 메모합니다.

### 4-2. Apple 로그인 켜기 (`SETUP.md` 13-5 요약)

App Store 지침 4.8 때문에 Google 로그인만 있으면 반려될 가능성이 높습니다(`docs/app-store-submission.md` 3-6 #2). 제출 전에 꼭 합니다.

1. **Certificates, Identifiers & Profiles → Identifiers** → `com.juseok.Money-Check`(없으면 **+ → App IDs**로 만듦) → **Sign in with Apple** 체크 → Save.
2. **Identifiers → + → Services IDs** → `com.juseok.Money-Check.web` → Sign in with Apple **Configure**: Primary App ID `com.juseok.Money-Check`, 도메인 `<project-ref>.supabase.co`, Return URL `https://<project-ref>.supabase.co/auth/v1/callback`.
3. **Keys → +** → Sign in with Apple → Register → `.p8` **한 번만** 다운로드(저장소 폴더 밖에 보관) → Key ID 메모.
4. 저장소에서 `node web/scripts/apple-client-secret.mjs --team-id ... --key-id ... --client-id <Services ID> --key-file <.p8 경로>` → JWT 복사, **만료일을 달력에 적기**.
5. Supabase → **Authentication → Sign In / Providers → Apple**: 켜기, Client IDs `<Services ID>,com.juseok.Money-Check`, Secret Key = JWT → Save.
6. Vercel 환경 변수(Production·Preview) `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_ID_IOS`, `APPLE_CLIENT_ID_WEB`, `VITE_APPLE_SIGN_IN=1` → Redeploy.
7. iOS: `project.pbxproj`의 MoneyCheck 타깃 Debug·Release에 `CODE_SIGN_ENTITLEMENTS = MoneyCheck.entitlements;` 연결(또는 Xcode → Signing & Capabilities → + Capability → Sign in with Apple, 파일은 저장소 루트 `MoneyCheck.entitlements`), `AppConfig.appleSignInEnabled = true`. 이 두 코드 변경은 메인 세션에 맡겨도 됩니다.
8. 확인: 웹 로그인 화면의 "Apple로 계속하기", 아이폰 **설정 → 계정 및 가족 공유**의 Apple 버튼, Supabase **Authentication → Users**에 Provider `apple` 사용자.

> **Supabase에 넣은 JWT는 6개월마다 만료됩니다.** 만료되면 웹 Apple 로그인이 멈춥니다. 5개월 뒤로 달력 알림을 걸고 4번을 다시 실행합니다(6장).

### 4-3. 서명과 TestFlight

1. Mac에서 Xcode → **Settings → Accounts** → Apple 계정 추가 → 유료 팀이 보이는지 확인.
2. `MoneyCheck.xcodeproj` → MoneyCheck 타깃 → **Signing & Capabilities** → Team을 유료 팀으로, **Automatically manage signing** 켜기. 번들 ID `com.juseok.Money-Check`.
3. 실기기에 설치해 Google·Apple 로그인, 동기화, AI 인식, 계정 삭제를 한 번씩 확인(`docs/app-store-submission.md` 3-6 #11).
4. App Store Connect에 앱 레코드가 있어야 업로드할 수 있습니다 → 4-4의 1번을 먼저 합니다.
5. Xcode 위쪽 기기 선택을 **Any iOS Device (arm64)** → **Product → Archive** → Organizer → **Distribute App → App Store Connect → Upload**.
6. 수출 규정: `ITSAppUsesNonExemptEncryption = NO`를 넣거나 업로드 뒤 "운영체제 제공 암호화만 사용"으로 답합니다(`docs/app-store-submission.md` 3-4).
7. App Store Connect → 앱 → **TestFlight** → 빌드 처리 완료 후 **내부 테스트(Internal Testing)** 그룹 만들고 나(와 가족)를 추가 → iPhone의 TestFlight 앱으로 설치. 내부 테스트는 App Store Connect 팀 구성원만 가능하고 심사가 필요 없습니다 [미확인: 이번에 Apple 문서로 다시 확인하지 않음].

### 4-4. App Store Connect 앱 등록과 제출

`docs/app-store-submission.md` 3장에 세부 답안과 문구가 있습니다. 순서만 적습니다.

1. https://appstoreconnect.apple.com → **앱 → + → 신규 앱**: 플랫폼 iOS, 이름(예: `MoneyCheck - 가족 가계부`, 이미 쓰이는 이름이면 등록 불가), 기본 언어 **한국어**, 번들 ID **`com.juseok.Money-Check`**, SKU(예: `moneycheck-ios`), 사용자 액세스 전체.
2. **앱 개인정보 보호**: `docs/app-store-privacy-label.md` 그대로 입력. 개인정보처리방침 URL `https://mnck.vercel.app/privacy`.
3. **앱 정보 → 연령 등급**: `docs/app-store-submission.md` 1-2 표대로 → 예상 **4+**. 카테고리 **금융**(Kids 카테고리 금지).
4. **스크린샷**: **iPhone 6.9형**(1320×2868 등)과 **iPad 13형**(2064×2752 또는 2048×2732), 투명(알파) 없이 png/jpg, 크기당 1~10장([스크린샷 규격](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)). **iPad 지원 유지가 확정**(2026-12-09)이라 iPad 스크린샷도 필수입니다. 데모 데이터로 찍고 자녀 계정 화면·아동 표현은 넣지 않습니다(`docs/app-store-submission.md` 2-1, 3-1).
5. **URL**: 지원 URL `https://mnck.vercel.app/support`(이번 브랜치에서 추가 중 — **배포되고 문의 이메일이 보이는지 확인한 뒤** 넣기), 마케팅 URL `https://mnck.vercel.app`(선택).
6. **가격 및 사용 가능 여부**: 무료, 국가는 **대한민국만**(확정 2026-12-09).
7. **EU DSA 거래자 상태** 신고: [결정 필요] — 무료·개인 운영이면 비거래자 신고 가능성(`docs/app-store-submission.md` 3-5).
8. **앱 심사 정보**: 심사용 **데모 Google 계정**(개인 계정 금지, 가계부·데모 내역을 미리 만들어 둠)의 아이디·비밀번호는 **Sign-in information 칸에만**. 메모(Notes)는 `docs/app-store-submission.md` 3-3의 영어 초안을 쓰고 `[Sign in with Apple ...]`, `Contact: [이메일]`을 채웁니다. 심사 기간에는 `AI_OCR_DISABLED`를 켜지 않습니다.
9. 버전 페이지에서 TestFlight에 올린 **빌드 선택 → 심사에 제출**.
10. **Paid Apps Agreement**(비즈니스 → 계약)는 **유료 판매를 시작할 때만** 서명합니다(`docs/payments-setup.md` 6장).

---

## 5. Supabase Pro 전환 시 확인할 것

지금은 무료 요금제로 추정합니다(`monetization-review.md` 1장). 무료는 **자동 백업이 없고 1주일 비활동 시 프로젝트가 일시 정지**됩니다. Pro는 **월 $25부터**, 컴퓨트 크레딧 **월 $10 포함**(Micro 인스턴스 1개 분량), **일일 백업 7일 보관**, **비활동 일시 정지 없음**, 디스크 8GB, 월 활성 사용자 10만, 전송량 250GB 포함입니다([Supabase 요금](https://supabase.com/pricing), 2026-12-09 확인).

1. Supabase 대시보드 → 왼쪽 아래 조직(Organization) 선택 → **Billing**(조직 설정) → **Change subscription plan** → **Pro** → 카드 등록 [미확인: 버튼 이름]. 요금제는 프로젝트가 아니라 **조직 단위**입니다.
2. **Spend cap(지출 상한)**: Pro는 기본으로 켜져 있습니다. **켜 둔 채로 두세요.** 켜져 있으면 포함량을 넘는 사용은 추가 과금 대신 제한됩니다 [미확인: 제한 방식, 요금 페이지에는 "Pro는 기본으로 켜짐"만 확인]. 끄면 쓰는 만큼 더 나갑니다.
3. **컴퓨트 크기**: 기본(Micro)이면 $10 크레딧으로 덮여 월 $25 수준입니다. 크기를 올리면 그 차액이 추가됩니다. 지금 사용량으로는 올릴 필요가 없습니다.
4. **백업 확인**: 전환 다음 날 프로젝트 → **Database → Backups**(또는 Project Settings 아래 Backups)에 일일 백업이 생겼는지 봅니다 [미확인: 정확한 메뉴 위치]. 시점 복구(PITR)는 별도 유료 추가 기능이라 지금은 필요 없습니다.
5. **지역**: 요금제를 바꿔도 지역은 그대로 **Tokyo (ap-northeast-1)** 입니다. 처리방침의 "일본(도쿄)" 표기와 맞으니 **프로젝트를 새로 만들어 옮기지 마세요**(지역이 바뀌면 처리방침도 고쳐야 함).
6. **Auth 이메일 한도**: Supabase 기본 메일 발송은 시간당 몇 통 수준으로 제한되지만 [미확인: 정확한 수치], MoneyCheck은 Google·Apple 로그인만 쓰고 보호자 확인 메일은 Resend로 보내므로 영향이 거의 없습니다. 사용자 지정 SMTP 설정은 필요 없습니다.
7. **용량 확인**: **Reports**(또는 Project → Usage)에서 DB 크기(8GB 포함)와 연결 수를 가끔 봅니다. 영수증 사진은 서버에 저장하지 않으므로 DB 크기는 천천히 늘어납니다.
8. **전환 뒤 확인**: 확인 쿼리는 따로 없습니다. 웹·아이폰에서 로그인 → 내역 하나 추가 → 다른 기기에 동기화되는지만 봅니다. 요금제 전환으로 프로젝트 주소·키는 바뀌지 않습니다 [미확인: 전환 중 짧은 중단 여부].

---

## 6. 운영 중 정기 점검

| 주기 | 할 일 | 어디서 |
|---|---|---|
| **5개월마다**(Apple 로그인을 켠 뒤) | Apple client secret(JWT) 다시 만들어 Supabase Apple 설정에 붙여 넣기. 6개월에 만료되면 웹 Apple 로그인이 멈춤 | `SETUP.md` 13-5 4·5번 |
| 매달 | Anthropic Console 사용액과 월 지출 한도 확인 | https://console.anthropic.com → Billing·Limits [미확인: 메뉴 이름] |
| 매달 | AI 비용 집계(아래 쿼리). 서비스 전체 하루 상한(5,000원)에 자주 닿으면 `AI_LIMITS` 조정 검토 | Supabase SQL Editor, `SETUP.md` 12-1 |
| 매주(크론 추가 뒤) | Vercel 크론 실행 기록 확인 | Vercel → 프로젝트 → **Settings → Cron Jobs**(또는 Logs) |
| 가끔 | 자녀 계정 정리 후보, 보호자 메일 발송 실패 확인 | `SETUP.md` 13-7, 13-8 |
| 공개 범위를 넓히기 전 | 남은 법률 검토: 처리방침·약관 전문가 검토, 법정대리인 확인 방법(이메일 확인 링크)이 시행령의 방법에 해당하는지, 유료화 시 사업자 정보·환불 규정 | `docs/legal-notes.md`, `docs/payments-setup.md` 5장 |
| 도메인 갱신일 전 | 도메인 자동 갱신·결제 카드 확인(만료되면 보호자 메일 중단) | 도메인 등록 업체 |

**AI 비용 집계 쿼리** (읽기만)

```sql
select date_trunc('month', usage_day)::date as month,
       status,
       count(*)                          as images,
       round(sum(coalesce(cost_krw, 0))) as cost_krw
  from public.ai_usage
 group by 1, 2
 order by 1 desc, 2;
```

**필수: 사용 정지 계정 자동 정리 크론** — "만 14세 미만"이라고 답해 7일 정지된 기존 계정을 매일 정리하는 Vercel 크론(`/api/cron/purge-suspended`, 매일 KST 03시)이 있습니다. Vercel 환경 변수 **`CRON_SECRET`**(32자 이상 무작위 값, Production)이 **반드시** 있어야 돌아갑니다. 없으면 앱을 다시 열지 않는 정지 계정이 지워지지 않아 처리방침의 "7일 뒤 삭제"를 지키지 못합니다. 설정 순서는 `SETUP.md` 13-10에 있습니다. 알아 둘 점([Vercel Cron 관리](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [사용량과 요금](https://vercel.com/docs/cron-jobs/usage-and-pricing)):
- Hobby 요금제는 크론을 **하루 1회까지**만 돌릴 수 있고, 정한 시각의 그 시간대 안 아무 때나 실행됩니다.
- 크론은 **Production 배포에서만** 실행됩니다(Preview에서는 돌지 않음).
- `CRON_SECRET`이 있으면 Vercel이 `Authorization: Bearer <CRON_SECRET>` 헤더를 붙여 부릅니다. 서버는 이 값이 없으면 503, 다르면 401로 거절합니다.
- Vercel이 Cron Jobs를 새 기능(Schedules, 베타)으로 옮기는 중이라 화면 이름이 바뀔 수 있습니다 [미확인: 이전 일정].

---

## 7. 출처 모음

- Google: [Manage App Audience](https://support.google.com/cloud/answer/15549945), [Manage App Branding](https://support.google.com/cloud/answer/15549049), [OAuth 앱 검증](https://support.google.com/cloud/answer/13463073), [검증 안내](https://support.google.com/cloud/answer/9110914), [브랜드 검증](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification), [Google Cloud 도움말 13461325](https://support.google.com/cloud/answer/13461325)
- Resend: [도메인 추가](https://resend.com/docs/dashboard/domains/add-domain), [Vercel 연동](https://resend.com/docs/knowledge-base/vercel), [요금](https://resend.com/pricing), [무료 도메인 3개](https://resend.com/changelog/three-domains-on-the-free-tier)
- Apple: [가입](https://developer.apple.com/programs/enroll/), [한국 컴플라이언스 정보](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-korea-compliance-information), [세금 양식 개요](https://developer.apple.com/kr/help/app-store-connect/provide-tax-information/tax-forms-overview/), [스크린샷 규격](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications), [심사 지침](https://developer.apple.com/app-store/review/guidelines/)
- Supabase: [요금](https://supabase.com/pricing), [무료 프로젝트 일시 정지](https://supabase.com/docs/guides/platform/free-project-pausing)
- Vercel: [Hobby](https://vercel.com/docs/plans/hobby), [Cron 관리](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [Cron 사용량과 요금](https://vercel.com/docs/cron-jobs/usage-and-pricing)
- 저장소 문서: `SETUP.md`(4·5·6장, 13-5, 13-7, 13-9), `docs/app-store-submission.md`, `docs/app-store-privacy-label.md`, `docs/payments-setup.md`, `docs/monetization-review.md`, `web/src/legal/operator.ts`, `DECISIONS.md`
