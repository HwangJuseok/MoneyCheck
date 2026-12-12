# 만 14세 미만 응답 시 7일 정지 — 설계 (2026-12-09, planner)

> 결정: 기존 계정이 나이 확인에서 '만 14세 미만'을 고르고 유효한 보호자 초대 코드가 없으면 즉시 삭제하지 않고 **7일 정지**(DECISIONS.md 2026-12-09).
> 신규 가입자(가계부 소속·기록 없음)는 지금처럼 바로 삭제.

## 1. 핵심 판단
- 정지는 **새 표**에 둔다. `user_age_checks`에 행을 넣으면 옛 클라이언트가 자녀로 보고 가계부를 불러온다. 연령 행이 없으면 `my_age_status`가 `unknown`이라 옛 클라이언트는 나이 질문을 다시 띄운다.
- 0005 함수는 재정의하지 않는다. "유효한 정지 = 정지 행 있음 AND 연령 행 없음"으로 두면 복구가 기존 함수로 된다.
  - 정정: `confirm_age_14_plus`는 행이 없으면 true로 기록한다.
  - 코드 입력: `mc_child_claim`이 false 행을 넣는다.
  - 실제 자녀(false 행 + link)는 지금처럼 `child_not_allowed`.
- **0007이 재정의하는 함수는 `is_household_member` 하나**. 0001을 다시 실행하면 0007도 다시 실행해야 한다.
- 이미 막혀 있는 것: AI OCR(연령 행 없음 → `age_check_required`), 가계부 만들기·참여(`mc_is_adult`), 결제(성인만).
- 기존/신규 판정과 정지는 서버(`/api/child-claim`)가 한다. authenticated용 정지 RPC는 없다. 옛 클라이언트의 `confirmDelete:true`도 자동으로 정지가 된다.

## 2. 고정 계약
### 2-1. DB — supabase/migrations/0007_age_suspension.sql (0001~0006 수정 금지)
- 표 `user_age_suspensions(user_id uuid pk → auth.users on delete cascade, suspended_at timestamptz not null, delete_after timestamptz not null, source text, created_at timestamptz default now())`. RLS 켬, 직접 권한은 service_role만, realtime 제외.
- **유효한 정지**: 정지 행 있음 AND (연령 행 없음 OR 연령 행이 `is_14_plus=false`이고 `source='suspend_expired'`).
- **기존 계정**: `household_members` 행 있음 OR `households.created_by = uid` OR 데이터 표 8개(0001의 transactions·categories·payment_sources·monthly_configs·savings_accounts + 0002의 3개) 중 `created_by = uid` 행 있음.

| 함수 | 권한 | 반환 |
|---|---|---|
| `mc_is_suspended(p_user_id uuid) returns boolean` | service(내부 호출용, definer) | 유효한 정지 여부 |
| `is_household_member(hid uuid)` 재정의 | 0001과 같게 다시 부여 | 0001 본문 + `and not mc_is_suspended(auth.uid())` |
| `my_age_suspension() returns json` | authenticated | `{suspended, suspended_at, delete_after, days_left, expired}` (`days_left = greatest(0, ceil(남은 초/86400))`, 시각 `mc_iso_utc`) |
| `mc_age_suspend(p_user_id uuid, p_confirm boolean, p_source text default null, p_now timestamptz default now()) returns jsonb` | service | `{result, already, suspended_at, delete_after, days_left}` |
| `mc_suspended_due(p_now timestamptz default now(), p_limit int default 20) returns jsonb` | service | `{user_ids:[…]}` |
| `mc_suspended_purge(p_user_id uuid, p_owner_deletes_household boolean, p_delete_created_rows boolean, p_now timestamptz default now()) returns jsonb` | service | `{purged, reason}` |

`mc_age_suspend`의 `result`(위에서부터 처음 맞는 것, 사용자 단위 `pg_advisory_xact_lock`):
1. 연령 행 true → `already_adult`
2. 연령 행 false(`suspend_expired` 아님) → `child`
3. 유효한 정지 있음 → 기한 지남 `expired`, 아니면 `suspended`(`already:true`, 기한 늘리지 않음)
4. 기존 계정 아님 → `not_existing`
5. `p_confirm` 아님 → `confirm_required`(변경 없음)
6. 행 추가(`delete_after = p_now + 7일`) → `suspended`

