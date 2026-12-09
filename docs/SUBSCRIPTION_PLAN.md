# 구독 요금제 구조 설계 (feature/subscription-plans, 마이그레이션 0006) — 2026-12-08 밤, planner

> 실결제는 연결하지 않음. 플래그(PAYMENTS_ENABLED / VITE_PAYMENTS_ENABLED / AppConfig.paymentsEnabled) 꺼짐이 기본이며 꺼짐이면 오늘과 같은 동작.
> "[확정 2026-12-09]"은 아침 확인 필요(DECISIONS.md).

## 0. 원칙
- 플래그 꺼짐(기본) = 오늘과 같은 코드 경로. 서버는 구독 조회 RPC를 부르지 않으므로 0006 미적용 DB에서도 그대로 동작.
- 0006은 기존 함수를 재정의하지 않음. ai_usage_reserve 최신 정의는 0005 §6, 한도는 서버가 계산해 p_limits로 넘김.
- 0006은 0005의 mc_iso_utc를 씀 → 0005 적용이 선행.

## 1. 고정 계약
### 1-1. DB (supabase/migrations/0006_subscriptions.sql)
| 표 | 열 | 권한 |
|---|---|---|
| household_subscriptions | household_id PK → households on delete cascade, plan check ('plus'), status check ('active','grace','past_due','canceled','expired'), source check ('web_toss','ios_appstore','manual'), billing_period check ('monthly','yearly'), current_period_start, current_period_end, cancel_at_period_end bool, purchaser_user_id → auth.users on delete set null, created_at, updated_at | RLS select는 is_household_member(household_id)만. authenticated select만, 쓰기는 service_role |
| subscription_provider_refs | household_id PK cascade, provider, customer_key, billing_key(실사용 전 암호화 TODO), original_transaction_id, updated_at | 정책 없음, service_role만 |
| payment_events | id, provider, provider_event_id, unique(provider, provider_event_id), event_type, household_id·user_id(on delete set null), amount_krw, status check ('received','applied','ignored','failed'), error_code, payload jsonb, created_at, processed_at | 정책 없음, service_role만 |
- 세 표 모두 Realtime·pull_changes 제외. 이용 가능(entitled) = status in ('active','grace') and current_period_end > now().

| RPC | 권한 | 반환 |
|---|---|---|
| my_subscription() returns json | authenticated | {plan:'free'|'plus', status:'none'|…, entitled, billing_period, period_end(UTC ISO|null), cancel_at_period_end, source, is_purchaser}. 가계부·행 없으면 free/none |
| mc_subscription_for_user(p_user_id uuid) returns jsonb | service_role | {household_id, plan, entitled, status, period_end} |
| mc_subscription_apply(p_household_id, p_status, p_source, p_billing_period, p_period_start, p_period_end, p_cancel_at_period_end, p_purchaser_user_id) returns jsonb | service_role | upsert 행. 예외 household_not_found, invalid_status, invalid_period |
| mc_payment_event_record(p_provider, p_event_id, p_event_type, p_household_id, p_user_id, p_amount_krw, p_payload) returns jsonb | service_role | {id, duplicate} (멱등) |
| mc_payment_event_finish(p_id, p_status, p_error_code) returns void | service_role | |

### 1-2. 서버 한도 병합
- PAYMENTS_ENABLED는 '1' 또는 'true'일 때만 켜짐.
- 꺼짐: HandlerDeps.getPlan 미주입. reserve limits·429 본문 현재와 동일.
- 켜짐: getPlan(userId) → mc_subscription_for_user, effectiveLimits = {...config.limits, ...planLimits[plan]}. 기본 free {householdMonthlyImages:30, userMonthlyImages:30}, plus {householdMonthlyImages:200, userMonthlyImages:200}. 일일·시도·전역 비용은 AI_LIMITS 그대로. env PLAN_AI_LIMITS({"free":{…},"plus":{…}})로 덮어씀(aiConfig.parseLimits export 재사용). free에 userMonthlyImages를 두는 이유: 가계부 없는 사용자는 가계부 한도를 건너뜀.
- 조회 실패 → 503 usage_unavailable. 켜짐 + free + code household_monthly|user_monthly 429 본문에만 plan:"free", upgrade:true.

