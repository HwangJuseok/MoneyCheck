-- MoneyCheck 만 14세 미만 응답 시 7일 정지 (docs/AGE_SUSPENSION_PLAN.md §2-1)
-- 0001_init.sql ~ 0006_subscriptions.sql 을 이미 실행한 데이터베이스에서,
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 한 번에 실행한다.
-- 서버(/api/child-claim, /api/cron/purge-suspended)와 웹·아이폰 새 버전을 배포하기 전에 먼저 실행하는 것을 권한다
-- (옛 코드와 호환: 정지 행이 없으면 is_household_member() 결과는 0001 과 같다).
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.
--
-- 선행 조건: 0005 가 먼저 적용되어 있어야 한다(0005 의 user_age_checks, mc_iso_utc(),
--   0004 의 mc_delete_account_data(), 0002 의 데이터 표 3개를 쓴다).
--
-- 주의: 이 파일은 0001 의 is_household_member() 를 같은 시그니처로 다시 정의한다
--   (0001 본문 그대로 + "유효한 정지가 아님" 조건). 나중에 0001 을 다시 실행하면
--   is_household_member() 가 예전 버전(정지 무시)으로 돌아가므로, 그 뒤에 반드시 이 0007 도 다시 실행해야 한다.
--   0005 의 함수(confirm_age_14_plus, mc_child_claim 등)는 다시 정의하지 않는다.
--
-- 구조
--   - user_age_suspensions: 사용자별 정지 행(7일). 정책 없음, 직접 권한은 service_role 만. 실시간 발행에 넣지 않는다.
--   - 유효한 정지 = 정지 행 있음 AND (연령 행 없음 OR 연령 행이 is_14_plus = false 이고 source = 'suspend_expired').
--     → confirm_age_14_plus()(연령 행 true) 나 mc_child_claim()(연령 행 false, child_claim) 이 행을 넣으면 정지가 저절로 풀린다.
--   - 기존 계정 = household_members 행 있음 OR households.created_by = uid
--                 OR 데이터 표 8개 중 created_by = uid 행 있음.
--   - mc_is_suspended()       : service_role(내부용, definer). is_household_member() 가 소유자 권한으로 부른다.
--   - is_household_member()   : 0001 본문 + and not mc_is_suspended(auth.uid()). 권한은 0001 과 같다.
--   - my_age_suspension()     : authenticated. 내 정지 상태.
--   - mc_age_suspend()        : service_role. 정지(또는 판정만).
--   - mc_suspended_due()      : service_role. 무효 정지 행 정리 + 기한 지난 유효한 정지 목록.
--   - mc_suspended_purge()    : service_role. 기한 지난 정지 계정의 데이터 정리(auth 사용자 삭제는 서버가 한다).

-- ---------------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.user_age_suspensions (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  suspended_at timestamptz not null,
  delete_after timestamptz not null,
  source       text,                    -- 정지를 건 곳(예: 'web', 'ios'). 20자 이내(mc_age_suspend 에서 확인)
  created_at   timestamptz default now()
);

create index if not exists user_age_suspensions_delete_after_idx on public.user_age_suspensions (delete_after);

-- ---------------------------------------------------------------------------
-- 2. RLS / 권한: 정책 없음. authenticated / anon 은 권한도 없음. service_role 만.
-- ---------------------------------------------------------------------------

alter table public.user_age_suspensions enable row level security;

revoke all on public.user_age_suspensions from public, anon, authenticated;
grant select, insert, update, delete on public.user_age_suspensions to service_role;

-- ---------------------------------------------------------------------------
-- 3. 유효한 정지 판정 + is_household_member 재정의
-- ---------------------------------------------------------------------------

-- 유효한 정지인가. p_user_id 가 null 이면 false.
create or replace function public.mc_is_suspended(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_age_suspensions s
     where s.user_id = p_user_id
       and not exists (
         select 1 from public.user_age_checks a
          where a.user_id = s.user_id
            and (a.is_14_plus or coalesce(a.source, '') <> 'suspend_expired')
       )
  )
$$;

revoke all on function public.mc_is_suspended(uuid) from public, anon, authenticated;
grant execute on function public.mc_is_suspended(uuid) to service_role;

