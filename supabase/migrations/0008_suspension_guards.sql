-- MoneyCheck 7일 정지 중 API 빈틈 막기 (docs/SUSPENSION_GUARDS_PLAN.md)
-- 0001_init.sql ~ 0007_age_suspension.sql 을 이미 실행한 데이터베이스에서,
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 한 번에 실행한다.
-- 0007 은 is_household_member() 만 바꿔 RLS 를 막았으므로, RLS 를 거치지 않는 security definer RPC 몇 개는
-- 정지 중에도 동작했다. 이 파일은 그 함수들을 다시 정의해 정지 중에는 'age_suspended' 로 거절한다.
-- 웹·아이폰 새 버전(age_suspended 문구, my_age_suspension().membership 사용)을 함께 배포한다(설계 §5).
-- 여러 번 실행해도 된다(create or replace 와 revoke/grant 만 쓴다. 표·데이터는 바꾸지 않는다).
--
-- 선행 조건: 0004 ~ 0007 이 먼저 적용되어 있어야 한다(0005 의 mc_is_child() / mc_guardian_open_children() /
--   mc_delete_household_if_empty() / mc_promote_owner_if_none(), 0006 의 household_subscriptions / mc_iso_utc(),
--   0007 의 user_age_suspensions / mc_is_suspended() 를 쓴다).
--
-- 주의: 이 파일은 아래 6개 함수를 같은 시그니처로 다시 정의한다(각 최신 본문 그대로 + "[0008 시작] ~ [0008 끝]" 블록).
--   0001·0004·0005·0006·0007 중 하나라도 다시 실행하면 이 함수들이 예전 버전(정지 무시)으로 돌아가므로,
--   그 뒤 마지막에 반드시 이 0008 도 다시 실행해야 한다.
--   0008 뒤에 나오는 마이그레이션이 이 6개 함수를 다시 정의하면 "[0008 시작] ~ [0008 끝]" 블록을 함께 옮겨야 한다.
--   ai_usage_reserve / join_household / create_household / is_household_member 는 다시 정의하지 않는다.
--
-- 구조
--   - 오류 이름: 'age_suspended'(raise exception → SQLSTATE P0001).
--   - my_household()       : 0001 본문 + 정지 중이고 가계부가 있으면 age_suspended(가계부가 없으면 지금처럼 null).
--   - create_invite_code() : 0005 본문 + 맨 위에서 정지면 age_suspended.
--   - leave_household()    : 0005 본문 + 가계부가 있을 때 정지면 age_suspended(가계부가 없으면 지금처럼 그냥 끝).
--   - set_ai_consent()     : 0005 본문 + not_authenticated 확인 뒤 정지면 age_suspended(동의·철회 모두).
--   - my_subscription()    : 0006 본문 + 정지면 가계부가 없는 것으로 답한다(free / none).
--   - my_age_suspension()  : 0007 본문 + membership 키("none" | "sole" | "shared", 정지가 아니면 null).
--   - 권한(revoke/grant)은 각 원본과 같게 다시 적는다.

-- ---------------------------------------------------------------------------
-- 1. my_household 재정의: 0001 본문 그대로 + 정지 중이면 age_suspended
-- ---------------------------------------------------------------------------

create or replace function public.my_household()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid    uuid := auth.uid();
  v_result json;
begin
  if v_uid is null then
    return null;
  end if;

  select json_build_object(
           'id', h.id,
           'name', h.name,
           'role', m.role,
           'invite_code', h.invite_code,
           'invite_expires_at', h.invite_expires_at,
           'members', (
             select coalesce(json_agg(json_build_object(
                      'user_id', mm.user_id,
                      'display_name', mm.display_name,
                      'email', mm.email,
                      'role', mm.role
                    ) order by mm.joined_at, mm.user_id), '[]'::json)
             from public.household_members mm
             where mm.household_id = h.id
           )
         )
    into v_result
    from public.household_members m
    join public.households h on h.id = m.household_id
   where m.user_id = v_uid;

  -- [0008 시작] 정지 중이면 가계부 정보를 주지 않는다(가계부가 없으면 지금처럼 null).
  if v_result is not null and public.mc_is_suspended(v_uid) then
    raise exception 'age_suspended';
  end if;
  -- [0008 끝]
  return v_result;  -- 가계부가 없으면 null
end;
$$;

revoke all on function public.my_household()                from public, anon;
grant execute on function public.my_household()             to authenticated;

-- ---------------------------------------------------------------------------
-- 2. create_invite_code 재정의: 0005 본문 그대로 + 맨 위에서 정지면 age_suspended
-- ---------------------------------------------------------------------------

create or replace function public.create_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_hid  uuid;
  v_code text;
  v_try  int := 0;
begin
  -- [0008 시작] 7일 정지 중에는 할 수 없다.
  if public.mc_is_suspended(auth.uid()) then
    raise exception 'age_suspended';
  end if;
  -- [0008 끝]
  -- 0005 추가: 자녀는 가계부 초대 코드를 만들 수 없다.
  if public.mc_is_child(v_uid) then
    raise exception 'child_not_allowed';
  end if;
  select household_id into v_hid from public.household_members where user_id = v_uid;
  if v_hid is null then
    raise exception 'not_member';
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    begin
      update public.households
         set invite_code = v_code,
             invite_expires_at = now() + interval '7 days'
       where id = v_hid;
      return v_code;
    exception when unique_violation then
      v_try := v_try + 1;
      if v_try >= 5 then
        raise;
      end if;
    end;
  end loop;
end;
$$;

revoke all on function public.create_invite_code()          from public, anon;
grant execute on function public.create_invite_code()       to authenticated;

