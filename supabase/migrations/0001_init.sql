-- MoneyCheck 초기 스키마 (docs/SYNC_CONTRACT.md §3)
-- Supabase 대시보드 → SQL Editor 에 이 파일 전체를 붙여넣고 한 번에 실행한다.
-- 여러 번 실행해도 되도록 if not exists / or replace / drop ... if exists 를 사용한다.

-- ---------------------------------------------------------------------------
-- 1. 가계부 / 멤버
-- ---------------------------------------------------------------------------

create table if not exists public.households (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  invite_code       text unique,
  invite_expires_at timestamptz,
  created_by        uuid,
  created_at        timestamptz default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  display_name text,
  email        text,
  joined_at    timestamptz default now(),
  primary key (household_id, user_id),
  unique (user_id)
);

-- ---------------------------------------------------------------------------
-- 2. 데이터 테이블 (공통 열: household_id, deleted, client_updated_ms,
--    created_at, updated_at, created_by, updated_by)
-- ---------------------------------------------------------------------------

create table if not exists public.transactions (
  household_id         uuid not null references public.households(id) on delete cascade,
  id                   uuid not null,
  occurred_on          date not null,
  type                 text not null check (type in ('수입', '지출', '고정 지출')),
  amount               numeric(14,2) not null check (amount >= 0),
  category             text not null,
  memo                 text not null default '',
  payment_source_id    uuid null,
  is_recurring         boolean not null default false,
  is_applied_recurring boolean not null default false,
  recurring_series_id  uuid null,
  deleted              boolean not null default false,
  client_updated_ms    bigint not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid default auth.uid(),
  updated_by           uuid,
  primary key (household_id, id)
);

create table if not exists public.categories (
  household_id      uuid not null references public.households(id) on delete cascade,
  id                uuid not null,
  name              text not null,
  icon_name         text not null,
  kind              text not null check (kind in ('지출', '수입')),
  color_hex         text null,
  sort_order        int not null default 0,
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, id)
);

create table if not exists public.payment_sources (
  household_id      uuid not null references public.households(id) on delete cascade,
  id                uuid not null,
  name              text not null,
  color_hex         text not null,
  sort_order        int not null default 0,
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, id)
);

create table if not exists public.monthly_configs (
  household_id      uuid not null references public.households(id) on delete cascade,
  year_month        text not null check (year_month ~ '^\d{4}-\d{2}$'),
  salary_day        int not null check (salary_day between 1 and 31),
  budget            numeric(14,2) not null,
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, year_month)
);

create table if not exists public.savings_accounts (
  household_id      uuid not null references public.households(id) on delete cascade,
  id                uuid not null,
  name              text not null,
  kind              text not null,
  amount            numeric(14,2) not null,
  deleted           boolean not null default false,
  client_updated_ms bigint not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  updated_by        uuid,
  primary key (household_id, id)
);

create index if not exists transactions_household_updated_idx     on public.transactions (household_id, updated_at);
create index if not exists transactions_household_occurred_idx    on public.transactions (household_id, occurred_on);
create index if not exists categories_household_updated_idx       on public.categories (household_id, updated_at);
create index if not exists payment_sources_household_updated_idx  on public.payment_sources (household_id, updated_at);
create index if not exists monthly_configs_household_updated_idx  on public.monthly_configs (household_id, updated_at);
create index if not exists savings_accounts_household_updated_idx on public.savings_accounts (household_id, updated_at);

-- ---------------------------------------------------------------------------
-- 3. 트리거: 오래된 쓰기 무시(LWW) + updated_at / updated_by 기록
--    upsert(INSERT ... ON CONFLICT DO UPDATE)의 충돌 경로도 UPDATE 이므로 같은 규칙이 적용된다.
-- ---------------------------------------------------------------------------