-- 0001 본문 그대로 + 유효한 정지면 false.
-- security definer(소유자 권한)로 실행되므로 service_role 전용인 mc_is_suspended() 를 내부에서 호출할 수 있다
-- (소유자는 실행 권한을 잃지 않음). RLS 정책은 authenticated 로 이 함수를 부르고, 이 함수가 소유자 권한으로 판정한다.
create or replace function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = auth.uid()
  )
  and not public.mc_is_suspended(auth.uid());
$$;

-- 권한은 0001 과 같게 다시 부여
revoke all on function public.is_household_member(uuid)     from public, anon;
grant execute on function public.is_household_member(uuid)  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. authenticated RPC
-- ---------------------------------------------------------------------------

-- 내 정지 상태.
--   {"suspended":bool,"suspended_at":text|null,"delete_after":text|null,"days_left":int|null,"expired":bool}
--   유효한 정지가 없으면(로그인 안 함 포함) {"suspended":false, 나머지 null, "expired":false}.
--   days_left = greatest(0, ceil(남은 초 / 86400)), expired = delete_after <= now(). 시각은 UTC ISO 8601(mc_iso_utc).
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
begin
  if v_uid is not null and public.mc_is_suspended(v_uid) then
    select * into v_row from public.user_age_suspensions where user_id = v_uid;
  end if;

  if v_row.user_id is null then
    return json_build_object('suspended', false, 'suspended_at', null, 'delete_after', null,
                             'days_left', null, 'expired', false);
  end if;

  return json_build_object(
    'suspended', true,
    'suspended_at', public.mc_iso_utc(v_row.suspended_at),
    'delete_after', public.mc_iso_utc(v_row.delete_after),
    'days_left', greatest(0, ceil(extract(epoch from (v_row.delete_after - now())) / 86400))::int,
    'expired', v_row.delete_after <= now()
  );
end;
$$;

revoke all on function public.my_age_suspension()    from public, anon;
grant execute on function public.my_age_suspension() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. service_role 전용 RPC
-- ---------------------------------------------------------------------------