### 1-3. TS 인터페이스 (web/api/_lib/payments/types.ts)
```ts
export type PlanId = 'free' | 'plus'
export type BillingPeriod = 'monthly' | 'yearly'
export type ProviderId = 'toss' | 'appstore' | 'mock'
export type SubscriptionStatus = 'active' | 'grace' | 'past_due' | 'canceled' | 'expired'
export interface SubscriptionChange { householdId: string; status: SubscriptionStatus; billingPeriod: BillingPeriod; periodStart: string; periodEnd: string; cancelAtPeriodEnd: boolean; purchaserUserId: string | null }
export interface PaymentEvent { provider: ProviderId; eventId: string; type: string; householdId: string | null; userId: string | null; amountKrw: number | null; change: SubscriptionChange | null; raw: Record<string, unknown> }
export interface CheckoutSession { provider: ProviderId; params: Record<string, string> }
export interface PaymentProvider {
  readonly id: ProviderId
  createCheckout(i: { householdId: string; userId: string; period: BillingPeriod; successUrl: string; failUrl: string }): Promise<CheckoutSession>
  verifyReceipt(i: { householdId: string; userId: string; receipt: string }): Promise<PaymentEvent>
  handleWebhook(i: { headers: Headers; rawBody: string }): Promise<PaymentEvent[]>
  cancel(i: { householdId: string; userId: string }): Promise<PaymentEvent>
}
export class PaymentError extends Error { code: 'not_implemented' | 'invalid_signature' | 'invalid_receipt' | 'provider_error' }
```
- toss.ts(빌링키), appstore.ts(StoreKit 2 JWS, Notifications v2)는 모든 메서드가 not_implemented. 서명·영수증 검증 자리에 TODO.
- mock.ts는 테스트에서만 주입. 엔트리·registry는 mock을 만들지 않음.

### 1-4. 엔드포인트
- POST /api/billing (Bearer): {action:'checkout', period} / {action:'confirm', provider, receipt} / {action:'cancel'}.
- POST /api/billing-webhook?provider=toss|appstore (인증 없음, 서명 검증 필수).
- 꺼짐: 토큰·본문 읽기 전에 404 {error:"지원하지 않는 기능이에요.", code:"payments_disabled"}.
- 켜짐: 405 / 401 unauthorized / 400 bad_request / 403 not_member·child_not_allowed / 409 already_subscribed / 429 rate_limited / 501 not_implemented / 503 billing_unavailable. 웹훅 400 invalid_signature, 성공 200 {ok:true, applied, duplicates}.
- 순서: mc_payment_event_record → duplicate면 건너뜀 → mc_subscription_apply → mc_payment_event_finish.

### 1-5. 환경 변수
- 서버 PAYMENTS_ENABLED, PLAN_AI_LIMITS. 웹 VITE_PAYMENTS_ENABLED=1. iOS AppConfig.paymentsEnabled = false.
- .env.example 이름만: TOSS_CLIENT_KEY, TOSS_SECRET_KEY, APPSTORE_ISSUER_ID, APPSTORE_KEY_ID, APPSTORE_PRIVATE_KEY, APPSTORE_BUNDLE_ID, APPSTORE_PRODUCT_MONTHLY, APPSTORE_PRODUCT_YEARLY.

### 1-6. UI 문구
- 설정 행 "요금제"(값 무료/플러스), 페이지 제목 "요금제 안내".
- 무료: "AI 영수증 인식 월 30장(가족 합산). 직접 입력, 동기화, 기기 안 인식은 제한 없이 써요."
- 플러스: "월 4,900원 / 연 49,000원. AI 영수증 인식 월 200장(가족 합산). 가족 한 명이 구독하면 모두 함께 써요."
- 상태: "무료 이용 중" / "플러스 이용 중 · YYYY.MM.DD까지" / "해지 예약됨 · YYYY.MM.DD까지 이용" / "결제 확인 중"
- 버튼: "월간 구독 4,900원", "연간 구독 49,000원", "구독 해지", "요금제 보기". 501: "결제는 아직 준비 중이에요."
- 한도 도달: "이번 달 무료 AI 인식을 다 썼어요. 플러스로 바꾸면 가족이 함께 월 200장까지 쓸 수 있어요."

