-- MoneyCheck 구독 요금제(가계부 단위 플러스 구독) 구조 (docs/SUBSCRIPTION_PLAN.md §1-1)
-- 0001_init.sql ~ 0005_child_consent.sql 을 이미 실행한 데이터베이스에서,
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 한 번에 실행한다.
-- 서버에서 PAYMENTS_ENABLED 를 켜기 전에 먼저 실행해야 한다(꺼져 있으면 서버는 이 파일의 RPC 를 부르지 않는다).
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.
--
-- 선행 조건: 0005 가 먼저 적용되어 있어야 한다(0005 의 mc_iso_utc() 를 쓴다).
--   0001 의 is_household_member() 도 그대로 쓴다.
-- 이 파일은 기존 함수를 하나도 다시 정의하지 않는다(ai_usage_reserve 최신 정의는 0005 §6 그대로).
--   따라서 0001 ~ 0005 를 다시 실행해도 이 파일의 표·함수는 영향을 받지 않는다.
--
-- 구조
--   - household_subscriptions   : 가계부별 구독 상태(플랜은 'plus' 하나). 가계부 구성원 select 만, 쓰기는 service_role.
--   - subscription_provider_refs: 결제사 연결 정보(고객 키·빌링 키·원 거래 id). 정책 없음, service_role 만.
--   - payment_events            : 결제사 이벤트 기록(멱등 키 provider + provider_event_id). 정책 없음, service_role 만.
--                                 가계부·사용자가 삭제되면 household_id / user_id 만 null 로 바뀌고 기록은 남는다.
--   - 세 표 모두 실시간(supabase_realtime) 발행과 pull_changes 에 넣지 않는다.
--   - 이용 가능(entitled) = status in ('active','grace') and current_period_end > now().
--   - my_subscription()              : authenticated. 내 가계부 구독 상태.
--   - mc_subscription_for_user()     : service_role. 서버 AI 한도 계산용.
--   - mc_subscription_apply()        : service_role. 구독 행 upsert.
--   - mc_payment_event_record()      : service_role. 이벤트 기록(이미 처리 끝난 applied/ignored 이벤트면 duplicate = true,
--                                      received/failed 로 남은 이벤트는 다시 처리하도록 duplicate = false).
--   - mc_payment_event_finish()      : service_role. 이벤트 처리 결과 기록.