-- 정지(서버 /api/child-claim 이 유효한 코드가 없을 때 부른다). 사용자 단위로 잠근다.
--   → {"result","already","suspended_at","delete_after","days_left"}
--   result(위에서부터 처음 맞는 것):
--     1. 연령 행 true                                  → 'already_adult'
--     2. 연령 행 false(source 'suspend_expired' 아님)  → 'child'
--     3. 유효한 정지 있음 → 기한(delete_after <= p_now) 지남 'expired', 아니면 'suspended'
--        (둘 다 already = true, 기한을 늘리지 않는다)
--     4. 기존 계정 아님                                → 'not_existing'
--     5. p_confirm 이 true 가 아님                     → 'confirm_required'(아무것도 바꾸지 않음)
--     6. 정지 행 추가(suspended_at = p_now, delete_after = p_now + 7일) → 'suspended'(already = false)
--   suspended_at / delete_after / days_left 는 3, 6 에서만 값이 있고 나머지는 null. already 는 3 에서만 true.
--   days_left 는 p_now 기준 greatest(0, ceil(남은 초 / 86400)).
-- 예외: invalid_user(p_user_id null), invalid_source(p_source 20자 초과)
create or replace function public.mc_age_suspend(
  p_user_id uuid,
  p_confirm boolean,
  p_source  text default null,
  p_now     timestamptz default now()
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_now      timestamptz := coalesce(p_now, now());
  v_age      public.user_age_checks%rowtype;
  v_susp     public.user_age_suspensions%rowtype;
  v_existing boolean;
  v_result   text;
  v_already  boolean := false;
begin
  if p_user_id is null then
    raise exception 'invalid_user: p_user_id is required';
  end if;
  if p_source is not null and char_length(p_source) > 20 then
    raise exception 'invalid_source: p_source must be at most 20 characters';
  end if;

  -- 같은 사용자의 동시 요청(정지·삭제)이 겹치지 않게 사용자 단위로 잠근다(트랜잭션 끝에 자동 해제).
  perform pg_advisory_xact_lock(hashtext('mc_age_suspend'), hashtext(p_user_id::text));

  select * into v_age from public.user_age_checks where user_id = p_user_id;

  -- 1. 14세 이상 확인
  if v_age.user_id is not null and v_age.is_14_plus then
    return jsonb_build_object('result', 'already_adult', 'already', false,
                              'suspended_at', null, 'delete_after', null, 'days_left', null);
  end if;

  -- 2. 자녀(정지 만료 처리로 넣은 행이 아님)
  if v_age.user_id is not null and coalesce(v_age.source, '') <> 'suspend_expired' then
    return jsonb_build_object('result', 'child', 'already', false,
                              'suspended_at', null, 'delete_after', null, 'days_left', null);
  end if;

  -- 3. 유효한 정지(여기까지 왔으면 연령 행은 없거나 false/suspend_expired 이므로 정지 행만 보면 된다)
  select * into v_susp from public.user_age_suspensions where user_id = p_user_id for update;
  if v_susp.user_id is not null then
    v_already := true;
    v_result  := case when v_susp.delete_after <= v_now then 'expired' else 'suspended' end;
  else
    -- 4. 기존 계정인가
    v_existing :=
         exists (select 1 from public.household_members  where user_id    = p_user_id)
      or exists (select 1 from public.households         where created_by = p_user_id)
      or exists (select 1 from public.transactions       where created_by = p_user_id)
      or exists (select 1 from public.categories         where created_by = p_user_id)
      or exists (select 1 from public.payment_sources    where created_by = p_user_id)
      or exists (select 1 from public.monthly_configs    where created_by = p_user_id)
      or exists (select 1 from public.savings_accounts   where created_by = p_user_id)
      or exists (select 1 from public.payment_groups     where created_by = p_user_id)
      or exists (select 1 from public.group_budgets      where created_by = p_user_id)
      or exists (select 1 from public.household_settings where created_by = p_user_id);
    if not v_existing then
      return jsonb_build_object('result', 'not_existing', 'already', false,
                                'suspended_at', null, 'delete_after', null, 'days_left', null);
    end if;

    -- 5. 확인 전에는 바꾸지 않는다
    if not coalesce(p_confirm, false) then
      return jsonb_build_object('result', 'confirm_required', 'already', false,
                                'suspended_at', null, 'delete_after', null, 'days_left', null);
    end if;

    -- 6. 정지
    insert into public.user_age_suspensions (user_id, suspended_at, delete_after, source, created_at)
    values (p_user_id, v_now, v_now + interval '7 days', p_source, now())
    on conflict (user_id) do update
       set suspended_at = excluded.suspended_at,
           delete_after = excluded.delete_after,
           source       = excluded.source
    returning * into v_susp;
    v_result := 'suspended';
  end if;

  return jsonb_build_object(
    'result', v_result,
    'already', v_already,
    'suspended_at', public.mc_iso_utc(v_susp.suspended_at),
    'delete_after', public.mc_iso_utc(v_susp.delete_after),
    'days_left', greatest(0, ceil(extract(epoch from (v_susp.delete_after - v_now)) / 86400))::int
  );
end;
$$;

-- 삭제할 차례인 정지 목록. → {"user_ids":[uuid, ...]}
--   먼저 연령 행이 생겨 무효가 된 정지 행(14세 이상 확인·자녀 가입)을 지운다.
--   그다음 기한이 지난(delete_after <= p_now) 유효한 정지를 delete_after, user_id 순으로 p_limit 개까지 돌려준다.
--   p_limit 이 null 이면 20, 1~1000 으로 맞춘다.
--   데이터 정리 뒤 auth 사용자 삭제에 실패한 계정(정지 행 + 연령 행 false/suspend_expired)도 다시 나온다(재시도).
create or replace function public.mc_suspended_due(p_now timestamptz default now(), p_limit int default 20)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_now   timestamptz := coalesce(p_now, now());
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 1000);
  v_ids   jsonb;
