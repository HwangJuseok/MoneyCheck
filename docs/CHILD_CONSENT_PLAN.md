# 만 14세 미만 법정대리인 동의 — 설계 (2026-12-08 밤, planner)

> 야간 무인 작업에서 정한 설계입니다. "[확정 2026-12-09 Nx]" 표시 결정은 2026-12-09 사용자 확인으로 모두 확정되었습니다(DECISIONS.md).
> 법 기준과 출처는 docs/legal-notes.md §5.

## 0. 핵심 흐름: 동의 먼저, 가입 나중 [N1]
보호자(만 14세 이상 확인 + 가계부 구성원)가 설정에서 동의 → 보호자 계정 이메일로 확인 메일 → 링크를 눌러 확정 → 그때 자녀 초대 코드(10자리, 7일, 1회용) 발급 → 자녀가 로그인 화면에서 "만 14세 미만" + 코드 입력 → OAuth → 서버가 코드를 쓰면서 가계부 구성원으로 추가.
동의 확정 전에는 코드가 없어 자녀 계정이 생기지 않으므로 RLS는 그대로 두고도 "동의 전 사용 차단"이 된다.
Resend 무료 구간은 발신 도메인 인증 전에는 본인 주소로만 보낼 수 있다 → 사용자가 설정하기 전까지 동의는 "발송 대기"로 남고 자녀 가입은 열리지 않는다.

## 1. DB — supabase/migrations/0005_child_consent.sql (0001~0004 수정 금지)
표(모두 RLS, 쓰기는 RPC·service_role만, Realtime 제외)
- `user_age_checks(user_id pk → auth.users on delete cascade, is_14_plus boolean not null, confirmed_at timestamptz, source text, updated_at timestamptz)` — 본인 select.
- `child_links(id uuid pk, household_id → households on delete cascade, guardian_id → auth.users on delete cascade, child_user_id uuid unique null → auth.users on delete set null, status check in ('email_pending','confirmed','active','ended'), ended_reason check in ('withdrawn','cancelled','graduated') null, child_birth_ym text 'YYYY-MM', consent_version int, guardian_declared boolean, consented_at, source, confirm_token_hash text unique null, confirm_expires_at, confirmed_at, invite_code text unique null, invite_expires_at, claimed_at, ai_consent_version int null, ai_consent_at null, ai_revoked_at null, ended_at, created_at, updated_at)` — select는 guardian_id = auth.uid() or child_user_id = auth.uid(). "열린 자녀" = status in (email_pending, confirmed) 또는 (active and child_user_id not null).
- `notification_log(id uuid pk, kind check in ('guardian_consent_confirm','guardian_consent_done','guardian_consent_withdrawn'), user_id → auth.users on delete cascade(보호자 탈퇴 시 함께 삭제), link_id → child_links on delete set null, to_masked text, provider text ('resend'|'none'), status check in ('pending','sent','failed'), error_code text null, template_version int, created_at)` — 본인(user_id) select. 본문·전체 이메일 저장 안 함 [N2].

authenticated RPC
| 함수 | 반환·예외 |
|---|---|
| `my_age_status()` | `{status:'unknown'|'adult'|'child', confirmed_at, can_self_confirm:bool, child:null|{ai_consent:bool}}` |
| `confirm_age_14_plus(p_source text default null)` | my_age_status 모양. 자녀는 생년월 기준 만 14세가 된 달의 다음 달 1일부터만 허용, 이때 link는 ended/graduated. 그 전이면 `child_not_allowed` |
| `my_children()` | `[{link_id,status,child_birth_ym,child_name,child_email,ai_consent,invite_code,invite_expires_at,confirm_expires_at,notification_status,consented_at,confirmed_at,claimed_at,entry_count}]` (ended 제외, entry_count = 자녀가 created_by인 미삭제 내역 수) |
| `set_child_ai_consent(p_link_id uuid, p_granted boolean, p_version int)` | my_children 모양. 보호자 본인 link만(`not_found`) |
| `reissue_child_invite(p_link_id uuid)` | status confirmed일 때만 새 코드·7일 만료 |

