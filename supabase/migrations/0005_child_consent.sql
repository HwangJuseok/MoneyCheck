-- MoneyCheck 만 14세 미만 법정대리인 동의 / 연령 확인 (docs/CHILD_CONSENT_PLAN.md §1)
-- 0001_init.sql ~ 0004_account_consent.sql 을 이미 실행한 데이터베이스에서,
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 한 번에 실행한다.
-- 서버(/api/child-*, /api/ocr, 계정 삭제 API)와 웹·아이폰 새 버전을 배포하기 전에 먼저 실행해야 한다.
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.
--
-- 주의: 이 파일은 다음 함수를 같은 시그니처로 다시 정의한다(기존 본문 그대로 + 확인 추가).
--   - ai_usage_reserve()  : 0004 본문 + p_limits.requireAgeCheck (연령·자녀 AI 동의 확인)
--   - set_ai_consent()    : 0004 본문 + 자녀면 child_not_allowed
--   - create_household()  : 0001 본문 + 14세 이상 확인 필수(age_check_required)
--   - create_invite_code(): 0001 본문 + 자녀면 child_not_allowed
--   - join_household()    : 0004 본문 + 자녀면 child_not_allowed, 14세 이상 확인 필수, 열린 자녀가 있는 보호자는 이동 불가
--   - leave_household()   : 0004 본문 + 자녀면 child_not_allowed, 열린 자녀가 있는 보호자는 guardian_has_children
--   나중에 0001, 0003 또는 0004 를 다시 실행하면 이 함수들이 예전 버전으로 돌아가므로,
--   그 뒤에 반드시 이 0005 도 다시 실행해야 한다.
--
-- 구조
--   - user_age_checks : 사용자별 연령 확인(만 14세 이상 true / 자녀 false). 본인 select 만.
--   - child_links     : 보호자 동의 → 메일 확인 → 초대 코드 → 자녀 가입(active) → 종료(ended).
--                       보호자 본인 또는 자녀 본인 select 만.
--   - notification_log: 보호자 동의 관련 메일 발송 기록(가린 주소만, 본문 저장 안 함). 본인 select 만.
--   - 쓰기는 모두 RPC(security definer) 또는 service_role 로만. 실시간(supabase_realtime) 발행에는 넣지 않는다.
--   - "열린 자녀" = status in ('email_pending','confirmed') 또는 (status = 'active' and child_user_id is not null).
--   - 확인 토큰은 서버가 만든 sha256 hex(64자) 해시만 저장한다. 원래 토큰은 저장하지 않는다.

-- ---------------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.user_age_checks (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  is_14_plus   boolean not null,
  confirmed_at timestamptz,
  source       text,                    -- 'web', 'ios', 'child_claim', 'graduated' 등 (20자 이내)
  updated_at   timestamptz not null default now()
);