## 2. 작업 분할 (공통 금지: 브랜치 전환·커밋·배포, 0001~0005 수정, 실제 키·상품 ID)
- T1 SQL: 0006 + migration.test.ts(0006 로드·describe 추가). 완료: 구성원은 자기 가계부 행만, authenticated/anon 쓰기·mc_* 거부, payment_events·provider_refs select 거부, apply → my_subscription plus, 만료·past_due는 free, 가계부 없으면 free/none, event_record 두 번 → duplicate, 가계부 삭제 시 구독 행 삭제·payment_events.household_id null, 재실행 통과.
- T2 서버: billingConfig.ts, subscriptionStore.ts, billing.ts, payments/{types,mock,toss,appstore,registry}.ts + 테스트, api/billing.ts, api/billing-webhook.ts. 수정: aiConfig(parseLimits export), ocrCore(getPlan? 병합·429 필드), ocr.ts(켜졌을 때만 getPlan), vercel.json, .env.example. 완료: 기존 ocrCore/aiConfig 테스트 수정 없이 통과, 꺼짐 deep equal·getPlan 미호출, 켜짐 30/200·PLAN_AI_LIMITS·503, mock 흐름, 꺼짐 404·스텁 501·서명 400.
- T3 웹: data/payments.ts, billing/plans.ts, settings/SettingsPlanPage.tsx + 테스트, settingsUtil('plan'), SettingsHub, SettingsSheet, ocr/cloud.ts(upgrade), OcrImport(안내·요금제 보기). 완료: 꺼짐이면 아무것도 안 보임·'plan' 딥링크는 허브로, 켜짐 상태 4종·버튼 → 501 토스트, 데모·자녀·가계부 없음은 버튼 숨김.
- T4 iOS: AppConfig.paymentsEnabled=false, SyncService my_subscription 조회, AccountSettingsView 플래그 Section("요금제") 상태만. 꺼짐이면 네트워크·뷰 변화 없음. 웹 결제 링크 금지(3.1.1).
- T5 문서: docs/payments-setup.md, SYNC_CONTRACT §9(또는 다음 번호), SETUP.md 0006.

## 3. 위험
1. 삭제된 가계부에 결제가 계속될 수 있음 → 실결제 전 "PG 해지 후 삭제"를 accountDelete·leave_household에 (문서 TODO).
2. 0006 적용 전 PAYMENTS_ENABLED 켜면 AI 인식 503.
3. 켜는 순간 현재 가족 월 한도 300 → 30 → 켜기 전에 manual 구독 부여.
4. 구독 확인과 예약이 한 트랜잭션 아님(영향 작음).
5. 유료 약관·환불·사업자 정보 표시는 범위 밖, 켜기 전 필수.

## 4. [확정 2026-12-09]
1 무료 한도 가계부 합산 30 + 개인 30 / 2 가족 인원 상한 미강제·미표기 / 3 결제 이벤트 구성원 비공개 / 4 결제 이벤트 익명 보관 / 5 구독·해지는 성인 구성원 누구나, 자녀 불가 / 6 엔드포인트 /api/billing + /api/billing-webhook / 7 조회 실패 503 / 8 grace만 이용, past_due 무료 / 9 mock은 테스트 전용, 시연은 manual SQL / 10 iOS 상태 표시만 / 11 플랜은 plus 하나

## 5. 구현·검토 반영 후 변경점 (2026-12-08 밤) — 위 1~4장과 다르면 이 장이 우선
- 결제 이벤트: 같은 (provider, event_id)라도 상태가 received/failed면 `duplicate:false`로 다시 처리(결제사 재전송 대비). applied/ignored만 duplicate.
- 구독·해지는 나이 확인으로 만 14세 이상이 확인된 성인만: 나이 기록 없음 → 403 `age_check_required`, 자녀 → 403 `child_not_allowed`.
- my_subscription / mc_subscription_for_user는 기간이 끝난 active/grace를 status `expired`로 돌려줌(entitled ⇔ active|grace).
- 상태 문구(웹·iOS 동일): 이용 불가 → "무료 이용 중", 해지 예약 → "해지 예약됨 · 날짜까지 이용", grace → "결제 확인 중", 그 밖 → "플러스 이용 중 · 날짜까지".
- 결제 복귀 주소 `/?billing=success|fail` → 요금제 화면 + 안내. App Store 구독은 웹에서 해지 버튼 대신 "App Store에서 해지" 안내. OCR 한도 안내의 "요금제 보기"는 인식 결과가 없을 때만.
- 해지할 구독이 없거나 manual 구독이면 400 `bad_request`. checkout만 409 `already_subscribed`.