`mc_suspended_due`: 연령 행이 생긴 무효 정지 행을 먼저 지우고, 기한이 지난 유효한 정지를 돌려준다.
`mc_suspended_purge`: ① 정지 행 `for update`(없으면 `not_suspended`, 기한 전 `not_due`) ② 연령 행 `(false, source 'suspend_expired')`를 `on conflict do nothing`으로 넣음 ③ 연령 행이 true면 `adult`, 다른 false면 `child`로 끝내고 정지 행 삭제 ④ `mc_delete_account_data` 실행 → `purged:true`. 동시 14세 이상 확인과는 PK로 승부(성인 확인 계정은 지워지지 않음). 정지 행은 남겨 `deleteUser` 실패 시 다음 실행에서 재시도.

### 2-2. 서버
**`POST /api/child-claim`** (요청 형식 그대로). 유효한 코드가 없고 `deleteIfInvalid`가 true면 `mc_age_suspend(p_confirm = confirmDelete)`:

| result | 응답 |
|---|---|
| `already_adult` | 409 `already_adult` |
| `child` | 400 `invalid_code` |
| `confirm_required` | 409 `delete_confirm_required` |
| `suspended` | 409 `age_suspended` `{error, code, suspended:true, deleteAfter, daysLeft}` — 문구 "나이 확인이 필요해서 가계부를 7일 동안 멈췄어요. 그 안에 나이를 다시 고르거나 보호자 초대 코드를 넣어 주세요." |
| `expired` | `mc_suspended_purge` → `deleteUser` → 403 `child_invite_required` + `accountDeleted:true` + `reason:'suspend_expired'` |
| `not_existing` | 현행 삭제 → 403 + `accountDeleted:true` |
| 함수 없음(PGRST202) | 503 `claim_unavailable`, **삭제하지 않음** |

**`GET /api/cron/purge-suspended`** (web/api/cron/purge-suspended.ts, 로직 web/api/_lib/suspendPurge.ts): `CRON_SECRET` 없거나 16자 미만 → 503 `cron_unconfigured` / `Authorization: Bearer <CRON_SECRET>` 불일치(timing-safe) → 401 / 0007 없음 → 503 `purge_unavailable` / 정상 → 200 `{ok:true, due, purged, skipped, failed}`(id는 본문·로그에 넣지 않음). 후보를 최대 200명(`p_limit`) 받아 무작위로 섞은 뒤 한 번에 20명만 처리하고, 45초에서 멈춤(계속 실패해 앞자리에 남는 사용자가 뒤 사용자를 막지 않도록). `due`는 받은 후보 수(최대 200)이고, 이번에 처리하지 않은 후보는 `skipped`로 셈(`purged + skipped + failed = due`). 각 사용자: `mc_suspended_purge` → purged면 `auth.admin.deleteUser`.
vercel.json: functions `"api/cron/purge-suspended.ts": {"maxDuration": 60}`, `"crons": [{"path": "/api/cron/purge-suspended", "schedule": "0 18 * * *"}]`(KST 03시). 새 환경 변수 `CRON_SECRET`.

### 2-3. 클라이언트
- 새 저장 키 없음, 정지 상태는 캐시하지 않음.
- 웹 `ageGate.ts`: phase `'suspended'`, 상태 `suspension:{deleteAfter, daysLeft}|null`. `my_age_status`가 `unknown`이면 `my_age_suspension` 호출(실패·함수 없음 → 미정지). 정지 + 저장된 답 adult → `confirm_age_14_plus`로 복구. 정지 + `expired` → `claim(null, deleteIfInvalid:true, confirmDelete:true)` → 삭제 안내. 그 밖의 정지 → `'suspended'`. `deleteWithoutCode`가 `age_suspended`를 받으면 `'suspended'`.
- `App.tsx`: phase `'ageSuspended'`와 새 `AgeSuspendedScreen.tsx`. `bootstrap.ts`: 정지에서 풀리면 가계부를 불러옴.
- iOS: `processAgeGate`에 같은 순서, `AgeConfirmationSheet`에 정지 단계(닫을 수 없음, 로그아웃 포함).