-- ---------------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.household_subscriptions (
  household_id         uuid primary key references public.households(id) on delete cascade,
  plan                 text not null default 'plus' check (plan in ('plus')),
  status               text not null check (status in ('active', 'grace', 'past_due', 'canceled', 'expired')),
  source               text not null check (source in ('web_toss', 'ios_appstore', 'manual')),
  billing_period       text not null check (billing_period in ('monthly', 'yearly')),
  current_period_start timestamptz not null,
  current_period_end   timestamptz not null,
  cancel_at_period_end boolean not null default false,
  purchaser_user_id    uuid null references auth.users(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint household_subscriptions_period_check check (current_period_end > current_period_start)
);

create table if not exists public.subscription_provider_refs (
  household_id            uuid primary key references public.households(id) on delete cascade,
  provider                text not null check (char_length(provider) between 1 and 20),
  customer_key            text null,
  billing_key             text null,   -- TODO(실결제 전): 암호화해서 저장(pgsodium/Vault 등). 지금은 쓰지 않는다.
  original_transaction_id text null,   -- App Store 원 거래 id(알림 v2 에서 가계부를 찾을 때 씀)
  updated_at              timestamptz not null default now()
);

create index if not exists subscription_provider_refs_otid_idx
  on public.subscription_provider_refs (original_transaction_id) where original_transaction_id is not null;

create table if not exists public.payment_events (
  id                uuid primary key default gen_random_uuid(),
  provider          text not null check (char_length(provider) between 1 and 20),
  provider_event_id text not null check (char_length(provider_event_id) between 1 and 200),
  event_type        text not null check (char_length(event_type) between 1 and 100),
  household_id      uuid null references public.households(id) on delete set null,
  user_id           uuid null references auth.users(id) on delete set null,
  amount_krw        bigint null,
  status            text not null default 'received' check (status in ('received', 'applied', 'ignored', 'failed')),
  error_code        text null,
  payload           jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now(),
  processed_at      timestamptz null,
  constraint payment_events_provider_event_key unique (provider, provider_event_id)
);

create index if not exists payment_events_household_idx on public.payment_events (household_id);
create index if not exists payment_events_user_idx      on public.payment_events (user_id);

-- ---------------------------------------------------------------------------
-- 2. RLS / 권한
--   household_subscriptions   : 가계부 구성원 select 만. 쓰기는 service_role 로만.
--   subscription_provider_refs: 정책 없음(authenticated 는 권한도 없음). service_role 만.
--   payment_events            : 정책 없음(authenticated 는 권한도 없음). service_role 만.
-- ---------------------------------------------------------------------------

alter table public.household_subscriptions    enable row level security;
alter table public.subscription_provider_refs enable row level security;
alter table public.payment_events             enable row level security;

drop policy if exists household_subscriptions_select on public.household_subscriptions;
create policy household_subscriptions_select on public.household_subscriptions
  for select to authenticated using (public.is_household_member(household_id));

revoke all on public.household_subscriptions, public.subscription_provider_refs, public.payment_events
  from public, anon, authenticated;
grant select on public.household_subscriptions to authenticated;
grant select, insert, update, delete
  on public.household_subscriptions, public.subscription_provider_refs, public.payment_events
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. authenticated RPC
-- ---------------------------------------------------------------------------

-- 내 가계부 구독 상태.
-- {"plan":"free"|"plus","status":"none"|"active"|"grace"|"past_due"|"canceled"|"expired","entitled":bool,
--  "billing_period":"monthly"|"yearly"|null,"period_end":UTC ISO|null,"cancel_at_period_end":bool,
--  "source":"web_toss"|"ios_appstore"|"manual"|null,"is_purchaser":bool}
-- - 로그인 안 함·가계부 없음·구독 행 없음 → plan 'free', status 'none'.
-- - plan 은 entitled 일 때만 'plus'.
-- - 저장된 status 가 active/grace 인데 기간이 끝났으면 status 를 'expired' 로 돌려준다
--   (entitled = status in ('active','grace') 가 항상 맞도록).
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
-- 4. service_role 전용 RPC
-- ---------------------------------------------------------------------------

-- 사용자의 가계부 구독 상태(서버 AI 한도 계산용).
-- {"household_id":uuid|null,"plan":"free"|"plus","entitled":bool,"status":"none"|…,"period_end":UTC ISO|null}
-- status 규칙은 my_subscription() 과 같다(기간이 끝난 active/grace 는 'expired').
create or replace function public.mc_subscription_for_user(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hid      uuid;
  v_row      public.household_subscriptions%rowtype;
  v_entitled boolean;
begin
  if p_user_id is null then
    raise exception 'invalid_user: p_user_id is required';
  end if;

  select household_id into v_hid from public.household_members where user_id = p_user_id;
  if v_hid is not null then
    select * into v_row from public.household_subscriptions where household_id = v_hid;
  end if;

  if v_row.household_id is null then
    return jsonb_build_object('household_id', v_hid, 'plan', 'free', 'entitled', false,
                              'status', 'none', 'period_end', null);
  end if;

  v_entitled := v_row.status in ('active', 'grace') and v_row.current_period_end > now();
  return jsonb_build_object(
    'household_id', v_hid,
    'plan', case when v_entitled then 'plus' else 'free' end,
    'entitled', v_entitled,
    'status', case when v_row.status in ('active', 'grace') and not v_entitled then 'expired' else v_row.status end,
    'period_end', public.mc_iso_utc(v_row.current_period_end)
  );
end;
$$;

-- 가계부 구독 행을 넣거나 바꾼다(plan 은 항상 'plus'). 바뀐 행을 돌려준다.
-- 예외: household_not_found, invalid_status, invalid_source, invalid_billing_period, invalid_period
-- - p_cancel_at_period_end 가 null 이면 false.
-- - p_purchaser_user_id 가 auth.users 에 없으면 null 로 취급한다(결제 반영이 FK 오류로 막히지 않게).
-- - 구매자가 null(또는 위처럼 null 로 취급)이면 새 행은 null, 이미 있는 행은 기존 구매자를 유지한다
--   (갱신 알림에 사용자 정보가 없을 때).
-- 반환: {"household_id","plan","status","entitled","billing_period","period_start","period_end",
--        "cancel_at_period_end","source","purchaser_user_id","created_at","updated_at"} (시각은 UTC ISO)
create or replace function public.mc_subscription_apply(
  p_household_id         uuid,
  p_status               text,
  p_source               text,
  p_billing_period       text,
  p_period_start         timestamptz,
  p_period_end           timestamptz,
  p_cancel_at_period_end boolean,
  p_purchaser_user_id    uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_purchaser uuid := p_purchaser_user_id;
  v_row       public.household_subscriptions%rowtype;
begin
  if p_household_id is null then
    raise exception 'household_not_found';
  end if;
  -- 같은 가계부의 삭제·다른 결제 반영과 겹치지 않게 가계부 행을 잠근다.
  perform 1 from public.households where id = p_household_id for update;
  if not found then
    raise exception 'household_not_found';
  end if;

  if p_status is null or p_status not in ('active', 'grace', 'past_due', 'canceled', 'expired') then
    raise exception 'invalid_status: %', p_status;
  end if;
  if p_source is null or p_source not in ('web_toss', 'ios_appstore', 'manual') then
    raise exception 'invalid_source: %', p_source;
  end if;
  if p_billing_period is null or p_billing_period not in ('monthly', 'yearly') then
    raise exception 'invalid_billing_period: %', p_billing_period;
  end if;
  if p_period_start is null or p_period_end is null or p_period_end <= p_period_start then
    raise exception 'invalid_period: period_end must be after period_start';
  end if;

  if v_purchaser is not null and not exists (select 1 from auth.users where id = v_purchaser) then
    v_purchaser := null;
  end if;

  insert into public.household_subscriptions (
    household_id, plan, status, source, billing_period, current_period_start, current_period_end,
    cancel_at_period_end, purchaser_user_id, created_at, updated_at
  ) values (
    p_household_id, 'plus', p_status, p_source, p_billing_period, p_period_start, p_period_end,
    coalesce(p_cancel_at_period_end, false), v_purchaser, now(), now()
  )
  on conflict (household_id) do update
     set plan                 = 'plus',
         status               = excluded.status,
         source               = excluded.source,
         billing_period       = excluded.billing_period,
         current_period_start = excluded.current_period_start,
         current_period_end   = excluded.current_period_end,
         cancel_at_period_end = excluded.cancel_at_period_end,
         purchaser_user_id    = coalesce(excluded.purchaser_user_id, household_subscriptions.purchaser_user_id),
         updated_at           = now()
  returning * into v_row;

  return jsonb_build_object(
    'household_id', v_row.household_id,
    'plan', v_row.plan,
    'status', v_row.status,
    'entitled', v_row.status in ('active', 'grace') and v_row.current_period_end > now(),
    'billing_period', v_row.billing_period,
    'period_start', public.mc_iso_utc(v_row.current_period_start),
    'period_end', public.mc_iso_utc(v_row.current_period_end),
    'cancel_at_period_end', v_row.cancel_at_period_end,
    'source', v_row.source,
    'purchaser_user_id', v_row.purchaser_user_id,
    'created_at', public.mc_iso_utc(v_row.created_at),
    'updated_at', public.mc_iso_utc(v_row.updated_at)
  );
end;
$$;

-- 결제사 이벤트를 기록한다(멱등). 같은 (provider, event_id) 가 이미 있으면 새로 넣지 않는다.
-- - 기존 행이 'applied' / 'ignored'(처리 끝남) → 기존 id 와 duplicate = true(다시 반영하지 않음).
-- - 기존 행이 'received'(처리 중 끊김) / 'failed'(실패) → 결제사 재전송을 다시 처리하도록 기존 id 와 duplicate = false.
--   이때 status = 'received', processed_at = null, error_code = null 로 되돌린다(다른 열은 첫 기록 그대로).
-- 예외: invalid_event (provider / event_id / event_type 이 비었거나 너무 김)
-- - p_household_id / p_user_id 가 없는(삭제된) 가계부·사용자면 null 로 저장한다.
-- 반환: {"id": uuid, "duplicate": bool}
create or replace function public.mc_payment_event_record(
  p_provider      text,
  p_event_id      text,
  p_event_type    text,
  p_household_id  uuid,
  p_user_id       uuid,
  p_amount_krw    bigint,
  p_payload       jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_hid uuid := p_household_id;
  v_uid uuid := p_user_id;
  v_id  uuid;
begin
  if coalesce(char_length(p_provider), 0) not between 1 and 20
     or coalesce(char_length(p_event_id), 0) not between 1 and 200
     or coalesce(char_length(p_event_type), 0) not between 1 and 100 then
    raise exception 'invalid_event: provider, event_id and event_type are required';
  end if;

  if v_hid is not null and not exists (select 1 from public.households where id = v_hid) then
    v_hid := null;
  end if;
  if v_uid is not null and not exists (select 1 from auth.users where id = v_uid) then
    v_uid := null;
  end if;

  insert into public.payment_events (provider, provider_event_id, event_type, household_id, user_id,
                                     amount_krw, status, payload, created_at)
  values (p_provider, p_event_id, p_event_type, v_hid, v_uid,
          p_amount_krw, 'received', coalesce(p_payload, '{}'::jsonb), now())
  on conflict (provider, provider_event_id) do nothing
  returning id into v_id;

  if v_id is not null then
    return jsonb_build_object('id', v_id, 'duplicate', false);
  end if;

  -- 이미 있는 이벤트: 처리가 끝나지 않았거나 실패한 것만 다시 처리한다.
  -- 'received' 행에 재전송이 겹치면 둘 다 duplicate = false 가 될 수 있다(mc_subscription_apply 는 같은 값 upsert 라 결과는 같다).
  update public.payment_events
     set status = 'received', processed_at = null, error_code = null
   where provider = p_provider and provider_event_id = p_event_id
     and status in ('received', 'failed')
  returning id into v_id;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'duplicate', false);
  end if;

  select id into v_id from public.payment_events
   where provider = p_provider and provider_event_id = p_event_id;
  return jsonb_build_object('id', v_id, 'duplicate', true);
end;
$$;

-- 이벤트 처리 결과를 기록한다. p_status 는 'applied' | 'ignored' | 'failed'.
-- 예외: invalid_status, event_not_found. error_code 는 100자까지만 저장.
create or replace function public.mc_payment_event_finish(p_id uuid, p_status text, p_error_code text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if p_status is null or p_status not in ('applied', 'ignored', 'failed') then
    raise exception 'invalid_status: %', p_status;
  end if;

  update public.payment_events
     set status       = p_status,
         error_code   = left(p_error_code, 100),
         processed_at = now()
   where id = p_id;
  if not found then
    raise exception 'event_not_found';
  end if;
end;
$$;

revoke all on function public.mc_subscription_for_user(uuid) from public, anon, authenticated;
revoke all on function public.mc_subscription_apply(uuid, text, text, text, timestamptz, timestamptz, boolean, uuid)
  from public, anon, authenticated;
revoke all on function public.mc_payment_event_record(text, text, text, uuid, uuid, bigint, jsonb)
  from public, anon, authenticated;
revoke all on function public.mc_payment_event_finish(uuid, text, text) from public, anon, authenticated;

grant execute on function public.mc_subscription_for_user(uuid) to service_role;
grant execute on function public.mc_subscription_apply(uuid, text, text, text, timestamptz, timestamptz, boolean, uuid)
  to service_role;
grant execute on function public.mc_payment_event_record(text, text, text, uuid, uuid, bigint, jsonb) to service_role;
grant execute on function public.mc_payment_event_finish(uuid, text, text) to service_role;

-- 실시간 발행(supabase_realtime)과 pull_changes 에는 넣지 않는다(의도적으로 아무것도 하지 않음).
