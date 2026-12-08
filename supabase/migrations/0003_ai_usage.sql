-- MoneyCheck AI 사용량 기록 / 한도 (영수증 AI 인식 /api/ocr)
-- 0001_init.sql, 0002_groups.sql 을 이미 실행한 데이터베이스에서, Supabase 대시보드 → SQL Editor 에
-- 이 파일 전체를 붙여넣고 한 번에 실행한다. 서버(/api/ocr) 새 버전을 배포하기 전에 먼저 실행해야 한다.
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.
--
-- 구조
--   - ai_usage: Claude 호출 1번(이미지 1장)당 1행. 서버가 service_role 로 RPC 를 불러서만 쓴다.
--   - ai_usage_reserve(): 한도 확인 + pending 행 예약(원자적, advisory lock).
--   - ai_usage_finalize(): 호출 결과(토큰, 비용, 성공/실패)를 기록. pending 행만 갱신.
--   - 사용자(authenticated)는 자기 행 select 만 가능. 쓰기/RPC 실행은 불가.
--   - 실시간(supabase_realtime) 발행에는 넣지 않는다.

-- ---------------------------------------------------------------------------
-- 1. KST 날짜 함수
-- ---------------------------------------------------------------------------

-- timestamptz 를 한국 시간(Asia/Seoul) 기준 날짜로. timezone(text, timestamptz) 는 immutable.
create or replace function public.mc_kst_day(ts timestamptz)
returns date
language sql
immutable
set search_path = public
as $$
  select (ts at time zone 'Asia/Seoul')::date
$$;

-- ---------------------------------------------------------------------------
-- 2. 테이블
-- ---------------------------------------------------------------------------

create table if not exists public.ai_usage (
  id                    uuid primary key default gen_random_uuid(),
  request_id            uuid not null,
  image_index           smallint not null default 0,
  attempt               smallint not null default 1,
  user_id               uuid null references auth.users(id) on delete set null,
  household_id          uuid null references public.households(id) on delete set null,
  feature               text not null check (feature in ('receipt_ocr')),
  status                text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  billable              boolean not null default true,
  requested_model       text not null,
  model                 text null,            -- 실제 응답의 response.model
  input_tokens          int null,
  output_tokens         int null,
  cache_read_tokens     int null,
  cache_creation_tokens int null,
  reserved_cost_krw     numeric not null default 0,
  cost_usd              numeric null,
  cost_krw              numeric null,
  krw_per_usd           numeric null,
  latency_ms            int null,
  error_code            text null,            -- 짧은 코드만. 오류 메시지·영수증 내용은 저장하지 않는다.
  usage_day             date not null,        -- created_at 의 KST 날짜 (mc_kst_day)
  created_at            timestamptz not null default now(),
  finalized_at          timestamptz null
);

create index if not exists ai_usage_user_day_idx      on public.ai_usage (user_id, usage_day);
create index if not exists ai_usage_household_day_idx on public.ai_usage (household_id, usage_day);
create index if not exists ai_usage_day_idx           on public.ai_usage (usage_day);
create index if not exists ai_usage_request_idx       on public.ai_usage (request_id);

-- ---------------------------------------------------------------------------
-- 3. RLS / 권한: 본인 행 select 만. 쓰기는 service_role 이 RPC(security definer)로만.
-- ---------------------------------------------------------------------------

alter table public.ai_usage enable row level security;

drop policy if exists ai_usage_select on public.ai_usage;
create policy ai_usage_select on public.ai_usage
  for select to authenticated using (user_id = auth.uid());

revoke all on public.ai_usage from public, anon, authenticated;
grant select on public.ai_usage to authenticated;
grant select, insert, update, delete on public.ai_usage to service_role;

-- ---------------------------------------------------------------------------
-- 4. ai_usage_reserve: 한도 확인 후 이미지 수만큼 pending 행 예약
-- ---------------------------------------------------------------------------
-- "센 이미지 행" = attempt = 1 이고 (status 가 pending/success 이거나 billable).
--   실패 + billable=false 행은 이미지 한도를 돌려준다. 오래된 pending 행도 계속 센다(풀지 않음).
-- p_limits 키가 없으면(또는 값이 null 이면) 그 한도는 무제한.
-- 거절되면 행을 하나도 넣지 않고 {"ok":false,"code","limit","used"} 를 돌려준다.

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

-- ---------------------------------------------------------------------------
-- 5. ai_usage_finalize: 호출 결과 기록. status = 'pending' 인 행만 갱신(두 번 불러도 무시).
-- ---------------------------------------------------------------------------

create or replace function public.ai_usage_finalize(p_rows jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if p_rows is null then
    return;
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'invalid_rows: p_rows must be a json array';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) e
     where e ->> 'id' is null or coalesce(e ->> 'status', '') not in ('success', 'failed')
  ) then
    raise exception 'invalid_rows: each row needs id and status success|failed';
  end if;

  update public.ai_usage u
     set status                = r.status,
         billable              = coalesce(r.billable, u.billable),
         model                 = r.model,
         input_tokens          = r.input_tokens,
         output_tokens         = r.output_tokens,
         cache_read_tokens     = r.cache_read_tokens,
         cache_creation_tokens = r.cache_creation_tokens,
         cost_usd              = r.cost_usd,
         cost_krw              = r.cost_krw,
         krw_per_usd           = r.krw_per_usd,
         latency_ms            = r.latency_ms,
         error_code            = r.error_code,
         finalized_at          = now()
    from jsonb_to_recordset(p_rows) as r(
           id uuid, status text, billable boolean, model text,
           input_tokens int, output_tokens int, cache_read_tokens int, cache_creation_tokens int,
           cost_usd numeric, cost_krw numeric, krw_per_usd numeric,
           latency_ms int, error_code text)
   where u.id = r.id
     and u.status = 'pending';
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. 함수 실행 권한: 서버(service_role)만.
-- ---------------------------------------------------------------------------

revoke execute on function public.ai_usage_reserve(uuid, text, int, text, numeric, jsonb, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.ai_usage_reserve(uuid, text, int, text, numeric, jsonb, uuid, timestamptz)
  to service_role;

revoke execute on function public.ai_usage_finalize(jsonb) from public, anon, authenticated;
grant execute on function public.ai_usage_finalize(jsonb) to service_role;
