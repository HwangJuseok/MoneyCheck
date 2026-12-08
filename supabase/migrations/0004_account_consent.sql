-- MoneyCheck AI 이용 동의 기록 / 계정 삭제(탈퇴) 데이터 정리
-- 0001_init.sql, 0002_groups.sql, 0003_ai_usage.sql 을 이미 실행한 데이터베이스에서,
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 한 번에 실행한다.
-- 서버(/api/ocr, 계정 삭제 API)와 웹·아이폰 새 버전을 배포하기 전에 먼저 실행해야 한다.
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.
--
-- 주의: 이 파일은 0003 의 ai_usage_reserve()(동의 확인 추가)와 0001 의 leave_household() /
--   join_household()(마지막 멤버가 떠나면 가계부 삭제)를 같은 시그니처로 다시 정의한다.
--   나중에 0001 또는 0003 을 다시 실행하면 이 함수들이 예전 버전으로 돌아가므로,
--   그 뒤에 반드시 이 0004 도 다시 실행해야 한다.
--
-- 구조
--   - user_consents: 사용자별 동의 기록(현재 kind 는 'ai_ocr' 하나). 본인 select 만, 쓰기는 RPC 로만.
--   - my_ai_consent() / set_ai_consent(): 로그인 사용자(authenticated)가 자기 동의 상태를 읽고 바꾼다.
--   - mc_delete_household_if_empty() / mc_delete_account_data(): 서버(service_role)만. 탈퇴 처리.
--   - ai_usage_reserve(): p_limits.requireConsent 가 true 면 유효한 동의가 없을 때 'consent_required' 로 거절.
--   - leave_household() / join_household(): 떠난 가계부에 멤버가 남지 않으면 가계부와 데이터를 삭제.
--   - 실시간(supabase_realtime) 발행에는 넣지 않는다.

-- ---------------------------------------------------------------------------
-- 1. 테이블: user_consents
-- ---------------------------------------------------------------------------

create table if not exists public.user_consents (
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('ai_ocr')),
  version    int not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz null,
  source     text null,                 -- 동의한 곳(예: 'web', 'ios'). 20자 이내(set_ai_consent 에서 확인)
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);

-- ---------------------------------------------------------------------------
-- 2. RLS / 권한: 본인 행 select 만. 쓰기는 RPC(security definer) 또는 service_role 로만.
-- ---------------------------------------------------------------------------

alter table public.user_consents enable row level security;

drop policy if exists user_consents_select on public.user_consents;
create policy user_consents_select on public.user_consents
  for select to authenticated using (user_id = auth.uid());

revoke all on public.user_consents from public, anon, authenticated;
grant select on public.user_consents to authenticated;
grant select, insert, update, delete on public.user_consents to service_role;

-- ---------------------------------------------------------------------------
-- 3. 동의 RPC (authenticated)
-- ---------------------------------------------------------------------------