-- ---------------------------------------------------------------------------
-- 3. leave_household 재정의: 0005 본문 그대로 + 가계부가 있을 때 정지면 age_suspended
-- ---------------------------------------------------------------------------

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
  -- [0008 시작] 7일 정지 중에는 할 수 없다.
  if public.mc_is_suspended(auth.uid()) then
    raise exception 'age_suspended';
  end if;
  -- [0008 끝]

  -- 0005 추가: 자녀는 스스로 나갈 수 없고(계정 삭제는 가능), 열린 자녀가 있는 보호자도 나갈 수 없다.
  if public.mc_is_child(auth.uid()) then
    raise exception 'child_not_allowed';
  end if;
  if public.mc_guardian_open_children(auth.uid()) > 0 then
    raise exception 'guardian_has_children';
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

revoke all on function public.leave_household()      from public, anon;
grant execute on function public.leave_household()    to authenticated;

-- ---------------------------------------------------------------------------
-- 4. set_ai_consent 재정의: 0005 본문 그대로 + 정지면 age_suspended(동의·철회 모두)
-- ---------------------------------------------------------------------------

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
  -- [0008 시작] 7일 정지 중에는 할 수 없다.
  if public.mc_is_suspended(auth.uid()) then
    raise exception 'age_suspended';
  end if;
  -- [0008 끝]
  -- 0005 추가: 자녀의 AI 동의는 보호자가 정한다(set_child_ai_consent).
  if public.mc_is_child(v_uid) then
    raise exception 'child_not_allowed';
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

revoke all on function public.set_ai_consent(boolean, int, text)    from public, anon;
grant execute on function public.set_ai_consent(boolean, int, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. my_subscription 재정의: 0006 본문 그대로 + 정지면 free / none
-- ---------------------------------------------------------------------------

create or replace function public.my_subscription()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_hid      uuid;
  v_row      public.household_subscriptions%rowtype;
  v_entitled boolean;
  v_status   text;
begin
  -- [0008 시작] 정지 중이면 가계부가 없는 것으로 답한다(free / none).
  if public.mc_is_suspended(v_uid) then
    v_uid := null;
  end if;
  -- [0008 끝]
  if v_uid is not null then
    select household_id into v_hid from public.household_members where user_id = v_uid;
  end if;
  if v_hid is not null then
    select * into v_row from public.household_subscriptions where household_id = v_hid;
  end if;

  if v_row.household_id is null then
    return json_build_object(
      'plan', 'free', 'status', 'none', 'entitled', false, 'billing_period', null,
      'period_end', null, 'cancel_at_period_end', false, 'source', null, 'is_purchaser', false
    );
  end if;

  v_entitled := v_row.status in ('active', 'grace') and v_row.current_period_end > now();
  v_status   := case when v_row.status in ('active', 'grace') and not v_entitled then 'expired' else v_row.status end;

  return json_build_object(
    'plan', case when v_entitled then 'plus' else 'free' end,
    'status', v_status,
    'entitled', v_entitled,
    'billing_period', v_row.billing_period,
    'period_end', public.mc_iso_utc(v_row.current_period_end),
    'cancel_at_period_end', v_row.cancel_at_period_end,
    'source', v_row.source,
    'is_purchaser', coalesce(v_row.purchaser_user_id = v_uid, false)
  );
end;
$$;

revoke all on function public.my_subscription() from public, anon;
grant execute on function public.my_subscription() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. my_age_suspension 재정의: 0007 본문 그대로 + membership 키
-- ---------------------------------------------------------------------------

-- 내 정지 상태.
--   {"suspended":bool,"suspended_at":text|null,"delete_after":text|null,"days_left":int|null,"expired":bool,
--    "membership":"none"|"sole"|"shared"|null}
--   유효한 정지가 없으면(로그인 안 함 포함) {"suspended":false, 나머지 null, "expired":false}.
--   days_left = greatest(0, ceil(남은 초 / 86400)), expired = delete_after <= now(). 시각은 UTC ISO 8601(mc_iso_utc).
--   membership(0008 추가, 정지 중일 때만 값이 있음):
--     'none'   = household_members 에 내 행이 없음
--     'sole'   = 내 가계부 구성원 수가 1 이하
--     'shared' = 그 밖(다른 구성원이 있음)
create or replace function public.my_age_suspension()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.user_age_suspensions%rowtype;
  -- [0008 시작] 정지 중일 때 가계부 상태
  v_hid        uuid;
  v_membership text;
  -- [0008 끝]
begin
  if v_uid is not null and public.mc_is_suspended(v_uid) then
    select * into v_row from public.user_age_suspensions where user_id = v_uid;
  end if;

  if v_row.user_id is null then
    return json_build_object('suspended', false, 'suspended_at', null, 'delete_after', null,
                             'days_left', null, 'expired', false,
                             'membership', null);  -- 0008 추가
  end if;

  -- [0008 시작] 정지 중일 때 가계부 상태: 'none' | 'sole' | 'shared'
  select household_id into v_hid from public.household_members where user_id = v_uid;
  if v_hid is null then
    v_membership := 'none';
  elsif (select count(*) from public.household_members where household_id = v_hid) <= 1 then
    v_membership := 'sole';
  else
    v_membership := 'shared';
  end if;
  -- [0008 끝]

  return json_build_object(
    'suspended', true,
    'suspended_at', public.mc_iso_utc(v_row.suspended_at),
    'delete_after', public.mc_iso_utc(v_row.delete_after),
    'days_left', greatest(0, ceil(extract(epoch from (v_row.delete_after - now())) / 86400))::int,
    'expired', v_row.delete_after <= now(),
    'membership', v_membership  -- 0008 추가
  );
end;
$$;

revoke all on function public.my_age_suspension()    from public, anon;
grant execute on function public.my_age_suspension() to authenticated;
