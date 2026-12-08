# App Store Connect "앱 개인정보 보호" 입력값 (iOS 앱)

> 2026-12-08 밤, 코드를 기준으로 작성했습니다. **법률 자문이 아닙니다.** 제출 전에 사용자가 직접 확인하세요.
> 이 문서, `MoneyCheck/PrivacyInfo.xcprivacy`(개인정보 매니페스트), 처리방침(`web/src/legal/privacy.ts` → https://mnck.vercel.app/privacy)은 **같은 내용**이어야 합니다. 앱이 새 정보를 모으기 시작하면 셋을 함께 고칩니다.
> 줄 번호는 2026-12-08 기준이라 이후 수정으로 조금 달라질 수 있습니다.

## 1. 판단 기준 (Apple 정의)

| 기준 | Apple 문구(요지) | 출처 |
|---|---|---|
| "수집(collect)" | 데이터를 기기 밖으로 보내서, 운영자나 **제3자 파트너**가 그 요청을 실시간으로 처리하는 데 필요한 시간보다 **오래** 볼 수 있으면 수집. 보내고 처리 직후 버리면(토큰·IP를 저장하지 않는 경우 등) 수집 아님 | [App privacy details](https://developer.apple.com/app-store/app-privacy-details/) |
| 기기 안에서만 처리 | 기기 밖으로 나가지 않는 데이터는 수집이 아님 | 같은 출처 |
| "사용자에게 연결됨(linked)" | 수집 **전에** 사용자 ID·이름 같은 직접 식별자를 떼고, 수집 뒤에도 다시 연결하지 않아야 "연결 안 됨" | 같은 출처 |
| 선택 공개(optional disclosure) | 추적·광고에 안 쓰고, 핵심 기능이 아닌 드문 경우에만, 사용자가 매번 직접 골라서 보내는 등 **모든 조건**을 만족해야 생략 가능 | 같은 출처 |
| 목적 "앱 기능" | 인증, 기능 제공, 부정 사용 방지, 보안, 서버 운영, 고객 지원 등 | 같은 출처 |
| 개인정보 매니페스트 | 앱과 SDK는 `PrivacyInfo.xcprivacy`에 수집 데이터와 Required Reason API 사용 사유를 적음. 2024-05-01부터 사유가 없으면 App Store Connect가 업로드를 받지 않음 | [Privacy manifest files](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files), [Describing use of required reason API](https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api) |

**MoneyCheck에 적용하면:** 로그인하지 않고 기기 안에서만 쓰면(SwiftData) 아무것도 수집하지 않습니다. 하지만 라벨은 앱의 **모든 사용 방식**을 기준으로 적어야 하므로, 로그인·동기화·AI 인식을 쓸 때 기준으로 답합니다. 위탁 업체(Supabase, Vercel, Anthropic)에 저장되는 것도 "제3자 파트너"가 보관하는 것이므로 수집으로 봅니다.

## 2. 첫 질문

| App Store Connect 질문 | 답 |
|---|---|
| 귀하 또는 타사 파트너가 이 앱에서 데이터를 수집합니까? | **예** |
| 추적(Tracking)에 사용합니까? (모든 항목) | **아니요** — 광고 SDK·분석 SDK·광고 식별자(IDFA) 없음, 데이터 브로커 제공 없음. `project.pbxproj`의 `packageProductDependencies`가 비어 있어 외부 SDK가 없음 |
| 개인정보처리방침 URL | `https://mnck.vercel.app/privacy` |
| 사용자 개인정보 선택 URL(선택 항목) | 비워 두거나 `https://mnck.vercel.app/privacy` (7번 "이용자의 권리") |

## 3. 수집 항목별 입력값

목적은 **앱 기능(App Functionality)**이고 "제품 상호 작용"만 **분석(Analytics)**을 함께 고릅니다. 추적은 모든 항목 **아니요**입니다.

| App Store Connect 분류 → 항목 | 수집 | 사용자에게 연결 | 추적 | 목적 | 코드 근거 |
|---|---|---|---|---|---|
| 연락처 정보 → **이메일 주소** | 예 | **예** | 아니요 | 앱 기능 | Google/Apple 로그인 응답의 이메일을 세션에 저장(`MoneyCheck/Services/AuthService.swift` 360-369행 `AuthSession(... email: ...)`), Supabase Auth와 `household_members.email`에 저장(`supabase/migrations/0001_init.sql` 18-27행), 가족 구성원 목록에 표시(`MoneyCheck/Services/SyncDTOs.swift` 769-773행) |
| 연락처 정보 → **이름** | 예 | **예** | 아니요 | 앱 기능 | 표시 이름(`AuthService.swift` 361행 `fullName ?? name`), Apple 로그인 이름을 `PUT /auth/v1/user`로 저장(`AuthService.swift` 209행), `household_members.display_name` |
| 식별자 → **사용자 ID** | 예 | **예** | 아니요 | 앱 기능 | Supabase 계정 ID(`AuthService.swift` 366행 `userID`), 모든 가계부 행의 `created_by`/`updated_by`, `household_members.user_id` |
| 금융 정보 → **기타 금융 정보** | 예 | **예** | 아니요 | 앱 기능 | 내역(날짜·종류·금액·카테고리·메모·결제 수단·반복), 카테고리, 결제 수단·그룹, 예산, 저축 목표, 가계부 이름을 Supabase로 동기화(`MoneyCheck/Services/SyncDTOs.swift` 128행 `TransactionDTO` 외 `CategoryDTO`·`PaymentSourceDTO`·`PaymentGroupDTO`·`GroupBudgetDTO`·`HouseholdSettingDTO`·`MonthlyConfigDTO`·`SavingsAccountDTO`, `MoneyCheck/Services/SyncService.swift` "3. dirty upsert" 1348행 부근, `create_household` 1547행) |
| 사용자 콘텐츠 → **사진 또는 비디오** | 예 | **예** (아래 4-1) | 아니요 | 앱 기능 | AI 인식에 동의한 사용자가 고른 영수증 사진을 긴 변 1600px JPEG로 줄여 `POST https://mnck.vercel.app/api/ocr`로 보냄(`MoneyCheck/Services/CloudOCRService.swift` 223-255행). 서버는 사진을 저장하지 않고 Anthropic에 그대로 전달(`web/api/_lib/ocrCore.ts` 385-420행). Anthropic은 API 입력을 최대 30일 보관 |
| 사용 데이터 → **제품 상호 작용** | 예 | **예** | 아니요 | 앱 기능, **분석** (아래 4-2) | AI 사용 기록 `ai_usage`(이용 시각, 사진 장수, 모델, 토큰 수, 비용, 성공·실패, 응답 시간, user_id·household_id)로 사용자·가계부별 한도와 남용 방지, 비용 관리(`supabase/migrations/0003_ai_usage.sql` 31-57행). 탈퇴하면 user_id·household_id를 비움 |
| 기타 데이터 → **기타 데이터 유형** | 예 | **예** | 아니요 | 앱 기능 | 만 14세 이상 여부와 확인 시각(`confirm_age_14_plus`, `SyncService.swift` 759-763행, `supabase/migrations/0005_child_consent.sql` 30행 `user_age_checks`), AI 인식 동의 기록(`set_ai_consent`, `SyncService.swift` 570-575행, `0004_account_consent.sql` 24행 `user_consents`), 자녀 초대 코드로 가입(`/api/child-claim`, `SyncService.swift` 793행), 보호자 동의 기록(`child_links`, 0005 38행 — 동의 자체는 웹에서 함) |

**수집하지 않음으로 답하는 것**

| 분류 | 이유(코드 근거) |
|---|---|
| 위치(정밀·대략) | 위치 API 없음. 서버도 IP로 위치를 추정하지 않음 |
| 연락처(주소록), 전화번호, 실제 주소 | 해당 API·입력란 없음. 초대 코드는 `ShareLink`로 사용자가 직접 공유(`AccountSettingsView.swift` 728행) |
| 건강·피트니스, 민감 정보 | 없음 |
| 구입 내역 | 앱 안 결제 없음. 사용자가 적은 지출 내역은 "기타 금융 정보"로 공개 (4-3) |
| 검색·탐색 기록 | 검색은 기기 안에서만(`SearchView.swift`) |
| 기기 ID | `identifierForVendor`·광고 식별자 사용 없음(검색 결과 0건) |
| 진단(충돌·성능 데이터) | 충돌 보고 SDK 없음. `latency_ms`는 AI 한도 기록의 일부라 "제품 상호 작용"에 포함 |
| 오디오, 게임 콘텐츠, 고객 지원, 기타 사용자 콘텐츠 | 없음. 문의는 앱 밖 이메일 |
| 카테고리 사진, 내역 사진 | 기기 안 SwiftData에만 저장하고 동기화하지 않음(`SyncDTOs.swift` 1027·1092·1102행 `photoData: nil`, "사진은 기기 로컬 전용") |
| 로컬 알림 | `UNUserNotificationCenter` 기기 안 알림(`SettingsManagementViews.swift` 271행), 서버로 보내지 않음 |

## 4. 판단이 필요했던 부분 (사용자 확인 권장)

### 4-1. 영수증 사진: "수집, 사용자에게 연결됨" [야간 임시 결정 — 아침 확인 필요]
- **수집으로 본 이유:** 운영자 서버는 저장하지 않지만 Anthropic이 안전 점검을 위해 최대 30일 보관합니다([Anthropic Commercial Terms](https://www.anthropic.com/legal/commercial-terms), `docs/legal-notes.md` 1장). "제3자 파트너가 실시간 처리보다 오래 볼 수 있음"에 해당합니다.
- **연결됨으로 정한 이유(보수적 선택):** 영수증에는 상호·카드 끝자리·회원 이름이 찍힐 수 있고, 사진 한 장마다 남는 AI 사용 기록(`ai_usage`, `image_index`)이 사용자·가계부에 연결돼 있습니다. 공개를 더 하는 쪽은 심사에서 문제 되지 않습니다.
- **참고(연결 안 됨으로 볼 여지):** 서버가 Anthropic에 보내는 것은 사진, 카테고리 목록, 날짜뿐이고 사용자 ID·이메일·metadata는 보내지 않으며(`ocrCore.ts` 391-404행), `ai_usage`에는 사진 내용이 저장되지 않습니다(`0003_ai_usage.sql` 52행 주석). 나중에 "연결 안 됨"으로 바꾸려면 `PrivacyInfo.xcprivacy`의 `NSPrivacyCollectedDataTypePhotosorVideos` → `NSPrivacyCollectedDataTypeLinked`도 `<false/>`로 함께 바꿉니다.

### 4-2. AI 사용 기록: "제품 상호 작용", 목적 앱 기능 + 분석 [야간 임시 결정 — 아침 확인 필요]
- 기능을 몇 번 썼는지에 가까워 "제품 상호 작용"으로 골랐습니다. "기타 사용 데이터"로 골라도 틀리지 않습니다.
- 목적: "앱 기능"(한도 적용·남용 방지)과 "분석"(처리방침의 "비용 관리" — 비용 통계로 모델·한도를 정하는 데 씀). 매니페스트에도 `NSPrivacyCollectedDataTypePurposeAppFunctionality`, `NSPrivacyCollectedDataTypePurposeAnalytics` 두 개를 넣었습니다. 분석은 운영자가 직접 하는 집계이고 제3자 분석 도구는 없습니다.

### 4-3. 메모·가계부 이름
- 메모와 가계부·카테고리 이름은 내역의 일부로 보고 "기타 금융 정보"에 포함했습니다. "기타 사용자 콘텐츠"를 따로 추가해도 됩니다(더 보수적).

### 4-4. 서버 접속 기록(IP 등)
- 운영자 코드는 IP를 저장하지 않습니다. Vercel·Supabase가 운영 로그로 잠시 보관하지만 위치 추정·사용자 연결에 쓰지 않으므로 공개하지 않는 것으로 정했습니다(Apple 예시: "IP 주소를 보내고 보관하지 않으면 공개하지 않아도 됨"). 처리방침에는 "자동 수집 정보"로 적혀 있어 처리방침 쪽은 더 넓게 공개한 상태입니다.

## 5. 아동 데이터

- Apple 라벨에는 아동 전용 항목이 없습니다. 보호자 동의로 가입한 만 14세 미만 자녀의 데이터도 **같은 항목**(이메일, 이름, 사용자 ID, 기타 금융 정보, 사진은 보호자가 AI에 동의한 경우만)으로 수집되며, 위 표에 이미 포함됩니다.
- 보호자가 웹에서 입력하는 자녀의 출생 연·월과 동의 기록은 "기타 데이터 유형"에 포함했습니다. iOS 앱에서는 보호자 메뉴를 웹으로 연결합니다(`AccountSettingsView.swift` 418-423행, 결정 N7).
- 앱은 Kids 카테고리가 아니며, 누구에게도 광고·추적을 하지 않고 제3자 분석 도구를 쓰지 않습니다(4-2의 "분석"은 운영자 자체 비용 집계). 자세한 심사 대응은 `docs/app-store-submission.md` 2장.

## 6. 개인정보 매니페스트(`MoneyCheck/PrivacyInfo.xcprivacy`)

### 6-1. 넣은 값
- `NSPrivacyTracking` = false, `NSPrivacyTrackingDomains` = 빈 배열.
- `NSPrivacyCollectedDataTypes`: 위 3장 표의 7개(EmailAddress, Name, UserID, OtherFinancialInfo, PhotosorVideos, ProductInteraction, OtherDataTypes). 7개 모두 사용자에게 연결됨, 추적 아님. 목적은 모두 앱 기능이고 ProductInteraction만 분석을 더합니다.
- `NSPrivacyAccessedAPITypes`: **UserDefaults 하나만**, 사유 `CA92.1`("앱 자신만 접근할 수 있는 정보를 읽고 쓰기"). 앱 그룹(`UserDefaults(suiteName:)`)을 쓰지 않으므로 1C8F.1은 필요 없습니다. 사유 코드 문구는 Apple 페이지를 웹 도구로 직접 읽지 못해 [Apple 개발자 포럼](https://developer.apple.com/forums/thread/735286)과 [Microsoft MAUI 문서](https://learn.microsoft.com/dotnet/maui/ios/privacy-manifest)로 확인했습니다. 제출 전 Apple 원문에서 한 번 더 확인하세요.

### 6-2. Required Reason API 검사 결과 (`MoneyCheck/` 아래 Swift 전체 검색)

| 카테고리 | 결과 | 근거 |
|---|---|---|
| UserDefaults | **사용** → CA92.1 | `UserDefaults.standard`만 사용. 키: `mc.sync.cursor`, `mc.sync.everLinked`, `mc.sync.schemaVersion`, `mc.aiConsentDeclined`, `mc.ageGate.answer`, `mc.ageGate.code`, `mc.childIntroShown`(`SyncService.swift` 274-298행), `mc.hiddenPaymentSourceKeys`, `mc.lastPaymentSourceID`, `mc.sync.householdID`, `mc.selectedGroupKey`(`BudgetViewModel.swift` 195-201행). 읽기·쓰기 예: `SyncService.swift` 304, 318-324, 351-361, 587-589, 629-630, 671-672, 862, 990-992행 / `BudgetViewModel.swift` 252-261, 380, 414, 600-602, 650-663, 702-705, 1459-1460행 |
| 파일 타임스탬프 | 사용 안 함 | `creationDate`, `modificationDate`, `contentModificationDate`, `attributesOfItem`, `resourceValues`, `stat`/`fstat`/`getattrlist` 검색 0건. `FileManager` 사용 0건 |
| 시스템 부팅 시간 | 사용 안 함 | `systemUptime`, `mach_absolute_time`, `ProcessInfo` 검색 0건 |
| 디스크 공간 | 사용 안 함 | `volumeAvailableCapacity*`, `systemFreeSize`, `statfs` 검색 0건 |
| 활성 키보드 | 사용 안 함 | `activeInputModes`, `UITextInputMode` 검색 0건 |

- SwiftData, Vision, PhotosUI 같은 Apple 프레임워크가 내부에서 쓰는 API는 앱이 신고하지 않습니다. 외부 SDK가 없으므로 SDK 매니페스트도 필요 없습니다.
- 앞으로 위 API(예: 백업 파일의 수정 시각, `FileManager.attributesOfItem`)를 쓰면 매니페스트에 사유를 추가해야 업로드가 됩니다.

### 6-3. 앱 번들에 들어가는지
- `MoneyCheck.xcodeproj/project.pbxproj`의 `MoneyCheck` 폴더는 `PBXFileSystemSynchronizedRootGroup`이고 타깃의 `fileSystemSynchronizedGroups`에 연결돼 있으며, 제외 규칙(`PBXFileSystemSynchronizedBuildFileExceptionSet`)이 없습니다. 그래서 폴더 안의 새 파일은 Xcode가 종류를 보고 자동으로 빌드 단계에 넣습니다.
- `.xcprivacy`는 소스 코드 종류가 아니므로 **컴파일되지 않고 리소스(Copy Bundle Resources)로 앱 번들 최상위에 복사**됩니다. Xcode의 새 파일 템플릿 "App Privacy"도 같은 방식으로 리소스에 넣습니다.
- 확인 방법(맥에서): 빌드 후 `MoneyCheck.app/PrivacyInfo.xcprivacy`가 있는지 보거나, **Product → Archive → Organizer → Generate Privacy Report**로 PDF 보고서를 만들어 위 표와 같은지 봅니다.
- 같은 이름의 파일을 `MoneyCheck/` 안 다른 곳에 또 만들면 "Multiple commands produce" 오류가 나므로 하나만 둡니다.

## 7. 제출 전 확인 목록
- [ ] 4-1(사진 연결됨), 4-2(분석 목적 포함) 야간 임시 결정 확인 → 바꾸면 매니페스트와 App Store Connect를 같게
- [ ] 처리방침 빈칸(문의 이메일, 시행일) 채우고 배포 → 처리방침 URL이 열리는지
- [ ] Archive 후 Privacy Report가 3장 표와 같은지
- [ ] 새 기능(결제, 분석 도구, 푸시 서버 등)을 넣으면 이 문서·매니페스트·처리방침을 함께 고치기