-- 내 AI 이용 동의 상태. {"granted": bool, "version": int|null, "granted_at": text|null}
-- granted = 행이 있고 revoked_at 이 null. 철회된 상태면 version / granted_at 도 null 로 돌려준다.
-- granted_at 은 UTC ISO 8601 문자열(예: '2026-12-08T03:00:00.000Z').
create or replace function public.my_ai_consent()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_consents%rowtype;
begin
  if v_uid is not null then
    select * into v_row from public.user_consents
     where user_id = v_uid and kind = 'ai_ocr';
  end if;

  if v_row.user_id is null or v_row.revoked_at is not null then
    return json_build_object('granted', false, 'version', null, 'granted_at', null);
  end if;

  return json_build_object(
    'granted', true,
    'version', v_row.version,
    'granted_at', to_char(v_row.granted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
end;
$$;

-- 내 AI 이용 동의를 기록(p_granted = true) 또는 철회(false). my_ai_consent() 와 같은 모양을 돌려준다.
--   동의: version = p_version, granted_at = now(), revoked_at = null
--   철회: 행은 남기고 revoked_at = now() (행이 없으면 revoked_at = now() 로 새로 넣는다)
create or replace function public.set_ai_consent(p_granted boolean, p_version int, p_source text default null)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_granted is null then
    raise exception 'invalid_granted: p_granted is required';
  end if;
  if p_version is null or p_version < 1 then
    raise exception 'invalid_version: p_version must be >= 1 (got %)', p_version;
  end if;
  if p_source is not null and char_length(p_source) > 20 then
    raise exception 'invalid_source: p_source must be at most 20 characters';
  end if;

  if p_granted then
    insert into public.user_consents (user_id, kind, version, granted_at, revoked_at, source, updated_at)
    values (v_uid, 'ai_ocr', p_version, now(), null, p_source, now())
    on conflict (user_id, kind) do update
       set version    = excluded.version,
           granted_at = excluded.granted_at,
           revoked_at = null,
           source     = excluded.source,
           updated_at = excluded.updated_at;
  else
    insert into public.user_consents (user_id, kind, version, granted_at, revoked_at, source, updated_at)
    values (v_uid, 'ai_ocr', p_version, now(), now(), p_source, now())
    on conflict (user_id, kind) do update
       set revoked_at = now(),
           source     = excluded.source,
           updated_at = excluded.updated_at;
  end if;

  return public.my_ai_consent();
end;
$$;

revoke all on function public.my_ai_consent()                       from public, anon;
revoke all on function public.set_ai_consent(boolean, int, text)    from public, anon;
grant execute on function public.my_ai_consent()                    to authenticated;
grant execute on function public.set_ai_consent(boolean, int, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. 탈퇴 처리 RPC (service_role 전용)
-- ---------------------------------------------------------------------------
-- 데이터 테이블 8개(transactions, categories, payment_sources, monthly_configs, savings_accounts,
-- payment_groups, group_budgets, household_settings)와 household_members 는 모두
-- households(id) on delete cascade 이므로 households 행을 지우면 함께 지워진다.
-- ai_usage 행은 지우지 않는다(기록은 익명으로 남음). user_id / household_id 는 on delete set null 이고,
-- mc_delete_account_data() 가 떠나는 사용자 행의 household_id 를 미리 null 로 바꾼다.

-- 내부용: 가계부에 owner 가 없고 멤버가 남아 있으면 가장 먼저 가입한 멤버(joined_at, 같으면 user_id 순)를
-- owner 로 올린다. 올린 user_id 를 돌려주고, 아무도 올리지 않았으면 null.
-- mc_delete_account_data() / leave_household() 가 호출한다(호출 쪽이 가계부 행을 잠근 상태에서 부른다).
create or replace function public.mc_promote_owner_if_none(p_household_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_new_owner uuid;
begin
  if p_household_id is null then
    return null;
  end if;
  if exists (
    select 1 from public.household_members where household_id = p_household_id and role = 'owner'
  ) then
    return null;
  end if;

  select user_id into v_new_owner
    from public.household_members
   where household_id = p_household_id
   order by joined_at asc nulls last, user_id
   limit 1;
  if v_new_owner is not null then
    update public.household_members
       set role = 'owner'
     where household_id = p_household_id and user_id = v_new_owner;
  end if;
  return v_new_owner;
end;
$$;

-- 멤버가 한 명도 없는 가계부를 지운다. 지웠으면 true.
create or replace function public.mc_delete_household_if_empty(p_household_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if p_household_id is null then
    return false;
  end if;

  -- 같은 가계부에 대한 동시 처리(가입·탈퇴)와 겹치지 않게 가계부 행을 잠근다.
  perform 1 from public.households where id = p_household_id for update;
  if not found then
    return false;
  end if;

  if exists (select 1 from public.household_members where household_id = p_household_id) then
    return false;
  end if;

  delete from public.households where id = p_household_id;
  return found;
end;
$$;

-- 계정 삭제 시 서버가 auth 사용자 삭제 전에 부른다. 두 번 불러도 오류 없이 같은 결과(멱등).
--   - 마지막 멤버이거나 (owner 이고 p_owner_deletes_household) → 가계부와 모든 데이터 삭제.
--   - 그 외 → 이 사용자 멤버십만 삭제(가계부·데이터는 남은 가족에게 유지).
--       p_delete_created_rows 면 이 사용자가 만든 거래를 소프트 삭제(deleted = true, memo = '').
--       owner 였고 남은 owner 가 없으면 가장 먼저 가입한 멤버(joined_at, 같으면 user_id 순)를 owner 로.
--   - 이 사용자의 AI 사용 기록(ai_usage)은 지우지 않고 household_id 만 null 로 바꾼다(모든 경우).
--     가계부가 남는 경우 남은 가족의 가계부 합산 한도에서 떠난 사람의 사용량이 빠진다.
--     user_id 는 auth 사용자 삭제 때 on delete set null 로 null 이 된다.
--   - 동의 기록(user_consents)은 항상 삭제.
-- 잠금 순서는 leave_household() / join_household() 와 같다: 가계부 행 → 멤버십 행.
-- 반환: {"household_id","household_deleted","members_remaining","owner_transferred_to","rows_deleted"}
create or replace function public.mc_delete_account_data(
  p_user_id                  uuid,
  p_owner_deletes_household  boolean default false,
  p_delete_created_rows      boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_hid        uuid;
  v_locked_hid uuid;
  v_role       text;
  v_remaining  int;
  v_deleted    boolean := false;
  v_new_owner  uuid;
  v_rows       int := 0;
  v_now_ms     bigint;
  v_try        int := 0;
begin
  if p_user_id is null then
    raise exception 'invalid_user: p_user_id is required';
  end if;

  loop
    v_try := v_try + 1;
    v_role := null;

    -- 1) 가계부 id 를 잠그지 않고 읽는다.
    select household_id into v_hid
      from public.household_members
     where user_id = p_user_id;
    exit when v_hid is null;

    -- 2) 같은 가계부의 다른 멤버가 동시에 탈퇴·이동해도 "마지막 멤버" 판단이 엇갈리지 않게 가계부 행을 먼저 잠근다.
    perform 1 from public.households where id = v_hid for update;

    -- 3) 멤버십 행을 잠그고 다시 읽는다.
    select household_id, role into v_locked_hid, v_role
      from public.household_members
     where user_id = p_user_id
       for update;

    if v_locked_hid is null then
      -- 그 사이 멤버십이 사라졌다 → 이미 삭제된 것으로 본다(멱등 결과).
      v_hid := null;
      exit;
    end if;
    exit when v_locked_hid = v_hid;

    -- 그 사이 다른 가계부로 옮겨 갔다 → 새 가계부 기준으로 다시 시도한다.
    if v_try >= 3 then
      raise exception 'concurrent_update: household membership changed during account deletion';
    end if;
  end loop;

  if v_hid is null then
    update public.ai_usage set household_id = null where user_id = p_user_id and household_id is not null;
    delete from public.user_consents where user_id = p_user_id;
    return jsonb_build_object(
      'household_id', null,
      'household_deleted', false,
      'members_remaining', 0,
      'owner_transferred_to', null,
      'rows_deleted', 0
    );
  end if;

  select count(*) into v_remaining
    from public.household_members
   where household_id = v_hid and user_id <> p_user_id;

  if v_remaining = 0 or (v_role = 'owner' and coalesce(p_owner_deletes_household, false)) then
    -- 가계부 삭제 → household_members 와 데이터 테이블 8개가 cascade 로 함께 삭제된다.
    delete from public.households where id = v_hid;
    v_deleted   := true;
    v_remaining := 0;
  else
    if coalesce(p_delete_created_rows, false) then
      -- 앱의 소프트 삭제와 같은 방식: deleted = true, client_updated_ms = max(현재 ms, 기존 ms + 1).
      -- mc_touch 트리거가 updated_at 을 갱신하므로 다른 기기는 다음 pull 때 삭제를 받는다.
      v_now_ms := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
      update public.transactions
         set deleted           = true,
             memo              = '',
             client_updated_ms = greatest(v_now_ms, client_updated_ms + 1)
       where household_id = v_hid
         and created_by = p_user_id
         and not deleted;
      get diagnostics v_rows = row_count;
    end if;

    delete from public.household_members
     where household_id = v_hid and user_id = p_user_id;

    if v_role = 'owner' then
      v_new_owner := public.mc_promote_owner_if_none(v_hid);
    end if;
  end if;

  -- 떠난 사람의 AI 사용 기록을 가계부에서 떼어 낸다(가계부가 삭제된 경우에는 이미 null 이라 영향 없음).
  update public.ai_usage set household_id = null where user_id = p_user_id and household_id is not null;

  delete from public.user_consents where user_id = p_user_id;

  return jsonb_build_object(
    'household_id', v_hid,
    'household_deleted', v_deleted,
    'members_remaining', v_remaining,
    'owner_transferred_to', v_new_owner,
    'rows_deleted', v_rows
  );
end;
$$;

revoke all on function public.mc_promote_owner_if_none(uuid)                 from public, anon, authenticated;
revoke all on function public.mc_delete_household_if_empty(uuid)             from public, anon, authenticated;
revoke all on function public.mc_delete_account_data(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mc_promote_owner_if_none(uuid)                 to service_role;
grant execute on function public.mc_delete_household_if_empty(uuid)             to service_role;
grant execute on function public.mc_delete_account_data(uuid, boolean, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 5. ai_usage_reserve 재정의: 0003 본문 그대로 + 동의 확인(p_limits.requireConsent)
-- ---------------------------------------------------------------------------
-- requireConsent 가 true 이면 user_consents 에 kind = 'ai_ocr', revoked_at is null,
-- version >= coalesce(consentMinVersion, 1) 인 행이 있어야 한다. 없으면 행을 넣지 않고
-- {"ok":false,"code":"consent_required","limit":null,"used":null} 를 돌려준다.
-- requireConsent 가 없거나 false 면 0003 과 똑같이 동작한다.

create or replace function public.ai_usage_reserve(
  p_user_id           uuid,
  p_feature           text,
  p_images            int,
  p_requested_model   text,
  p_reserved_cost_krw numeric,
  p_limits            jsonb,
  p_request_id        uuid,
  p_now               timestamptz default now()
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_now    timestamptz := coalesce(p_now, now());
  v_limits jsonb := coalesce(p_limits, '{}'::jsonb);
  v_hid    uuid;
  v_day    date;
  v_month  date;
  v_next   date;
  v_limit  numeric;
  v_used   numeric;
  v_ids    jsonb := '[]'::jsonb;
  v_id     uuid;
  i        int;
begin
  if p_images is null or p_images < 1 or p_images > 10 then
    raise exception 'invalid_images: p_images must be 1..10 (got %)', p_images;
  end if;
  if p_user_id is null then
    raise exception 'invalid_user: p_user_id is required';
  end if;
  if p_reserved_cost_krw is null or p_reserved_cost_krw < 0 then
    raise exception 'invalid_reserved_cost: p_reserved_cost_krw must be >= 0';
  end if;
  if p_request_id is null then
    raise exception 'invalid_request_id: p_request_id is required';
  end if;

  -- 같은 시점의 다른 예약과 겹치지 않도록 전역 잠금(트랜잭션 끝에 자동 해제)
  perform pg_advisory_xact_lock(hashtext('mc_ai_usage'));

  -- 0. AI 이용 동의 (0004 추가). requireConsent 가 true 일 때만 확인.
  if coalesce((v_limits ->> 'requireConsent')::boolean, false) then
    if not exists (
      select 1 from public.user_consents c
       where c.user_id = p_user_id
         and c.kind = 'ai_ocr'
         and c.revoked_at is null
         and c.version >= coalesce((v_limits ->> 'consentMinVersion')::int, 1)
    ) then
      return jsonb_build_object('ok', false, 'code', 'consent_required', 'limit', null, 'used', null);
    end if;
  end if;

  select household_id into v_hid from public.household_members where user_id = p_user_id;

  v_day   := public.mc_kst_day(v_now);
  v_month := date_trunc('month', v_day)::date;
  v_next  := (v_month + interval '1 month')::date;

  -- 1. 사용자 일일 이미지
  v_limit := (v_limits ->> 'userDailyImages')::numeric;
  if v_limit is not null then
    select count(*) into v_used from public.ai_usage
     where user_id = p_user_id and usage_day = v_day
       and attempt = 1 and (status in ('pending', 'success') or billable);
    if v_used + p_images > v_limit then
      return jsonb_build_object('ok', false, 'code', 'user_daily', 'limit', v_limit, 'used', v_used);
    end if;
  end if;

  -- 2. 사용자 월간 이미지 (KST 달력 월)
  v_limit := (v_limits ->> 'userMonthlyImages')::numeric;
  if v_limit is not null then
    select count(*) into v_used from public.ai_usage
     where user_id = p_user_id and usage_day >= v_month and usage_day < v_next
       and attempt = 1 and (status in ('pending', 'success') or billable);
    if v_used + p_images > v_limit then
      return jsonb_build_object('ok', false, 'code', 'user_monthly', 'limit', v_limit, 'used', v_used);
    end if;
  end if;

  if v_hid is not null then
    -- 3. 가계부(모든 멤버 합산) 일일 이미지
    v_limit := (v_limits ->> 'householdDailyImages')::numeric;
    if v_limit is not null then
      select count(*) into v_used from public.ai_usage
       where household_id = v_hid and usage_day = v_day
         and attempt = 1 and (status in ('pending', 'success') or billable);
      if v_used + p_images > v_limit then
        return jsonb_build_object('ok', false, 'code', 'household_daily', 'limit', v_limit, 'used', v_used);
      end if;
    end if;

    -- 4. 가계부 월간 이미지
    v_limit := (v_limits ->> 'householdMonthlyImages')::numeric;
    if v_limit is not null then
      select count(*) into v_used from public.ai_usage
       where household_id = v_hid and usage_day >= v_month and usage_day < v_next
         and attempt = 1 and (status in ('pending', 'success') or billable);
      if v_used + p_images > v_limit then
        return jsonb_build_object('ok', false, 'code', 'household_monthly', 'limit', v_limit, 'used', v_used);
      end if;
    end if;
  end if;

  -- 5. 사용자 일일 호출 시도(상태·attempt 무관 전부)
  v_limit := (v_limits ->> 'userDailyAttempts')::numeric;
  if v_limit is not null then
    select count(*) into v_used from public.ai_usage
     where user_id = p_user_id and usage_day = v_day;
    if v_used + p_images > v_limit then
      return jsonb_build_object('ok', false, 'code', 'user_daily_attempts', 'limit', v_limit, 'used', v_used);
    end if;
  end if;

  -- 6. 서비스 전체 일일 비용(원). 확정 전 행은 예약 비용으로 계산.
  v_limit := (v_limits ->> 'globalDailyCostKrw')::numeric;
  if v_limit is not null then
    select coalesce(sum(coalesce(cost_krw, reserved_cost_krw)), 0) into v_used
      from public.ai_usage where usage_day = v_day;
    if v_used + p_reserved_cost_krw * p_images > v_limit then
      return jsonb_build_object('ok', false, 'code', 'service_paused', 'limit', v_limit, 'used', v_used);
    end if;
  end if;

  for i in 0 .. p_images - 1 loop
    insert into public.ai_usage (
      request_id, image_index, attempt, user_id, household_id, feature, status, billable,
      requested_model, reserved_cost_krw, usage_day, created_at
    ) values (
      p_request_id, i, 1, p_user_id, v_hid, p_feature, 'pending', true,
      p_requested_model, p_reserved_cost_krw, v_day, v_now
    )
    returning id into v_id;
    v_ids := v_ids || to_jsonb(v_id);
  end loop;

  return jsonb_build_object(
    'ok', true,
    'ids', v_ids,
    'household_id', v_hid,
    'usage_day', to_char(v_day, 'YYYY-MM-DD')
  );
end;
$$;

revoke execute on function public.ai_usage_reserve(uuid, text, int, text, numeric, jsonb, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.ai_usage_reserve(uuid, text, int, text, numeric, jsonb, uuid, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------
-- 6. leave_household / join_household 재정의: 마지막 멤버가 떠나면 가계부 삭제(서버에서 처리)
-- ---------------------------------------------------------------------------
-- 0001 본문 + "떠난 가계부에 멤버가 남지 않으면 mc_delete_household_if_empty() 로 삭제".
-- leave_household() 는 멤버가 남았는데 owner 가 없으면 mc_promote_owner_if_none() 으로 owner 를 넘긴다
-- (mc_delete_account_data 와 같은 규칙). join_household() 로 다른 가계부로 옮길 때도 같다
-- (떠난 가계부가 비면 삭제, 멤버가 남으면 owner 가 없을 때 승계).
-- 두 함수는 security definer(소유자 권한)로 실행되므로 service_role 전용인
-- mc_delete_household_if_empty() / mc_promote_owner_if_none() 를 내부에서 호출할 수 있다
-- (소유자는 실행 권한을 잃지 않음).

create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hid  uuid;
begin
  select household_id into v_hid from public.household_members where user_id = auth.uid();
  if v_hid is null then
    return;
  end if;

  -- 같은 가계부의 다른 멤버가 동시에 나가도 "마지막 멤버" 판단이 엇갈리지 않게 가계부 행을 먼저 잠근다.
  perform 1 from public.households where id = v_hid for update;

  delete from public.household_members where user_id = auth.uid();

  if not public.mc_delete_household_if_empty(v_hid) then
    -- 멤버가 남았으면 owner 가 없을 때 승계(mc_delete_account_data 와 같은 규칙, owner 가 있으면 아무 일도 안 함)
    perform public.mc_promote_owner_if_none(v_hid);
  end if;
end;
$$;

create or replace function public.join_household(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_jwt     jsonb := auth.jwt();
  v_code    text := upper(trim(coalesce(p_code, '')));
  v_hid     uuid;
  v_expires timestamptz;
  v_old_hid uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select id, invite_expires_at into v_hid, v_expires
    from public.households
   where invite_code = v_code and v_code <> '';
  if v_hid is null then
    raise exception 'invalid_code';
  end if;
  if v_expires is null or v_expires < now() then
    raise exception 'expired_code';
  end if;

  -- 이미 이 가계부 멤버면 역할을 바꾸지 않고 그대로 반환
  if exists (select 1 from public.household_members
              where household_id = v_hid and user_id = v_uid) then
    return public.my_household();
  end if;

  -- 다른 가계부에서 옮겨 오는 경우: 떠나는 가계부를 잠가 두고, 옮긴 뒤 비었으면 삭제한다.
  select household_id into v_old_hid from public.household_members where user_id = v_uid;
  if v_old_hid is not null then
    perform 1 from public.households where id = v_old_hid for update;
  end if;

  insert into public.household_members (household_id, user_id, role, display_name, email)
  values (v_hid, v_uid, 'member',
          v_jwt -> 'user_metadata' ->> 'full_name',
          v_jwt ->> 'email')
  on conflict (user_id) do update
     set household_id = excluded.household_id,
         role         = 'member',
         display_name = excluded.display_name,
         email        = excluded.email,
         joined_at    = now();

  if v_old_hid is not null and v_old_hid <> v_hid then
    if not public.mc_delete_household_if_empty(v_old_hid) then
      -- 멤버가 남았으면 owner 가 없을 때만 승계(떠난 사람이 owner 였던 경우)
      perform public.mc_promote_owner_if_none(v_old_hid);
    end if;
  end if;

  return public.my_household();
end;
$$;

revoke all on function public.leave_household()      from public, anon;
revoke all on function public.join_household(text)   from public, anon;
grant execute on function public.leave_household()    to authenticated;
grant execute on function public.join_household(text) to authenticated;
