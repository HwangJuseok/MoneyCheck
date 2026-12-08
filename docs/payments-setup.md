# 유료 구독 결제 준비 순서 (웹 토스페이먼츠 + iOS App Store)

> **법률·세무 자문이 아닙니다.** 2026-12 기준 공개 자료를 정리한 것이라 기준·금액·절차가 바뀌었을 수 있습니다. 신고·계약 전에 관할 세무서·구청(정부24)·PG사·Apple 안내로 다시 확인하세요.
> 코드 쪽은 결제가 **연결되지 않은 구조만** 있습니다(`docs/SUBSCRIPTION_PLAN.md`). 플래그를 켜도 결제 버튼은 "결제는 아직 준비 중이에요."(501)로 끝납니다. 실결제 전에 10장의 개발 TODO가 남아 있습니다.

전체 순서: 사업자등록 → PG 가맹·빌링 신청 → 구매안전서비스 이용확인증 → 통신판매업 신고 → 웹 표시 의무 → Apple 설정 → 웹훅 → Vercel 환경 변수 → 켜기 → 남은 개발.

## 1. 사업자등록

- 홈택스(또는 세무서)에서 개인사업자 등록. 업종은 보통 **응용 소프트웨어 개발 및 공급업(722000)**.
- **간이과세 가능 여부는 세무서·세무사 확인.** 소프트웨어 공급업이 간이과세 배제 업종이라는 자료와 아니라는 자료가 엇갈립니다. 간이과세 여부는 4장 통신판매업 면제와도 연결됩니다.
- 구독료는 부가가치세 과세 대상입니다(가격 4,900원은 VAT 포함 가격으로 설계).
- 출처: [토스 사업자등록 가이드](https://toss.im/apps-in-toss/blog/business_registration), [세무 상담 사례](https://www.findsemusa.com/service/consult/consultView.do?qidx=34110)

## 2. PG 선택과 토스페이먼츠 가맹·빌링(정기결제) 신청

- 추천: 웹은 **토스페이먼츠 정기결제(빌링)**. 나중에 PG를 바꿀 가능성이 크면 포트원(여러 PG를 한 API로, 패키지 가입 시 PG 가입비 면제 안내)도 검토.
- 비용(2026-12 공개 요금, **VAT 별도, 계약 형태별로 다름**): 카드 수수료 **3.4%**, 가입비 **22만 원**(1회), 연관리비 **11만 원**. 영세·중소 우대 수수료가 빌링에도 적용된다고 안내돼 있습니다.
- 절차: 가맹 신청 → 서류 제출(사업자등록증 등) → **카드사 심사** → 빌링은 **전자계약으로 별도 신청**. 심사에서 웹사이트의 사업자 정보·약관·환불 규정 표시를 보는 경우가 많으니 5장을 먼저 준비해 두면 빠릅니다.
- 빌링은 일반 결제보다 결제 실패율이 높을 수 있습니다(갱신 실패 → `past_due` 처리 필요).
- 고객센터 **1544-7772**.
- 출처: [토스페이먼츠 요금](https://www.tosspayments.com/about/service/fee), [빌링 설명](https://www.tosspayments.com/blog/articles/34411), [심사 체크리스트 글](https://www.tosspayments.com/blog/articles/53711)(본문 미확인), [포트원 PG 비교 2026](https://blog.portone.io/opi_pg-comparison2026/)

## 3. 구매안전서비스 이용확인증

- 통신판매업 신고에 필요한 서류입니다. PG 가맹이 끝나면 PG사(토스페이먼츠)에서 발급받습니다. 발급 경로(상점관리자 메뉴 또는 고객센터 요청)는 PG사에 확인하세요.
- 출처: [토스페이먼츠 통신판매업 신고 안내](https://www.tosspayments.com/blog/articles/sales-registration)

## 4. 통신판매업 신고

- 어디서: **정부24** 온라인 또는 사업장 관할 **시·군·구청**. 처리 2~3일 정도.
- 서류(일반적인 경우): 통신판매업 신고서, 사업자등록증, 3장의 구매안전서비스 이용확인증, 신분증. 관할마다 다를 수 있습니다.
- **등록면허세**(지역별, 2025-03 기준 자료): 인구 50만 이상 시 40,500원 / 50만 미만 시 22,500원 / 군 12,000원. 매년 부과됩니다.
- **면제 기준 주의**: "직전 연도 거래 50회 미만" 또는 "간이과세자"면 면제라는 안내가 있지만 **출처마다 기준 서술이 다릅니다.** 신규 사업자도 거래가 기준을 넘는 시점에 신고해야 하고, PG 계약에서 신고증을 요구하는 경우가 많으므로 **미리 신고**를 권합니다. 관할 구청에 확인하세요.
- 출처: [토스페이먼츠 통신판매업 신고 안내](https://www.tosspayments.com/blog/articles/sales-registration), [아임웹 2026 가이드](https://imweb.me/blog?idx=491)(블로그 자료)

## 5. 웹 표시 의무 (전자상거래법, 원문 확인 권장)

플래그를 켜기 전에 웹에 모두 있어야 합니다. PG 심사에도 필요합니다.
- **사업자 정보**(웹 하단 등 상시 보이는 곳): 상호, 대표자, 사업자등록번호, 통신판매업 신고번호, 주소, 연락처, 약관·개인정보처리방침 링크. 운영자 정보는 `web/src/legal/operator.ts`에 모여 있습니다(SETUP.md 13-4).
- **유료 이용약관과 환불 규정**: 현재 `/terms`는 무료 서비스 기준입니다. 결제·자동 갱신·해지·환불·청약철회 조항을 추가해야 합니다(`docs/legal-notes.md`의 사업자 정보 TODO와 함께).
- **디지털 서비스의 청약철회 제한 사유**는 결제 전에 알려야 합니다.
- **정기결제 고지**: 결제 화면에 자동 갱신 여부, 결제 주기와 금액(월 4,900원 / 연 49,000원), 다음 결제일, 해지 방법을 보이게. 무료→유료 전환이나 가격 인상은 미리 알립니다.
- 출처: [docs/monetization-review.md §3-4](monetization-review.md)

## 6. Apple (iOS 인앱결제)

iOS 앱 안에서 구독을 팔려면 **인앱결제가 원칙**입니다(가이드라인 3.1.1). 웹에서 산 구독을 앱에서 쓰게 하려면 같은 상품을 앱 안에서도 팔아야 합니다(3.1.3(b)). 앱에 웹 결제 링크를 넣지 않습니다.

1. **Paid Apps Agreement 서명**: App Store Connect → 비즈니스(계약). 계정 보유자만 서명할 수 있습니다.
2. **은행·세금 정보**: 정산 계좌 입력 → 세금 양식.
   - 한국 개발자는 **Korea Tax Forms**를 냅니다. **제출 후 수정할 수 없으니** 사업자 정보를 확정한 뒤 냅니다.
   - 전자상거래법에 따라 **사업자등록번호(BRN)** 를 받고, 확인되면 월별 전자세금계산서가 나옵니다. 개인 개발자가 BRN 요구로 진행이 막혔다는 포럼 사례가 있으니 1장을 먼저 끝내세요.
   - 출처: [Apple 세금 양식 개요](https://developer.apple.com/kr/help/app-store-connect/provide-tax-information/tax-forms-overview/), [한국 컴플라이언스 정보](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-korea-compliance-information), [포럼 사례](https://developer.apple.com/forums/thread/829386)
3. **App Store Small Business Program 가입**(연 매출 100만 달러 이하): 수수료 **15%**, 구독도 첫 결제부터 15%. 가입하지 않으면 첫해 30%입니다. 출처: [Apple Small Business Program](https://developer.apple.com/app-store/small-business-program/)
   - 한국 제3자 결제(External Purchase)는 수수료 26% + 별도 바이너리라 불리합니다. 2026-10-28 방송미디어통신위원회의 아웃링크 허용 시정명령은 10장 참고.
4. **구독 그룹·상품 만들기**(App Store Connect → 앱 → 구독). **실제 등록은 사용자가 합니다.** 아래는 예시 이름일 뿐입니다.
   - 구독 그룹(예): `MoneyCheck 플러스`
   - 상품 ID(예): `<번들 ID>.plus.monthly`(월 4,900원), `<번들 ID>.plus.yearly`(연 49,000원). 정한 ID를 8장의 `APPSTORE_PRODUCT_MONTHLY`, `APPSTORE_PRODUCT_YEARLY`에 넣습니다.
5. **App Store Server Notifications v2**: App Store Connect → 앱 → 앱 정보 → App Store 서버 알림에 Production·Sandbox URL 모두
   `https://<vercel-domain>/api/billing-webhook?provider=appstore` 를 넣고 버전 2를 고릅니다. 출처: [App Store Server Notifications](https://developer.apple.com/documentation/appstoreservernotifications)
6. **App Store Server API 키**: App Store Connect → 사용자 및 액세스 → 통합 → **인앱 구매** 키 생성 → Issuer ID, Key ID, `.p8` 파일(한 번만 받을 수 있음)을 8장의 `APPSTORE_ISSUER_ID`, `APPSTORE_KEY_ID`, `APPSTORE_PRIVATE_KEY`에 넣습니다. 출처: [App Store Server API](https://developer.apple.com/documentation/appstoreserverapi)

## 7. 토스페이먼츠 웹훅과 빌링 키

- 토스페이먼츠 상점관리자(개발자센터) → 웹훅에 `https://<vercel-domain>/api/billing-webhook?provider=toss` 를 등록합니다. 테스트·라이브 환경을 각각 등록합니다. 출처: [토스페이먼츠 개발자센터](https://docs.tosspayments.com/)
- 서버는 웹훅을 **서명(또는 결제 조회) 검증 뒤에만** 반영합니다. 검증 실패는 400 `invalid_signature`, 이미 반영이 끝난(applied·ignored) 이벤트가 다시 오면 건너뛰고, received·failed로 남은 이벤트는 재전송 때 다시 처리합니다(`payment_events`의 `provider + provider_event_id` 유일).
- **빌링 키 암호화 TODO**: 빌링 키는 `subscription_provider_refs.billing_key`에 저장할 자리만 있습니다. 실사용 전에 암호화(pgsodium/Vault 등)해서 저장해야 하고, 그 전에는 저장하지 않습니다. 결제 이벤트 기록(`payload`)에도 빌링 키·카드 정보를 넣지 않습니다.

## 8. Vercel 환경 변수

**Settings → Environment Variables**(Production·Preview) → 넣은 뒤 **Redeploy**. 비밀값은 `VITE_` 이름으로 넣지 마세요(`VITE_`는 웹 번들에 그대로 들어감).

| 이름 | 값 | 비고 |
|---|---|---|
| `PAYMENTS_ENABLED` | `1` 또는 `true` | 서버 결제·요금제 한도 켜기. 그 밖의 값이나 없음 = 꺼짐(오늘과 같은 동작, `/api/billing*`는 404) |
| `PLAN_AI_LIMITS` | 예: `{"free":{"householdMonthlyImages":30,"userMonthlyImages":30},"plus":{"householdMonthlyImages":200,"userMonthlyImages":200}}` | 선택. 없으면 위 기본값. 키는 `AI_LIMITS`와 같음 |
| `VITE_PAYMENTS_ENABLED` | `1` | 웹의 요금제 화면 표시. **빌드 때 들어가므로 Redeploy 필수** |
| `TOSS_CLIENT_KEY` | 토스페이먼츠 클라이언트 키 | 테스트 키(`test_`)로 먼저 |
| `TOSS_SECRET_KEY` | 토스페이먼츠 시크릿 키 | 비밀값 |
| `APPSTORE_ISSUER_ID` | 6-6의 Issuer ID | |
| `APPSTORE_KEY_ID` | 6-6의 Key ID | |
| `APPSTORE_PRIVATE_KEY` | `.p8` 내용(줄바꿈은 `\n` 또는 여러 줄 그대로) | 비밀값 |
| `APPSTORE_BUNDLE_ID` | 아이폰 앱 번들 ID | |
| `APPSTORE_PRODUCT_MONTHLY`, `APPSTORE_PRODUCT_YEARLY` | 6-4에서 정한 상품 ID | |

- 아이폰은 환경 변수가 아니라 코드 상수 `AppConfig.paymentsEnabled`(기본 `false`)로 켭니다. 켜도 지금은 상태 표시만 합니다.
- 이름 목록은 `web/.env.example`에도 있습니다(값은 넣지 않음).

## 9. 켜는 순서 (꼭 지키세요)

1. **0006 적용**: `supabase/migrations/0006_subscriptions.sql` 실행과 확인 쿼리(SETUP.md 13-9). 0006 없이 `PAYMENTS_ENABLED`를 켜면 **AI 인식이 모두 503**이 됩니다.
2. **가족에게 manual 플러스 부여**: 켜는 순간 무료 한도(가족 월 30장)가 적용됩니다. 지금 쓰는 가족 가계부에 먼저 `mc_subscription_apply(..., 'manual', ...)`로 플러스를 넣습니다(SQL은 SETUP.md 13-9).
3. **유료 약관·환불 규정·사업자 정보 표시**(5장)를 배포합니다.
4. **플래그 켜기**: `PAYMENTS_ENABLED=1`, `VITE_PAYMENTS_ENABLED=1` → Redeploy. 웹 **설정 → 요금제**에서 가족 가계부가 "플러스 이용 중"인지 확인합니다.
5. **테스트 결제(테스트 키)**: 토스 테스트 키·App Store Sandbox로만 시험합니다. 단, 지금 `toss.ts`·`appstore.ts`는 모든 동작이 `not_implemented`(501)라 **10장 개발이 끝난 뒤에야** 실제 테스트 결제가 됩니다. 라이브 키는 테스트 결제·해지·갱신 실패·웹훅 재전송까지 확인한 뒤에 넣습니다.

되돌리기: 두 플래그를 지우고 Redeploy 하면 오늘과 같은 동작으로 돌아갑니다(0006 표는 남아도 무방).

## 10. 실결제 전에 남은 개발 TODO

- **이벤트 순서 역전 방지:** 실패했다가 재전송된 옛 이벤트가 더 새 갱신 뒤에 반영되면 구독 기간이 되돌아갈 수 있습니다. 웹훅·재전송 이벤트는 본문 값을 그대로 반영하지 말고 결제사에서 현재 구독 상태를 다시 조회해 반영하거나, 이벤트 시각이 저장된 `updated_at`보다 오래되면 무시하도록 구현합니다.

- [ ] **웹훅 서명 검증**: 토스 웹훅 검증(서명 또는 결제 조회 API로 재확인), App Store Notifications v2 JWS 서명·인증서 체인 검증. 지금은 자리에 TODO만 있음.
- [ ] **영수증 검증**: 토스 빌링 키 발급(authKey) 확인, StoreKit 2 서명 거래(JWS) 검증과 App Store Server API 조회, `original_transaction_id`로 가계부 연결.
- [ ] **빌링 키 암호화 저장**(7장).
- [ ] **PG 해지 후 가계부 삭제**: 계정 삭제(`accountDelete`)·가계부 나가기(`leave_household`)로 가계부가 지워질 때 **먼저 PG 정기결제를 해지**해야 합니다. 지금은 가계부가 지워져도 결제사 쪽 정기결제는 계속될 수 있습니다. App Store 구독은 사용자가 직접 해지해야 하므로 삭제 화면에 안내를 넣습니다.
- [ ] **결제 이벤트 보관 기간**: `payment_events`는 가계부·사용자가 지워져도 연결만 끊고 남습니다. 전자상거래법상 거래 기록 보관 기간을 확인해 보관 기간과 파기 방법을 정하고 개인정보처리방침에 적습니다.
- [ ] **한국 아웃링크 정책 확인(2027년 초)**: 2026-10-28 방송미디어통신위원회가 애플에 앱 안 외부 결제 링크 허용을 시정명령했고(이행 기한 3개월, 수수료 수준은 애플이 정함, 애플은 이의 제기), 애플 발표를 보고 웹 결제 링크 추가 여부를 정합니다. 그 전까지 앱에 웹 결제 링크를 넣지 않습니다. 출처: [전자신문](https://etnews.com/20261028000439), [코리아타임스](https://www.koreatimes.co.kr/path/A2026102817290001238), [지디넷](https://zdnet.co.kr/view?no=20261028163737)
