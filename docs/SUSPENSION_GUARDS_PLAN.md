# 0008 정지 중 API 빈틈 막기 — 설계 (2026-12-11)

0007(7일 정지)은 `is_household_member()`만 바꿔 RLS를 막았습니다. 그래서 RLS를 거치지 않는 security definer RPC 몇 개는 정지 중에도 동작했습니다. 0008은 이 함수들을 다시 정의해 그 빈틈을 막습니다. 결정 근거는 DECISIONS.md "0008 정지 중 API 빈틈 막기"에 있습니다.

## 1. 공유 계약

- 오류 이름: `age_suspended`. `raise exception 'age_suspended'`로 내므로 SQLSTATE는 P0001이고, PostgREST는 HTTP 400 `{"code":"P0001","message":"age_suspended",...}`로 돌려줍니다.
- 사용자에게 보일 문구(웹·iOS 같게): **"나이 확인이 끝날 때까지 가계부를 쓸 수 없어요. 앱을 다시 열어 확인해 주세요."**
- `my_age_suspension()` 응답: 기존 키 5개에 `membership`을 더합니다.
  - 값: 정지 중이면 `"none" | "sole" | "shared"`, 정지가 아니면 null.
  - `none`: `household_members`에 내 행이 없음. `sole`: 내 가계부 구성원 수가 1 이하. `shared`: 그 밖.
- `my_household()`: 정지 중이고 가계부가 있으면 `age_suspended`. 가계부가 없으면 지금처럼 null.

## 2. 함수별 판정 (authenticated 실행 가능, 최신 정의 기준)

| 함수 | 최신 정의 | 0008 처리 |
|---|---|---|
| `my_household()` | 0001:249 | 맨 끝 `return v_result;` 바로 앞에 가드. 가계부가 있으면 `age_suspended` |
| `create_invite_code()` | 0005:1201 | 맨 위(`mc_is_child` 확인 앞)에 가드 |
| `leave_household()` | 0005:1249 | `if v_hid is null then return; end if;` 바로 뒤에 가드 |
| `set_ai_consent(...)` | 0005:1110 | `not_authenticated` 확인 바로 뒤에 가드(동의·철회 모두 막음) |
| `my_subscription()` | 0006:110 | `begin` 바로 뒤에서 정지면 `v_uid := null` → free/none |
| `my_age_suspension()` | 0007:107 | `membership` 키 추가 |

그대로 두는 것:

| 함수 | 이유 |
|---|---|
| `is_household_member` | 0007에서 이미 막음 |
| `pull_changes` | invoker 함수라 RLS로 null |
| `create_household`, `join_household` | `age_check_required`·`child_not_allowed`로 이미 막힘. 테스트로 고정만 하고 **확인 순서를 바꾸지 않음**(끝에서 `my_household()`를 부르지만 그 앞에서 거절됨) |
| `my_children`, `set_child_ai_consent`, `reissue_child_invite` | 보호자 전용. 보호자는 연령 행이 true여야 하는데 true 행은 정지와 같이 있을 수 없음 |
| `my_ai_consent`, `my_age_status`, `confirm_age_14_plus` | 로그인·복구에 필요 |
| `ai_usage_reserve`·`ai_usage_finalize`, `mc_*` | service_role 전용 |

본인 행만 보는 직접 select(`ai_usage`, `user_consents`, `user_age_checks`, `child_links`, `notification_log`)는 가계부 내용이 아닌 본인 기록이라 막지 않습니다.

## 3. 가드 블록

시작·끝 주석을 정확히 지킵니다. 테스트가 이 블록을 떼고 원본 본문과 비교합니다.

`create_invite_code`, `leave_household`, `set_ai_consent`:
```sql
  -- [0008 시작] 7일 정지 중에는 할 수 없다.
  if public.mc_is_suspended(auth.uid()) then
    raise exception 'age_suspended';
  end if;
  -- [0008 끝]
```

`my_household` (`return v_result;` 바로 앞):
```sql
  -- [0008 시작] 정지 중이면 가계부 정보를 주지 않는다(가계부가 없으면 지금처럼 null).
  if v_result is not null and public.mc_is_suspended(v_uid) then
    raise exception 'age_suspended';
  end if;
  -- [0008 끝]
```

`my_subscription` (`begin` 바로 뒤, 이후 본문이 free/none을 돌려줌):
```sql
  -- [0008 시작] 정지 중이면 가계부가 없는 것으로 답한다(free / none).
  if public.mc_is_suspended(v_uid) then
    v_uid := null;
  end if;
  -- [0008 끝]
```

모든 함수에서 지킬 것:
- 시그니처, 반환형, stable/volatile, `security definer`, `set search_path = public`은 원본과 같게 둡니다.
- 각 함수 뒤의 `revoke`/`grant`도 원본과 같게 다시 적습니다.

## 4. 클라이언트

**웹**
- `ageGate.ts`: `AgeSuspensionInfo`·`parseAgeSuspension`에 `membership`을 추가합니다.
- 정지 화면용 조회 함수(던지지 않음)를 만듭니다. 순서는 다음과 같습니다.
  1. `membership` 값이 있으면 그 값
  2. 없으면 기존 `loadMembership(my_household)`
  3. 그것도 실패하면 `'unknown'`
- `AgeSuspendedScreen.tsx`는 `my_household`를 직접 부르지 않고 이 함수를 씁니다.
- `household.ts` `ERROR_MESSAGES`에 `age_suspended`를 추가합니다.

**iOS**
- `AgeSuspensionDTO`에 `membership`을 추가합니다.
- 정지 중 `claimWithCode()`의 분기:
  - `none`: 기존 "가계부 없음" 분기
  - `sole`·`shared`: 기존 문구
  - nil: `reloadHousehold()`를 시도하고, 실패하면 unknown 문구와 위험 표시로 확인 창
- `knownMessage`·`ageRuleMessage`에 `age_suspended`를 추가합니다.
- **필수:** iOS를 고치지 않고 0008만 적용하면 iOS 정지 화면의 코드 입력이 `my_household` 실패에서 멈춥니다.

**서버**
- `web/api/_lib/usageStore.ts` reserve에 정지 확인을 넣습니다.
  - `requireAgeCheck`가 false일 때만 service 권한으로 `mc_is_suspended`를 부릅니다.
  - true(정지)면 `{ok:false, code:'age_check_required'}`를 돌려주므로 기존 403 경로를 탑니다.
  - 함수가 없으면(PGRST202) 그대로 진행합니다.

## 5. 배포 순서와 호환

| 조합 | 결과 |
|---|---|
| 0008 + 옛 웹 | 정지 화면 코드 입력이 'unknown' 문구로 확인 창을 띄움(안전) |
| 새 웹 + 0007만 | 지금과 같음 |
| 0008 + 새 웹 | 정확한 문구 |

- 재실행 규칙: 0001·0004·0005·0006·0007 중 하나라도 다시 실행하면 **마지막에 0008을 다시 실행**합니다.
- 0008 뒤에 나오는 마이그레이션이 이 6개 함수를 다시 정의하면 가드 블록을 함께 옮겨야 합니다.

## 6. 위험

- **본문 복사 실수:** 테스트로 잡고, 메인이 diff로 다시 확인합니다.
- **테스트 안의 재실행:** 이전 마이그레이션을 다시 실행하는 기존 테스트(약 2325·2658·3070행)는 0008 정의를 되돌립니다. 각 테스트 끝에서 0008을 다시 실행해야 합니다.
- **정리 뒤 auth 삭제가 남은 계정:** `my_household`는 null(가계부 없음)이고, 쓰기 RPC는 `age_suspended`입니다.