create table if not exists public.child_links (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households(id) on delete cascade,
  guardian_id        uuid not null references auth.users(id) on delete cascade,
  child_user_id      uuid null unique references auth.users(id) on delete set null,
  status             text not null default 'email_pending'
                       check (status in ('email_pending', 'confirmed', 'active', 'ended')),
  ended_reason       text null check (ended_reason in ('withdrawn', 'cancelled', 'graduated')),
  child_birth_ym     text not null check (child_birth_ym ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  consent_version    int,
  guardian_declared  boolean,
  consented_at       timestamptz,
  source             text,
  confirm_token_hash text null unique,
  confirm_expires_at timestamptz,
  confirmed_at       timestamptz,
  invite_code        text null unique,
  invite_expires_at  timestamptz,
  claimed_at         timestamptz,
  ai_consent_version int null,
  ai_consent_at      timestamptz null,
  ai_revoked_at      timestamptz null,
  ended_at           timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists child_links_guardian_idx  on public.child_links (guardian_id);
create index if not exists child_links_household_idx on public.child_links (household_id);

create table if not exists public.notification_log (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('guardian_consent_confirm', 'guardian_consent_done',
                                                 'guardian_consent_withdrawn')),
  user_id          uuid null references auth.users(id) on delete cascade,  -- 계정 삭제 시 그 사람의 기록도 삭제
  link_id          uuid null references public.child_links(id) on delete set null,
  to_masked        text,                -- 가린 주소만(예: 'a***@example.com'). 전체 주소·본문은 저장하지 않는다.
  provider         text not null check (provider in ('resend', 'none')),
  status           text not null check (status in ('pending', 'sent', 'failed')),
  error_code       text null,
  template_version int,
  created_at       timestamptz not null default now()
);

-- 다시 실행할 때도 user_id 외래 키가 on delete cascade 이도록 맞춘다(예전 정의가 남아 있어도 교체).
alter table public.notification_log drop constraint if exists notification_log_user_id_fkey;
alter table public.notification_log
  add constraint notification_log_user_id_fkey foreign key (user_id) references auth.users(id) on delete cascade;

create index if not exists notification_log_link_idx on public.notification_log (link_id, created_at);
create index if not exists notification_log_user_idx on public.notification_log (user_id);

-- ---------------------------------------------------------------------------
-- 2. RLS / 권한: 본인 select 만. 쓰기는 RPC(security definer) 또는 service_role 로만.
-- ---------------------------------------------------------------------------

alter table public.user_age_checks  enable row level security;
alter table public.child_links      enable row level security;
alter table public.notification_log enable row level security;

drop policy if exists user_age_checks_select on public.user_age_checks;
create policy user_age_checks_select on public.user_age_checks
  for select to authenticated using (user_id = auth.uid());

drop policy if exists child_links_select on public.child_links;
create policy child_links_select on public.child_links
  for select to authenticated using (guardian_id = auth.uid() or child_user_id = auth.uid());

drop policy if exists notification_log_select on public.notification_log;
create policy notification_log_select on public.notification_log
  for select to authenticated using (user_id = auth.uid());

revoke all on public.user_age_checks, public.child_links, public.notification_log
  from public, anon, authenticated;
grant select on public.user_age_checks, public.child_links, public.notification_log to authenticated;
grant select, insert, update, delete on public.user_age_checks, public.child_links, public.notification_log
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. 내부 도우미 (service_role 만 직접 실행 가능. security definer 함수 안에서는 소유자 권한으로 호출된다)
-- ---------------------------------------------------------------------------

-- timestamptz → UTC ISO 8601 문자열(예: '2026-12-08T03:00:00.000Z'). null 이면 null.
create or replace function public.mc_iso_utc(ts timestamptz)
returns text
language sql
stable
set search_path = public
as $$
  select to_char(ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- 연령 확인 결과가 "자녀"(is_14_plus = false)인가
create or replace function public.mc_is_child(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_age_checks where user_id = p_user_id and not is_14_plus)
$$;

-- 연령 확인 결과가 "만 14세 이상"(is_14_plus = true)인가
create or replace function public.mc_is_adult(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_age_checks where user_id = p_user_id and is_14_plus)
$$;

-- 생년월('YYYY-MM') 기준 본인 전환이 허용되는 날: 만 14세가 되는 달의 다음 달 1일.
-- 형식이 틀리면 null.
create or replace function public.mc_child_graduation_day(p_birth_ym text)
returns date
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_birth_ym is null or p_birth_ym !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    return null;
  end if;
  return (to_date(p_birth_ym || '-01', 'YYYY-MM-DD') + interval '14 years 1 month')::date;
end;
$$;

-- 자녀 초대 코드 10자: 헷갈리는 글자(0, O, 1, I)를 뺀 대문자 + 숫자 32자.
-- gen_random_uuid() 의 완전 무작위 바이트(버전·변형 비트가 없는 0~5, 9~12번)를 32로 나눈 나머지로 고른다(256 % 32 = 0 이라 치우침 없음).
create or replace function public.mc_child_new_invite_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes    bytea := uuid_send(gen_random_uuid());
  v_pos      int[] := array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12];
  v_code     text := '';
  i          int;
begin
  foreach i in array v_pos loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end;
$$;

-- 초대 코드 입력 정규화: 공백·하이픈 제거, 대문자.
create or replace function public.mc_child_normalize_code(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'))
$$;

-- link 에 새 초대 코드(7일)를 넣는다. 코드가 겹치면 다시 만든다.
create or replace function public.mc_child_issue_invite(p_link_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_code text;
  v_try  int := 0;
begin
  loop
    v_code := public.mc_child_new_invite_code();
    begin
      update public.child_links
         set invite_code       = v_code,
             invite_expires_at = now() + interval '7 days',
             updated_at        = now()
       where id = p_link_id;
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

revoke all on function public.mc_iso_utc(timestamptz)          from public, anon, authenticated;
revoke all on function public.mc_is_child(uuid)                from public, anon, authenticated;
revoke all on function public.mc_is_adult(uuid)                from public, anon, authenticated;
revoke all on function public.mc_child_graduation_day(text)    from public, anon, authenticated;
revoke all on function public.mc_child_new_invite_code()       from public, anon, authenticated;
revoke all on function public.mc_child_normalize_code(text)    from public, anon, authenticated;
revoke all on function public.mc_child_issue_invite(uuid)      from public, anon, authenticated;
grant execute on function public.mc_iso_utc(timestamptz)       to service_role;
grant execute on function public.mc_is_child(uuid)             to service_role;
grant execute on function public.mc_is_adult(uuid)             to service_role;
grant execute on function public.mc_child_graduation_day(text) to service_role;
grant execute on function public.mc_child_new_invite_code()    to service_role;
grant execute on function public.mc_child_normalize_code(text) to service_role;
grant execute on function public.mc_child_issue_invite(uuid)   to service_role;

-- ---------------------------------------------------------------------------
-- 4. service_role 전용 RPC
-- ---------------------------------------------------------------------------

-- 보호자의 "열린 자녀" 수
create or replace function public.mc_guardian_open_children(p_user_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int
    from public.child_links
   where guardian_id = p_user_id
     and (status in ('email_pending', 'confirmed') or (status = 'active' and child_user_id is not null))
$$;

-- 보호자 동의 요청: link(email_pending)를 만들고 확인 토큰 해시(7일)를 저장한다. → {"link_id"}
-- 예외: age_check_required, not_member, invalid_birth_ym, not_under_14, too_many_children(열린 자녀 5명 초과),
--       invalid_user, invalid_token_hash, invalid_version, invalid_source
create or replace function public.mc_child_consent_request(
  p_guardian_id     uuid,
  p_birth_ym        text,
  p_ai_consent      boolean,
  p_consent_version int,
  p_token_hash      text,
  p_source          text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_hid     uuid;
  v_today   date := public.mc_kst_day(now());
  v_grad    date;
  v_link_id uuid;
begin
  if p_guardian_id is null then
    raise exception 'invalid_user: p_guardian_id is required';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token_hash: sha256 hex (64 lowercase chars) is required';
  end if;
  if p_consent_version is null or p_consent_version < 1 then
    raise exception 'invalid_version: p_consent_version must be >= 1 (got %)', p_consent_version;
  end if;
  if p_source is not null and char_length(p_source) > 20 then
    raise exception 'invalid_source: p_source must be at most 20 characters';
  end if;

  if not public.mc_is_adult(p_guardian_id) then
    raise exception 'age_check_required';
  end if;

  select household_id into v_hid from public.household_members where user_id = p_guardian_id;
  if v_hid is null then
    raise exception 'not_member';
  end if;

  v_grad := public.mc_child_graduation_day(p_birth_ym);
  if v_grad is null
     or to_date(p_birth_ym || '-01', 'YYYY-MM-DD') > date_trunc('month', v_today)::date then
    raise exception 'invalid_birth_ym';
  end if;
  if v_today >= v_grad then
    raise exception 'not_under_14';
  end if;

  -- 같은 보호자의 동시 요청이 개수 제한을 함께 넘지 않게 보호자 단위로 잠근다.
  perform pg_advisory_xact_lock(hashtext('mc_child_request'), hashtext(p_guardian_id::text));
  if public.mc_guardian_open_children(p_guardian_id) >= 5 then
    raise exception 'too_many_children';
  end if;

  insert into public.child_links (
    household_id, guardian_id, status, child_birth_ym, consent_version, guardian_declared, consented_at, source,
    confirm_token_hash, confirm_expires_at, ai_consent_version, ai_consent_at
  ) values (
    v_hid, p_guardian_id, 'email_pending', p_birth_ym, p_consent_version, true, now(), p_source,
    p_token_hash, now() + interval '7 days',
    case when coalesce(p_ai_consent, false) then p_consent_version end,
    case when coalesce(p_ai_consent, false) then now() end
  )
  returning id into v_link_id;

  return jsonb_build_object('link_id', v_link_id);
end;
$$;

-- 확인 메일 다시 보내기: email_pending 인 보호자 본인 link 의 토큰 해시를 바꾸고 만료를 7일로. → {"link_id"}
-- 보호자 본인 link 가 아니거나 email_pending 이 아니면 'not_found'.
create or replace function public.mc_child_consent_retoken(p_guardian_id uuid, p_link_id uuid, p_token_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token_hash: sha256 hex (64 lowercase chars) is required';
  end if;

  update public.child_links
     set confirm_token_hash = p_token_hash,
         confirm_expires_at = now() + interval '7 days',
         updated_at         = now()
   where id = p_link_id
     and guardian_id = p_guardian_id
     and status = 'email_pending';
  if not found then
    raise exception 'not_found';
  end if;

  return jsonb_build_object('link_id', p_link_id);
end;
$$;

-- 메일 링크 확정: 토큰 해시로 link 를 찾아 confirmed 로 바꾸고 초대 코드(10자, 7일)를 만든다.
--   → {"ok":true,"link_id","guardian_id","already":bool} | {"ok":false,"code":"invalid_token"|"expired_token"}
-- 토큰 해시는 확정 뒤에도 남겨 둔다: 보호자가 같은 링크를 다시 누르면(두 번 클릭, 새로 고침, 응답 시간 초과 뒤 재시도)
-- 이미 confirmed/active 인 link 라 {"ok":true,"already":true} 이다(초대 코드는 다시 만들지 않는다).
-- 해시는 mc_child_end(철회·취소) 때 지운다. ended link 의 토큰은 invalid_token.
create or replace function public.mc_child_consent_confirm(p_token_hash text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_link public.child_links%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_token');
  end if;

  select * into v_link from public.child_links where confirm_token_hash = p_token_hash for update;
  if v_link.id is null or v_link.status = 'ended' then
    return jsonb_build_object('ok', false, 'code', 'invalid_token');
  end if;
  if v_link.status in ('confirmed', 'active') then
    return jsonb_build_object('ok', true, 'link_id', v_link.id, 'guardian_id', v_link.guardian_id, 'already', true);
  end if;
  if v_link.confirm_expires_at is null or v_link.confirm_expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'expired_token');
  end if;

  update public.child_links
     set status       = 'confirmed',
         confirmed_at = now(),
         updated_at   = now()
   where id = v_link.id;
  perform public.mc_child_issue_invite(v_link.id);

  return jsonb_build_object('ok', true, 'link_id', v_link.id, 'guardian_id', v_link.guardian_id, 'already', false);
end;
$$;

-- 초대 코드 확인(익명 화면용). confirmed + 아직 안 씀 + 만료 전일 때만 valid. → {"valid":bool}
create or replace function public.mc_child_invite_check(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('valid', exists (
    select 1 from public.child_links
     where invite_code = public.mc_child_normalize_code(p_code)
       and public.mc_child_normalize_code(p_code) <> ''
       and status = 'confirmed'
       and claimed_at is null
       and invite_expires_at > now()
  ))
$$;

-- 자녀 가입: 초대 코드를 쓰면서 연령 행(false)·가계부 구성원 추가·link active 를 한 트랜잭션으로.
--   → {"ok":true,"household_id","link_id"} | {"ok":false,"code":"invalid_code"|"expired_code"|"already_adult"}
-- 14세 이상으로 확인된 계정은 바꾸지 않는다(already_adult, 서버는 이 계정을 절대 삭제하지 않는다).
-- 다른 가계부에 있던 사용자는 옮기고, 떠난 가계부가 비면 삭제 / 남으면 owner 가 없을 때 승계(join_household 와 같은 규칙).
-- 자녀 본인의 AI 이용 동의(user_consents)는 효력이 없으므로 지운다(자녀의 AI 동의는 link 의 보호자 동의를 쓴다).
-- 같은 사용자가 같은 코드로 다시 부르면(서버 재시도) 그대로 ok.
create or replace function public.mc_child_claim(p_user_id uuid, p_code text, p_email text, p_display_name text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_code    text := public.mc_child_normalize_code(p_code);
  v_link    public.child_links%rowtype;
  v_adult   boolean;
  v_old_hid uuid;
  v_rows    int;
begin
  if p_user_id is null then
    raise exception 'invalid_user: p_user_id is required';
  end if;

  select is_14_plus into v_adult from public.user_age_checks where user_id = p_user_id for update;
  if coalesce(v_adult, false) then
    return jsonb_build_object('ok', false, 'code', 'already_adult');
  end if;

  if v_code = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid_code');
  end if;
  select * into v_link from public.child_links where invite_code = v_code for update;
  if v_link.id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_code');
  end if;
  if v_link.status = 'active' and v_link.child_user_id = p_user_id then
    return jsonb_build_object('ok', true, 'household_id', v_link.household_id, 'link_id', v_link.id);
  end if;
  if v_link.status <> 'confirmed' or v_link.claimed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'invalid_code');
  end if;
  if v_link.invite_expires_at is null or v_link.invite_expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'expired_code');
  end if;
  -- 이미 다른 link 의 자녀로 연결된 계정은 받지 않는다.
  if exists (select 1 from public.child_links where child_user_id = p_user_id and id <> v_link.id) then
    return jsonb_build_object('ok', false, 'code', 'invalid_code');
  end if;

  -- 위의 확인과 이 사이에 confirm_age_14_plus 가 먼저 14세 이상 행을 넣었으면(동시 요청) 덮어쓰지 않는다.
  insert into public.user_age_checks (user_id, is_14_plus, confirmed_at, source, updated_at)
  values (p_user_id, false, now(), 'child_claim', now())
  on conflict (user_id) do update
     set is_14_plus   = false,
         confirmed_at = excluded.confirmed_at,
         source       = excluded.source,
         updated_at   = excluded.updated_at
   where not public.user_age_checks.is_14_plus;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('ok', false, 'code', 'already_adult');
  end if;

  delete from public.user_consents where user_id = p_user_id;

  -- 다른 가계부에서 옮겨 오는 경우: 떠나는 가계부를 잠가 두고, 옮긴 뒤 비었으면 삭제한다.
  select household_id into v_old_hid from public.household_members where user_id = p_user_id;
  if v_old_hid is not null and v_old_hid <> v_link.household_id then
    perform 1 from public.households where id = v_old_hid for update;
  end if;

  if v_old_hid is null or v_old_hid <> v_link.household_id then
    insert into public.household_members (household_id, user_id, role, display_name, email)
    values (v_link.household_id, p_user_id, 'member', p_display_name, p_email)
    on conflict (user_id) do update
       set household_id = excluded.household_id,
           role         = 'member',
           display_name = excluded.display_name,
           email        = excluded.email,
           joined_at    = now();
  end if;

  if v_old_hid is not null and v_old_hid <> v_link.household_id then
    if not public.mc_delete_household_if_empty(v_old_hid) then
      perform public.mc_promote_owner_if_none(v_old_hid);
    end if;
  end if;

  update public.child_links
     set status        = 'active',
         child_user_id = p_user_id,
         claimed_at    = now(),
         updated_at    = now()
   where id = v_link.id;

  return jsonb_build_object('ok', true, 'household_id', v_link.household_id, 'link_id', v_link.id);
end;
$$;

-- 동의 철회·취소: 보호자 본인 link 를 ended(p_reason: 'withdrawn' 기본 | 'cancelled')로 바꾸고,
-- active 였으면 자녀의 가계부 구성원 행을 지운다(자녀가 적은 내역은 가계부에 남는다).
--   → {"child_user_id": uuid|null}  서버는 null 이 아니면 그 auth 사용자를 삭제한다.
-- 14세 이상으로 확인된 계정(졸업 등)의 id 는 절대 돌려주지 않는다.
-- 이미 ended 인 link 를 다시 부르면 상태는 그대로 두고 같은 규칙으로 child_user_id 를 돌려준다(삭제 재시도용).
-- 보호자 본인 link 가 아니면 'not_found'.
create or replace function public.mc_child_end(p_guardian_id uuid, p_link_id uuid, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_reason text := coalesce(p_reason, 'withdrawn');
  v_link   public.child_links%rowtype;
  v_child  uuid;
begin
  if v_reason not in ('withdrawn', 'cancelled') then
    raise exception 'invalid_reason: p_reason must be withdrawn or cancelled';
  end if;

  select * into v_link from public.child_links
   where id = p_link_id and guardian_id = p_guardian_id
     for update;
  if v_link.id is null then
    raise exception 'not_found';
  end if;

  if v_link.status <> 'ended' then
    update public.child_links
       set status             = 'ended',
           ended_reason       = v_reason,
           ended_at           = now(),
           confirm_token_hash = null,
           updated_at         = now()
     where id = v_link.id;

    if v_link.status = 'active' and v_link.child_user_id is not null then
      -- 같은 가계부의 동시 처리와 겹치지 않게 가계부 행 → 멤버십 순으로.
      perform 1 from public.households where id = v_link.household_id for update;
      delete from public.household_members
       where household_id = v_link.household_id and user_id = v_link.child_user_id;
      if not public.mc_delete_household_if_empty(v_link.household_id) then
        perform public.mc_promote_owner_if_none(v_link.household_id);
      end if;
      -- 떠난 자녀의 AI 사용 기록을 가계부에서 떼어 낸다(mc_delete_account_data 와 같은 규칙).
      update public.ai_usage set household_id = null
       where user_id = v_link.child_user_id and household_id is not null;
    end if;
  end if;

  if v_link.child_user_id is not null
     and coalesce(v_link.ended_reason, '') <> 'graduated'
     and not public.mc_is_adult(v_link.child_user_id) then
    v_child := v_link.child_user_id;
  end if;

  return jsonb_build_object('child_user_id', v_child);
end;
$$;

-- 메일 발송 기록 한 행. → id
create or replace function public.mc_notification_log(
  p_kind             text,
  p_user_id          uuid,
  p_link_id          uuid,
  p_to_masked        text,
  p_provider         text,
  p_status           text,
  p_error_code       text,
  p_template_version int
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  insert into public.notification_log (kind, user_id, link_id, to_masked, provider, status, error_code, template_version)
  values (p_kind, p_user_id, p_link_id, p_to_masked, p_provider, p_status, p_error_code, p_template_version)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.mc_guardian_open_children(uuid)                              from public, anon, authenticated;
revoke all on function public.mc_child_consent_request(uuid, text, boolean, int, text, text) from public, anon, authenticated;
revoke all on function public.mc_child_consent_retoken(uuid, uuid, text)                   from public, anon, authenticated;
revoke all on function public.mc_child_consent_confirm(text)                               from public, anon, authenticated;
revoke all on function public.mc_child_invite_check(text)                                  from public, anon, authenticated;
revoke all on function public.mc_child_claim(uuid, text, text, text)                       from public, anon, authenticated;
revoke all on function public.mc_child_end(uuid, uuid, text)                               from public, anon, authenticated;
revoke all on function public.mc_notification_log(text, uuid, uuid, text, text, text, text, int)
  from public, anon, authenticated;
grant execute on function public.mc_guardian_open_children(uuid)                              to service_role;
grant execute on function public.mc_child_consent_request(uuid, text, boolean, int, text, text) to service_role;
grant execute on function public.mc_child_consent_retoken(uuid, uuid, text)                   to service_role;
grant execute on function public.mc_child_consent_confirm(text)                               to service_role;
grant execute on function public.mc_child_invite_check(text)                                  to service_role;
grant execute on function public.mc_child_claim(uuid, text, text, text)                       to service_role;
grant execute on function public.mc_child_end(uuid, uuid, text)                               to service_role;
grant execute on function public.mc_notification_log(text, uuid, uuid, text, text, text, text, int) to service_role;

-- ---------------------------------------------------------------------------
-- 5. authenticated RPC
-- ---------------------------------------------------------------------------

-- 내 연령 확인 상태.
--   {"status":"unknown"|"adult"|"child", "confirmed_at":text|null, "can_self_confirm":bool, "child":null|{"ai_consent":bool}}
--   can_self_confirm: unknown → true, adult → false(할 일 없음),
--                     child → 생년월 기준 만 14세가 된 달의 다음 달 1일(KST)이 지났으면 true.
--   child.ai_consent: active link 에 보호자의 AI 동의가 있고 철회되지 않았으면 true.
create or replace function public.my_age_status()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_row  public.user_age_checks%rowtype;
  v_link public.child_links%rowtype;
  v_grad date;
begin
  if v_uid is not null then
    select * into v_row from public.user_age_checks where user_id = v_uid;
  end if;

  if v_row.user_id is null then
    return json_build_object('status', 'unknown', 'confirmed_at', null,
                             'can_self_confirm', v_uid is not null, 'child', null);
  end if;

  if v_row.is_14_plus then
    return json_build_object('status', 'adult', 'confirmed_at', public.mc_iso_utc(v_row.confirmed_at),
                             'can_self_confirm', false, 'child', null);
  end if;

  -- 자녀: active link 우선, 없으면 가장 최근 link
  select * into v_link from public.child_links
   where child_user_id = v_uid
   order by (status = 'active') desc, created_at desc
   limit 1;
  v_grad := public.mc_child_graduation_day(v_link.child_birth_ym);

  return json_build_object(
    'status', 'child',
    'confirmed_at', public.mc_iso_utc(v_row.confirmed_at),
    'can_self_confirm', v_grad is not null and public.mc_kst_day(now()) >= v_grad,
    'child', json_build_object(
      'ai_consent', coalesce(v_link.status = 'active'
                             and v_link.ai_consent_version is not null
                             and v_link.ai_revoked_at is null, false)
    )
  );
end;
$$;

-- 본인이 만 14세 이상임을 확인. my_age_status() 와 같은 모양을 돌려준다.
--   연령 행 없음 → is_14_plus = true 로 기록. 이미 adult 면 그대로.
--   자녀 → 생년월 기준 만 14세가 된 달의 다음 달 1일(KST)부터만 허용(link 는 ended/graduated, is_14_plus = true).
--          그 전이면 'child_not_allowed'.
create or replace function public.confirm_age_14_plus(p_source text default null)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_row  public.user_age_checks%rowtype;
  v_link public.child_links%rowtype;
  v_grad date;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_source is not null and char_length(p_source) > 20 then
    raise exception 'invalid_source: p_source must be at most 20 characters';
  end if;

  select * into v_row from public.user_age_checks where user_id = v_uid for update;

  if v_row.user_id is null then
    insert into public.user_age_checks (user_id, is_14_plus, confirmed_at, source, updated_at)
    values (v_uid, true, now(), p_source, now())
    on conflict (user_id) do nothing;
    if not found then
      -- 동시에 다른 요청이 먼저 넣었다 → 그 결과로 다시 판단
      select * into v_row from public.user_age_checks where user_id = v_uid for update;
    else
      return public.my_age_status();
    end if;
  end if;

  if v_row.is_14_plus then
    return public.my_age_status();
  end if;

  -- 자녀: active link 우선, 없으면 가장 최근 link 의 생년월로 판단
  select * into v_link from public.child_links
   where child_user_id = v_uid
   order by (status = 'active') desc, created_at desc
   limit 1
     for update;
  v_grad := public.mc_child_graduation_day(v_link.child_birth_ym);
  if v_grad is null or public.mc_kst_day(now()) < v_grad then
    raise exception 'child_not_allowed';
  end if;

  update public.child_links
     set status       = 'ended',
         ended_reason = 'graduated',
         ended_at     = now(),
         updated_at   = now()
   where child_user_id = v_uid and status <> 'ended';

  update public.user_age_checks
     set is_14_plus   = true,
         confirmed_at = now(),
         source       = coalesce(p_source, 'graduated'),
         updated_at   = now()
   where user_id = v_uid;

  return public.my_age_status();
end;
$$;

-- 보호자 본인의 자녀 link 목록(만든 순).
--   보이는 것: ended 가 아닌 link. 단 active 인데 child_user_id 가 null 이면(자녀가 직접 계정을 지움) 끝난 것으로 보고 뺀다.
--   ended 는 철회·취소(graduated 아님)인데 child_user_id 가 남아 있고 그 계정이 14세 이상 확인이 아닐 때만
--   status 'ended' 로 보인다: 자녀 계정 삭제가 끝나지 않은 것(보호자가 /api/child-consent end 를 다시 부르면 마무리된다).
--   [{link_id,status,child_birth_ym,child_name,child_email,ai_consent,invite_code,invite_expires_at,
--     confirm_expires_at,notification_status,consented_at,confirmed_at,claimed_at,entry_count}]
--   invite_code / invite_expires_at 은 confirmed(아직 안 씀)일 때만, confirm_expires_at 은 email_pending 일 때만 값이 있다.
--   notification_status: 이 link 의 가장 최근 확인 메일(guardian_consent_confirm) 기록의 status, 없으면 null.
--   entry_count: 자녀가 만든(created_by) 삭제되지 않은 내역 수(link 의 가계부).
create or replace function public.my_children()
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
    return '[]'::json;
  end if;

  select coalesce(json_agg(json_build_object(
           'link_id', l.id,
           'status', l.status,
           'child_birth_ym', l.child_birth_ym,
           'child_name', m.display_name,
           'child_email', m.email,
           'ai_consent', (l.ai_consent_version is not null and l.ai_revoked_at is null),
           'invite_code', case when l.status = 'confirmed' and l.claimed_at is null then l.invite_code end,
           'invite_expires_at', case when l.status = 'confirmed' and l.claimed_at is null
                                     then public.mc_iso_utc(l.invite_expires_at) end,
           'confirm_expires_at', case when l.status = 'email_pending' then public.mc_iso_utc(l.confirm_expires_at) end,
           'notification_status', (
             select n.status from public.notification_log n
              where n.link_id = l.id and n.kind = 'guardian_consent_confirm'
              order by n.created_at desc, n.id desc
              limit 1),
           'consented_at', public.mc_iso_utc(l.consented_at),
           'confirmed_at', public.mc_iso_utc(l.confirmed_at),
           'claimed_at', public.mc_iso_utc(l.claimed_at),
           'entry_count', case when l.child_user_id is null then 0 else (
             select count(*)::int from public.transactions t
              where t.household_id = l.household_id
                and t.created_by = l.child_user_id
                and not t.deleted) end
         ) order by l.created_at, l.id), '[]'::json)
    into v_result
    from public.child_links l
    left join public.household_members m
      on m.user_id = l.child_user_id and m.household_id = l.household_id
   where l.guardian_id = v_uid
     and (   (l.status <> 'ended' and not (l.status = 'active' and l.child_user_id is null))
          or (l.status = 'ended'
              and coalesce(l.ended_reason, '') <> 'graduated'
              and l.child_user_id is not null
              and not exists (select 1 from public.user_age_checks a
                               where a.user_id = l.child_user_id and a.is_14_plus)));

  return v_result;
end;
$$;

-- 자녀의 AI 영수증 인식 동의(보호자). 보호자 본인의 ended 가 아닌 link 만('not_found'). my_children() 모양을 돌려준다.
--   동의: ai_consent_version = p_version, ai_consent_at = now(), ai_revoked_at = null
--   철회: ai_revoked_at = now()
create or replace function public.set_child_ai_consent(p_link_id uuid, p_granted boolean, p_version int)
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

  if p_granted then
    update public.child_links
       set ai_consent_version = p_version,
           ai_consent_at      = now(),
           ai_revoked_at      = null,
           updated_at         = now()
     where id = p_link_id and guardian_id = v_uid and status <> 'ended';
  else
    update public.child_links
       set ai_revoked_at = now(),
           updated_at    = now()
     where id = p_link_id and guardian_id = v_uid and status <> 'ended';
  end if;
  if not found then
    raise exception 'not_found';
  end if;

  return public.my_children();
end;
$$;

-- 초대 코드 다시 만들기(새 코드, 7일). 보호자 본인 link 가 아니면 'not_found',
-- status 가 confirmed(아직 안 씀)가 아니면 'invalid_status'. my_children() 모양을 돌려준다.
create or replace function public.reissue_child_invite(p_link_id uuid)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_link public.child_links%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_link from public.child_links
   where id = p_link_id and guardian_id = v_uid
     for update;
  if v_link.id is null or v_link.status = 'ended' then
    raise exception 'not_found';
  end if;
  if v_link.status <> 'confirmed' or v_link.claimed_at is not null then
    raise exception 'invalid_status';
  end if;

  perform public.mc_child_issue_invite(v_link.id);
  return public.my_children();
end;
$$;

revoke all on function public.my_age_status()                               from public, anon;
revoke all on function public.confirm_age_14_plus(text)                     from public, anon;
revoke all on function public.my_children()                                 from public, anon;
revoke all on function public.set_child_ai_consent(uuid, boolean, int)      from public, anon;
revoke all on function public.reissue_child_invite(uuid)                    from public, anon;
grant execute on function public.my_age_status()                            to authenticated;
grant execute on function public.confirm_age_14_plus(text)                  to authenticated;
grant execute on function public.my_children()                              to authenticated;
grant execute on function public.set_child_ai_consent(uuid, boolean, int)   to authenticated;
grant execute on function public.reissue_child_invite(uuid)                 to authenticated;

-- ---------------------------------------------------------------------------
-- 6. ai_usage_reserve 재정의: 0004 본문 그대로 + 연령 확인(p_limits.requireAgeCheck)
-- ---------------------------------------------------------------------------
-- requireAgeCheck 가 true 이면(동의·한도 확인보다 먼저, 행을 넣지 않고 {"ok":false,"code",limit:null,used:null}):
--   - 연령 행 없음 → 'age_check_required'
--   - 자녀(is_14_plus = false)인데 active link 없음 → 'child_inactive'
--   - 자녀는 user_consents 대신 link 의 AI 동의(ai_consent_version >= coalesce(consentMinVersion, 1),
--     ai_revoked_at is null)를 본다. 없으면 'guardian_ai_consent_required'. 자녀는 requireConsent 확인을 건너뛴다.
--   - 성인은 0004 와 같다.
-- requireAgeCheck 가 없거나 false 면 0004 와 똑같이 동작한다.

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
  v_adult  boolean;                  -- 0005 추가
  v_child  boolean := false;         -- 0005 추가
  v_link   public.child_links%rowtype; -- 0005 추가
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

  -- 0-a. 연령 확인 (0005 추가). requireAgeCheck 가 true 일 때만 확인.
  if coalesce((v_limits ->> 'requireAgeCheck')::boolean, false) then
    select is_14_plus into v_adult from public.user_age_checks where user_id = p_user_id;
    if v_adult is null then
      return jsonb_build_object('ok', false, 'code', 'age_check_required', 'limit', null, 'used', null);
    end if;
    if not v_adult then
      v_child := true;
      select * into v_link from public.child_links
       where child_user_id = p_user_id and status = 'active'
       limit 1;
      if v_link.id is null then
        return jsonb_build_object('ok', false, 'code', 'child_inactive', 'limit', null, 'used', null);
      end if;
      if v_link.ai_consent_version is null
         or v_link.ai_revoked_at is not null
         or v_link.ai_consent_version < coalesce((v_limits ->> 'consentMinVersion')::int, 1) then
        return jsonb_build_object('ok', false, 'code', 'guardian_ai_consent_required', 'limit', null, 'used', null);
      end if;
    end if;
  end if;

  -- 0. AI 이용 동의 (0004 추가). requireConsent 가 true 일 때만 확인.
  --    (0005: 위에서 자녀로 확인된 경우에는 보호자 동의로 대신하므로 건너뛴다)
  if coalesce((v_limits ->> 'requireConsent')::boolean, false) and not v_child then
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
-- 7. set_ai_consent 재정의: 0004 본문 그대로 + 자녀면 child_not_allowed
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
-- 8. create_household / create_invite_code 재정의: 0001 본문 그대로 + 연령 확인
-- ---------------------------------------------------------------------------

create or replace function public.create_household(p_name text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := auth.jwt();
  v_hid uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  -- 0005 추가: 만 14세 이상 확인이 있어야 가계부를 만들 수 있다.
  if not public.mc_is_adult(v_uid) then
    raise exception 'age_check_required';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'already_member';
  end if;

  insert into public.households (name, created_by)
  values (coalesce(nullif(trim(p_name), ''), '우리 가계부'), v_uid)
  returning id into v_hid;

  insert into public.household_members (household_id, user_id, role, display_name, email)
  values (v_hid, v_uid, 'owner',
          v_jwt -> 'user_metadata' ->> 'full_name',
          v_jwt ->> 'email');

  return public.my_household();
end;
$$;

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

revoke all on function public.create_household(text)        from public, anon;
revoke all on function public.create_invite_code()          from public, anon;
grant execute on function public.create_household(text)     to authenticated;
grant execute on function public.create_invite_code()       to authenticated;

-- ---------------------------------------------------------------------------
-- 9. leave_household / join_household 재정의: 0004 본문 그대로 + 자녀·보호자 확인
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
  -- 0005 추가: 자녀는 다른 가계부로 옮길 수 없다. 그 외에는 만 14세 이상 확인이 있어야 참여할 수 있다.
  if public.mc_is_child(v_uid) then
    raise exception 'child_not_allowed';
  end if;
  if not public.mc_is_adult(v_uid) then
    raise exception 'age_check_required';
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
  -- 0005 추가: 열린 자녀가 있는 보호자는 다른 가계부로 옮길 수 없다.
  if v_old_hid is not null and public.mc_guardian_open_children(v_uid) > 0 then
    raise exception 'guardian_has_children';
  end if;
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