create or replace function public.mc_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.client_updated_ms < old.client_updated_ms then
    return null;  -- 더 오래된 쓰기는 조용히 무시
  end if;
  if tg_op = 'UPDATE' and old.deleted then
    -- 한 번 삭제된 행은 되살리지 않는다(오래된 기기·반복 회차 재생성 방지).
    -- updated_at은 갱신되므로 다음 pull 때 클라이언트가 삭제 상태를 다시 받는다.
    new.deleted := true;
  end if;
  if tg_op = 'UPDATE' then
    -- 생성 정보는 덮어쓰지 않는다
    new.created_at := old.created_at;
    new.created_by := old.created_by;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists mc_touch on public.transactions;
create trigger mc_touch before insert or update on public.transactions
  for each row execute function public.mc_touch();

drop trigger if exists mc_touch on public.categories;
create trigger mc_touch before insert or update on public.categories
  for each row execute function public.mc_touch();

drop trigger if exists mc_touch on public.payment_sources;
create trigger mc_touch before insert or update on public.payment_sources
  for each row execute function public.mc_touch();

drop trigger if exists mc_touch on public.monthly_configs;
create trigger mc_touch before insert or update on public.monthly_configs
  for each row execute function public.mc_touch();

drop trigger if exists mc_touch on public.savings_accounts;
create trigger mc_touch before insert or update on public.savings_accounts
  for each row execute function public.mc_touch();

-- ---------------------------------------------------------------------------
-- 4. RLS
-- ---------------------------------------------------------------------------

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
  );
$$;

alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.transactions      enable row level security;
alter table public.categories        enable row level security;
alter table public.payment_sources   enable row level security;
alter table public.monthly_configs   enable row level security;
alter table public.savings_accounts  enable row level security;

-- households / household_members: 멤버에게 select 만. 쓰기는 RPC(security definer)로만.
drop policy if exists households_select on public.households;
create policy households_select on public.households
  for select to authenticated using (public.is_household_member(id));

drop policy if exists household_members_select on public.household_members;
create policy household_members_select on public.household_members
  for select to authenticated using (public.is_household_member(household_id));

-- 데이터 테이블: select / insert / update. delete 정책 없음(소프트 삭제만).
do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'categories', 'payment_sources', 'monthly_configs', 'savings_accounts']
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
-- 5. 테이블 권한 (Supabase 기본 권한을 걷어내고 필요한 것만 부여)
-- ---------------------------------------------------------------------------

revoke all on public.households, public.household_members,
              public.transactions, public.categories, public.payment_sources,
              public.monthly_configs, public.savings_accounts
  from anon, authenticated;

grant select, insert, update on public.transactions, public.categories, public.payment_sources,
                                public.monthly_configs, public.savings_accounts
  to authenticated;

grant select on public.households, public.household_members to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC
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

  return v_result;  -- 가계부가 없으면 null
end;
$$;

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

  return public.my_household();
end;
$$;

create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.household_members where user_id = auth.uid();
end;
$$;

-- 자기 가계부의 변경분. security invoker 라서 RLS 가 그대로 적용된다.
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
        select p.household_id, p.id, p.name, p.color_hex, p.sort_order,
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
      ) r)
  );
end;
$$;

-- 함수 실행 권한: public/anon 회수 후 authenticated 에만 부여
revoke all on function public.mc_touch()                    from public, anon;
revoke all on function public.is_household_member(uuid)     from public, anon;
revoke all on function public.my_household()                from public, anon;
revoke all on function public.create_household(text)        from public, anon;
revoke all on function public.create_invite_code()          from public, anon;
revoke all on function public.join_household(text)          from public, anon;
revoke all on function public.leave_household()             from public, anon;
revoke all on function public.pull_changes(bigint)          from public, anon;

grant execute on function public.mc_touch()                 to authenticated;
grant execute on function public.is_household_member(uuid)  to authenticated;
grant execute on function public.my_household()             to authenticated;
grant execute on function public.create_household(text)     to authenticated;
grant execute on function public.create_invite_code()       to authenticated;
grant execute on function public.join_household(text)       to authenticated;
grant execute on function public.leave_household()          to authenticated;
grant execute on function public.pull_changes(bigint)       to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Realtime: 데이터 테이블 5개 + household_members
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['transactions', 'categories', 'payment_sources',
                           'monthly_configs', 'savings_accounts', 'household_members']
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