service_role 전용
- `mc_child_consent_request(p_guardian_id, p_birth_ym, p_ai_consent, p_consent_version, p_token_hash, p_source)` → `{link_id}`. 예외 `age_check_required`, `not_member`, `not_under_14`, `invalid_birth_ym`, `too_many_children`(열린 자녀 5 초과).
- `mc_child_consent_retoken(p_guardian_id, p_link_id, p_token_hash)`
- `mc_child_consent_confirm(p_token_hash)` → `{ok:true, link_id, guardian_id, already:bool}` | `{ok:false, code:'invalid_token'|'expired_token'}`. 확정 시 초대 코드 생성, 토큰 해시 삭제.
- `mc_child_invite_check(p_code)` → `{valid:bool}`
- `mc_child_claim(p_user_id, p_code, p_email, p_display_name)` → `{ok:true, household_id, link_id}` | `{ok:false, code:'invalid_code'|'expired_code'|'already_adult'}`. 연령 행(false)·구성원 추가·link active를 한 트랜잭션으로. 옛 가계부 정리는 0004의 mc_delete_household_if_empty / mc_promote_owner_if_none.
- `mc_child_end(p_guardian_id, p_link_id, p_reason)` → `{child_user_id|null}`
- `mc_guardian_open_children(p_user_id)` → int
- `mc_notification_log(p_kind, p_user_id, p_link_id, p_to_masked, p_provider, p_status, p_error_code, p_template_version)` → id

재정의(같은 시그니처, 0004 본문 그대로 + 추가. "0001·0004를 다시 실행하면 0005도 다시 실행" 주석)
- `ai_usage_reserve`: `p_limits.requireAgeCheck` true면 연령 행 없음 → `age_check_required`; 자녀인데 active link 없음 → `child_inactive`; 자녀는 user_consents 대신 link의 AI 동의(버전 ≥ consentMinVersion, 미철회), 없으면 `guardian_ai_consent_required`; 성인은 0004와 동일.
- `set_ai_consent`: 자녀면 `child_not_allowed`.
- `create_household`, `join_household`: 연령 행이 true가 아니면 `age_check_required` [N9].
- `leave_household`, `join_household`(이동), `create_invite_code`: 자녀면 `child_not_allowed`.
- `leave_household`, `join_household`(이동): 열린 자녀가 있는 보호자면 `guardian_has_children` [N4].