문구(웹·iOS 같게)
| 위치 | 문구 |
|---|---|
| 선택 안내(`AgeQuestion`, 항상 보임) | 만 14세 미만을 고르면 보호자에게 받은 초대 코드가 있어야 쓸 수 있어요. |
| 기존 사용자 화면 안내 | 처음 한 번만 물어봐요. 만 14세 미만인데 보호자 초대 코드가 없으면 가계부를 7일 동안 멈춰요. 그 안에 풀지 않으면 계정을 지워요. |
| "코드가 없어요" 확인 창 제목(1회 확인) | 코드 없이 계속할까요? |
| 확인 창 본문 | 보호자 허락이 없으면 쓸 수 없어요. 쓰던 가계부는 7일 동안 멈춰 두고 지우지 않아요. 7일 안에 나이를 다시 고르거나 보호자 초대 코드를 넣으면 다시 쓸 수 있어요. 그대로 7일이 지나면 계정을 지워요. 방금 가입해서 쓰던 내용이 없는 계정은 바로 지워요. |
| 확인 창 버튼 | 확인했어요 |
| 정지 화면 제목 | 나이 확인이 필요해요 |
| 정지 화면 본문 | 만 14세 미만이라고 답해서 가계부를 잠시 멈췄어요. 내역은 지우지 않고 그대로 두었어요. 멈춘 동안에는 가계부를 보거나 고칠 수 없어요. |
| 남은 날 | `N일 뒤 삭제돼요` / 0이면 `오늘 삭제돼요` |
| 정지 화면 버튼 | 잘못 눌렀어요, 만 14세 이상이에요 / 보호자 초대 코드 넣기 / 로그아웃 |
| 만료 삭제 뒤 로그인 안내 | 나이 확인 기간 7일이 지나서 계정을 지웠어요. |

## 3. 배포 순서
1. 0007 먼저 실행(권장, 옛 코드와 호환: 아무도 정지되지 않고 is_household_member 결과 동일) 2. 코드 배포 3. Vercel에 `CRON_SECRET` 넣고 Redeploy.
코드가 먼저 나가도 안전(함수 없으면 503·삭제 없음, 미정지로 봄, cron 503) — 다만 그동안 "코드가 없어요"는 동작하지 않음. cron을 설정하지 않으면 삭제는 사용자가 앱을 열 때만 됨(SETUP에 `select public.mc_suspended_due()`와 수동 호출법).

## 4. 남은 위험
- (0008에서 해결) 정지 중 직접 API 호출로 되던 `my_household`(읽기), `leave_household`, `create_invite_code`, `set_ai_consent`는 `age_suspended`로 거절, `my_subscription`은 free/none. 설계 `docs/SUSPENSION_GUARDS_PLAN.md`.
- (0008에서 해결) AI 차단: `AGE_CHECK_REQUIRED`가 꺼져 있어도 서버 `usageStore`가 `mc_is_suspended`로 거절.
- 정지 중에도 되는 것(의도): 본인 기록만 보는 직접 조회(`ai_usage`, `user_consents`, `user_age_checks`, `child_links`, `notification_log`), `my_ai_consent`.
- 옛 웹 탭은 정지되면 캐시를 비우고 온보딩으로 감(복구하면 다시 받음).
- cron 삭제는 Apple 토큰을 해지하지 못함. Hobby cron은 하루 1회, 실행 시각 부정확. 하루 처리량은 최대 20명이라 기한 지난 정지가 그보다 많이 쌓이면 며칠에 걸쳐 지워짐(처리 순서는 무작위, 후보는 기한 순 앞 200명).
- `/support`의 연락처가 '연락처 준비 중'이면 Apple 지원 URL 요건 미충족.
