# App Store 제출 준비 (iOS 앱)

> 2026-12-08 밤 작성. 코드와 Apple 공개 문서를 바탕으로 한 **초안**이며 법률 자문이 아닙니다. Apple 규정은 자주 바뀌므로 제출 직전에 App Store Connect 화면과 출처 링크를 다시 확인하세요.
> 함께 볼 문서: 개인정보 라벨 `docs/app-store-privacy-label.md`, 심사 위험 `docs/monetization-review.md` 2-5, 처리방침 메모 `docs/legal-notes.md`, 아동 동의 설계 `docs/CHILD_CONSENT_PLAN.md`, Apple 로그인 켜기 `SETUP.md` 13-5.

---

## 1. 연령 등급

### 1-1. 지금 제도
- 등급은 **4+, 9+, 13+, 16+, 18+** 다섯 단계입니다(12+·17+ 폐지). 국가·지역마다 따로 매겨질 수 있습니다. 2025년에 **앱 내 통제(In-App Controls), 기능(Capabilities), 의료·웰니스, 폭력 주제** 문항이 추가됐고, 2026-01-31부터는 답하지 않으면 업데이트를 제출할 수 없습니다. ([Updated age ratings](https://developer.apple.com/news/?id=ks775ehf), [Age Rating Updates](https://developer.apple.com/support/upcoming-requirements/requirement-20260131a))
- 2026-07: **소셜 미디어** 문항 추가, 2026-09부터 제출 시 필수. 소셜 미디어 기능이 있으면 최소 13+. ([9to5Mac 2026-07-09](https://9to5mac.com/2026/07/09/apple-adds-social-media-questions-to-app-store-connect-age-rating-questionnaire/))
- 2026-11-16: **위치 공유(Shared Location)**, **데이팅·관계(Dating and Relationships)** 설명 항목 추가, **2027-01-12까지** 모든 앱이 답해야 함. ([New age rating content descriptors](https://developer.apple.com/news/?id=yxkh08us))
- 항목별 최소 등급표와 한국 등급(ALL/12+/15+/19+): [Age ratings values and definitions](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions). 한국 지역 등급은 게임·엔터테인먼트 카테고리 앱 등에만 따로 표시됩니다(같은 출처).

### 1-2. 예상 답변

| 구분 | 문항 | 답 | 이유 |
|---|---|---|---|
| 성숙한 주제 | 욕설·저속한 유머, 공포, 술·담배·약물 | 없음 | 가계부 앱. 사용자가 고르는 카테고리 아이콘·문구에도 해당 내용 없음 |
| | 데이팅·관계 | 아니요 | 없음 |
| 의료·웰니스 | 의료·치료 정보, 건강·웰니스 주제 | 없음 | 없음("의료비" 같은 지출 카테고리 이름은 건강 정보 제공이 아님) |
| 성적 내용·노출 | 전부 | 없음 | |
| 폭력 | 만화·환상 폭력, 사실적 폭력, 총기·무기 | 없음 | |
| 우연 기반 활동 | 도박, 모의 도박, 경품·콘테스트, 루트 박스 | 없음 | |
| 기능 | 제한 없는 웹 접근 | **아니요** | 앱 안 브라우저 없음. 약관·처리방침·웹 설정은 정해진 주소를 SwiftUI `Link`로 Safari에서 엶(`AccountSettingsView.swift` 355·358·423행, `SettingsManagementViews.swift` 253·256행) |
| | 사용자 생성 콘텐츠 | **아니요** [확정 2026-12-09] | 내역은 초대 코드로 들어온 같은 가계부 구성원끼리만 보임. 공개 게시·검색·추천·다른 사용자 발견 기능 없음 → 지침 1.2(신고·차단·필터)가 겨냥하는 "UGC 플랫폼"이 아님. "예"로 답해도 등급은 4+로 같지만 심사원이 1.2의 신고·차단 기능을 요구할 수 있음 |
| | 메시지·채팅 | 아니요 | 없음 |
| | 소셜 미디어 | 아니요 | 피드·공유 확산 기능 없음 |
| | 위치 공유 | 아니요 | 위치 API 없음 |
| | 광고 | 아니요 | 광고 없음 |
| 앱 내 통제 | 보호자 통제(Parental Controls) | **예** [확정 2026-12-09] | 보호자가 자녀 계정의 AI 인식 허용 여부를 정하고, 동의 철회로 자녀 계정을 삭제할 수 있음(`docs/CHILD_CONSENT_PLAN.md` 3장). 등급은 4+ 그대로 |
| | 연령 확인(Age Assurance) | **아니요** [확정 2026-12-09] | 로그인 전 "만 14세 이상인가요?" **자기 신고**만 있고 신분증·추정 같은 검증은 없음. Apple이 자기 신고도 포함한다고 보면 "예"(등급 영향 없음) |

**예상 등급: 4+** (전 세계) — 위 표의 답은 2026-12-09에 확정되었습니다. 한국은 금융 카테고리라 별도 지역 등급 표시 없음(표시돼도 ALL). 등급을 일부러 올릴 이유는 없습니다. 만 14세 미만은 보호자 동의로만 가입하므로 4+여도 앱 정책과 충돌하지 않습니다.

---

## 2. 아동 관련

### 2-1. Kids 카테고리에 넣지 않음
- Kids 카테고리 앱은 제3자 광고·분석을 넣을 수 없고, 앱 밖 링크·구매는 보호자 확인 뒤에만 가능하며, 개인 식별 정보·기기 정보를 제3자에게 보내면 안 됩니다(지침 1.3, 5.1.4). ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Apple Kids](https://developer.apple.com/kids/))
- MoneyCheck은 영수증 사진을 제3자 AI(Anthropic, 미국)로 보내고, Google 로그인·약관 링크로 앱 밖에 나가므로 **Kids 카테고리에 넣으면 안 됩니다.** 일반 **금융** 카테고리로 냅니다.
- 지침 5.1.4: Kids 카테고리가 아닌 앱은 **앱 이름, 부제, 아이콘, 스크린샷, 설명**에 주 대상이 아동인 것처럼 보이는 표현을 쓰면 안 됩니다. 지침 2.3.8: "For Kids", "For Children" 같은 표현은 Kids 카테고리 전용입니다.
  - 쓰지 말 것: "어린이", "아이", "자녀용", "용돈기입장", "초등학생", "키즈", 아동 일러스트·캐릭터, 아이가 쓰는 장면의 스크린샷, 키워드의 "용돈".
  - 스크린샷에서 **설정 → 계정 및 가족 공유 → 자녀 계정** 화면, 자녀 첫 안내, 로그인 화면의 "만 14세 미만" 안내를 크게 보여 주지 않습니다(로그인 화면을 쓴다면 연령 질문은 작게 두거나 다른 화면을 씀).
  - 설명의 가족 공유는 "가족·함께 사는 사람과 같은 가계부"처럼 일반적으로 씁니다.

### 2-2. 만 14세 미만 가입 방식 (요약)
- 로그인 전에 "만 14세 이상인가요?"를 고릅니다. 미만이면 **보호자가 먼저 동의**(웹 설정 → 확인 메일 링크)한 뒤 받은 **10자리 자녀 초대 코드**가 있어야만 가입되고, 코드 없이 미만으로 로그인한 계정은 지웁니다. 자녀의 사진은 보호자가 따로 동의했을 때만 AI로 보냅니다. (`docs/CHILD_CONSENT_PLAN.md`, 처리방침 8번)
- 확인 메일 발송(Resend) 설정 전에는 자녀 가입이 열리지 않습니다.

### 2-3. 심사 위험과 대응

| 위험 | 대응 |
|---|---|
| 심사원이 "아동 대상 앱인데 Kids 카테고리가 아니다"로 봄 | 메타데이터에 아동 표현을 쓰지 않음(2-1). 심사 메모에 "주 대상은 성인 가구, 만 14세 미만은 한국 개인정보 보호법 제22조의2에 따라 보호자 동의로만 구성원 가입 허용"이라고 적음 |
| 아동 데이터의 제3자 AI 전송 | 기본은 보내지 않음. 보호자의 별도 동의가 있을 때만, 그 전에는 기기 안 인식(Vision)만 사용. 심사 메모에 적음 |
| 연령 질문이 차별·불필요한 정보 수집으로 보임 | 한국 법(만 14세 미만 법정대리인 동의 의무) 때문임을 심사 메모에 적음. 수집은 "14세 이상 여부"와 보호자가 입력하는 자녀 출생 연·월뿐 |
| 심사원이 "만 14세 미만"을 골라 계정이 삭제됨 | 심사 메모에 "**네, 만 14세 이상이에요**를 고르고 로그인"이라고 분명히 적음 |
| 보호자 메뉴가 웹으로 연결됨 | 결제가 아니므로 3.1 문제는 없음. 심사 메모에 "보호자 동의는 확인 메일이 필요해 웹에서 처리"라고 적음 |

---

## 3. 제출 체크리스트

### 3-1. 스크린샷

출처: [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)

| 기기 | 크기(세로, 픽셀) | 필요 여부 |
|---|---|---|
| iPhone 6.9형 | **1320×2868** (또는 1290×2796, 1260×2736) | 6.9형 또는 6.5형(1284×2778, 1242×2688) 중 하나는 필요. 6.9형을 권장 |
| iPad 13형 | **2064×2752** 또는 2048×2732 | **iPad를 지원하면 필수** |

- 한 기기 크기당 1~10장, `.png`/`.jpg`/`.jpeg`, **알파 채널(투명) 없이**. 큰 크기만 올리면 작은 기기용은 자동으로 줄여 씁니다(같은 출처). 6.1형 등 다른 크기가 필수로 표시되는지는 출처 요약이 엇갈려, 업로드 화면의 필수 표시를 확인하세요.
- **iPad 지원: 지금 설정 그대로 유지** [확정 2026-12-09] `project.pbxproj`의 `TARGETED_DEVICE_FAMILY = "1,2"`라 iPad 앱으로도 나가므로 **iPad 13형 스크린샷이 필수**이고 iPad 화면 점검도 필요합니다. 대안: iPhone 전용으로 내려면 Xcode → 타깃 → Supported Destinations에서 iPad를 뺍니다(그러면 iPad 스크린샷 불필요, pbxproj는 이번에 고치지 않음).
- 만드는 법(맥): 시뮬레이터 iPhone 17 Pro Max(6.9형)·iPad Pro 13형에서 데모 데이터로 화면을 띄우고 **File → Save Screen**(⌘S). 알파 확인 `sips -g hasAlpha 파일.png`, 있으면 `sips -s format jpeg 파일.png --out 파일.jpg`.
- `docs/screenshots/`의 기존 이미지는 웹 화면이라 그대로 쓸 수 없습니다.
- 실제 이메일·이름·실제 가계부 금액이 보이지 않게 데모 계정 데이터로 찍습니다.
- 권하는 순서: ① 이번 달 메인(수입·지출·예산) ② 내역 입력 ③ 영수증 AI 인식 결과 확인 화면 ④ 그래프 ⑤ 결제 수단 그룹·예산 ⑥ 가족 공유(초대 코드) ⑦ 다크 모드.

#### 스크린샷 화면과 문구

화면 6장(달력 메인, 내역 추가, 영수증 인식, 그래프, 그룹 예산, 가족 공유)의 순서·한 줄 문구·크기, 찍는 방법(맥 시뮬레이터), 데모 데이터 넣는 법은 **`docs/store-screenshots.md`**에 있습니다.
- 웹 데모로 만든 시안: `SHOTS_DIR=<폴더> npm run shots:store`(`web/`에서 실행). 같은 6장을 iPhone 6.9형(1320×2868)·iPad 13형(2064×2752) 크기 JPEG로 만들지만 **배치와 문구를 정하기 위한 시안일 뿐**입니다. App Store에는 iOS 앱에서 찍은 화면만 올립니다(지침 2.3.3: 앱의 실제 사용 화면).
- 문구와 화면에 아동 대상으로 보이는 표현을 쓰지 않습니다(2-1).

### 3-2. 메타데이터 초안 (한국어)

글자 수 제한: 이름 30자, 부제 30자, 키워드 100자, 프로모션 텍스트 170자, 설명 4000자. 이름 "MoneyCheck"이 App Store에서 이미 쓰이는지 App Store Connect 앱 등록 때 확인하세요(같은 이름은 등록 불가).

- **앱 이름:** `MoneyCheck - 가족 가계부`
  - 대안: `머니체크: 가계부·예산`
- **부제:** `영수증 AI 인식, 가족과 함께 쓰는 가계부`
  - 대안: `예산 관리와 지출 기록을 간편하게`
- **키워드(쉼표, 띄어쓰기 없이):** `가계부,예산,지출,수입,지출관리,돈관리,영수증,자산,저축,카드,가족,공유,부부,월급,고정지출`
  - 앱 이름에 이미 있는 단어(가계부)는 빼도 검색에 잡힙니다. 남는 글자 수를 다른 단어에 쓰려면 "가계부"를 뺍니다. 경쟁 앱 이름은 넣지 않습니다(지침 2.3.7). "용돈"은 아동 대상으로 보일 수 있어 넣지 않습니다.
- **프로모션 텍스트:** `영수증 사진을 고르면 AI가 날짜·금액·카테고리를 읽어 내역 후보를 만들어 줘요. 초대 코드로 가족과 같은 가계부를 함께 써 보세요.`
- **설명:**

```
MoneyCheck은 수입과 지출을 기록하고, 예산을 세우고, 가족과 같은 가계부를 함께 쓰는 가계부 앱입니다.

■ 간편한 기록
- 날짜, 금액, 카테고리, 메모, 결제 수단으로 수입·지출·고정 지출을 기록해요.
- 반복되는 고정 지출은 한 번만 등록하면 매달 들어가요.
- 카테고리와 결제 수단은 직접 만들고 색과 아이콘을 고를 수 있어요.

■ 예산과 한눈에 보기
- 월 예산과 결제 수단 그룹별 예산을 정하고 남은 금액을 확인해요.
- 카테고리별 그래프로 어디에 많이 썼는지 볼 수 있어요.
- 저축 목표를 만들어 모은 금액을 기록해요.

■ 영수증 인식
- 영수증 사진을 고르면 내역 후보를 만들어 줘요. 저장하기 전에 직접 확인하고 고칠 수 있어요.
- 처음 쓸 때 동의하면 AI(Anthropic Claude)가 사진을 읽어요. 동의하지 않으면 사진은 기기 밖으로 나가지 않고 기기 안에서만 읽어요. 동의는 설정에서 언제든 끌 수 있어요.

■ 가족과 함께
- 로그인하면 초대 코드로 가족을 초대해 같은 가계부를 함께 쓸 수 있어요.
- 여러 기기에서 자동으로 동기화돼요. 인터넷이 없을 때도 기록하고, 연결되면 맞춰져요.

■ 로그인 없이도
- 로그인하지 않으면 이 기기 안에서만 쓸 수 있어요. 필요하면 JSON 백업 파일로 내보내고 불러올 수 있어요.

■ 개인정보
- 광고와 추적이 없어요. 영수증 사진은 운영자 서버에 저장하지 않아요.
- 계정은 설정 → 계정 및 가족 공유 → 계정 삭제에서 언제든 지울 수 있어요.
- 개인정보처리방침: https://mnck.vercel.app/privacy
- 이용약관: https://mnck.vercel.app/terms
```

  - 설명의 기능 문구는 2026-12-08 코드 기준입니다. 제출 전 실제 앱에서 하나씩 확인하고, 없는 기능은 지웁니다(지침 2.3.1 정확한 메타데이터).
  - Apple 로그인을 켜기 전이면 "Google 또는 Apple 계정으로 로그인" 같은 문구는 넣지 않습니다.

- **카테고리:** 기본 **금융(Finance)**. 보조 카테고리는 비우거나 "생산성".
- **가격:** 무료, 앱 내 구입 없음.
- **저작권:** `2026 황주석`
- **지원 URL(필수):** `https://mnck.vercel.app/support` (도움말 페이지: 로그인, 영수증 인식, 가족 공유, 나이 확인, 계정 삭제 방법, 문의처. 내용은 `web/src/legal/support.ts`)
  - **제출 전에 이 페이지에 실제 연락처 이메일이 보여야 합니다.** 문의처는 `web/src/legal/operator.ts`의 `contactEmail`을 그대로 보여 주는데, 지금은 '연락처 준비 중'(2026-12-09 결정)입니다. 이 상태로는 Apple 지원 URL 요건(사용자가 연락할 수 있는 방법)을 채우지 못하므로, 이메일을 정해 `contactEmail`을 바꾸고 배포한 뒤 `/support`에서 이메일이 보이는지 확인하고 제출합니다(`SETUP.md` 13-4).
- **마케팅 URL(선택):** `https://mnck.vercel.app`
- **개인정보처리방침 URL(필수):** `https://mnck.vercel.app/privacy`

### 3-3. 심사 메모 초안 (App Review Information → Notes, 영어 권장)

심사원이 읽기 쉽게 영어로 쓰고, 로그인 정보는 **App Store Connect의 "Sign-in information" 칸에만** 넣습니다(저장소·문서에 비밀번호를 적지 않음). 지침 2.1(a): 로그인이 있으면 데모 계정 정보를 주고 서버를 켜 둬야 합니다.

```
MoneyCheck is a household budgeting app (income/expense records, budgets, charts) with optional
cloud sync and family sharing of one ledger between invited members.

1. Using the app without an account
   All core features work on-device without signing in. Sign-in is only needed for sync,
   family sharing and AI receipt recognition.

2. Signing in (demo account)
   Main screen gear icon (Settings) > "계정 및 가족 공유" (Account & Family Sharing).
   Before the sign-in buttons are enabled, the app asks "만 14세 이상인가요?" (Are you 14 or older?).
   Please choose "네, 만 14세 이상이에요" (Yes). Choosing "under 14" requires a guardian invite code
   and an account without one is deleted, as required by Korean law (see 5).
   Then tap "Google로 로그인" (Sign in with Google) and use the Google account in "Sign-in information".
   The demo account already belongs to a household with sample data.
   [Sign in with Apple: available / not yet available — update before submitting]

3. Account deletion (5.1.1(v))
   Settings > 계정 및 가족 공유 > 계정 삭제 (Delete Account). Type "계정 삭제" to confirm.
   Only the user's own account is deleted. If other family members remain, the shared ledger stays
   with them; if the user is the last member, the ledger is deleted too.
   (Please do not delete the demo account, or tell us so we can recreate it.)

4. AI receipt recognition and consent (5.1.2(i))
   On first use of receipt recognition (round receipt button at the bottom of the main screen > choose photos),
   the app asks for consent
   to send the selected photos to Anthropic (Claude API, USA). Without consent, photos never leave
   the device and on-device text recognition (Apple Vision) is used instead.
   The operator does not store photos; Anthropic does not train on them and deletes them within
   30 days. Consent can be withdrawn at any time in Settings.

5. Users under 14 (Korean Personal Information Protection Act, Article 22-2)
   The app is not directed at children and is not in the Kids category. A child under 14 can join
   only as a member of a guardian's household after the guardian consents on the web and confirms
   by email; the guardian then gives the child a one-time invite code. A child's photos are sent to
   the AI only if the guardian separately agrees. No ads, no third-party analytics SDKs and no
   tracking for anyone.

6. Contact: [이메일을 채워 넣기]
```

**데모 계정 준비(사용자가 직접):**
1. 심사 전용 Google 계정을 새로 만듭니다(개인 계정 금지). 2단계 인증을 켜면 심사원이 로그인할 수 없으니 끄거나, 심사 기간 동안 로그인 확인 요청이 오는지 지켜봅니다. 새 기기 로그인 시 Google이 추가 확인을 요구할 수 있다는 점을 알고 있어야 합니다.
2. Google 로그인이 "테스트" 상태라면 그 계정을 테스트 사용자에 추가하거나 앱을 게시 상태로 바꿉니다(`SETUP.md` 4장, `docs/monetization-review.md` 2장 "Google 로그인 공개").
3. 그 계정으로 로그인 → "만 14세 이상" → 가계부 만들기 → 데모 내역 20~30건, 예산, 그룹 입력.
4. 심사 기간에 `AI_OCR_DISABLED`를 켜지 않고, 하루 비용 상한이 심사원의 몇 번 시험을 막지 않는지 확인합니다.
5. 아이디·비밀번호는 App Store Connect "Sign-in information"에만 적습니다.

### 3-4. 수출 규정 준수(암호화)

- 앱의 암호화 사용: HTTPS(`URLSession`, Supabase·`https://mnck.vercel.app`), Keychain 저장, CryptoKit SHA-256(Apple 로그인 nonce, 결정적 UUID), `SecRandomCopyBytes`. 모두 **운영체제가 제공하는 암호화**이고 자체 암호 알고리즘은 없습니다.
- Apple 안내: 운영체제에 들어 있는 암호화만 쓰면(예: `URLSession`의 HTTPS) 수출 서류 업로드가 면제됩니다. ([Overview of export compliance](https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance), [Complying with encryption export regulations](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations), [Export compliance documentation](https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption/))
- **권장: `ITSAppUsesNonExemptEncryption = NO`.** 지금 `project.pbxproj`에는 이 키가 없습니다. 이 프로젝트는 `GENERATE_INFOPLIST_FILE = YES`로 Info.plist를 빌드 설정(`INFOPLIST_KEY_*`)에서 만들기 때문에(258-263행, 290-295행), 넣는 방법은 둘 중 하나입니다(이번 작업에서 pbxproj는 고치지 않음).
  1. Xcode → MoneyCheck 타깃 → **Info** 탭 → `+` → "App Uses Non-Exempt Encryption" = `NO` (Debug·Release 모두에 `INFOPLIST_KEY_ITSAppUsesNonExemptEncryption = NO;`가 생기는지 확인)
  2. 키를 넣지 않고, 빌드를 올릴 때마다 App Store Connect의 수출 규정 질문에 "표준 암호화만 사용 / 면제"로 답
- 키를 NO로 넣어도 질문을 받았다는 포럼 사례와, 화면 문구가 헷갈린다는 사례가 있습니다([포럼 802746](https://developer.apple.com/forums/thread/802746), [포럼 802828](https://developer.apple.com/forums/thread/802828)). 그럴 때는 "운영체제 제공 암호화만 사용"에 해당하는 선택지를 고릅니다.
- 빌드 뒤 `MoneyCheck.app/Info.plist`에 키가 들어갔는지 확인합니다.

### 3-5. 그 밖의 App Store Connect 항목
- **앱 개인정보 보호:** `docs/app-store-privacy-label.md` 그대로.
- **연령 등급:** 1-2 표.
- **EU 디지털 서비스법(DSA) 거래자 상태:** EU에 배포하지 않아도 거래자 여부를 신고해야 합니다. 거래자로 신고하면 전화번호·이메일·주소가 EU 상품 페이지에 공개됩니다. 무료·비영리 개인 운영이면 비거래자로 신고하거나, 처음에는 배포 국가를 **대한민국만** 고르는 방법이 있습니다. 거래자 여부 신고는 [결정 필요] ([DSA trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements))
- **배포 국가: 처음에는 대한민국만** [확정 2026-12-09] 처리방침·약관이 한국어·한국 법 기준이기 때문입니다. 다른 나라로 넓히려면 처리방침 번역·현지 법 검토가 먼저 필요합니다.
- **유료 앱·인앱 결제는 없음** → Paid Apps Agreement, 한국 세금 양식·사업자등록번호는 유료화 때 필요(`docs/monetization-review.md` 3-4).

### 3-6. 남은 막힌 일 (제출 전에 꼭)

| # | 할 일 | 누가 | 근거 |
|---|---|---|---|
| 1 | **유료 Apple Developer Program 가입**(연 $99). 없으면 배포 서명·TestFlight·App Store Connect 앱 등록 불가 | 사용자 | `docs/monetization-review.md` 2-5 |
| 2 | **Apple 로그인 켜기**: App ID에 Sign in with Apple, Services ID·Key, Supabase 설정, `CODE_SIGN_ENTITLEMENTS = MoneyCheck.entitlements` 연결(저장소 루트 파일, 지금 pbxproj에 없음), `AppConfig.appleSignInEnabled = true`(`CloudOCRService.swift` 13행). 지침 4.8: Google 로그인만 있으면 이메일을 숨길 수 있는 다른 로그인 방식을 함께 제공해야 함 → **안 하면 반려 가능성 높음** | 사용자 + 코드 | `SETUP.md` 13-5, [지침 4.8](https://developer.apple.com/app-store/review/guidelines/) |
| 3 | `PrivacyInfo.xcprivacy` 검토(사진 연결 여부·분석 목적 결정)와 Archive 후 Privacy Report 확인 | 사용자 | `docs/app-store-privacy-label.md` 4·6장 |
| 4 | App Store Connect 앱 레코드 만들기(번들 ID `com.juseok.Money-Check`, 이름, 기본 언어 한국어, SKU) | 사용자 | |
| 5 | 심사용 데모 Google 계정과 데모 데이터 | 사용자 | 3-3 |
| 6 | 문의 이메일(`contactEmail`) 채우고 배포 → 지원 URL `https://mnck.vercel.app/support`에 이메일이 보이는지 확인(시행일은 2026-12-09로 채워짐) | 사용자 | `SETUP.md` 13-4, 3-2 |
| 7 | 서버 준비: DB 0004·0005 적용과 배포(계정 삭제·연령 확인 RPC가 없으면 앱 기능 실패) | 사용자 | `SETUP.md` 13-1, `docs/CHILD_CONSENT_PLAN.md` |
| 8 | iPad 지원 유지 [확정 2026-12-09] → iPad 13형 스크린샷·iPad 화면 점검 (대안: iPhone 전용) | 사용자 | 3-1 |
| 9 | 스크린샷(iOS 시뮬레이터에서 데모 데이터로)·메타데이터 작성(아동 표현 금지). 1~5번은 iPhone·iPad 촬영 끝(2026-12-12), 6번 가족 공유는 데모 계정 필요 | 사용자 | 3-1, 3-2, `docs/store-screenshots.md` |
| 10 | 수출 규정 키 넣기 또는 업로드 때 답하기 | 사용자 | 3-4 |
| 11 | 실기기에서 서명 빌드로 로그인·동기화·AI 인식·계정 삭제 한 번씩 확인 | 사용자 | |
| 12 | EU DSA 거래자 상태 신고, 배포 국가 대한민국만 [확정 2026-12-09] | 사용자 | 3-5 |

---

## 4. 출처 모음
- App Review Guidelines(1.2, 1.3, 2.1, 2.3.7, 2.3.8, 4.8, 5.1.1, 5.1.2, 5.1.4): https://developer.apple.com/app-store/review/guidelines/
- Apple Kids: https://developer.apple.com/kids/
- 새 연령 등급: https://developer.apple.com/news/?id=ks775ehf , https://developer.apple.com/support/upcoming-requirements/requirement-20260131a
- 연령 등급 값과 정의(한국 포함): https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions
- 새 설명 항목(위치 공유·데이팅): https://developer.apple.com/news/?id=yxkh08us
- 소셜 미디어 문항: https://9to5mac.com/2026/07/09/apple-adds-social-media-questions-to-app-store-connect-age-rating-questionnaire/
- 스크린샷 규격: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications
- 수출 규정: https://developer.apple.com/help/app-store-connect/manage-app-information/overview-of-export-compliance , https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations
- 앱 개인정보 정의: https://developer.apple.com/app-store/app-privacy-details/
- 개인정보 매니페스트: https://developer.apple.com/documentation/bundleresources/privacy-manifest-files
- EU DSA: https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements
