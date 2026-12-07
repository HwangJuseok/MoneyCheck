-- MoneyCheck 그룹 기능 (docs/GROUPS_PLAN.md §2, docs/SYNC_CONTRACT.md §3)
-- 0001_init.sql 을 이미 실행한 데이터베이스에서, Supabase 대시보드 → SQL Editor 에
-- 이 파일 전체를 붙여넣고 한 번에 실행한다. 웹·아이폰 새 버전을 배포하기 전에 먼저 실행해야 한다.
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.
-- mc_touch() 함수와 is_household_member() 함수는 0001 의 것을 그대로 쓴다(재정의하지 않음).

-- ---------------------------------------------------------------------------
-- 1. 테이블: 그룹 / 그룹 월 예산 / 가계부 공통 설정, 분류(payment_sources)의 그룹 소속
-- ---------------------------------------------------------------------------

create table if not exists public.payment_groups (
  household_id      uuid not null references public.households(id) on delete cascade,
  id                uuid not null,
  name              text not null,
  color_hex         text not null,
  sort_order        int not null default 0,
  default_budget    numeric(14,2) not null default 0 check (default_budget >= 0),
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, id)
);

-- 행은 지우지 않는다. 달별 지정 해제는 budget = null.
create table if not exists public.group_budgets (
  household_id      uuid not null references public.households(id) on delete cascade,
  group_id          uuid not null,
  year_month        text not null check (year_month ~ '^\d{4}-\d{2}$'),
  budget            numeric(14,2) null check (budget is null or budget >= 0),
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, group_id, year_month)
);

-- key-value. 예: key 'budget_period_basis', value 'salary'(기본) / 'calendar'
create table if not exists public.household_settings (
  household_id      uuid not null references public.households(id) on delete cascade,
  key               text not null check (char_length(key) between 1 and 64),
  value             text not null default '',
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, key)
);

-- 분류의 그룹 소속. FK 없음: 없는/삭제된 그룹 id는 클라이언트가 "그룹 없음"으로 해석한다.
alter table public.payment_sources add column if not exists group_id uuid null;

create index if not exists payment_groups_household_updated_idx     on public.payment_groups (household_id, updated_at);
create index if not exists group_budgets_household_updated_idx      on public.group_budgets (household_id, updated_at);
create index if not exists household_settings_household_updated_idx on public.household_settings (household_id, updated_at);

-- ---------------------------------------------------------------------------
-- 2. 트리거: 0001 의 mc_touch() 재사용 (LWW, 삭제 고정, 생성 정보 보존)
-- ---------------------------------------------------------------------------

drop trigger if exists mc_touch on public.payment_groups;
create trigger mc_touch before insert or update on public.payment_groups
  for each row execute function public.mc_touch();

drop trigger if exists mc_touch on public.group_budgets;
create trigger mc_touch before insert or update on public.group_budgets
  for each row execute function public.mc_touch();

drop trigger if exists mc_touch on public.household_settings;
create trigger mc_touch before insert or update on public.household_settings
  for each row execute function public.mc_touch();

-- ---------------------------------------------------------------------------
-- 3. RLS: select / insert / update. delete 정책 없음(소프트 삭제만).
-- ---------------------------------------------------------------------------

alter table public.payment_groups     enable row level security;
alter table public.group_budgets      enable row level security;
alter table public.household_settings enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['payment_groups', 'group_budgets', 'household_settings']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.is_household_member(household_id))',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_household_member(household_id))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.is_household_member(household_id)) with check (public.is_household_member(household_id))',
      t || '_update', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. 테이블 권한 (Supabase 기본 권한을 걷어내고 필요한 것만 부여)
-- ---------------------------------------------------------------------------

revoke all on public.payment_groups, public.group_budgets, public.household_settings
  from anon, authenticated;

grant select, insert, update on public.payment_groups, public.group_budgets, public.household_settings
  to authenticated;

-- ---------------------------------------------------------------------------
-- 5. pull_changes: 0001 본문 + payment_sources.group_id + 새 배열 3개
-- ---------------------------------------------------------------------------

create or replace function public.pull_changes(p_since_ms bigint default null)
returns json
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_hid   uuid;
  v_since timestamptz := case when p_since_ms is null then null
                              else to_timestamp(p_since_ms / 1000.0) end;
begin
  select household_id into v_hid from public.household_members where user_id = auth.uid();
  if v_hid is null then
    return null;
  end if;

  return json_build_object(
    'household_id', v_hid,
    'server_time_ms', floor(extract(epoch from now()) * 1000)::bigint,

    'transactions', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select t.household_id, t.id,
               to_char(t.occurred_on, 'YYYY-MM-DD') as occurred_on,
               t.type, t.amount, t.category, t.memo, t.payment_source_id,
               t.is_recurring, t.is_applied_recurring, t.recurring_series_id,
               t.deleted, t.client_updated_ms,
               t.created_at, t.updated_at, t.created_by, t.updated_by
          from public.transactions t
         where t.household_id = v_hid
           and (case when v_since is null then not t.deleted else t.updated_at > v_since end)
      ) r),

    'categories', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select c.household_id, c.id, c.name, c.icon_name, c.kind, c.color_hex, c.sort_order,
               c.deleted, c.client_updated_ms,
               c.created_at, c.updated_at, c.created_by, c.updated_by
          from public.categories c
         where c.household_id = v_hid
           and (case when v_since is null then not c.deleted else c.updated_at > v_since end)
      ) r),

    'payment_sources', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select p.household_id, p.id, p.name, p.color_hex, p.sort_order, p.group_id,
               p.deleted, p.client_updated_ms,
               p.created_at, p.updated_at, p.created_by, p.updated_by
          from public.payment_sources p
         where p.household_id = v_hid
           and (case when v_since is null then not p.deleted else p.updated_at > v_since end)
      ) r),

    'monthly_configs', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select m.household_id, m.year_month, m.salary_day, m.budget,
               m.deleted, m.client_updated_ms,
               m.created_at, m.updated_at, m.created_by, m.updated_by
          from public.monthly_configs m
         where m.household_id = v_hid
           and (case when v_since is null then not m.deleted else m.updated_at > v_since end)
      ) r),

    'savings_accounts', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select s.household_id, s.id, s.name, s.kind, s.amount,
               s.deleted, s.client_updated_ms,
               s.created_at, s.updated_at, s.created_by, s.updated_by
          from public.savings_accounts s
         where s.household_id = v_hid
           and (case when v_since is null then not s.deleted else s.updated_at > v_since end)
      ) r),

    'payment_groups', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select g.household_id, g.id, g.name, g.color_hex, g.sort_order, g.default_budget,
               g.deleted, g.client_updated_ms,
               g.created_at, g.updated_at, g.created_by, g.updated_by
          from public.payment_groups g
         where g.household_id = v_hid
           and (case when v_since is null then not g.deleted else g.updated_at > v_since end)
      ) r),

    'group_budgets', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select b.household_id, b.group_id, b.year_month, b.budget,
               b.deleted, b.client_updated_ms,
               b.created_at, b.updated_at, b.created_by, b.updated_by
          from public.group_budgets b
         where b.household_id = v_hid
           and (case when v_since is null then not b.deleted else b.updated_at > v_since end)
      ) r),

    'household_settings', (
      select coalesce(json_agg(r order by r.updated_at), '[]'::json) from (
        select h.household_id, h.key, h.value,
               h.deleted, h.client_updated_ms,
               h.created_at, h.updated_at, h.created_by, h.updated_by
          from public.household_settings h
         where h.household_id = v_hid
           and (case when v_since is null then not h.deleted else h.updated_at > v_since end)
      ) r)
  );
end;
$$;

revoke all on function public.pull_changes(bigint) from public, anon;
grant execute on function public.pull_changes(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Realtime: 새 데이터 테이블 3개
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['payment_groups', 'group_budgets', 'household_settings']
  loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