## 2. 서버 (web/api, account-delete.ts와 같은 DI 핸들러 + 테스트)
환경 변수: `RESEND_API_KEY`, `NOTIFY_FROM_EMAIL`, `APP_BASE_URL`(기본 https://mnck.vercel.app), `AGE_CHECK_REQUIRED`(off면 끔, 기본 켬).
오류 본문 `{error: 한글, code}`. 공통: 405, 401 `unauthorized`, 400 `bad_request`, 429 `rate_limited`, 503 `auth_unavailable`.

| 엔드포인트 (maxDuration) | 요청 | 응답 |
|---|---|---|
| `POST /api/child-invite-check` (10, 인증 없음, IP당 10분 10회) | `{code}` | 200 `{valid:bool}`, 503 `check_unavailable` |
| `POST /api/child-claim` (30, Bearer) | `{code:string|null, deleteIfInvalid:bool}` | 200 `{ok:true, householdId}` / 400 `invalid_code`(삭제 안 함) / 403 `child_invite_required` + `accountDeleted:true`(deleteIfInvalid면 mc_delete_account_data → deleteUser) / 409 `already_adult`(14세 이상 확인 계정은 절대 삭제 안 함) / 503 `claim_unavailable` / 500 `claim_failed` + retryable |
| `POST /api/child-consent` (30, Bearer) | `{action:'request', birthYm, isGuardian:true, aiConsent, consentVersion, source}` / `{action:'resend', linkId}` / `{action:'end', linkId, confirm:'자녀 계정 삭제'}` | request·resend 200 `{ok:true, linkId, notification:'sent'|'pending'|'failed'}` / end 200 `{ok:true, childDeleted:bool}` / 400 `not_under_14`·`guardian_check_required`·`confirm_mismatch` / 403 `age_check_required`·`not_member` / 404 `not_found` / 409 `too_many_children` / 503 `consent_unavailable` / 500 `consent_failed` |
| `POST /api/child-consent-confirm` (15, 인증 없음, IP 제한) | `{token}` | 200 `{ok:true, already:bool}` / 400 `invalid_token` / 410 `expired_token` |

- 토큰: 32바이트 base64url, DB에는 sha256 hex만. 링크 `{APP_BASE_URL}/guardian-confirm?token=…`, 7일 [N8 로그인 없이 토큰만으로 확정].
- `_lib/notifier.ts`: `Notifier.send({to, subject, text}) → {status, provider, errorCode}`. Resend 어댑터(주입된 fetch, https://api.resend.com/emails). 키·발신 주소 없으면 호출 없이 pending/none. 시도마다 mc_notification_log 한 행.
- 확정 뒤 `guardian_consent_done`, 철회 뒤 `guardian_consent_withdrawn` 메일은 실패해도 진행.
- 기존 변경: accountDelete.ts(열린 자녀 있으면 409 `guardian_has_children`), ocrCore.ts(reserve에 requireAgeCheck, 새 코드 3개 → 403), aiConfig.ts(ageCheckRequired), usageStore.ts(ReserveLimits.requireAgeCheck), vercel.json(4개 항목).

## 3. 클라이언트
- 웹 localStorage `mc.ageGate` = `{answer:'adult'|'child', code:string|null, at:ms}` (로그인 처리 뒤 삭제, 30분 지나면 무시). iOS UserDefaults `mc.ageGate.answer`, `mc.ageGate.code`.
- `GUARDIAN_CONSENT_VERSION = 1` (web/src/legal/guardianConsentText.ts).
- 로그인 뒤 순서(가계부 로드 전, 검토 반영): my_age_status → unknown+저장 adult → confirm_age_14_plus / unknown+저장 child(30분 이내) → **이미 가계부가 있으면 자동 가입하지 않고 코드를 채운 확인 화면**, 없으면 child-claim {code, deleteIfInvalid:true} / unknown+저장 없음(기존 사용자) → 연령 확인 화면 / RPC 장애 → 이번 실행은 통과, 다음에 다시. 서버는 가계부 구성원을 `confirmDelete:true` 없이 지우지 않음(409 `delete_confirm_required`), `confirmDelete`는 '코드가 없어요' 두 번 확인 뒤에만 보냄. 코드 가입 전 옮기기·기기 내역 합침 확인 창. 확인 링크는 다시 눌러도 `already:true`.

화면과 문구
1. 로그인(LoginScreen.tsx, iOS AccountSettingsView.signedOutSection): "만 14세 이상인가요?" — "네, 만 14세 이상이에요" / "아니요, 만 14세 미만이에요". 고르기 전 로그인 버튼 비활성. 미만: "보호자에게 초대를 요청하세요" + "엄마나 아빠 같은 보호자가 먼저 허락해야 쓸 수 있어요. 보호자에게 받은 자녀 초대 코드 10자리를 적어 주세요." 무효: "코드가 맞지 않아요. 보호자에게 다시 물어봐 주세요."
2. 연령 확인(App.tsx 새 단계 ageGate, iOS 닫을 수 없는 sheet). "코드가 없어요" → "보호자 허락 없이는 쓸 수 없어서 내 계정을 지워요. 가족 가계부는 그대로 남아요." 혼자 쓰는 가계부면 "가계부와 내역도 함께 지워져요" 추가, 버튼 "내 계정 지우기" 한 번 더 확인 [N6].
3. 삭제 뒤 로그인 안내: "보호자의 허락이 필요해서 가입하지 못했어요. 내 정보는 저장하지 않았어요."
4. 설정 → 계정 및 가족 공유 → "자녀 계정"(SettingsChildrenPage.tsx): 상태 "확인 메일 발송 대기" / "메일 확인 필요" / "초대 코드 발급됨" / "사용 중"; "확인 메일 다시 보내기", "자녀의 AI 영수증 인식" 토글, "자녀가 입력한 내역 N건", "동의 철회 및 자녀 계정 삭제" [N3 철회 = 자녀 계정 즉시 삭제].
5. 동의 화면: 목적·항목·보유 기간, "동의하지 않을 수 있어요. 동의하지 않으면 자녀는 MoneyCheck에 가입할 수 없어요.", 자녀 생년월 [N5], 필수 "본인은 이 아동의 법정대리인입니다", "자녀의 개인정보 수집·이용에 동의합니다", 선택 "자녀의 영수증 사진을 AI(Anthropic, 미국)로 보내는 것에 동의합니다". 완료 "○○ 주소로 확인 메일을 보냈어요. 메일의 링크를 눌러야 동의가 끝나요." / 대기 "지금은 확인 메일을 보낼 수 없어요(발송 대기). 메일이 확인될 때까지 자녀는 가입할 수 없어요."
6. `/guardian-confirm`(앱 부팅 없는 공개 페이지): "동의 확인" 버튼 → POST. 완료 "동의가 확인됐어요. 설정의 자녀 계정에서 초대 코드를 자녀에게 알려 주세요."
7. 자녀 첫 화면 안내(1회): "보호자가 허락해서 가계부를 쓸 수 있어요. 내 이메일과 이름, 내가 적은 가계부 내용을 저장해요. 그만 쓰고 싶으면 보호자에게 말하거나 설정에서 계정을 지울 수 있어요." 자녀 설정에서는 초대·참여·나가기 숨김, AI 토글 대신 "AI 영수증 인식은 보호자가 정해요" [N10].
- iOS 보호자 동의·자녀 관리는 웹 설정으로 연결 [N7].

## 4. 결정(2026-12-09 확정)
N1 동의 먼저 가입 나중 / N2 통지 기록은 가린 이메일 / N3 철회 = 자녀 계정 즉시 삭제 / N4 열린 자녀가 있는 보호자는 나가기·탈퇴 불가 / N5 생년월로 만 14세 다음 달부터 본인 전환 / N6 기존 사용자 "미만"+코드 없음 → 두 번 확인 뒤 계정 삭제 / N7 iOS 보호자 메뉴는 웹 링크 / N8 확인 링크는 토큰만으로 확정 / N9 가계부 만들기·참여에 연령 확인 필수 / N10 자녀는 스스로 탈퇴 가능, 이동·초대 불가

## 5. 위험
- 이메일 링크 방식·체크박스 법정대리인 확인의 적법성은 전문가 검토 대상.
- Resend 설정 전에는 자녀 가입 불가.
- "미만" 오선택은 계정 삭제 → 2단계 확인 필수.
- 0005가 함수 6개를 재정의 → 0004 본문과 대조 검수.
- 익명 코드 확인 횟수 제한은 인스턴스 메모리 기준(코드 공간 16^10, 7일·1회용).

## 6. 검토 반영 후 변경점 (구현 기준, 계약은 docs/SYNC_CONTRACT.md §9)
위 1~3의 설계에서 구현하면서 바뀐 것입니다. 다르면 이 절과 SYNC_CONTRACT.md §9가 맞습니다.
1. **child-claim `confirmDelete`**: 요청에 `confirmDelete?: bool`(기본 false) 추가. 연령 행이 없는 계정이라도 이미 가계부 구성원이면 `confirmDelete:true` 없이는 지우지 않고 **409 `delete_confirm_required`**. 로그인 직후 자동 처리는 보내지 않고, 연령 확인 화면의 "코드가 없어요" 두 번 확인 뒤에만 보냄.
2. **확인 링크 재클릭 = `already:true`**: `mc_child_consent_confirm`은 확정 뒤에도 토큰 해시를 남김(§1의 "토큰 해시 삭제"를 바꿈). 같은 링크를 다시 누르면 `{ok:true, already:true}`이고 초대 코드는 다시 만들지 않음. 해시는 `mc_child_end`에서 지우고, ended link의 토큰은 `invalid_token`. 동의 완료 메일은 처음 확정 때만.
3. **`my_children`의 `status:'ended'` = 삭제 대기**: ended는 원래 빠지지만, 철회·취소인데 `child_user_id`가 남아 있고 14세 이상 확인이 아닌 link는 `ended`로 보임(자녀 계정 삭제 실패). 웹은 "삭제 마무리 필요" + `end` 다시 호출로 마무리. active인데 `child_user_id`가 null이면 빠짐.
4. **연령 선택 저장 30분**: 웹 `mc.ageGate.at`(ms)에 더해 iOS도 `mc.ageGate.at`(초)을 저장하고 30분이 지나면 버리고 연령 확인 화면으로 다시 물음. 웹은 `mc.ageStatus` 캐시로 빠르게 시작.
- **`notification_log.user_id`는 on delete cascade**: 보호자 계정을 지우면 그 사람의 발송 기록도 지움. 다시 실행할 때도 외래 키를 지우고 cascade로 다시 만듦.
- 작은 차이: `/api/child-consent-confirm` maxDuration은 30(§2의 15에서 바꿈). `mc_child_consent_request`의 `invalid_birth_ym`과 생년월 형식·미래 오류는 400 `bad_request`.

## 7. 기존 계정 7일 정지(0007)
2026-12-09 결정(DECISIONS.md): 기존 계정이 나이 확인에서 '만 14세 미만'을 고르고 유효한 보호자 초대 코드가 없으면 **바로 지우지 않고 7일 정지**합니다. 설계는 `docs/AGE_SUSPENSION_PLAN.md`, 계약은 `docs/SYNC_CONTRACT.md` §11, 적용·운영은 `SETUP.md` 13-10. 6-1(`confirmDelete`)의 "기존 구성원은 두 번 확인 뒤 삭제"를 아래로 바꿉니다.
1. **누가 정지되나**: 기존 계정 = 가계부 구성원이거나, 가계부를 만들었거나, 데이터 표 8개에 직접 쓴 행이 있는 계정. 신규 가입자(소속·기록 없음)는 지금처럼 바로 삭제합니다. 판정과 정지는 서버(`/api/child-claim` → `mc_age_suspend`)만 합니다.
2. **확인은 한 번**: "코드가 없어요" → 확인 창 "코드 없이 계속할까요?"(버튼 "확인했어요") 한 번. 옛 클라이언트의 `confirmDelete:true`도 기존 계정이면 자동으로 정지가 됩니다.
3. **정지 중**: 새 표 `user_age_suspensions`에 행이 있고 연령 행이 없으면 유효한 정지입니다. `is_household_member`가 false가 되어 가계부 데이터를 보거나 고칠 수 없고, 화면은 "나이 확인이 필요해요"(남은 날 `N일 뒤 삭제돼요`)만 보입니다. 내역은 지우지 않습니다. 연령 행을 넣지 않으므로 옛 클라이언트는 나이 질문을 다시 띄웁니다.
4. **풀기(7일 안)**: "잘못 눌렀어요, 만 14세 이상이에요" → `confirm_age_14_plus`, 또는 "보호자 초대 코드 넣기" → `mc_child_claim`. 연령 행이 생기면 정지는 저절로 무효가 됩니다(0005 함수는 고치지 않음).
5. **7일 뒤**: 매일 KST 03시 Vercel Cron(`/api/cron/purge-suspended`, `CRON_SECRET` 필요)이 기한 지난 계정을 `mc_suspended_purge` → `deleteUser`로 지웁니다. cron이 없거나 늦어도 사용자가 앱을 열면 그 자리에서 지우고 "나이 확인 기간 7일이 지나서 계정을 지웠어요."를 보여 줍니다. 14세 이상으로 확인된 계정은 어떤 경우에도 지우지 않습니다.
6. **남은 위험**: 정지 중에도 직접 API 호출로 `my_household`(읽기)·`leave_household`·`create_invite_code`·`set_ai_consent`는 됩니다(화면에서는 닿지 않음). cron 삭제는 Apple 토큰을 해지하지 못합니다. Hobby cron은 하루 1번이고 시각이 정확하지 않습니다.