begin
  delete from public.user_age_suspensions s
   where exists (
     select 1 from public.user_age_checks a
      where a.user_id = s.user_id
        and (a.is_14_plus or coalesce(a.source, '') <> 'suspend_expired')
   );

  select coalesce(jsonb_agg(to_jsonb(d.user_id) order by d.delete_after, d.user_id), '[]'::jsonb)
    into v_ids
    from (
      select s.user_id, s.delete_after
        from public.user_age_suspensions s
       where s.delete_after <= v_now
         and public.mc_is_suspended(s.user_id)
       order by s.delete_after, s.user_id
       limit v_limit
    ) d;

  return jsonb_build_object('user_ids', v_ids);
end;
$$;

-- 기한 지난 정지 계정의 데이터 정리. auth 사용자 삭제는 purged = true 일 때 서버가 한다.
--   → {"purged":bool, "reason":text}
--   ① 정지 행을 잠근다. 없으면 'not_suspended', 기한 전(delete_after > p_now)이면 'not_due'.
--   ② 연령 행 (false, source 'suspend_expired') 을 on conflict do nothing 으로 넣는다
--      → 이 뒤로는 confirm_age_14_plus() 가 child_not_allowed 가 되어 정지를 풀 수 없다.
--   ③ 연령 행이 true(동시에 14세 이상 확인이 먼저 들어옴)면 'adult', 다른 false(자녀 가입)면 'child' 로 끝내고
--      정지 행을 지운다(이 계정은 지우지 않는다).
--   ④ mc_delete_account_data() 실행 → purged = true, reason 'suspend_expired'.
--      정지 행은 남겨 두어 auth 사용자 삭제가 실패하면 다음 실행(mc_suspended_due)에서 다시 시도한다.
--      ④ 는 멱등이라 다시 불러도 같은 결과다.
create or replace function public.mc_suspended_purge(
  p_user_id                 uuid,
  p_owner_deletes_household boolean,
  p_delete_created_rows     boolean,
  p_now                     timestamptz default now()
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_now  timestamptz := coalesce(p_now, now());
  v_susp public.user_age_suspensions%rowtype;
  v_age  public.user_age_checks%rowtype;
begin
  if p_user_id is null then
    raise exception 'invalid_user: p_user_id is required';
  end if;

  -- mc_age_suspend() 와 같은 사용자 단위 잠금
  perform pg_advisory_xact_lock(hashtext('mc_age_suspend'), hashtext(p_user_id::text));

  -- ①
  select * into v_susp from public.user_age_suspensions where user_id = p_user_id for update;
  if v_susp.user_id is null then
    return jsonb_build_object('purged', false, 'reason', 'not_suspended');
  end if;
  if v_susp.delete_after > v_now then
    return jsonb_build_object('purged', false, 'reason', 'not_due');
  end if;

  -- ②
  insert into public.user_age_checks (user_id, is_14_plus, confirmed_at, source, updated_at)
  values (p_user_id, false, now(), 'suspend_expired', now())
  on conflict (user_id) do nothing;

  -- ③
  select * into v_age from public.user_age_checks where user_id = p_user_id for update;
  if v_age.is_14_plus then
    delete from public.user_age_suspensions where user_id = p_user_id;
    return jsonb_build_object('purged', false, 'reason', 'adult');
  end if;
  if coalesce(v_age.source, '') <> 'suspend_expired' then
    delete from public.user_age_suspensions where user_id = p_user_id;
    return jsonb_build_object('purged', false, 'reason', 'child');
  end if;

  -- ④
  perform public.mc_delete_account_data(p_user_id,
                                        coalesce(p_owner_deletes_household, false),
                                        coalesce(p_delete_created_rows, false));

  return jsonb_build_object('purged', true, 'reason', 'suspend_expired');
end;
$$;

revoke all on function public.mc_age_suspend(uuid, boolean, text, timestamptz)              from public, anon, authenticated;
revoke all on function public.mc_suspended_due(timestamptz, int)                            from public, anon, authenticated;
revoke all on function public.mc_suspended_purge(uuid, boolean, boolean, timestamptz)       from public, anon, authenticated;
grant execute on function public.mc_age_suspend(uuid, boolean, text, timestamptz)           to service_role;
grant execute on function public.mc_suspended_due(timestamptz, int)                         to service_role;
grant execute on function public.mc_suspended_purge(uuid, boolean, boolean, timestamptz)    to service_role;
