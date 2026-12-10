import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(join(here, '..', 'migrations', '0001_init.sql'), 'utf8');
const groupsSql = readFileSync(join(here, '..', 'migrations', '0002_groups.sql'), 'utf8');
const aiUsageSql = readFileSync(join(here, '..', 'migrations', '0003_ai_usage.sql'), 'utf8');
const consentSql = readFileSync(join(here, '..', 'migrations', '0004_account_consent.sql'), 'utf8');
const childSql = readFileSync(join(here, '..', 'migrations', '0005_child_consent.sql'), 'utf8');
const subsSql = readFileSync(join(here, '..', 'migrations', '0006_subscriptions.sql'), 'utf8');
const suspSql = readFileSync(join(here, '..', 'migrations', '0007_age_suspension.sql'), 'utf8');
const guardSql = readFileSync(join(here, '..', 'migrations', '0008_suspension_guards.sql'), 'utf8');

// Supabase 환경 흉내: auth 스키마, auth.uid()/auth.jwt(), anon/authenticated 역할,
// Supabase 가 public 스키마에 걸어두는 기본 권한, supabase_realtime 발행.
const bootstrapSql = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key, email text);

create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

grant usage on schema auth to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;

-- Supabase 기본: public 에 새로 만드는 테이블/함수에 anon/authenticated 전체 권한
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

create publication supabase_realtime;
`;

// 테스트 전용(마이그레이션에는 없음): 0005 부터 가계부 만들기·참여에 만 14세 이상 확인이 필요하므로,
// 기존 테스트 사용자는 auth.users 에 넣을 때 자동으로 adult 연령 행을 받는다.
// 이메일이 '@noage.test' 로 끝나는 사용자는 연령 행 없이(unknown) 만든다(0005 자녀 동의 테스트용).
const testAgeSupportSql = `
create schema if not exists test_support;
create or replace function test_support.auto_adult() returns trigger language plpgsql as $$
begin
  if coalesce(new.email, '') not like '%@noage.test' then
    insert into public.user_age_checks (user_id, is_14_plus, confirmed_at, source)
    values (new.id, true, now(), 'test') on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists test_auto_adult on auth.users;
create trigger test_auto_adult after insert on auth.users for each row execute function test_support.auto_adult();
insert into public.user_age_checks (user_id, is_14_plus, confirmed_at, source)
select id, true, now(), 'test' from auth.users where coalesce(email, '') not like '%@noage.test'
on conflict (user_id) do nothing;
`;

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';

let db: PGlite;

function claims(uid: string) {
  return JSON.stringify({
    sub: uid,
    role: 'authenticated',
    email: `${uid.slice(-1)}@example.com`,
    user_metadata: { full_name: `User ${uid.slice(-1).toUpperCase()}` },
  });
}

/** uid 사용자로(authenticated 역할) 쿼리를 실행. 끝나면 superuser 로 돌아온다. */
async function as<T = any>(uid: string, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims(uid)]);
  await db.exec('set role authenticated');
  try {
    const res = await db.query<T>(sql, params);
    return res.rows;
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

async function asAnon<T = any>(sql: string): Promise<T[]> {
  await db.exec('set role anon');
  try {
    return (await db.query<T>(sql)).rows;
  } finally {
    await db.exec('reset role');
  }
}

/** 서버(service_role)로 쿼리를 실행. 끝나면 superuser 로 돌아온다. */
async function asService<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec('set role service_role');
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}

async function rpc(uid: string, fn: string, args = '', params: unknown[] = []): Promise<any> {
  const rows = await as<{ r: any }>(uid, `select public.${fn}(${args}) as r`, params);
  return rows[0].r;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let hidA: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(bootstrapSql);
  await db.exec(`insert into auth.users (id, email) values
    ('${A}', 'a@example.com'), ('${B}', 'b@example.com'), ('${C}', 'c@example.com')`);
  await db.exec(migrationSql);
  await db.exec(groupsSql);
  await db.exec(aiUsageSql);
  await db.exec(consentSql);
  await db.exec(childSql);
  await db.exec(subsSql);
  await db.exec(suspSql);
  await db.exec(guardSql);
  // 0001 → 0002 → 0003 → 0004 → 0005 → 0006 → 0007 → 0008 을 다시 실행해도 오류가 없어야 한다(재실행 가능).
  await db.exec(migrationSql);
  await db.exec(groupsSql);
  await db.exec(aiUsageSql);
  await db.exec(consentSql);
  await db.exec(childSql);
  await db.exec(subsSql);
  await db.exec(suspSql);
  await db.exec(guardSql);
  await db.exec(testAgeSupportSql);

  const h = await rpc(A, 'create_household', `'우리집'`);
  hidA = h.id;
});

describe('migration', () => {
  it('creates tables, realtime publication, and is re-runnable', async () => {
    const pubs = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename`,
    );
    expect(pubs.rows.map((r) => r.tablename)).toEqual([
      'categories',
      'group_budgets',
      'household_members',
      'household_settings',
      'monthly_configs',
      'payment_groups',
      'payment_sources',
      'savings_accounts',
      'transactions',
    ]);
    const rls = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`,
    );
    expect(rls.rows.length).toBe(19); // 0003 의 ai_usage, 0004 의 user_consents, 0005 의 3개, 0006 의 3개, 0007 의 1개 포함 (실시간 발행에는 없음)
    expect(rls.rows.every((r) => r.relrowsecurity)).toBe(true);
  });

  it('create_household returns my_household shape and rejects second household', async () => {
    const h = await rpc(A, 'my_household');
    expect(h).toMatchObject({ id: hidA, name: '우리집', role: 'owner', invite_code: null });
    expect(h.members).toEqual([
      { user_id: A, display_name: 'User A', email: 'a@example.com', role: 'owner' },
    ]);
    await expect(rpc(A, 'create_household', `'둘째'`)).rejects.toThrow(/already_member/);
    expect(await rpc(C, 'my_household')).toBeNull();
    expect(await rpc(C, 'pull_changes')).toBeNull();
  });

  it('anon cannot call RPCs or read tables', async () => {
    await expect(asAnon(`select public.my_household()`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select * from public.transactions`)).rejects.toThrow(/permission denied/);
  });
});

describe('(1) isolation between households', () => {
  it('user B cannot read, insert, or update user A rows', async () => {
    await as(A, `insert into transactions (household_id, id, occurred_on, type, amount, category, client_updated_ms)
                 values ($1, '10000000-0000-0000-0000-000000000001', '2026-12-01', '지출', 1000, '식비', 1)`, [hidA]);

    const seenByA = await as(A, `select id from transactions`);
    expect(seenByA.length).toBe(1);

    expect(await as(B, `select * from transactions`)).toEqual([]);
    expect(await as(B, `select * from households`)).toEqual([]);
    expect(await as(B, `select * from household_members`)).toEqual([]);

    // B 의 update 는 0행 (RLS using 에 걸림)
    const updated = await as(B, `update transactions set memo = 'hacked', client_updated_ms = 999
                                  where household_id = $1 returning id`, [hidA]);
    expect(updated).toEqual([]);
    const memo = await db.query<{ memo: string }>(`select memo from transactions where household_id = $1`, [hidA]);
    expect(memo.rows[0].memo).toBe('');

    // B 의 insert 는 RLS 위반
    await expect(
      as(B, `insert into transactions (household_id, id, occurred_on, type, amount, category)
             values ($1, gen_random_uuid(), '2026-12-01', '지출', 1, '식비')`, [hidA]),
    ).rejects.toThrow(/row-level security/);

    // B 는 A 가계부에 초대 코드를 만들 수 없다
    await expect(rpc(B, 'create_invite_code')).rejects.toThrow(/not_member/);
  });

  it('households/household_members cannot be written directly by authenticated', async () => {
    await expect(as(A, `update households set name = 'x'`)).rejects.toThrow(/permission denied/);
    await expect(
      as(A, `insert into household_members (household_id, user_id, role) values ($1, $2, 'member')`, [hidA, B]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('(2) invite codes', () => {
  it('rejects invalid code', async () => {
    await expect(rpc(B, 'join_household', `$1`, ['NOPE1234'])).rejects.toThrow(/invalid_code/);
    await expect(rpc(B, 'join_household', `$1`, [''])).rejects.toThrow(/invalid_code/);
  });

  it('rejects expired code', async () => {
    const code: string = await rpc(A, 'create_invite_code');
    await db.query(`update households set invite_expires_at = now() - interval '1 minute' where id = $1`, [hidA]);
    await expect(rpc(B, 'join_household', `$1`, [code])).rejects.toThrow(/expired_code/);
  });

  it('new code replaces old one, join works with lowercase/whitespace, B then sees A data', async () => {
    const old: string = await rpc(A, 'create_invite_code');
    const code: string = await rpc(A, 'create_invite_code');
    expect(code).toMatch(/^[0-9A-F]{8}$/);
    expect(code).not.toBe(old);
    await expect(rpc(B, 'join_household', `$1`, [old])).rejects.toThrow(/invalid_code/);

    const exp = await db.query<{ days: number }>(
      `select round(extract(epoch from invite_expires_at - now()) / 86400) as days from households where id = $1`, [hidA]);
    expect(Number(exp.rows[0].days)).toBe(7);

    const h = await rpc(B, 'join_household', `$1`, [`  ${code.toLowerCase()} `]);
    expect(h.id).toBe(hidA);
    expect(h.role).toBe('member');
    expect(h.invite_code).toBe(code);
    expect(h.members.map((m: any) => [m.user_id, m.role])).toEqual([
      [A, 'owner'],
      [B, 'member'],
    ]);
    expect((await as(B, `select id from transactions`)).length).toBe(1);

    // owner 가 자기 코드로 다시 join 해도 역할이 바뀌지 않는다
    const again = await rpc(A, 'join_household', `$1`, [code]);
    expect(again.role).toBe('owner');
  });

  it('joining another household moves membership (on conflict user_id)', async () => {
    const hC = await rpc(C, 'create_household', `'C집'`);
    const codeC: string = await rpc(C, 'create_invite_code');
    const moved = await rpc(B, 'join_household', `$1`, [codeC]);
    expect(moved.id).toBe(hC.id);
    expect(await as(B, `select id from transactions`)).toEqual([]);
    // 다시 A 가계부로
    const codeA: string = await rpc(A, 'create_invite_code');
    expect((await rpc(B, 'join_household', `$1`, [codeA])).id).toBe(hidA);
  });

  it('leave_household removes only own membership', async () => {
    const hC = await rpc(C, 'my_household');
    await rpc(C, 'leave_household');
    expect(await rpc(C, 'my_household')).toBeNull();
    const cnt = await db.query<{ n: number }>(`select count(*)::int as n from household_members where household_id = $1`, [hidA]);
    expect(cnt.rows[0].n).toBe(2);
    expect(hC.id).not.toBe(hidA);
  });
});

describe('(3) last-write-wins by client_updated_ms', () => {
  const id = '30000000-0000-0000-0000-000000000003';
  const upsert = `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms)
                  values ($1, $2, '2026-12-03', '지출', $3, '식비', $4, $5)
                  on conflict (household_id, id) do update set
                    amount = excluded.amount, memo = excluded.memo, client_updated_ms = excluded.client_updated_ms`;

  it('ignores older writes and applies newer/equal ones (update and upsert paths)', async () => {
    await as(A, upsert, [hidA, id, 100, 'v100', 100]);
    const created = await db.query<any>(`select created_by, updated_by from transactions where id = $1`, [id]);
    expect(created.rows[0]).toEqual({ created_by: A, updated_by: A });

    // 오래된 upsert → 무시
    await as(B, upsert, [hidA, id, 50, 'v50', 50]);
    let row = (await db.query<any>(`select memo, client_updated_ms, updated_by from transactions where id = $1`, [id])).rows[0];
    expect(row).toEqual({ memo: 'v100', client_updated_ms: 100, updated_by: A });

    // 오래된 PATCH(update) → 무시
    await as(B, `update transactions set memo = 'old-patch', client_updated_ms = 99 where household_id = $1 and id = $2`, [hidA, id]);
    row = (await db.query<any>(`select memo from transactions where id = $1`, [id])).rows[0];
    expect(row.memo).toBe('v100');

    // 더 새로운 upsert → 반영, updated_by = B, created_by 는 유지
    await as(B, upsert, [hidA, id, 200, 'v200', 200]);
    row = (await db.query<any>(`select memo, amount, client_updated_ms, created_by, updated_by from transactions where id = $1`, [id])).rows[0];
    expect(row).toMatchObject({ memo: 'v200', client_updated_ms: 200, created_by: A, updated_by: B });
    expect(Number(row.amount)).toBe(200);

    // 같은 ms → 반영(< 일 때만 무시)
    await as(A, `update transactions set memo = 'same-ms', client_updated_ms = 200 where id = $1`, [id]);
    row = (await db.query<any>(`select memo from transactions where id = $1`, [id])).rows[0];
    expect(row.memo).toBe('same-ms');

    // 더 새로운 PATCH 로 소프트 삭제
    await as(A, `update transactions set deleted = true, client_updated_ms = 300 where household_id = $1 and id in ($2)`, [hidA, id]);
    row = (await db.query<any>(`select deleted from transactions where id = $1`, [id])).rows[0];
    expect(row.deleted).toBe(true);
  });

  it('deleted rows stay deleted even when a newer write tries to revive them', async () => {
    // 위 테스트에서 ms=300으로 삭제된 행에 더 새로운 upsert(deleted=false)를 보낸다
    await as(B, `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms, deleted)
                 values ($1, $2, '2026-12-03', '지출', 999, '식비', 'revive', 500, false)
                 on conflict (household_id, id) do update set
                   amount = excluded.amount, memo = excluded.memo, deleted = excluded.deleted,
                   client_updated_ms = excluded.client_updated_ms`, [hidA, id]);
    const row = (await db.query<any>(`select deleted, client_updated_ms from transactions where id = $1`, [id])).rows[0];
    expect(row.deleted).toBe(true);
    expect(Number(row.client_updated_ms)).toBe(500);
  });

  it('created_by cannot be overwritten on update', async () => {
    await as(B, `update transactions set created_by = $2, client_updated_ms = 400 where id = $1`, [id, B]);
    const row = (await db.query<any>(`select created_by from transactions where id = $1`, [id])).rows[0];
    expect(row.created_by).toBe(A);
  });
});

describe('(4) pull_changes', () => {
  it('returns full shape with formatted values; null since excludes deleted; since returns changes incl. deleted', async () => {
    // 깨끗한 상태 확인용 가계부(B 를 새 가계부로 옮기지 않고, D 사용자 대신 C 사용)
    const hC = await rpc(C, 'create_household', `'pull 테스트'`);
    const hid = hC.id;
    const t1 = '40000000-0000-0000-0000-000000000001';
    const t2 = '40000000-0000-0000-0000-000000000002';
    const pay = '40000000-0000-0000-0000-0000000000aa';
    const series = '40000000-0000-0000-0000-0000000000bb';

    const empty = await rpc(C, 'pull_changes');
    expect(empty).toMatchObject({
      household_id: hid,
      transactions: [],
      categories: [],
      payment_sources: [],
      monthly_configs: [],
      savings_accounts: [],
      payment_groups: [],
      group_budgets: [],
      household_settings: [],
    });
    expect(Object.keys(empty).sort()).toEqual(
      [
        'household_id', 'server_time_ms', 'transactions', 'categories', 'payment_sources',
        'monthly_configs', 'savings_accounts', 'payment_groups', 'group_budgets', 'household_settings',
      ].sort(),
    );
    expect(typeof empty.server_time_ms).toBe('number');
    expect(Math.abs(empty.server_time_ms - Date.now())).toBeLessThan(60_000);

    await as(C, `insert into transactions (household_id, id, occurred_on, type, amount, category, memo,
                   payment_source_id, is_recurring, recurring_series_id, client_updated_ms)
                 values ($1, $2, '2026-01-31', '고정 지출', 12345.67, 'custom:abc', '월세', $3, true, $4, 1733500000000),
                        ($1, $5, '2026-02-01', '수입', 0, '월급', '', null, false, null, 1733500000001)`,
      [hid, t1, pay, series, t2]);
    await as(C, `insert into categories (household_id, id, name, icon_name, kind, color_hex, sort_order, client_updated_ms)
                 values ($1, gen_random_uuid(), '반려동물', 'pawprint.fill', '지출', '#FF6B6B', 2, 5)`, [hid]);
    await as(C, `insert into payment_sources (household_id, id, name, color_hex, sort_order, client_updated_ms)
                 values ($1, $2, '아빠카드', '#2E86DE', 0, 5)`, [hid, pay]);
    await as(C, `insert into monthly_configs (household_id, year_month, salary_day, budget, client_updated_ms)
                 values ($1, '2026-12', 25, 1000000, 5)`, [hid]);
    await as(C, `insert into savings_accounts (household_id, id, name, kind, amount, client_updated_ms)
                 values ($1, gen_random_uuid(), '비상금 통장', '비상금', 500000.5, 5)`, [hid]);

    const full = await rpc(C, 'pull_changes');
    expect(full.transactions.length).toBe(2);
    const tx = full.transactions.find((r: any) => r.id === t1);
    expect(tx).toMatchObject({
      household_id: hid,
      id: t1,
      occurred_on: '2026-01-31',
      type: '고정 지출',
      amount: 12345.67,
      category: 'custom:abc',
      memo: '월세',
      payment_source_id: pay,
      is_recurring: true,
      is_applied_recurring: false,
      recurring_series_id: series,
      deleted: false,
      client_updated_ms: 1733500000000,
      created_by: C,
      updated_by: C,
    });
    expect(typeof tx.amount).toBe('number');
    expect(typeof tx.client_updated_ms).toBe('number');
    expect(full.transactions.find((r: any) => r.id === t2)).toMatchObject({
      payment_source_id: null,
      recurring_series_id: null,
      amount: 0,
    });
    expect(full.categories[0]).toMatchObject({ name: '반려동물', icon_name: 'pawprint.fill', kind: '지출', color_hex: '#FF6B6B', sort_order: 2 });
    expect(full.payment_sources[0]).toMatchObject({ id: pay, name: '아빠카드', color_hex: '#2E86DE', sort_order: 0, group_id: null });
    expect(Object.keys(full.payment_sources[0]).sort()).toEqual(
      [
        'household_id', 'id', 'name', 'color_hex', 'sort_order', 'group_id', 'deleted', 'client_updated_ms',
        'created_at', 'updated_at', 'created_by', 'updated_by',
      ].sort(),
    );
    expect(full.monthly_configs[0]).toMatchObject({ year_month: '2026-12', salary_day: 25, budget: 1000000 });
    expect(typeof full.monthly_configs[0].budget).toBe('number');
    expect(full.savings_accounts[0]).toMatchObject({ name: '비상금 통장', kind: '비상금', amount: 500000.5 });
    expect(Object.keys(tx).sort()).toEqual(
      [
        'household_id', 'id', 'occurred_on', 'type', 'amount', 'category', 'memo', 'payment_source_id',
        'is_recurring', 'is_applied_recurring', 'recurring_series_id', 'deleted', 'client_updated_ms',
        'created_at', 'updated_at', 'created_by', 'updated_by',
      ].sort(),
    );

    // since 이후 변경만: t2 를 소프트 삭제
    const since = full.server_time_ms;
    await sleep(20);
    await as(C, `update transactions set deleted = true, client_updated_ms = 1733500000999 where household_id = $1 and id = $2`, [hid, t2]);

    const delta = await rpc(C, 'pull_changes', `$1::bigint`, [since]);
    expect(delta.transactions.map((r: any) => [r.id, r.deleted])).toEqual([[t2, true]]);
    expect(delta.categories).toEqual([]);
    expect(delta.payment_sources).toEqual([]);
    expect(delta.monthly_configs).toEqual([]);
    expect(delta.savings_accounts).toEqual([]);
    expect(delta.payment_groups).toEqual([]);
    expect(delta.group_budgets).toEqual([]);
    expect(delta.household_settings).toEqual([]);

    // since null → 삭제된 행 제외
    const again = await rpc(C, 'pull_changes');
    expect(again.transactions.map((r: any) => r.id)).toEqual([t1]);

    // since 0 → 삭제 포함 전부
    const all = await rpc(C, 'pull_changes', `0::bigint`);
    expect(all.transactions.length).toBe(2);

    // 다른 가계부(A) 사용자는 C 의 데이터를 받지 않는다
    const pullA = await rpc(A, 'pull_changes', `0::bigint`);
    expect(pullA.household_id).toBe(hidA);
    expect(pullA.transactions.every((r: any) => r.household_id === hidA)).toBe(true);
  });
});

describe('(5) delete is not allowed', () => {
  it('DELETE on data tables is denied for authenticated', async () => {
    for (const t of [
      'transactions', 'categories', 'payment_sources', 'monthly_configs', 'savings_accounts',
      'payment_groups', 'group_budgets', 'household_settings',
    ]) {
      await expect(as(A, `delete from ${t} where household_id = $1`, [hidA])).rejects.toThrow(/permission denied/);
    }
    await expect(as(A, `delete from households where id = $1`, [hidA])).rejects.toThrow(/permission denied/);
    await expect(as(A, `delete from household_members`)).rejects.toThrow(/permission denied/);
    const n = await db.query<{ n: number }>(`select count(*)::int as n from transactions where household_id = $1`, [hidA]);
    expect(n.rows[0].n).toBeGreaterThan(0);
  });
});

describe('(6) upsert on conflict keys', () => {
  it('transactions upsert on (household_id, id)', async () => {
    const id = '60000000-0000-0000-0000-000000000006';
    const sql = `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms)
                 values ($1, $2, '2026-12-06', '지출', $3, '식비', '', $4)
                 on conflict (household_id, id) do update set
                   occurred_on = excluded.occurred_on, type = excluded.type, amount = excluded.amount,
                   category = excluded.category, memo = excluded.memo, client_updated_ms = excluded.client_updated_ms`;
    await as(A, sql, [hidA, id, 10, 1]);
    await as(A, sql, [hidA, id, 20, 2]);
    const rows = (await db.query<any>(`select amount from transactions where household_id = $1 and id = $2`, [hidA, id])).rows;
    expect(rows.length).toBe(1);
    expect(Number(rows[0].amount)).toBe(20);
  });

  it('monthly_configs upsert on (household_id, year_month)', async () => {
    const sql = `insert into monthly_configs (household_id, year_month, salary_day, budget, client_updated_ms)
                 values ($1, '2026-11', $2, $3, $4)
                 on conflict (household_id, year_month) do update set
                   salary_day = excluded.salary_day, budget = excluded.budget, client_updated_ms = excluded.client_updated_ms`;
    await as(A, sql, [hidA, 25, 1000000, 1]);
    await as(B, sql, [hidA, 10, 2000000, 2]);
    await as(A, sql, [hidA, 1, 1, 1]); // 오래된 쓰기 → 무시
    const rows = (await db.query<any>(`select salary_day, budget, updated_by from monthly_configs where household_id = $1 and year_month = '2026-11'`, [hidA])).rows;
    expect(rows.length).toBe(1);
    expect(rows[0].salary_day).toBe(10);
    expect(Number(rows[0].budget)).toBe(2000000);
    expect(rows[0].updated_by).toBe(B);
  });

  it('check constraints reject bad values', async () => {
    await expect(as(A, `insert into monthly_configs (household_id, year_month, salary_day, budget) values ($1, '2026-1', 1, 0)`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into monthly_configs (household_id, year_month, salary_day, budget) values ($1, '2026-10', 32, 0)`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into transactions (household_id, id, occurred_on, type, amount, category) values ($1, gen_random_uuid(), '2026-12-01', '이체', 1, '기타')`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into transactions (household_id, id, occurred_on, type, amount, category) values ($1, gen_random_uuid(), '2026-12-01', '지출', -1, '기타')`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into categories (household_id, id, name, icon_name, kind) values ($1, gen_random_uuid(), 'x', 'star', '고정 지출')`, [hidA]))
      .rejects.toThrow(/check constraint/);
  });
});

// ---------------------------------------------------------------------------
// 0002_groups: 그룹 / 그룹 월 예산 / 가계부 공통 설정 / payment_sources.group_id
// ---------------------------------------------------------------------------

describe('(7) groups: isolation', () => {
  it('other household cannot read, insert, or update payment_groups / group_budgets / household_settings', async () => {
    const g = '70000000-0000-0000-0000-000000000001';
    await as(A, `insert into payment_groups (household_id, id, name, color_hex, sort_order, default_budget, client_updated_ms)
                 values ($1, $2, '예주', '#FF6B6B', 0, 300000, 1)`, [hidA, g]);
    await as(A, `insert into group_budgets (household_id, group_id, year_month, budget, client_updated_ms)
                 values ($1, $2, '2026-12', 400000, 1)`, [hidA, g]);
    await as(A, `insert into household_settings (household_id, key, value, client_updated_ms)
                 values ($1, 'iso_test', 'a', 1)`, [hidA]);

    // 같은 가계부 멤버 B 는 읽을 수 있다
    expect((await as(B, `select id from payment_groups where id = $1`, [g])).length).toBe(1);

    // C 는 다른 가계부(위 (4)에서 만든 것) 소속
    const hC = await rpc(C, 'my_household');
    expect(hC.id).not.toBe(hidA);
    for (const t of ['payment_groups', 'group_budgets', 'household_settings']) {
      expect(await as(C, `select * from ${t} where household_id = $1`, [hidA])).toEqual([]);
      const updated = await as(C, `update ${t} set client_updated_ms = 999 where household_id = $1 returning household_id`, [hidA]);
      expect(updated).toEqual([]);
    }
    await expect(as(C, `insert into payment_groups (household_id, id, name, color_hex) values ($1, gen_random_uuid(), 'x', '#000000')`, [hidA]))
      .rejects.toThrow(/row-level security/);
    await expect(as(C, `insert into group_budgets (household_id, group_id, year_month, budget) values ($1, $2, '2026-11', 1)`, [hidA, g]))
      .rejects.toThrow(/row-level security/);
    await expect(as(C, `insert into household_settings (household_id, key, value) values ($1, 'hack', 'x')`, [hidA]))
      .rejects.toThrow(/row-level security/);

    const ms = await db.query<any>(`select client_updated_ms from payment_groups where id = $1`, [g]);
    expect(Number(ms.rows[0].client_updated_ms)).toBe(1);

    for (const t of ['payment_groups', 'group_budgets', 'household_settings']) {
      await expect(asAnon(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
    }
  });
});

describe('(8) groups: payment_groups last-write-wins and deletion', () => {
  const id = '80000000-0000-0000-0000-000000000008';
  const upsert = `insert into payment_groups (household_id, id, name, color_hex, sort_order, default_budget, deleted, client_updated_ms)
                  values ($1, $2, $3, '#2E86DE', 1, $4, $5, $6)
                  on conflict (household_id, id) do update set
                    name = excluded.name, color_hex = excluded.color_hex, sort_order = excluded.sort_order,
                    default_budget = excluded.default_budget, deleted = excluded.deleted,
                    client_updated_ms = excluded.client_updated_ms`;
  const read = async () =>
    (await db.query<any>(`select name, default_budget, deleted, client_updated_ms, created_by, updated_by
                            from payment_groups where household_id = $1 and id = $2`, [hidA, id])).rows;

  it('ignores older writes, applies newer ones, keeps created_by', async () => {
    await as(A, upsert, [hidA, id, 'v100', 100, false, 100]);
    await as(B, upsert, [hidA, id, 'v50', 50, false, 50]); // 오래된 쓰기 → 무시
    let rows = await read();
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ name: 'v100', deleted: false, created_by: A, updated_by: A });
    expect(Number(rows[0].default_budget)).toBe(100);

    await as(B, upsert, [hidA, id, 'v200', 200, false, 200]);
    rows = await read();
    expect(rows[0]).toMatchObject({ name: 'v200', created_by: A, updated_by: B });
    expect(Number(rows[0].default_budget)).toBe(200);
  });

  it('deleted group stays deleted even when a newer write tries to revive it', async () => {
    await as(A, `update payment_groups set deleted = true, client_updated_ms = 300 where household_id = $1 and id in ($2)`, [hidA, id]);
    expect((await read())[0].deleted).toBe(true);
    await as(B, upsert, [hidA, id, 'revive', 999, false, 500]);
    const row = (await read())[0];
    expect(row.deleted).toBe(true);
    expect(Number(row.client_updated_ms)).toBe(500);
  });
});

describe('(9) groups: upsert conflict keys', () => {
  const g1 = '90000000-0000-0000-0000-000000000001';
  const g2 = '90000000-0000-0000-0000-000000000002';

  it('group_budgets upsert on (household_id, group_id, year_month), including null budget', async () => {
    const sql = `insert into group_budgets (household_id, group_id, year_month, budget, client_updated_ms)
                 values ($1, $2, $3, $4, $5)
                 on conflict (household_id, group_id, year_month) do update set
                   budget = excluded.budget, client_updated_ms = excluded.client_updated_ms`;
    const read = async (g: string, ym: string) =>
      (await db.query<any>(`select budget, updated_by from group_budgets
                             where household_id = $1 and group_id = $2 and year_month = $3`, [hidA, g, ym])).rows;

    await as(A, sql, [hidA, g1, '2026-12', 300000, 1]);
    await as(B, sql, [hidA, g1, '2026-12', 500000, 2]);
    let rows = await read(g1, '2026-12');
    expect(rows.length).toBe(1);
    expect(Number(rows[0].budget)).toBe(500000);
    expect(rows[0].updated_by).toBe(B);

    // 달별 지정 해제 = budget null (행은 남는다)
    await as(A, sql, [hidA, g1, '2026-12', null, 3]);
    rows = await read(g1, '2026-12');
    expect(rows.length).toBe(1);
    expect(rows[0].budget).toBeNull();

    // 오래된 쓰기 → 무시(null 유지)
    await as(B, sql, [hidA, g1, '2026-12', 1, 2]);
    expect((await read(g1, '2026-12'))[0].budget).toBeNull();

    // 다시 지정
    await as(B, sql, [hidA, g1, '2026-12', 0, 4]);
    expect(Number((await read(g1, '2026-12'))[0].budget)).toBe(0);

    // 다른 달, 다른 그룹은 별도 행
    await as(A, sql, [hidA, g1, '2027-01', 1000, 1]);
    await as(A, sql, [hidA, g2, '2026-12', 2000, 1]);
    const n = await db.query<{ n: number }>(
      `select count(*)::int as n from group_budgets where household_id = $1 and group_id in ($2, $3)`, [hidA, g1, g2]);
    expect(n.rows[0].n).toBe(3);
  });

  it('household_settings upsert on (household_id, key)', async () => {
    const sql = `insert into household_settings (household_id, key, value, client_updated_ms)
                 values ($1, 'budget_period_basis', $2, $3)
                 on conflict (household_id, key) do update set
                   value = excluded.value, client_updated_ms = excluded.client_updated_ms`;
    const read = async () =>
      (await db.query<any>(`select value, updated_by from household_settings
                             where household_id = $1 and key = 'budget_period_basis'`, [hidA])).rows;
    await as(A, sql, [hidA, 'salary', 10]);
    await as(B, sql, [hidA, 'calendar', 20]);
    await as(A, sql, [hidA, 'salary', 15]); // 오래된 쓰기 → 무시
    const rows = await read();
    expect(rows.length).toBe(1);
    expect(rows[0]).toEqual({ value: 'calendar', updated_by: B });

    // value 기본값 ''
    await as(A, `insert into household_settings (household_id, key) values ($1, 'empty_value')`, [hidA]);
    const v = await db.query<any>(`select value from household_settings where household_id = $1 and key = 'empty_value'`, [hidA]);
    expect(v.rows[0].value).toBe('');
  });

  it('check constraints reject bad values', async () => {
    await expect(as(A, `insert into payment_groups (household_id, id, name, color_hex, default_budget) values ($1, gen_random_uuid(), 'x', '#000000', -1)`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into group_budgets (household_id, group_id, year_month, budget) values ($1, gen_random_uuid(), '2026-12', -1)`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into group_budgets (household_id, group_id, year_month, budget) values ($1, gen_random_uuid(), '2026-1', 1)`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into group_budgets (household_id, group_id, year_month, budget) values ($1, gen_random_uuid(), '202612', null)`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into household_settings (household_id, key, value) values ($1, '', 'x')`, [hidA]))
      .rejects.toThrow(/check constraint/);
    await expect(as(A, `insert into household_settings (household_id, key, value) values ($1, $2, 'x')`, [hidA, 'k'.repeat(65)]))
      .rejects.toThrow(/check constraint/);
    // 경계값 64자는 허용
    await as(A, `insert into household_settings (household_id, key, value) values ($1, $2, 'x')`, [hidA, 'k'.repeat(64)]);
    // 기본 월 예산 기본값 0
    const g = '90000000-0000-0000-0000-0000000000ff';
    await as(A, `insert into payment_groups (household_id, id, name, color_hex) values ($1, $2, '기본', '#000000')`, [hidA, g]);
    const row = (await db.query<any>(`select default_budget, sort_order from payment_groups where id = $1`, [g])).rows[0];
    expect(Number(row.default_budget)).toBe(0);
    expect(row.sort_order).toBe(0);
  });
});

describe('(10) payment_sources.group_id', () => {
  const ps = 'a0000000-0000-0000-0000-000000000001';
  const g = 'a0000000-0000-0000-0000-0000000000aa';
  const read = async () =>
    (await db.query<any>(`select name, group_id from payment_sources where household_id = $1 and id = $2`, [hidA, ps])).rows[0];

  it('old client upsert without group_id keeps existing group_id; new client can set and clear it', async () => {
    // 새 클라이언트: group_id 포함
    const newUpsert = `insert into payment_sources (household_id, id, name, color_hex, sort_order, group_id, client_updated_ms)
                       values ($1, $2, $3, '#2E86DE', 0, $4, $5)
                       on conflict (household_id, id) do update set
                         name = excluded.name, color_hex = excluded.color_hex, sort_order = excluded.sort_order,
                         group_id = excluded.group_id, client_updated_ms = excluded.client_updated_ms`;
    // 옛 클라이언트: group_id 열을 보내지 않음(PostgREST merge-duplicates 는 보낸 열만 갱신)
    const oldUpsert = `insert into payment_sources (household_id, id, name, color_hex, sort_order, client_updated_ms)
                       values ($1, $2, $3, '#2E86DE', 0, $4)
                       on conflict (household_id, id) do update set
                         name = excluded.name, color_hex = excluded.color_hex, sort_order = excluded.sort_order,
                         client_updated_ms = excluded.client_updated_ms`;

    await as(A, newUpsert, [hidA, ps, '예주 데이트', g, 1]);
    expect(await read()).toEqual({ name: '예주 데이트', group_id: g });

    await as(B, oldUpsert, [hidA, ps, '이름만 변경', 2]);
    expect(await read()).toEqual({ name: '이름만 변경', group_id: g });

    // 새 클라이언트가 그룹에서 뺌(null)
    await as(A, newUpsert, [hidA, ps, '이름만 변경', null, 3]);
    expect(await read()).toEqual({ name: '이름만 변경', group_id: null });

    // 옛 클라이언트의 새 행 insert → group_id null
    const ps2 = 'a0000000-0000-0000-0000-000000000002';
    await as(B, oldUpsert, [hidA, ps2, '옛 기기 분류', 1]);
    const r2 = await db.query<any>(`select group_id from payment_sources where household_id = $1 and id = $2`, [hidA, ps2]);
    expect(r2.rows[0].group_id).toBeNull();

    // FK 없음: 존재하지 않는 그룹 id 도 저장된다
    await as(A, newUpsert, [hidA, ps, '이름만 변경', 'a0000000-0000-0000-0000-0000000000ee', 4]);
    expect((await read()).group_id).toBe('a0000000-0000-0000-0000-0000000000ee');
  });
});

describe('(11) pull_changes with groups', () => {
  it('pull(null) / pull(since) include payment_groups, group_budgets, household_settings and group_id', async () => {
    const hC = await rpc(C, 'my_household');
    const hid = hC.id;
    const g1 = 'b0000000-0000-0000-0000-000000000001';
    const g2 = 'b0000000-0000-0000-0000-000000000002';
    const ps = 'b0000000-0000-0000-0000-0000000000aa';

    await as(C, `insert into payment_groups (household_id, id, name, color_hex, sort_order, default_budget, client_updated_ms)
                 values ($1, $2, '예주', '#FF6B6B', 0, 300000.5, 10),
                        ($1, $3, '공동', '#2E86DE', 1, 0, 10)`, [hid, g1, g2]);
    await as(C, `insert into payment_sources (household_id, id, name, color_hex, sort_order, group_id, client_updated_ms)
                 values ($1, $2, '예주 데이트', '#FECA57', 3, $3, 10)`, [hid, ps, g1]);
    await as(C, `insert into group_budgets (household_id, group_id, year_month, budget, client_updated_ms)
                 values ($1, $2, '2026-12', 450000, 10), ($1, $2, '2027-01', null, 10)`, [hid, g1]);
    await as(C, `insert into household_settings (household_id, key, value, client_updated_ms)
                 values ($1, 'budget_period_basis', 'calendar', 10)`, [hid]);

    const full = await rpc(C, 'pull_changes');
    expect(full.payment_groups.map((r: any) => r.id).sort()).toEqual([g1, g2].sort());
    const pg = full.payment_groups.find((r: any) => r.id === g1);
    expect(pg).toMatchObject({
      household_id: hid, id: g1, name: '예주', color_hex: '#FF6B6B', sort_order: 0,
      default_budget: 300000.5, deleted: false, client_updated_ms: 10, created_by: C, updated_by: C,
    });
    expect(typeof pg.default_budget).toBe('number');
    expect(Object.keys(pg).sort()).toEqual(
      [
        'household_id', 'id', 'name', 'color_hex', 'sort_order', 'default_budget', 'deleted', 'client_updated_ms',
        'created_at', 'updated_at', 'created_by', 'updated_by',
      ].sort(),
    );

    expect(full.payment_sources.find((r: any) => r.id === ps)).toMatchObject({ name: '예주 데이트', group_id: g1 });

    const gb = [...full.group_budgets].sort((a: any, b: any) => a.year_month.localeCompare(b.year_month));
    expect(gb.map((r: any) => [r.group_id, r.year_month, r.budget])).toEqual([
      [g1, '2026-12', 450000],
      [g1, '2027-01', null],
    ]);
    expect(typeof gb[0].budget).toBe('number');
    expect(Object.keys(gb[0]).sort()).toEqual(
      [
        'household_id', 'group_id', 'year_month', 'budget', 'deleted', 'client_updated_ms',
        'created_at', 'updated_at', 'created_by', 'updated_by',
      ].sort(),
    );

    expect(full.household_settings.length).toBe(1);
    expect(full.household_settings[0]).toMatchObject({ household_id: hid, key: 'budget_period_basis', value: 'calendar', deleted: false });
    expect(Object.keys(full.household_settings[0]).sort()).toEqual(
      [
        'household_id', 'key', 'value', 'deleted', 'client_updated_ms',
        'created_at', 'updated_at', 'created_by', 'updated_by',
      ].sort(),
    );

    // since 이후 변경만: g2 삭제, 분류 그룹 해제, 그룹 예산 해제, 설정 변경
    const since = full.server_time_ms;
    await sleep(20);
    await as(C, `update payment_groups set deleted = true, client_updated_ms = 20 where household_id = $1 and id in ($2)`, [hid, g2]);
    await as(C, `update payment_sources set group_id = null, client_updated_ms = 20 where household_id = $1 and id = $2`, [hid, ps]);
    await as(C, `update group_budgets set budget = null, client_updated_ms = 20
                  where household_id = $1 and group_id = $2 and year_month = '2026-12'`, [hid, g1]);
    await as(C, `update household_settings set value = 'salary', client_updated_ms = 20
                  where household_id = $1 and key = 'budget_period_basis'`, [hid]);

    const delta = await rpc(C, 'pull_changes', `$1::bigint`, [since]);
    expect(delta.payment_groups.map((r: any) => [r.id, r.deleted])).toEqual([[g2, true]]);
    expect(delta.payment_sources.map((r: any) => [r.id, r.group_id])).toEqual([[ps, null]]);
    expect(delta.group_budgets.map((r: any) => [r.group_id, r.year_month, r.budget])).toEqual([[g1, '2026-12', null]]);
    expect(delta.household_settings.map((r: any) => [r.key, r.value])).toEqual([['budget_period_basis', 'salary']]);
    expect(delta.transactions).toEqual([]);

    // since null → 삭제된 그룹 제외
    const again = await rpc(C, 'pull_changes');
    expect(again.payment_groups.map((r: any) => r.id)).toEqual([g1]);
    expect(again.group_budgets.length).toBe(2);

    // since 0 → 삭제 포함 전부
    const all = await rpc(C, 'pull_changes', `0::bigint`);
    expect(all.payment_groups.length).toBe(2);

    // 다른 가계부(A)는 C 의 그룹을 받지 않는다
    const pullA = await rpc(A, 'pull_changes', `0::bigint`);
    expect(pullA.household_id).toBe(hidA);
    for (const k of ['payment_groups', 'group_budgets', 'household_settings', 'payment_sources']) {
      expect(pullA[k].every((r: any) => r.household_id === hidA)).toBe(true);
    }
    expect(pullA.payment_groups.some((r: any) => r.id === g1)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 0003_ai_usage: AI 사용량 기록 / 한도 RPC
// ---------------------------------------------------------------------------

describe('(12) ai_usage', () => {
  const D = '00000000-0000-0000-0000-00000000000d'; // 가계부 없음
  const E = '00000000-0000-0000-0000-00000000000e'; // 가계부 없음
  const F = '00000000-0000-0000-0000-00000000000f'; // 가계부 없음
  const MODEL = 'claude-opus-5-5';

  type ReserveOpts = {
    user: string;
    images: number;
    now: string;
    limits?: Record<string, number>;
    cost?: number;
    requestId?: string;
  };

  const reserve = async (o: ReserveOpts): Promise<any> => {
    const rows = await asService<{ r: any }>(
      `select public.ai_usage_reserve($1::uuid, 'receipt_ocr', $2::int, $3, $4::numeric, $5::jsonb, $6::uuid, $7::timestamptz) as r`,
      [o.user, o.images, MODEL, o.cost ?? 10, JSON.stringify(o.limits ?? {}), o.requestId ?? crypto.randomUUID(), o.now],
    );
    return rows[0].r;
  };

  const finalize = async (rows: unknown[]) => {
    await asService(`select public.ai_usage_finalize($1::jsonb)`, [JSON.stringify(rows)]);
  };

  const countRows = async (user: string, day: string): Promise<number> => {
    const r = await db.query<{ n: number }>(
      `select count(*)::int as n from ai_usage where user_id = $1 and usage_day = $2::date`, [user, day]);
    return r.rows[0].n;
  };

  beforeAll(async () => {
    await db.exec(`insert into auth.users (id, email) values
      ('${D}', 'd@example.com'), ('${E}', 'e@example.com'), ('${F}', 'f@example.com')`);
  });

  it('table has RLS, is not in realtime publication, mc_kst_day works', async () => {
    const t = await db.query<any>(`select relrowsecurity from pg_class where oid = 'public.ai_usage'::regclass`);
    expect(t.rows[0].relrowsecurity).toBe(true);
    const pub = await db.query<any>(
      `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ai_usage'`);
    expect(pub.rows).toEqual([]);
    const d = await db.query<any>(
      `select to_char(public.mc_kst_day('2026-12-07T14:59:59Z'), 'YYYY-MM-DD') a,
              to_char(public.mc_kst_day('2026-12-07T15:00:00Z'), 'YYYY-MM-DD') b`);
    expect(d.rows[0]).toEqual({ a: '2026-12-07', b: '2026-12-08' });
  });

  it('authenticated cannot write ai_usage or execute RPCs; anon cannot select or execute', async () => {
    const r = await reserve({ user: A, images: 1, now: '2026-01-04T03:00:00Z' });
    expect(r.ok).toBe(true);
    const id = r.ids[0];

    await expect(
      as(A, `insert into ai_usage (request_id, user_id, feature, requested_model, usage_day)
             values (gen_random_uuid(), $1, 'receipt_ocr', 'x', '2026-01-04')`, [A]),
    ).rejects.toThrow(/permission denied/);
    await expect(as(A, `update ai_usage set status = 'failed', billable = false where id = $1`, [id]))
      .rejects.toThrow(/permission denied/);
    await expect(as(A, `delete from ai_usage where id = $1`, [id])).rejects.toThrow(/permission denied/);

    await expect(
      as(A, `select public.ai_usage_reserve($1::uuid, 'receipt_ocr', 1, 'x', 0, '{}'::jsonb, gen_random_uuid())`, [A]),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as(A, `select public.ai_usage_finalize($1::jsonb)`, [JSON.stringify([{ id, status: 'failed', billable: false }])]),
    ).rejects.toThrow(/permission denied/);

    await expect(asAnon(`select * from public.ai_usage`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.ai_usage_finalize('[]'::jsonb)`)).rejects.toThrow(/permission denied/);

    const row = (await db.query<any>(`select status, billable from ai_usage where id = $1`, [id])).rows[0];
    expect(row).toEqual({ status: 'pending', billable: true });
  });

  it('user sees only own rows, not household member rows', async () => {
    const now = '2026-01-05T03:00:00Z';
    const ra = await reserve({ user: A, images: 2, now });
    const rb = await reserve({ user: B, images: 1, now });
    expect(ra.ok && rb.ok).toBe(true);

    const seenA = await as<any>(A, `select id, user_id from ai_usage`);
    expect(seenA.length).toBeGreaterThanOrEqual(2);
    expect(seenA.every((r) => r.user_id === A)).toBe(true);
    expect(seenA.map((r) => r.id)).toEqual(expect.arrayContaining(ra.ids));
    expect(seenA.some((r) => r.id === rb.ids[0])).toBe(false);

    const seenB = await as<any>(B, `select id, user_id from ai_usage`);
    expect(seenB.map((r) => r.id)).toEqual([rb.ids[0]]);

    expect(await as(C, `select id from ai_usage`)).toEqual([]);
  });

  it('reserve fills household_id; user without household gets null; ids in image_index order', async () => {
    const now = '2026-01-06T03:00:00Z';
    const reqId = crypto.randomUUID();
    const ra = await reserve({ user: A, images: 3, now, requestId: reqId, cost: 12.5 });
    expect(ra).toMatchObject({ ok: true, household_id: hidA, usage_day: '2026-01-06' });
    expect(ra.ids.length).toBe(3);
    const rows = (await db.query<any>(
      `select id, request_id, image_index, attempt, user_id, household_id, feature, status, billable,
              requested_model, model, reserved_cost_krw, cost_krw, finalized_at,
              to_char(usage_day, 'YYYY-MM-DD') as usage_day, created_at
         from ai_usage where request_id = $1 order by image_index`, [reqId])).rows;
    expect(rows.map((r) => r.id)).toEqual(ra.ids);
    expect(rows.map((r) => r.image_index)).toEqual([0, 1, 2]);
    for (const r of rows) {
      expect(r).toMatchObject({
        request_id: reqId, attempt: 1, user_id: A, household_id: hidA, feature: 'receipt_ocr',
        status: 'pending', billable: true, requested_model: MODEL, model: null, cost_krw: null,
        finalized_at: null, usage_day: '2026-01-06',
      });
      expect(Number(r.reserved_cost_krw)).toBe(12.5);
      expect(new Date(r.created_at).toISOString()).toBe('2026-01-06T03:00:00.000Z');
    }

    const re = await reserve({ user: E, images: 1, now });
    expect(re.ok).toBe(true);
    expect(re.household_id).toBeNull();
    const er = (await db.query<any>(`select household_id from ai_usage where id = $1`, [re.ids[0]])).rows[0];
    expect(er.household_id).toBeNull();
  });

  it('user daily limit: over-limit request is rejected as a whole and inserts nothing', async () => {
    const now = '2026-02-10T03:00:00Z';
    const limits = { userDailyImages: 3 };
    expect((await reserve({ user: D, images: 1, now, limits })).ok).toBe(true);
    // 남은 2장인데 3장 요청 → 전체 거절
    expect(await reserve({ user: D, images: 3, now, limits }))
      .toEqual({ ok: false, code: 'user_daily', limit: 3, used: 1 });
    expect(await countRows(D, '2026-02-10')).toBe(1);
    expect((await reserve({ user: D, images: 2, now, limits })).ok).toBe(true);
    expect(await reserve({ user: D, images: 1, now, limits }))
      .toEqual({ ok: false, code: 'user_daily', limit: 3, used: 3 });
    expect(await countRows(D, '2026-02-10')).toBe(3);
    // 다른 날은 별도
    expect((await reserve({ user: D, images: 3, now: '2026-02-11T03:00:00Z', limits })).ok).toBe(true);
  });

  it('household combined limit (A + B), other households unaffected', async () => {
    const now = '2026-02-12T03:00:00Z';
    const limits = { householdDailyImages: 3, householdMonthlyImages: 100 };
    expect((await reserve({ user: A, images: 2, now, limits })).ok).toBe(true);
    expect((await reserve({ user: B, images: 1, now, limits })).ok).toBe(true);
    expect(await reserve({ user: B, images: 1, now, limits }))
      .toEqual({ ok: false, code: 'household_daily', limit: 3, used: 3 });
    expect(await reserve({ user: A, images: 1, now, limits }))
      .toEqual({ ok: false, code: 'household_daily', limit: 3, used: 3 });
    // C 는 다른 가계부, D 는 가계부 없음(가계부 한도 건너뜀)
    expect((await reserve({ user: C, images: 3, now, limits })).ok).toBe(true);
    expect((await reserve({ user: D, images: 3, now, limits: { householdDailyImages: 0 } })).ok).toBe(true);

    // 가계부 월간 한도: 같은 달 다른 날 합산
    const monthly = { householdMonthlyImages: 5 };
    expect(await reserve({ user: B, images: 3, now: '2026-02-20T03:00:00Z', limits: monthly }))
      .toEqual({ ok: false, code: 'household_monthly', limit: 5, used: 3 });
    expect((await reserve({ user: B, images: 2, now: '2026-02-20T03:00:00Z', limits: monthly })).ok).toBe(true);
  });

  it('monthly limit counts only this KST month (last month excluded)', async () => {
    const limits = { userMonthlyImages: 2 };
    expect((await reserve({ user: E, images: 2, now: '2026-10-31T10:00:00Z', limits })).ok).toBe(true);
    // 2026-10-31T15:30Z = KST 11월 1일 → 새 달
    const nov = await reserve({ user: E, images: 2, now: '2026-10-31T15:30:00Z', limits });
    expect(nov).toMatchObject({ ok: true, usage_day: '2026-11-01' });
    expect(await reserve({ user: E, images: 1, now: '2026-11-20T03:00:00Z', limits }))
      .toEqual({ ok: false, code: 'user_monthly', limit: 2, used: 2 });
    // 10월은 여전히 꽉 참
    expect(await reserve({ user: E, images: 1, now: '2026-10-01T03:00:00Z', limits }))
      .toEqual({ ok: false, code: 'user_monthly', limit: 2, used: 2 });
  });

  it('KST day boundary: 14:59:59Z and 15:00:00Z are different usage_day', async () => {
    const limits = { userDailyImages: 1 };
    const r1 = await reserve({ user: F, images: 1, now: '2026-12-07T14:59:59Z', limits });
    const r2 = await reserve({ user: F, images: 1, now: '2026-12-07T15:00:00Z', limits });
    expect(r1).toMatchObject({ ok: true, usage_day: '2026-12-07' });
    expect(r2).toMatchObject({ ok: true, usage_day: '2026-12-08' });
    expect(await reserve({ user: F, images: 1, now: '2026-12-08T14:59:59Z', limits }))
      .toMatchObject({ ok: false, code: 'user_daily' });
  });

  it('finalize: success recorded; failed+non-billable returns the image; failed+billable still counts; second call is a no-op', async () => {
    const now = '2026-03-03T03:00:00Z';
    const r = await reserve({ user: D, images: 3, now });
    const [ok, freeFail, paidFail] = r.ids;
    await finalize([
      {
        id: ok, status: 'success', billable: true, model: 'claude-opus-5-5-20261101',
        input_tokens: 1500, output_tokens: 300, cache_read_tokens: 1000, cache_creation_tokens: 0,
        cost_usd: 0.0123, cost_krw: 17.5, krw_per_usd: 1420.5, latency_ms: 4321, error_code: null,
      },
      { id: freeFail, status: 'failed', billable: false, model: null, latency_ms: 100, error_code: 'overloaded', cost_krw: 0 },
      { id: paidFail, status: 'failed', billable: true, model: MODEL, input_tokens: 1500, output_tokens: 0, cost_krw: 9, error_code: 'parse_error' },
    ]);

    const rows = (await db.query<any>(`select * from ai_usage where request_id = (select request_id from ai_usage where id = $1)
                                        order by image_index`, [ok])).rows;
    expect(rows[0]).toMatchObject({
      status: 'success', billable: true, model: 'claude-opus-5-5-20261101',
      input_tokens: 1500, output_tokens: 300, cache_read_tokens: 1000, cache_creation_tokens: 0,
      latency_ms: 4321, error_code: null,
    });
    expect(Number(rows[0].cost_usd)).toBe(0.0123);
    expect(Number(rows[0].cost_krw)).toBe(17.5);
    expect(Number(rows[0].krw_per_usd)).toBe(1420.5);
    expect(rows[0].finalized_at).not.toBeNull();
    expect(rows[1]).toMatchObject({ status: 'failed', billable: false, error_code: 'overloaded', latency_ms: 100 });
    expect(rows[2]).toMatchObject({ status: 'failed', billable: true, error_code: 'parse_error' });

    // 센 이미지 = success 1 + failed/billable 1 = 2
    expect(await reserve({ user: D, images: 2, now, limits: { userDailyImages: 3 } }))
      .toEqual({ ok: false, code: 'user_daily', limit: 3, used: 2 });

    // 두 번째 finalize 는 무시
    const before = rows[0].finalized_at;
    await finalize([
      { id: ok, status: 'failed', billable: false, model: 'x', cost_krw: 999, error_code: 'again' },
      { id: paidFail, status: 'failed', billable: false, error_code: 'again' },
    ]);
    const after = (await db.query<any>(`select status, billable, model, cost_krw, error_code, finalized_at
                                          from ai_usage where id in ($1, $2) order by image_index`, [ok, paidFail])).rows;
    expect(after[0]).toMatchObject({ status: 'success', billable: true, model: 'claude-opus-5-5-20261101', error_code: null });
    expect(Number(after[0].cost_krw)).toBe(17.5);
    expect(after[0].finalized_at).toEqual(before);
    expect(after[1]).toMatchObject({ status: 'failed', billable: true, error_code: 'parse_error' });

    // 잘못된 status 는 거절
    await expect(finalize([{ id: crypto.randomUUID(), status: 'pending' }])).rejects.toThrow(/invalid_rows/);
  });

  it('a pending row older than 1 hour still counts', async () => {
    const limits = { userDailyImages: 1 };
    expect((await reserve({ user: D, images: 1, now: '2026-03-04T01:00:00Z', limits })).ok).toBe(true);
    // 3시간 뒤(같은 KST 날), 앞의 행은 여전히 pending
    expect(await reserve({ user: D, images: 1, now: '2026-03-04T04:00:00Z', limits }))
      .toEqual({ ok: false, code: 'user_daily', limit: 1, used: 1 });
    const st = await db.query<any>(`select status from ai_usage where user_id = $1 and usage_day = '2026-03-04'`, [D]);
    expect(st.rows.map((r: any) => r.status)).toEqual(['pending']);
  });

  it('global daily cost cap blocks other users too (service_paused)', async () => {
    const now = '2026-06-15T03:00:00Z';
    const limits = { globalDailyCostKrw: 250 };
    const ra = await reserve({ user: A, images: 2, now, limits, cost: 100 });
    expect(ra.ok).toBe(true);
    // 200 + 100 > 250
    expect(await reserve({ user: D, images: 1, now, limits, cost: 100 }))
      .toEqual({ ok: false, code: 'service_paused', limit: 250, used: 200 });
    expect(await countRows(D, '2026-06-15')).toBe(0);
    // 실제 비용으로 확정되면 그 값으로 계산(20 + 100 <= 250)
    await finalize(ra.ids.map((id: string) => ({ id, status: 'success', billable: true, cost_krw: 10 })));
    expect((await reserve({ user: D, images: 1, now, limits, cost: 100 })).ok).toBe(true);
    // 다른 날은 영향 없음
    expect((await reserve({ user: E, images: 1, now: '2026-06-16T03:00:00Z', limits, cost: 100 })).ok).toBe(true);
  });

  it('userDailyAttempts counts failed non-billable rows too', async () => {
    const now = '2026-03-05T03:00:00Z';
    const r = await reserve({ user: D, images: 2, now });
    await finalize(r.ids.map((id: string) => ({ id, status: 'failed', billable: false, error_code: 'timeout' })));
    // 이미지 한도는 돌려받았지만(0/2), 시도 한도는 2 + 2 > 3
    expect(await reserve({ user: D, images: 2, now, limits: { userDailyImages: 2, userDailyAttempts: 3 } }))
      .toEqual({ ok: false, code: 'user_daily_attempts', limit: 3, used: 2 });
    expect((await reserve({ user: D, images: 2, now, limits: { userDailyImages: 2, userDailyAttempts: 4 } })).ok).toBe(true);
  });

  it('p_images outside 1..10 raises', async () => {
    const now = '2026-03-06T03:00:00Z';
    await expect(reserve({ user: D, images: 0, now })).rejects.toThrow(/invalid_images/);
    await expect(reserve({ user: D, images: 11, now })).rejects.toThrow(/invalid_images/);
    expect(await countRows(D, '2026-03-06')).toBe(0);
    expect((await reserve({ user: D, images: 10, now })).ids.length).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// 0004_account_consent: AI 이용 동의 / ai_usage_reserve 동의 확인 / 탈퇴 데이터 정리
// ---------------------------------------------------------------------------

const DATA_TABLES = [
  'transactions', 'categories', 'payment_sources', 'monthly_configs', 'savings_accounts',
  'payment_groups', 'group_budgets', 'household_settings',
] as const;

/** 테스트용 auth.users 행 추가 */
async function addUsers(...ids: string[]) {
  for (const id of ids) {
    await db.query(`insert into auth.users (id, email) values ($1, $2) on conflict do nothing`, [id, `${id.slice(-3)}@example.com`]);
  }
}

/** uid 사용자로 8개 데이터 테이블에 한 행씩 넣는다. n 은 키 충돌을 피하기 위한 번호(1..9). */
async function seedAll(uid: string, hid: string, n: number) {
  await as(uid, `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms)
                 values ($1, gen_random_uuid(), '2026-12-01', '지출', 100, '식비', 'seed', 1)`, [hid]);
  await as(uid, `insert into categories (household_id, id, name, icon_name, kind, client_updated_ms)
                 values ($1, gen_random_uuid(), 'c', 'star', '지출', 1)`, [hid]);
  await as(uid, `insert into payment_sources (household_id, id, name, color_hex, client_updated_ms)
                 values ($1, gen_random_uuid(), 'p', '#000000', 1)`, [hid]);
  await as(uid, `insert into monthly_configs (household_id, year_month, salary_day, budget, client_updated_ms)
                 values ($1, $2, 25, 1000, 1)`, [hid, `2030-0${n}`]);
  await as(uid, `insert into savings_accounts (household_id, id, name, kind, amount, client_updated_ms)
                 values ($1, gen_random_uuid(), 's', '비상금', 1, 1)`, [hid]);
  await as(uid, `insert into payment_groups (household_id, id, name, color_hex, client_updated_ms)
                 values ($1, gen_random_uuid(), 'g', '#000000', 1)`, [hid]);
  await as(uid, `insert into group_budgets (household_id, group_id, year_month, budget, client_updated_ms)
                 values ($1, gen_random_uuid(), $2, 1, 1)`, [hid, `2030-0${n}`]);
  await as(uid, `insert into household_settings (household_id, key, value, client_updated_ms)
                 values ($1, $2, 'v', 1)`, [hid, `seed_${n}`]);
}

/** 가계부의 테이블별 행 수 (household_members 포함) */
async function countAll(hid: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of [...DATA_TABLES, 'household_members']) {
    const r = await db.query<{ n: number }>(`select count(*)::int as n from ${t} where household_id = $1`, [hid]);
    out[t] = r.rows[0].n;
  }
  const h = await db.query<{ n: number }>(`select count(*)::int as n from households where id = $1`, [hid]);
  out.households = h.rows[0].n;
  return out;
}

/** owner 가 가계부를 만들고 members 를 초대 코드로 가입시킨다. 가계부 id 반환. */
async function makeHousehold(owner: string, members: string[], name = '탈퇴 테스트'): Promise<string> {
  const h = await rpc(owner, 'create_household', `$1`, [name]);
  for (const m of members) {
    const code: string = await rpc(owner, 'create_invite_code');
    await rpc(m, 'join_household', `$1`, [code]);
  }
  return h.id;
}

async function deleteAccount(uid: string, ownerDeletes = false, deleteRows = false): Promise<any> {
  const rows = await asService<{ r: any }>(
    `select public.mc_delete_account_data($1::uuid, $2::boolean, $3::boolean) as r`, [uid, ownerDeletes, deleteRows]);
  return rows[0].r;
}

const consentRow = async (uid: string) =>
  (await db.query<any>(`select * from user_consents where user_id = $1`, [uid])).rows;

describe('(13) user_consents / AI consent RPC', () => {
  it('table has RLS and is not in realtime publication', async () => {
    const t = await db.query<any>(`select relrowsecurity from pg_class where oid = 'public.user_consents'::regclass`);
    expect(t.rows[0].relrowsecurity).toBe(true);
    const pub = await db.query<any>(
      `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'user_consents'`);
    expect(pub.rows).toEqual([]);
  });

  it('grant / revoke / re-grant; my_ai_consent shape', async () => {
    const none = await rpc(A, 'my_ai_consent');
    expect(none).toEqual({ granted: false, version: null, granted_at: null });

    const g1 = await rpc(A, 'set_ai_consent', `true, 1, 'web'`);
    expect(Object.keys(g1).sort()).toEqual(['granted', 'granted_at', 'version']);
    expect(g1).toMatchObject({ granted: true, version: 1 });
    expect(g1.granted_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Math.abs(new Date(g1.granted_at).getTime() - Date.now())).toBeLessThan(60_000);
    expect(await rpc(A, 'my_ai_consent')).toEqual(g1);
    let row = (await consentRow(A))[0];
    expect(row).toMatchObject({ user_id: A, kind: 'ai_ocr', version: 1, source: 'web', revoked_at: null });

    const r = await rpc(A, 'set_ai_consent', `false, 1, 'web'`);
    expect(r).toEqual({ granted: false, version: null, granted_at: null });
    const rows = await consentRow(A);
    expect(rows.length).toBe(1); // 철회해도 행은 남는다
    expect(rows[0].revoked_at).not.toBeNull();
    expect(rows[0].version).toBe(1);

    const g2 = await rpc(A, 'set_ai_consent', `true, 2, 'ios'`);
    expect(g2).toMatchObject({ granted: true, version: 2 });
    row = (await consentRow(A))[0];
    expect(row).toMatchObject({ version: 2, source: 'ios', revoked_at: null });

    // 기본 인자(p_source 생략)
    const g3 = await rpc(A, 'set_ai_consent', `true, 2`);
    expect(g3).toMatchObject({ granted: true, version: 2 });
    expect((await consentRow(A))[0].source).toBeNull();
  });

  it('revoke without prior row inserts a revoked row', async () => {
    expect(await consentRow(B)).toEqual([]);
    const r = await rpc(B, 'set_ai_consent', `false, 1, 'web'`);
    expect(r).toEqual({ granted: false, version: null, granted_at: null });
    const rows = await consentRow(B);
    expect(rows.length).toBe(1);
    expect(rows[0].revoked_at).not.toBeNull();
  });

  it('validates arguments and requires a logged-in user', async () => {
    await expect(rpc(A, 'set_ai_consent', `true, 0, 'web'`)).rejects.toThrow(/invalid_version/);
    await expect(rpc(A, 'set_ai_consent', `true, null, 'web'`)).rejects.toThrow(/invalid_version/);
    await expect(rpc(A, 'set_ai_consent', `null, 1, 'web'`)).rejects.toThrow(/invalid_granted/);
    await expect(rpc(A, 'set_ai_consent', `true, 1, $1`, ['x'.repeat(21)])).rejects.toThrow(/invalid_source/);
    expect((await rpc(A, 'set_ai_consent', `true, 2, $1`, ['x'.repeat(20)])).granted).toBe(true);

    // authenticated 역할이지만 auth.uid() 가 null
    await db.exec('set role authenticated');
    try {
      await expect(db.query(`select public.set_ai_consent(true, 1, 'web')`)).rejects.toThrow(/not_authenticated/);
      const r = await db.query<any>(`select public.my_ai_consent() as r`);
      expect(r.rows[0].r).toEqual({ granted: false, version: null, granted_at: null });
    } finally {
      await db.exec('reset role');
    }
  });

  it('anon cannot call consent RPCs or read user_consents', async () => {
    await expect(asAnon(`select public.set_ai_consent(true, 1, 'web')`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.my_ai_consent()`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select * from public.user_consents`)).rejects.toThrow(/permission denied/);
  });

  it('user sees only own consent rows; no direct insert/update/delete by authenticated', async () => {
    const seenA = await as<any>(A, `select user_id from user_consents`);
    expect(seenA.map((r) => r.user_id)).toEqual([A]);
    const seenB = await as<any>(B, `select user_id from user_consents`);
    expect(seenB.map((r) => r.user_id)).toEqual([B]);
    expect(await as(C, `select * from user_consents`)).toEqual([]);

    await expect(as(C, `insert into user_consents (user_id, kind, version) values ($1, 'ai_ocr', 1)`, [C]))
      .rejects.toThrow(/permission denied/);
    await expect(as(A, `update user_consents set version = 99 where user_id = $1`, [A]))
      .rejects.toThrow(/permission denied/);
    await expect(as(A, `delete from user_consents where user_id = $1`, [A]))
      .rejects.toThrow(/permission denied/);
    expect((await consentRow(A))[0].version).toBe(2);
  });
});

describe('(14) ai_usage_reserve requireConsent', () => {
  const G = '00000000-0000-0000-0000-000000000101'; // 동의 없음
  const H = '00000000-0000-0000-0000-000000000102'; // 동의 후 철회
  const I = '00000000-0000-0000-0000-000000000103'; // 동의 v1
  const J = '00000000-0000-0000-0000-000000000104'; // 동의 v2
  const NOW = '2027-01-10T03:00:00Z';

  const reserve = async (user: string, limits: Record<string, unknown>, images = 1): Promise<any> => {
    const rows = await asService<{ r: any }>(
      `select public.ai_usage_reserve($1::uuid, 'receipt_ocr', $2::int, 'claude-opus-5-5', 10, $3::jsonb, $4::uuid, $5::timestamptz) as r`,
      [user, images, JSON.stringify(limits), crypto.randomUUID(), NOW],
    );
    return rows[0].r;
  };
  const countRows = async (user: string): Promise<number> =>
    (await db.query<{ n: number }>(`select count(*)::int as n from ai_usage where user_id = $1`, [user])).rows[0].n;
  const REJECT = { ok: false, code: 'consent_required', limit: null, used: null };

  beforeAll(async () => {
    await addUsers(G, H, I, J);
    await rpc(H, 'set_ai_consent', `true, 1, 'web'`);
    await rpc(H, 'set_ai_consent', `false, 1, 'web'`);
    await rpc(I, 'set_ai_consent', `true, 1, 'web'`);
    await rpc(J, 'set_ai_consent', `true, 2, 'ios'`);
  });

  it('without the flag behaves like 0003 (no consent needed, limits still apply)', async () => {
    const r = await reserve(G, {});
    expect(r).toMatchObject({ ok: true, household_id: null, usage_day: '2027-01-10' });
    expect(r.ids.length).toBe(1);
    expect((await reserve(G, { requireConsent: false })).ok).toBe(true);
    expect(await reserve(G, { userDailyImages: 2 })).toEqual({ ok: false, code: 'user_daily', limit: 2, used: 2 });
    expect(await countRows(G)).toBe(2);
  });

  it('requireConsent with no consent → consent_required, nothing inserted, checked before limits', async () => {
    const before = await countRows(G);
    expect(await reserve(G, { requireConsent: true })).toEqual(REJECT);
    // 한도 초과 상태여도 동의 확인이 먼저
    expect(await reserve(G, { requireConsent: true, userDailyImages: 0 })).toEqual(REJECT);
    expect(await reserve(G, { requireConsent: true }, 3)).toEqual(REJECT);
    expect(await countRows(G)).toBe(before);
  });

  it('revoked consent → consent_required', async () => {
    expect(await reserve(H, { requireConsent: true })).toEqual(REJECT);
    expect(await countRows(H)).toBe(0);
  });

  it('consent version below consentMinVersion → consent_required; valid consent → ok', async () => {
    expect(await reserve(I, { requireConsent: true, consentMinVersion: 2 })).toEqual(REJECT);
    expect(await countRows(I)).toBe(0);
    expect((await reserve(I, { requireConsent: true, consentMinVersion: 1 })).ok).toBe(true);
    expect((await reserve(I, { requireConsent: true })).ok).toBe(true); // 기본 최소 버전 1
    expect((await reserve(J, { requireConsent: true, consentMinVersion: 2 })).ok).toBe(true);
    expect(await reserve(J, { requireConsent: true, consentMinVersion: 3 })).toEqual(REJECT);
    // 동의가 있어도 한도는 그대로 적용
    expect(await reserve(I, { requireConsent: true, userDailyImages: 2 }))
      .toEqual({ ok: false, code: 'user_daily', limit: 2, used: 2 });
  });

  it('re-granting after revoke makes reserve succeed', async () => {
    await rpc(H, 'set_ai_consent', `true, 1, 'web'`);
    expect((await reserve(H, { requireConsent: true })).ok).toBe(true);
  });

  it('grants unchanged: only service_role can execute reserve', async () => {
    const sig = `public.ai_usage_reserve(uuid, text, int, text, numeric, jsonb, uuid, timestamptz)`;
    const r = await db.query<any>(
      `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
              has_function_privilege('anon', '${sig}', 'execute') as anon,
              has_function_privilege('service_role', '${sig}', 'execute') as svc`);
    expect(r.rows[0]).toEqual({ auth: false, anon: false, svc: true });
    await expect(
      as(I, `select public.ai_usage_reserve($1::uuid, 'receipt_ocr', 1, 'x', 0, '{"requireConsent":true}'::jsonb, gen_random_uuid())`, [I]),
    ).rejects.toThrow(/permission denied/);
  });
});

describe('(15) mc_delete_account_data / mc_delete_household_if_empty', () => {
  const K = '00000000-0000-0000-0000-000000000111'; // owner
  const L = '00000000-0000-0000-0000-000000000112'; // member (가장 늦게 가입)
  const M = '00000000-0000-0000-0000-000000000113'; // member (owner 다음으로 가입)
  const N = '00000000-0000-0000-0000-000000000121';
  const O = '00000000-0000-0000-0000-000000000122';
  const Q = '00000000-0000-0000-0000-000000000123';
  const S = '00000000-0000-0000-0000-000000000131';
  const T = '00000000-0000-0000-0000-000000000132';
  const U = '00000000-0000-0000-0000-000000000141';
  const V = '00000000-0000-0000-0000-000000000143';
  const W = '00000000-0000-0000-0000-000000000142';
  const NULL_RESULT = {
    household_id: null, household_deleted: false, members_remaining: 0, owner_transferred_to: null, rows_deleted: 0,
  };

  beforeAll(async () => {
    await addUsers(K, L, M, N, O, Q, S, T, U, V, W);
  });

  it('(a) members leave one by one: data kept, owner passes to earliest joined; last member deletes everything', async () => {
    const hk = await makeHousehold(K, [L, M], 'K집');
    await db.query(`update household_members set joined_at = $2 where user_id = $1`, [K, '2026-01-01T00:00:00Z']);
    await db.query(`update household_members set joined_at = $2 where user_id = $1`, [M, '2026-01-02T00:00:00Z']);
    await db.query(`update household_members set joined_at = $2 where user_id = $1`, [L, '2026-01-03T00:00:00Z']);
    await seedAll(K, hk, 1);
    await seedAll(L, hk, 2);
    for (const u of [K, L, M]) await rpc(u, 'set_ai_consent', `true, 1, 'web'`);

    // K 의 AI 사용 기록(가계부 id 포함)
    const res = await asService<{ r: any }>(
      `select public.ai_usage_reserve($1::uuid, 'receipt_ocr', 1, 'x', 0, '{}'::jsonb, gen_random_uuid(), '2027-02-01T03:00:00Z') as r`, [K]);
    const usageId = res[0].r.ids[0];
    expect(res[0].r.household_id).toBe(hk);

    const otherBefore = await countAll(hidA);
    const before = await countAll(hk);
    expect(before).toMatchObject({ household_members: 3, households: 1 });
    for (const t of DATA_TABLES) expect(before[t]).toBe(2);

    // 1) owner K 탈퇴(기본 정책) → 가계부 유지, M 이 owner
    expect(await deleteAccount(K)).toEqual({
      household_id: hk, household_deleted: false, members_remaining: 2, owner_transferred_to: M, rows_deleted: 0,
    });
    const roles = (await db.query<any>(
      `select user_id, role from household_members where household_id = $1 order by user_id`, [hk])).rows;
    expect(roles).toEqual([{ user_id: L, role: 'member' }, { user_id: M, role: 'owner' }]);
    const afterK = await countAll(hk);
    expect(afterK).toEqual({ ...before, household_members: 2 });
    expect(await consentRow(K)).toEqual([]);
    expect((await consentRow(L)).length).toBe(1);
    expect(await rpc(K, 'my_household')).toBeNull();
    expect((await rpc(M, 'my_household')).role).toBe('owner');

    // 2) 두 번째 호출은 오류 없이 null 결과(멱등)
    expect(await deleteAccount(K)).toEqual(NULL_RESULT);

    // 3) 일반 멤버 L 탈퇴 → owner 변경 없음
    expect(await deleteAccount(L)).toEqual({
      household_id: hk, household_deleted: false, members_remaining: 1, owner_transferred_to: null, rows_deleted: 0,
    });
    expect(await consentRow(L)).toEqual([]);

    // 4) 마지막 멤버 M 탈퇴 → 가계부와 모든 데이터 삭제
    expect(await deleteAccount(M)).toEqual({
      household_id: hk, household_deleted: true, members_remaining: 0, owner_transferred_to: null, rows_deleted: 0,
    });
    const after = await countAll(hk);
    for (const k of Object.keys(after)) expect(after[k]).toBe(0);
    expect(await consentRow(M)).toEqual([]);
    expect(await deleteAccount(M)).toEqual(NULL_RESULT);

    // 다른 가계부는 그대로
    expect(await countAll(hidA)).toEqual(otherBefore);

    // ai_usage 는 지우지 않는다. 가계부 삭제로 household_id 만 null.
    let u = (await db.query<any>(`select user_id, household_id from ai_usage where id = $1`, [usageId])).rows[0];
    expect(u).toEqual({ user_id: K, household_id: null });
    // auth 사용자 삭제 후 user_id 도 null, 행은 남는다
    await db.query(`delete from auth.users where id = $1`, [K]);
    u = (await db.query<any>(`select user_id, household_id from ai_usage where id = $1`, [usageId])).rows[0];
    expect(u).toEqual({ user_id: null, household_id: null });
  });

  it('(b) p_owner_deletes_household: only the owner deletes the whole household', async () => {
    const hn = await makeHousehold(N, [O, Q], 'N집');
    await seedAll(O, hn, 3);

    // 일반 멤버가 플래그를 줘도 가계부는 유지
    expect(await deleteAccount(O, true)).toEqual({
      household_id: hn, household_deleted: false, members_remaining: 2, owner_transferred_to: null, rows_deleted: 0,
    });
    expect((await countAll(hn)).transactions).toBe(1);

    // owner + 플래그 → 남은 멤버가 있어도 가계부 삭제
    expect(await deleteAccount(N, true)).toEqual({
      household_id: hn, household_deleted: true, members_remaining: 0, owner_transferred_to: null, rows_deleted: 0,
    });
    const after = await countAll(hn);
    for (const k of Object.keys(after)) expect(after[k]).toBe(0);
    expect(await rpc(Q, 'my_household')).toBeNull();
  });

  it('(c) p_delete_created_rows soft-deletes only that user\'s transactions', async () => {
    const hs = await makeHousehold(S, [T], 'S집');
    const s1 = 'c0000000-0000-0000-0000-000000000001';
    const t1 = 'c0000000-0000-0000-0000-000000000002';
    const t2 = 'c0000000-0000-0000-0000-000000000003';
    const t3 = 'c0000000-0000-0000-0000-000000000004';
    const future = 4_102_444_800_000; // 2100년: 현재 시각보다 큰 ms → ms + 1
    await as(S, `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms)
                 values ($1, $2, '2026-12-01', '지출', 1, '식비', 'S 메모', 5)`, [hs, s1]);
    await as(T, `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms)
                 values ($1, $2, '2026-12-01', '지출', 1, '식비', 'T 메모', 5),
                        ($1, $3, '2026-12-01', '지출', 1, '식비', 'T 미래', $5),
                        ($1, $4, '2026-12-01', '지출', 1, '식비', '이미 삭제', 5)`, [hs, t1, t3, t2, future]);
    await as(T, `update transactions set deleted = true, client_updated_ms = 6 where household_id = $1 and id = $2`, [hs, t2]);
    await as(T, `insert into categories (household_id, id, name, icon_name, kind, client_updated_ms)
                 values ($1, gen_random_uuid(), 'T분류', 'star', '지출', 1)`, [hs]);
    const pulled = await rpc(S, 'pull_changes');
    const since = pulled.server_time_ms;
    await sleep(20);

    const startMs = Date.now();
    expect(await deleteAccount(T, false, true)).toEqual({
      household_id: hs, household_deleted: false, members_remaining: 1, owner_transferred_to: null, rows_deleted: 2,
    });

    const rows = (await db.query<any>(
      `select id, deleted, memo, client_updated_ms, created_by from transactions where household_id = $1 order by id`, [hs])).rows;
    const byId = Object.fromEntries(rows.map((r: any) => [r.id, r]));
    expect(byId[s1]).toMatchObject({ deleted: false, memo: 'S 메모', created_by: S });
    expect(Number(byId[s1].client_updated_ms)).toBe(5);
    expect(byId[t1]).toMatchObject({ deleted: true, memo: '', created_by: T });
    expect(Number(byId[t1].client_updated_ms)).toBeGreaterThanOrEqual(startMs - 1000);
    expect(byId[t3]).toMatchObject({ deleted: true, memo: '', created_by: T });
    expect(Number(byId[t3].client_updated_ms)).toBe(future + 1);
    expect(byId[t2]).toMatchObject({ deleted: true, memo: '이미 삭제' }); // 이미 삭제된 행은 건드리지 않음
    expect(Number(byId[t2].client_updated_ms)).toBe(6);
    expect((await countAll(hs)).categories).toBe(1); // 다른 테이블은 그대로

    // 남은 멤버는 다음 pull 에서 삭제를 받는다
    const delta = await rpc(S, 'pull_changes', `$1::bigint`, [since]);
    expect(delta.transactions.map((r: any) => [r.id, r.deleted]).sort()).toEqual([[t1, true], [t3, true]].sort());

    // 멱등
    expect(await deleteAccount(T, false, true)).toEqual(NULL_RESULT);
  });

  it('(d) household kept: leaver\'s ai_usage is unlinked from the household, remaining member\'s rows keep it', async () => {
    const R1 = '00000000-0000-0000-0000-000000000191'; // owner, 남는 사람
    const R2 = '00000000-0000-0000-0000-000000000192'; // member, 탈퇴
    await addUsers(R1, R2);
    const hr = await makeHousehold(R1, [R2], 'R집');
    const reserveFor = async (uid: string, images: number): Promise<string[]> => {
      const res = await asService<{ r: any }>(
        `select public.ai_usage_reserve($1::uuid, 'receipt_ocr', $2::int, 'x', 0, '{}'::jsonb, gen_random_uuid(), '2027-03-01T03:00:00Z') as r`,
        [uid, images]);
      expect(res[0].r.household_id).toBe(hr);
      return res[0].r.ids;
    };
    const leaverIds = await reserveFor(R2, 2);
    const keeperIds = await reserveFor(R1, 1);
    const usageRows = async (ids: string[]) =>
      (await db.query<any>(`select user_id, household_id from ai_usage where id = any($1::uuid[]) order by id`, [ids])).rows;

    expect(await deleteAccount(R2)).toEqual({
      household_id: hr, household_deleted: false, members_remaining: 1, owner_transferred_to: null, rows_deleted: 0,
    });
    expect((await countAll(hr)).households).toBe(1);
    // 떠난 사람의 기록은 남지만 가계부에서 떨어져 나간다
    expect(await usageRows(leaverIds)).toEqual([
      { user_id: R2, household_id: null }, { user_id: R2, household_id: null },
    ]);
    // 남은 가족의 기록은 가계부 id 유지
    expect(await usageRows(keeperIds)).toEqual([{ user_id: R1, household_id: hr }]);
    const hhCount = await db.query<{ n: number }>(`select count(*)::int as n from ai_usage where household_id = $1`, [hr]);
    expect(hhCount.rows[0].n).toBe(1);

    // auth 사용자 삭제 후 user_id 도 null, 행은 남는다
    await db.query(`delete from auth.users where id = $1`, [R2]);
    expect(await usageRows(leaverIds)).toEqual([
      { user_id: null, household_id: null }, { user_id: null, household_id: null },
    ]);
    expect(await usageRows(keeperIds)).toEqual([{ user_id: R1, household_id: hr }]);
  });

  it('owner transfer tie on joined_at is broken by user_id', async () => {
    const hu = await makeHousehold(U, [V, W], 'U집');
    await db.query(`update household_members set joined_at = '2026-05-01T00:00:00Z' where household_id = $1 and user_id <> $2`, [hu, U]);
    const r = await deleteAccount(U);
    expect(r).toMatchObject({ household_id: hu, household_deleted: false, members_remaining: 2, owner_transferred_to: W });
    const owners = (await db.query<any>(`select user_id from household_members where household_id = $1 and role = 'owner'`, [hu])).rows;
    expect(owners).toEqual([{ user_id: W }]);
  });

  it('user without household: consents deleted, null result', async () => {
    const X = '00000000-0000-0000-0000-000000000151';
    await addUsers(X);
    await rpc(X, 'set_ai_consent', `true, 1, 'web'`);
    expect(await deleteAccount(X)).toEqual(NULL_RESULT);
    expect(await consentRow(X)).toEqual([]);
    // auth 사용자 삭제 시에도 user_consents 는 cascade
    await rpc(X, 'set_ai_consent', `true, 1, 'web'`);
    await db.query(`delete from auth.users where id = $1`, [X]);
    expect(await consentRow(X)).toEqual([]);
    await expect(asService(`select public.mc_delete_account_data(null)`)).rejects.toThrow(/invalid_user/);
  });

  it('mc_delete_household_if_empty deletes only empty households', async () => {
    const hu = (await rpc(V, 'my_household')).id;
    const call = async (hid: string | null) =>
      (await asService<{ r: boolean }>(`select public.mc_delete_household_if_empty($1::uuid) as r`, [hid]))[0].r;
    expect(await call(hu)).toBe(false);
    expect(await call(crypto.randomUUID())).toBe(false);
    expect(await call(null)).toBe(false);

    const empty = (await db.query<any>(`insert into households (name) values ('빈 가계부') returning id`)).rows[0].id;
    expect(await call(empty)).toBe(true);
    expect((await db.query<any>(`select 1 from households where id = $1`, [empty])).rows).toEqual([]);
    expect(await call(empty)).toBe(false);
    expect((await countAll(hu)).households).toBe(1);
  });

  it('authenticated / anon cannot execute delete RPCs', async () => {
    await expect(as(V, `select public.mc_delete_account_data($1::uuid)`, [V])).rejects.toThrow(/permission denied/);
    await expect(as(V, `select public.mc_delete_household_if_empty(gen_random_uuid())`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_delete_account_data(gen_random_uuid())`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_delete_household_if_empty(gen_random_uuid())`)).rejects.toThrow(/permission denied/);
    for (const sig of ['public.mc_delete_account_data(uuid, boolean, boolean)', 'public.mc_delete_household_if_empty(uuid)']) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon,
                has_function_privilege('service_role', '${sig}', 'execute') as svc`);
      expect(r.rows[0]).toEqual({ auth: false, anon: false, svc: true });
    }
    expect((await rpc(V, 'my_household')).id).toBeTruthy();
  });
});

describe('(16) leave_household / join_household delete an emptied household', () => {
  const P1 = '00000000-0000-0000-0000-000000000161';
  const P2 = '00000000-0000-0000-0000-000000000162';
  const P3 = '00000000-0000-0000-0000-000000000163';
  const P4 = '00000000-0000-0000-0000-000000000164';

  beforeAll(async () => {
    await addUsers(P1, P2, P3, P4);
  });

  it('non-last member leaves → household kept; last member leaves → household and all data gone', async () => {
    const hp = await makeHousehold(P1, [P2], 'P집');
    await seedAll(P1, hp, 4);
    await seedAll(P2, hp, 5);
    const otherBefore = await countAll(hidA);

    await rpc(P2, 'leave_household');
    expect(await rpc(P2, 'my_household')).toBeNull();
    const kept = await countAll(hp);
    expect(kept).toMatchObject({ households: 1, household_members: 1 });
    for (const t of DATA_TABLES) expect(kept[t]).toBe(2);

    await rpc(P1, 'leave_household');
    expect(await rpc(P1, 'my_household')).toBeNull();
    const gone = await countAll(hp);
    for (const k of Object.keys(gone)) expect(gone[k]).toBe(0);

    // 가계부 없이 다시 불러도 오류 없음
    await rpc(P1, 'leave_household');
    expect(await countAll(hidA)).toEqual(otherBefore);
  });

  it('join moving out of a household where the user was the last member deletes the old household', async () => {
    const hOld = await makeHousehold(P3, [], 'P3집');
    await seedAll(P3, hOld, 6);
    const hNew = await makeHousehold(P4, [], 'P4집');
    const code: string = await rpc(P4, 'create_invite_code');

    const moved = await rpc(P3, 'join_household', `$1`, [code]);
    expect(moved.id).toBe(hNew);
    const gone = await countAll(hOld);
    for (const k of Object.keys(gone)) expect(gone[k]).toBe(0);
    expect((await countAll(hNew)).household_members).toBe(2);

    // 같은 가계부에 다시 join → 그대로(삭제 없음)
    expect((await rpc(P3, 'join_household', `$1`, [code])).id).toBe(hNew);
    expect((await countAll(hNew)).households).toBe(1);
  });

  it('join moving out of a household that still has members keeps it', async () => {
    // P4 집(P4 + P3) 에서 P3 가 P2 의 새 가계부로 옮김 → P4 집은 P4 가 남아 유지
    const hNew = (await rpc(P4, 'my_household')).id;
    const h2 = await makeHousehold(P2, [], 'P2집');
    const code: string = await rpc(P2, 'create_invite_code');
    expect((await rpc(P3, 'join_household', `$1`, [code])).id).toBe(h2);
    expect(await countAll(hNew)).toMatchObject({ households: 1, household_members: 1 });
  });

  it('owner leaves via leave_household → earliest-joined remaining member becomes owner', async () => {
    const Y1 = '00000000-0000-0000-0000-000000000171';
    const Y2 = '00000000-0000-0000-0000-000000000172';
    const Y3 = '00000000-0000-0000-0000-000000000173';
    await addUsers(Y1, Y2, Y3);
    const hy = await makeHousehold(Y1, [Y2, Y3], 'Y집');
    // 가입 순서와 반대로: Y3 가 Y2 보다 먼저 가입한 것으로
    await db.query(`update household_members set joined_at = '2026-07-02T00:00:00Z' where user_id = $1`, [Y2]);
    await db.query(`update household_members set joined_at = '2026-07-01T00:00:00Z' where user_id = $1`, [Y3]);
    await seedAll(Y1, hy, 7);

    await rpc(Y1, 'leave_household');
    expect(await rpc(Y1, 'my_household')).toBeNull();
    const roles = (await db.query<any>(
      `select user_id, role from household_members where household_id = $1 order by user_id`, [hy])).rows;
    expect(roles).toEqual([{ user_id: Y2, role: 'member' }, { user_id: Y3, role: 'owner' }]);
    expect((await rpc(Y3, 'my_household')).role).toBe('owner');
    expect((await countAll(hy)).transactions).toBe(1);

    // 일반 멤버가 나가면 owner 는 그대로
    await rpc(Y2, 'leave_household');
    const after = (await db.query<any>(`select user_id, role from household_members where household_id = $1`, [hy])).rows;
    expect(after).toEqual([{ user_id: Y3, role: 'owner' }]);

    // 마지막 owner 가 나가면 가계부 삭제
    await rpc(Y3, 'leave_household');
    const gone = await countAll(hy);
    for (const k of Object.keys(gone)) expect(gone[k]).toBe(0);
  });

  it('owner moves to another household via join → remaining member becomes owner', async () => {
    const Z1 = '00000000-0000-0000-0000-000000000181';
    const Z2 = '00000000-0000-0000-0000-000000000182';
    const Z3 = '00000000-0000-0000-0000-000000000183';
    await addUsers(Z1, Z2, Z3);
    const hz = await makeHousehold(Z1, [Z2], 'Z집');
    await makeHousehold(Z3, [], 'Z3집');
    const code: string = await rpc(Z3, 'create_invite_code');

    await rpc(Z1, 'join_household', `$1`, [code]);
    const left = (await db.query<any>(`select user_id, role from household_members where household_id = $1`, [hz])).rows;
    expect(left).toEqual([{ user_id: Z2, role: 'owner' }]);
    expect((await rpc(Z1, 'my_household')).role).toBe('member');
  });

  it('grants unchanged: authenticated can execute, anon cannot', async () => {
    const helper = 'public.mc_promote_owner_if_none(uuid)';
    const hr = await db.query<any>(
      `select has_function_privilege('authenticated', '${helper}', 'execute') as auth,
              has_function_privilege('anon', '${helper}', 'execute') as anon,
              has_function_privilege('service_role', '${helper}', 'execute') as svc`);
    expect(hr.rows[0]).toEqual({ auth: false, anon: false, svc: true });
    await expect(as(P4, `select public.mc_promote_owner_if_none(gen_random_uuid())`)).rejects.toThrow(/permission denied/);
    for (const sig of ['public.leave_household()', 'public.join_household(text)']) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon`);
      expect(r.rows[0]).toEqual({ auth: true, anon: false });
    }
    await expect(asAnon(`select public.leave_household()`)).rejects.toThrow(/permission denied/);
  });
});

// ---------------------------------------------------------------------------
// 0005_child_consent: 연령 확인 / 만 14세 미만 보호자 동의 / 자녀 계정
// ---------------------------------------------------------------------------

describe('(17) child consent (0005)', () => {
  const G1 = '00000000-0000-0000-0000-000000000201'; // 보호자(owner)
  const G2 = '00000000-0000-0000-0000-000000000202'; // 같은 가계부 성인 멤버
  const G3 = '00000000-0000-0000-0000-000000000203'; // 다른 보호자(졸업 테스트)
  const G4 = '00000000-0000-0000-0000-000000000204'; // 다른 보호자(개수 제한)
  const G5 = '00000000-0000-0000-0000-000000000205'; // 가계부 없는 성인(통지 기록)
  const AD1 = '00000000-0000-0000-0000-000000000206'; // 가계부 없는 성인
  const NA1 = '00000000-0000-0000-0000-000000000211'; // 연령 행 없음 → 본인 확인
  const NA2 = '00000000-0000-0000-0000-000000000212'; // 연령 행 없음 유지
  const K1 = '00000000-0000-0000-0000-000000000221'; // 자녀(G1)
  const K2 = '00000000-0000-0000-0000-000000000222'; // 만료 코드 시도
  const K3 = '00000000-0000-0000-0000-000000000223'; // 이미 쓴 코드 시도
  const K4 = '00000000-0000-0000-0000-000000000224'; // 자녀(G3) → 졸업
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  const CODE_RE = /^[A-HJ-NP-Z2-9]{10}$/;

  let hG: string;
  let hG3: string;
  let under14: string; // 10년 전
  let justUnder: string; // 14년 전 이번 달 → 다음 달 1일부터 전환
  let graduated: string; // 14년 1개월 전 → 이미 전환 가능
  let future: string;
  let link1: string;
  let code1: string;
  let link2: string;

  const sha = (t: string) => createHash('sha256').update(t).digest('hex');
  const svc = async (sql: string, params: unknown[] = []): Promise<any> =>
    (await asService<{ r: any }>(sql, params))[0].r;
  const request = (g: string, ym: string, token: string, ai = false, ver = 1) =>
    svc(`select public.mc_child_consent_request($1::uuid, $2, $3::boolean, $4::int, $5, 'web') as r`,
      [g, ym, ai, ver, sha(token)]);
  const confirm = (token: string) => svc(`select public.mc_child_consent_confirm($1) as r`, [sha(token)]);
  const check = (code: string | null) => svc(`select public.mc_child_invite_check($1) as r`, [code]);
  const claim = (uid: string, code: string | null, name = '아이') =>
    svc(`select public.mc_child_claim($1::uuid, $2, $3, $4) as r`, [uid, code, `${uid.slice(-3)}@kid.example`, name]);
  const endLink = (g: string, link: string, reason: string | null = 'withdrawn') =>
    svc(`select public.mc_child_end($1::uuid, $2::uuid, $3) as r`, [g, link, reason]);
  const openChildren = (g: string) => svc(`select public.mc_guardian_open_children($1::uuid) as r`, [g]);
  const reserve = (uid: string, limits: Record<string, unknown>) =>
    svc(`select public.ai_usage_reserve($1::uuid, 'receipt_ocr', 1, 'claude-opus-5-5', 10, $2::jsonb, gen_random_uuid(),
                                        '2027-04-01T03:00:00Z') as r`, [uid, JSON.stringify(limits)]);
  const linkRow = async (id: string) => (await db.query<any>(`select * from child_links where id = $1`, [id])).rows[0];
  const ageRow = async (uid: string) => (await db.query<any>(`select * from user_age_checks where user_id = $1`, [uid])).rows[0];
  const addNoAge = async (...ids: string[]) => {
    for (const id of ids) {
      await db.query(`insert into auth.users (id, email) values ($1, $2) on conflict do nothing`, [id, `${id.slice(-3)}@noage.test`]);
    }
  };
  const AGE = { requireAgeCheck: true };

  beforeAll(async () => {
    await addUsers(G1, G2, G3, G4, G5, AD1);
    await addNoAge(NA1, NA2, K1, K2, K3, K4);
    hG = await makeHousehold(G1, [G2], 'G집');
    hG3 = await makeHousehold(G3, [], 'G3집');
    await makeHousehold(G4, [], 'G4집');
    const r = (await db.query<any>(
      `select to_char(public.mc_kst_day(now()) - interval '10 years', 'YYYY-MM') a,
              to_char(public.mc_kst_day(now()) - interval '14 years', 'YYYY-MM') b,
              to_char(public.mc_kst_day(now()) - interval '14 years 1 month', 'YYYY-MM') c,
              to_char(public.mc_kst_day(now()) + interval '1 month', 'YYYY-MM') d`)).rows[0];
    [under14, justUnder, graduated, future] = [r.a, r.b, r.c, r.d];
  });

  it('tables have RLS, are not in realtime, and cannot be written by authenticated / read by anon', async () => {
    for (const t of ['user_age_checks', 'child_links', 'notification_log']) {
      const rls = await db.query<any>(`select relrowsecurity from pg_class where oid = $1::regclass`, [`public.${t}`]);
      expect(rls.rows[0].relrowsecurity).toBe(true);
      const pub = await db.query<any>(
        `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = $1`, [t]);
      expect(pub.rows).toEqual([]);
      await expect(asAnon(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(as(G1, `delete from public.${t}`)).rejects.toThrow(/permission denied/);
    }
    await expect(as(NA2, `insert into user_age_checks (user_id, is_14_plus) values ($1, true)`, [NA2]))
      .rejects.toThrow(/permission denied/);
    await expect(as(G1, `update user_age_checks set is_14_plus = false where user_id = $1`, [G1]))
      .rejects.toThrow(/permission denied/);
    await expect(as(G1, `insert into child_links (household_id, guardian_id, child_birth_ym) values ($1, $2, '2020-01')`, [hG, G1]))
      .rejects.toThrow(/permission denied/);
    await expect(as(G1, `insert into notification_log (kind, provider, status) values ('guardian_consent_confirm', 'none', 'pending')`))
      .rejects.toThrow(/permission denied/);
  });

  it('my_age_status unknown → confirm_age_14_plus → adult; create/join need the age check', async () => {
    expect(await rpc(NA1, 'my_age_status')).toEqual({ status: 'unknown', confirmed_at: null, can_self_confirm: true, child: null });
    await expect(rpc(NA1, 'create_household', `'x'`)).rejects.toThrow(/age_check_required/);
    const codeG: string = await rpc(G1, 'create_invite_code');
    await expect(rpc(NA1, 'join_household', `$1`, [codeG])).rejects.toThrow(/age_check_required/);
    expect(await rpc(NA1, 'my_household')).toBeNull();

    await expect(rpc(NA1, 'confirm_age_14_plus', `$1`, ['x'.repeat(21)])).rejects.toThrow(/invalid_source/);
    const a = await rpc(NA1, 'confirm_age_14_plus', `'web'`);
    expect(a).toMatchObject({ status: 'adult', can_self_confirm: false, child: null });
    expect(a.confirmed_at).toMatch(ISO);
    expect(await ageRow(NA1)).toMatchObject({ is_14_plus: true, source: 'web' });
    // 다시 불러도 그대로(멱등)
    expect(await rpc(NA1, 'confirm_age_14_plus')).toEqual(a);
    expect(await rpc(NA1, 'my_age_status')).toEqual(a);
    // 이제 만들 수 있다
    const h = await rpc(NA1, 'create_household', `'NA1집'`);
    expect(h.role).toBe('owner');
    await rpc(NA1, 'leave_household');

    // 본인 행만 보인다
    expect((await as<any>(NA1, `select user_id from user_age_checks`)).map((r) => r.user_id)).toEqual([NA1]);
    expect(await as(NA2, `select * from user_age_checks`)).toEqual([]);

    // 로그인 없이(auth.uid() null)
    await db.exec('set role authenticated');
    try {
      const r = await db.query<any>(`select public.my_age_status() as r`);
      expect(r.rows[0].r).toEqual({ status: 'unknown', confirmed_at: null, can_self_confirm: false, child: null });
      await expect(db.query(`select public.confirm_age_14_plus()`)).rejects.toThrow(/not_authenticated/);
    } finally {
      await db.exec('reset role');
    }
    await expect(asAnon(`select public.my_age_status()`)).rejects.toThrow(/permission denied/);
  });

  it('consent request requires an adult household member, a valid under-14 birth month and a token hash', async () => {
    await expect(request(NA2, under14, 't')).rejects.toThrow(/age_check_required/);
    await expect(request(AD1, under14, 't')).rejects.toThrow(/not_member/);
    for (const ym of ['bad', '2020-13', '2020-1', '', future]) {
      await expect(request(G1, ym, 't')).rejects.toThrow(/invalid_birth_ym/);
    }
    await expect(request(G1, graduated, 't')).rejects.toThrow(/not_under_14/);
    await expect(svc(`select public.mc_child_consent_request($1::uuid, $2, false, 1, 'abc', 'web') as r`, [G1, under14]))
      .rejects.toThrow(/invalid_token_hash/);
    await expect(svc(`select public.mc_child_consent_request($1::uuid, $2, false, 0, $3, 'web') as r`, [G1, under14, sha('t')]))
      .rejects.toThrow(/invalid_version/);
    expect((await db.query<any>(`select count(*)::int n from child_links where guardian_id = $1`, [G1])).rows[0].n).toBe(0);
  });

  it('request → confirm(token hash) → invite issued; invite valid only after confirm', async () => {
    const r = await request(G1, under14, 'tok1');
    expect(Object.keys(r)).toEqual(['link_id']);
    link1 = r.link_id;
    let row = await linkRow(link1);
    expect(row).toMatchObject({
      household_id: hG, guardian_id: G1, child_user_id: null, status: 'email_pending', child_birth_ym: under14,
      consent_version: 1, guardian_declared: true, source: 'web', confirm_token_hash: sha('tok1'),
      invite_code: null, ai_consent_version: null, ai_consent_at: null,
    });
    expect(JSON.stringify(row)).not.toContain('tok1'); // 원래 토큰은 저장하지 않는다

    const mine = await rpc(G1, 'my_children');
    expect(mine.length).toBe(1);
    expect(Object.keys(mine[0]).sort()).toEqual([
      'ai_consent', 'child_birth_ym', 'child_email', 'child_name', 'claimed_at', 'confirm_expires_at', 'confirmed_at',
      'consented_at', 'entry_count', 'invite_code', 'invite_expires_at', 'link_id', 'notification_status', 'status',
    ]);
    expect(mine[0]).toMatchObject({
      link_id: link1, status: 'email_pending', child_birth_ym: under14, child_name: null, child_email: null,
      ai_consent: false, invite_code: null, invite_expires_at: null, notification_status: null,
      confirmed_at: null, claimed_at: null, entry_count: 0,
    });
    expect(mine[0].confirm_expires_at).toMatch(ISO);
    expect(mine[0].consented_at).toMatch(ISO);
    // 같은 가계부의 다른 성인에게는 안 보인다
    expect(await rpc(G2, 'my_children')).toEqual([]);
    expect(await as(G2, `select * from child_links`)).toEqual([]);
    expect((await as(G1, `select id from child_links`)).length).toBe(1);

    // 통지 기록 상태가 my_children 에 반영된다(가장 최근 확인 메일 기록)
    await svc(`select public.mc_notification_log('guardian_consent_confirm', $1::uuid, $2::uuid, 'g***@example.com', 'none', 'pending', null, 1) as r`, [G1, link1]);
    expect((await rpc(G1, 'my_children'))[0].notification_status).toBe('pending');
    await sleep(5);
    await svc(`select public.mc_notification_log('guardian_consent_confirm', $1::uuid, $2::uuid, 'g***@example.com', 'resend', 'sent', null, 1) as r`, [G1, link1]);
    expect((await rpc(G1, 'my_children'))[0].notification_status).toBe('sent');

    // 확정 전에는 코드가 없다
    expect(await check('')).toEqual({ valid: false });
    expect(await check(null)).toEqual({ valid: false });

    // 틀린 토큰
    expect(await confirm('wrong')).toEqual({ ok: false, code: 'invalid_token' });
    expect(await svc(`select public.mc_child_consent_confirm('not-a-hash') as r`)).toEqual({ ok: false, code: 'invalid_token' });
    expect(await svc(`select public.mc_child_consent_confirm(null) as r`)).toEqual({ ok: false, code: 'invalid_token' });

    // 확정
    expect(await confirm('tok1')).toEqual({ ok: true, link_id: link1, guardian_id: G1, already: false });
    row = await linkRow(link1);
    // 토큰 해시는 남겨 둔다(같은 링크를 다시 누르면 already:true)
    expect(row).toMatchObject({ status: 'confirmed', confirm_token_hash: sha('tok1') });
    expect(row.confirmed_at).not.toBeNull();
    expect(row.invite_code).toMatch(CODE_RE);
    code1 = row.invite_code;
    const days = await db.query<any>(
      `select round(extract(epoch from invite_expires_at - now()) / 86400) as d from child_links where id = $1`, [link1]);
    expect(Number(days.rows[0].d)).toBe(7);
    // 두 번째 확인은 already:true 이고 초대 코드는 바뀌지 않는다
    expect(await confirm('tok1')).toEqual({ ok: true, link_id: link1, guardian_id: G1, already: true });
    expect((await linkRow(link1)).invite_code).toBe(code1);

    expect(await check(code1)).toEqual({ valid: true });
    expect(await check(` ${code1.slice(0, 5).toLowerCase()}-${code1.slice(5)} `)).toEqual({ valid: true });
    expect(await check('ABCDEFGHJK')).toEqual({ valid: false });

    const after = (await rpc(G1, 'my_children'))[0];
    expect(after).toMatchObject({ status: 'confirmed', invite_code: code1, confirm_expires_at: null });
    expect(after.invite_expires_at).toMatch(ISO);
    expect(after.confirmed_at).toMatch(ISO);

    // 이미 확정된 link 는 retoken 불가
    await expect(svc(`select public.mc_child_consent_retoken($1::uuid, $2::uuid, $3) as r`, [G1, link1, sha('x')]))
      .rejects.toThrow(/not_found/);
  });

  it('invite codes use the unambiguous 32-char alphabet', async () => {
    const r = await db.query<any>(`select public.mc_child_new_invite_code() c from generate_series(1, 300)`);
    const all = r.rows.map((x: any) => x.c).join('');
    for (const c of r.rows) expect(c.c).toMatch(CODE_RE);
    expect(all).not.toMatch(/[01OI]/);
    expect(new Set(r.rows.map((x: any) => x.c)).size).toBe(300);
  });

  it('expired token → expired_token; retoken replaces it; reissue_child_invite rules; expired invite rejected', async () => {
    link2 = (await request(G1, under14, 'tokE')).link_id;
    await expect(rpc(G1, 'reissue_child_invite', `$1::uuid`, [link2])).rejects.toThrow(/invalid_status/);
    await db.query(`update child_links set confirm_expires_at = now() - interval '1 minute' where id = $1`, [link2]);
    expect(await confirm('tokE')).toEqual({ ok: false, code: 'expired_token' });

    await expect(svc(`select public.mc_child_consent_retoken($1::uuid, $2::uuid, $3) as r`, [G2, link2, sha('tokE2')]))
      .rejects.toThrow(/not_found/);
    await expect(svc(`select public.mc_child_consent_retoken($1::uuid, $2::uuid, 'zz') as r`, [G1, link2]))
      .rejects.toThrow(/invalid_token_hash/);
    expect(await svc(`select public.mc_child_consent_retoken($1::uuid, $2::uuid, $3) as r`, [G1, link2, sha('tokE2')]))
      .toEqual({ link_id: link2 });
    expect(await confirm('tokE')).toEqual({ ok: false, code: 'invalid_token' }); // 옛 토큰은 무효
    expect((await confirm('tokE2')).ok).toBe(true);

    const old: string = (await linkRow(link2)).invite_code;
    const mine = await rpc(G1, 'reissue_child_invite', `$1::uuid`, [link2]);
    const fresh = mine.find((c: any) => c.link_id === link2).invite_code;
    expect(fresh).toMatch(CODE_RE);
    expect(fresh).not.toBe(old);
    expect(await check(old)).toEqual({ valid: false });
    expect(await check(fresh)).toEqual({ valid: true });
    await expect(rpc(G2, 'reissue_child_invite', `$1::uuid`, [link2])).rejects.toThrow(/not_found/);
    await expect(rpc(G1, 'reissue_child_invite', `gen_random_uuid()`)).rejects.toThrow(/not_found/);

    // 초대 코드 만료 → 확인·가입 모두 거절
    await db.query(`update child_links set invite_expires_at = now() - interval '1 minute' where id = $1`, [link2]);
    expect(await check(fresh)).toEqual({ valid: false });
    expect(await claim(K2, fresh)).toEqual({ ok: false, code: 'expired_code' });
    expect(await ageRow(K2)).toBeUndefined();
    expect(await rpc(K2, 'my_household')).toBeNull();
    expect((await linkRow(link2)).status).toBe('confirmed');
  });

  it('claim without a valid code is rejected; adult-confirmed accounts get already_adult and are never changed', async () => {
    expect(await claim(K1, 'WRONGCODE1')).toEqual({ ok: false, code: 'invalid_code' });
    expect(await claim(K1, '')).toEqual({ ok: false, code: 'invalid_code' });
    expect(await claim(K1, null)).toEqual({ ok: false, code: 'invalid_code' });
    expect(await ageRow(K1)).toBeUndefined();

    for (const adult of [AD1, NA1]) {
      expect(await claim(adult, code1)).toEqual({ ok: false, code: 'already_adult' });
      expect(await ageRow(adult)).toMatchObject({ is_14_plus: true });
    }
    // 이미 adult 인 G2(가계부 멤버)도 바뀌지 않는다
    expect(await claim(G2, code1)).toEqual({ ok: false, code: 'already_adult' });
    expect((await rpc(G2, 'my_household')).id).toBe(hG);
    expect(await linkRow(link1)).toMatchObject({ status: 'confirmed', child_user_id: null, claimed_at: null });
    await expect(svc(`select public.mc_child_claim(null, 'X', null, null) as r`)).rejects.toThrow(/invalid_user/);
  });

  it('before claim the child cannot read; claim makes the child a member who can read household data', async () => {
    await as(G1, `insert into transactions (household_id, id, occurred_on, type, amount, category, client_updated_ms)
                  values ($1, gen_random_uuid(), '2026-12-01', '지출', 500, '식비', 1)`, [hG]);
    expect(await as(K1, `select * from transactions`)).toEqual([]);
    expect(await as(K1, `select * from households`)).toEqual([]);
    expect(await as(K1, `select * from child_links`)).toEqual([]);
    expect(await rpc(K1, 'pull_changes')).toBeNull();

    // 코드를 소문자·하이픈으로 입력해도 된다
    const r = await claim(K1, `${code1.slice(0, 5).toLowerCase()}-${code1.slice(5)}`);
    expect(r).toEqual({ ok: true, household_id: hG, link_id: link1 });

    const h = await rpc(K1, 'my_household');
    expect(h).toMatchObject({ id: hG, role: 'member' });
    expect(h.members.find((m: any) => m.user_id === K1)).toMatchObject({ display_name: '아이', email: '221@kid.example', role: 'member' });
    expect((await as(K1, `select id from transactions`)).length).toBeGreaterThanOrEqual(1);
    expect((await rpc(K1, 'pull_changes')).household_id).toBe(hG);

    expect(await rpc(K1, 'my_age_status')).toMatchObject({
      status: 'child', can_self_confirm: false, child: { ai_consent: false },
    });
    expect(await ageRow(K1)).toMatchObject({ is_14_plus: false, source: 'child_claim' });
    expect(await linkRow(link1)).toMatchObject({ status: 'active', child_user_id: K1, invite_code: code1 });
    expect((await linkRow(link1)).claimed_at).not.toBeNull();

    // 한 번 쓴 코드는 다시 못 쓴다. 같은 자녀의 재시도는 그대로 성공.
    expect(await check(code1)).toEqual({ valid: false });
    expect(await claim(K3, code1)).toEqual({ ok: false, code: 'invalid_code' });
    expect(await ageRow(K3)).toBeUndefined();
    expect(await claim(K1, code1)).toEqual({ ok: true, household_id: hG, link_id: link1 });

    // 자녀는 자기 link 와 연령 행만 본다
    expect((await as<any>(K1, `select id from child_links`)).map((x) => x.id)).toEqual([link1]);
    expect((await as<any>(K1, `select user_id, is_14_plus from user_age_checks`))).toEqual([{ user_id: K1, is_14_plus: false }]);

    const mine = (await rpc(G1, 'my_children')).find((c: any) => c.link_id === link1);
    expect(mine).toMatchObject({ status: 'active', child_name: '아이', child_email: '221@kid.example', invite_code: null, invite_expires_at: null });
    expect(mine.claimed_at).toMatch(ISO);

    // 자녀는 보호자 동의 요청을 할 수 없다
    await expect(request(K1, under14, 'k')).rejects.toThrow(/age_check_required/);
  });

  it('claim moves a user out of a household they were alone in (household deleted)', async () => {
    // 0005 이전부터 있던 연령 미확인 사용자가 혼자 쓰던 가계부(직접 만든 상태를 흉내)
    const K5 = '00000000-0000-0000-0000-000000000225';
    await addNoAge(K5);
    const solo = (await db.query<any>(`insert into households (name, created_by) values ('혼자', $1) returning id`, [K5])).rows[0].id;
    await db.query(`insert into household_members (household_id, user_id, role) values ($1, $2, 'owner')`, [solo, K5]);
    await rpc(K5, 'set_ai_consent', `true, 1, 'web'`);
    const l = (await request(G3, under14, 'tok5')).link_id;
    await confirm('tok5');
    const c = (await linkRow(l)).invite_code;
    expect(await claim(K5, c)).toEqual({ ok: true, household_id: hG3, link_id: l });
    expect((await db.query<any>(`select 1 from households where id = $1`, [solo])).rows).toEqual([]);
    expect((await rpc(K5, 'my_household')).id).toBe(hG3);
    expect(await consentRow(K5)).toEqual([]); // 자녀 본인의 AI 동의는 지운다
    // 정리: 이 link 는 바로 끝낸다
    expect(await endLink(G3, l)).toEqual({ child_user_id: K5 });
    await db.query(`delete from auth.users where id = $1`, [K5]);
  });

  it('claim never overwrites an age row confirmed as 14+ in the meantime (already_adult, nothing changed)', async () => {
    // 동시 요청(confirm_age_14_plus 가 mc_child_claim 의 연령 확인 뒤에 끝남)은 한 연결로 재현할 수 없어서
    // 연령 행 upsert 가 14세 이상 행을 덮어쓰지 않는 조건과 영향 행 0 → already_adult 처리를 정의에서 확인한다.
    const def: string = (await db.query<any>(`select pg_get_functiondef('public.mc_child_claim'::regproc) d`)).rows[0].d;
    expect(def).toMatch(/on conflict \(user_id\) do update[\s\S]*?where not public\.user_age_checks\.is_14_plus;/);
    expect(def).toMatch(/get diagnostics v_rows = row_count;\s*if v_rows = 0 then\s*return jsonb_build_object\('ok', false, 'code', 'already_adult'\);/);
    // 영향 행 0 경로: 연령 행 insert 를 건너뛰게(BEFORE INSERT 트리거가 null) 하면 already_adult 이고 아무것도 바뀌지 않는다.
    const K6 = '00000000-0000-0000-0000-000000000226';
    await addNoAge(K6);
    const l = (await request(G3, under14, 'tok6')).link_id;
    await confirm('tok6');
    const c = (await linkRow(l)).invite_code;
    await db.exec(`
      create function public.test_skip_age() returns trigger language plpgsql as $f$
      begin
        if new.user_id = '${K6}'::uuid then return null; end if;
        return new;
      end $f$;
      create trigger test_skip_age before insert on public.user_age_checks
        for each row execute function public.test_skip_age();`);
    try {
      expect(await claim(K6, c)).toEqual({ ok: false, code: 'already_adult' });
    } finally {
      await db.exec(`drop trigger test_skip_age on public.user_age_checks; drop function public.test_skip_age();`);
    }
    expect(await ageRow(K6)).toBeUndefined();
    expect(await linkRow(l)).toMatchObject({ status: 'confirmed', child_user_id: null, claimed_at: null });
    expect(await rpc(K6, 'my_household')).toBeNull();
    expect(await endLink(G3, l, 'cancelled')).toEqual({ child_user_id: null });
    await db.query(`delete from auth.users where id = $1`, [K6]);
  });

  it('my_children drops an active link whose child deleted their own account', async () => {
    const K7 = '00000000-0000-0000-0000-000000000227';
    await addNoAge(K7);
    const l = (await request(G3, under14, 'tok7')).link_id;
    await confirm('tok7');
    expect((await claim(K7, (await linkRow(l)).invite_code)).ok).toBe(true);
    expect((await rpc(G3, 'my_children')).map((x: any) => x.link_id)).toContain(l);
    // 자녀가 직접 계정을 지웠다(계정 삭제 API → auth 사용자 삭제 → child_user_id null)
    await svc(`select public.mc_delete_account_data($1::uuid, false, false) as r`, [K7]);
    await db.query(`delete from auth.users where id = $1`, [K7]);
    expect(await linkRow(l)).toMatchObject({ status: 'active', child_user_id: null });
    expect((await rpc(G3, 'my_children')).map((x: any) => x.link_id)).not.toContain(l);
    expect(await openChildren(G3)).toBe(0);
    expect(await endLink(G3, l, 'cancelled')).toEqual({ child_user_id: null });
  });

  it('child cannot set_ai_consent, leave, join, create_invite_code, create_household or self-confirm early', async () => {
    await expect(rpc(K1, 'set_ai_consent', `true, 1, 'web'`)).rejects.toThrow(/child_not_allowed/);
    await expect(rpc(K1, 'leave_household')).rejects.toThrow(/child_not_allowed/);
    const codeG3: string = await rpc(G3, 'create_invite_code');
    await expect(rpc(K1, 'join_household', `$1`, [codeG3])).rejects.toThrow(/child_not_allowed/);
    await expect(rpc(K1, 'create_invite_code')).rejects.toThrow(/child_not_allowed/);
    await expect(rpc(K1, 'create_household', `'x'`)).rejects.toThrow(/age_check_required/);
    await expect(rpc(K1, 'confirm_age_14_plus', `'web'`)).rejects.toThrow(/child_not_allowed/);
    expect((await rpc(K1, 'my_household')).id).toBe(hG);
    expect(await ageRow(K1)).toMatchObject({ is_14_plus: false });
    expect(await consentRow(K1)).toEqual([]);
  });

  it('ai_usage_reserve requireAgeCheck: age_check_required / guardian_ai_consent_required / ok after set_child_ai_consent', async () => {
    const before = (await db.query<any>(`select count(*)::int n from ai_usage where user_id in ($1, $2)`, [NA2, K1])).rows[0].n;
    expect(await reserve(NA2, AGE)).toEqual({ ok: false, code: 'age_check_required', limit: null, used: null });
    expect(await reserve(NA2, { ...AGE, requireConsent: true })).toMatchObject({ code: 'age_check_required' });
    // 플래그가 없으면 0004 와 같다
    expect((await reserve(NA2, {})).ok).toBe(true);

    const NEED = { ok: false, code: 'guardian_ai_consent_required', limit: null, used: null };
    expect(await reserve(K1, AGE)).toEqual(NEED);
    expect(await reserve(K1, { ...AGE, requireConsent: true })).toEqual(NEED);
    expect(await reserve(K1, { requireConsent: true })).toMatchObject({ code: 'consent_required' }); // 플래그 없음 → 0004

    await expect(rpc(G2, 'set_child_ai_consent', `$1::uuid, true, 1`, [link1])).rejects.toThrow(/not_found/);
    await expect(rpc(G1, 'set_child_ai_consent', `$1::uuid, true, 0`, [link1])).rejects.toThrow(/invalid_version/);
    await expect(rpc(G1, 'set_child_ai_consent', `$1::uuid, null, 1`, [link1])).rejects.toThrow(/invalid_granted/);
    const mine = await rpc(G1, 'set_child_ai_consent', `$1::uuid, true, 1`, [link1]);
    expect(mine.find((c: any) => c.link_id === link1).ai_consent).toBe(true);
    expect((await rpc(K1, 'my_age_status')).child).toEqual({ ai_consent: true });

    const ok = await reserve(K1, { ...AGE, requireConsent: true });
    expect(ok).toMatchObject({ ok: true, household_id: hG });
    expect(await reserve(K1, { ...AGE, requireConsent: true, consentMinVersion: 2 })).toEqual(NEED);
    // 한도는 그대로 적용
    expect(await reserve(K1, { ...AGE, userDailyImages: 1 })).toMatchObject({ ok: false, code: 'user_daily' });

    // 철회 → 다시 거절, v2 로 다시 동의 → 최소 버전 2 통과
    await rpc(G1, 'set_child_ai_consent', `$1::uuid, false, 1`, [link1]);
    expect((await linkRow(link1)).ai_revoked_at).not.toBeNull();
    expect(await reserve(K1, AGE)).toEqual(NEED);
    expect((await rpc(K1, 'my_age_status')).child).toEqual({ ai_consent: false });
    await rpc(G1, 'set_child_ai_consent', `$1::uuid, true, 2`, [link1]);
    expect((await reserve(K1, { ...AGE, consentMinVersion: 2 })).ok).toBe(true);

    // 성인은 0004 와 같다(user_consents)
    expect(await reserve(G2, { ...AGE, requireConsent: true, consentMinVersion: 5 })).toMatchObject({ code: 'consent_required' });
    expect((await reserve(G2, AGE)).ok).toBe(true);

    const after = (await db.query<any>(`select count(*)::int n from ai_usage where user_id in ($1, $2)`, [NA2, K1])).rows[0].n;
    expect(after - before).toBe(3); // NA2 1 + K1 2
  });

  it('my_children entry_count counts the child\'s non-deleted transactions only', async () => {
    const t1 = crypto.randomUUID();
    for (const id of [t1, crypto.randomUUID(), crypto.randomUUID()]) {
      await as(K1, `insert into transactions (household_id, id, occurred_on, type, amount, category, client_updated_ms)
                    values ($1, $2, '2026-12-02', '지출', 100, '간식', 1)`, [hG, id]);
    }
    await as(K1, `update transactions set deleted = true, client_updated_ms = 2 where household_id = $1 and id = $2`, [hG, t1]);
    const mine = (await rpc(G1, 'my_children')).find((c: any) => c.link_id === link1);
    expect(mine.entry_count).toBe(2);
  });

  it('guardian with open children cannot leave or move to another household', async () => {
    expect(await openChildren(G1)).toBe(2); // link1(active, 자녀 있음) + link2(confirmed)
    expect(await openChildren(G2)).toBe(0);
    await expect(rpc(G1, 'leave_household')).rejects.toThrow(/guardian_has_children/);
    const codeG3: string = await rpc(G3, 'create_invite_code');
    await expect(rpc(G1, 'join_household', `$1`, [codeG3])).rejects.toThrow(/guardian_has_children/);
    // 자기 가계부 코드로 join 은 이동이 아니므로 그대로
    const codeG: string = await rpc(G1, 'create_invite_code');
    expect((await rpc(G1, 'join_household', `$1`, [codeG])).id).toBe(hG);
    expect((await rpc(G1, 'my_household')).role).toBe('owner');
  });

  it('too_many_children: at most 5 open children; ending one frees a slot', async () => {
    const links: string[] = [];
    for (let i = 0; i < 5; i++) links.push((await request(G4, under14, `m${i}`)).link_id);
    await expect(request(G4, under14, 'm5')).rejects.toThrow(/too_many_children/);
    expect(await openChildren(G4)).toBe(5);
    // 아직 가입 전인 link 를 취소 → 자녀 id 없음
    expect(await endLink(G4, links[0], 'cancelled')).toEqual({ child_user_id: null });
    expect(await linkRow(links[0])).toMatchObject({ status: 'ended', ended_reason: 'cancelled', confirm_token_hash: null });
    expect(await confirm('m0')).toEqual({ ok: false, code: 'invalid_token' });
    expect((await request(G4, under14, 'm5')).link_id).toBeTruthy();
    expect((await rpc(G4, 'my_children')).length).toBe(5);
  });

  it('mc_child_end removes the child membership; the child loses access', async () => {
    await expect(endLink(G2, link1)).rejects.toThrow(/not_found/);
    await expect(endLink(G1, link1, 'graduated')).rejects.toThrow(/invalid_reason/);
    const kept = (await db.query<any>(
      `select count(*)::int n from transactions where household_id = $1 and created_by = $2`, [hG, K1])).rows[0].n;

    expect(await endLink(G1, link1, null)).toEqual({ child_user_id: K1 }); // 기본 사유 withdrawn
    expect(await linkRow(link1)).toMatchObject({ status: 'ended', ended_reason: 'withdrawn', child_user_id: K1 });
    expect(await rpc(K1, 'my_household')).toBeNull();
    expect(await as(K1, `select * from transactions`)).toEqual([]);
    expect(await as(K1, `select * from households`)).toEqual([]);
    // 자녀가 적은 내역은 가족 가계부에 남는다
    expect((await db.query<any>(
      `select count(*)::int n from transactions where household_id = $1 and created_by = $2`, [hG, K1])).rows[0].n).toBe(kept);
    // AI 사용 기록은 가계부에서 떼어 낸다
    expect((await db.query<any>(`select count(*)::int n from ai_usage where user_id = $1 and household_id is not null`, [K1])).rows[0].n).toBe(0);
    expect(await reserve(K1, AGE)).toEqual({ ok: false, code: 'child_inactive', limit: null, used: null });
    // 철회했지만 자녀 계정 삭제가 아직 안 끝났으면 my_children 에 status 'ended' 로 남는다(보호자가 다시 시도)
    expect((await rpc(G1, 'my_children')).map((c: any) => [c.link_id, c.status])).toEqual([[link1, 'ended'], [link2, 'confirmed']]);
    expect((await linkRow(link1)).confirm_token_hash).toBeNull(); // 철회하면 확인 토큰 해시도 지운다
    expect(await confirm('tok1')).toEqual({ ok: false, code: 'invalid_token' });
    expect(await openChildren(G1)).toBe(1);
    await expect(rpc(G1, 'set_child_ai_consent', `$1::uuid, true, 1`, [link1])).rejects.toThrow(/not_found/);

    // 다시 불러도 같은 결과(서버 삭제 재시도용)
    expect(await endLink(G1, link1)).toEqual({ child_user_id: K1 });
    // 서버가 auth 사용자를 지우면 link 의 child_user_id 는 null, 연령 행은 cascade
    await db.query(`delete from auth.users where id = $1`, [K1]);
    expect((await linkRow(link1)).child_user_id).toBeNull();
    expect(await ageRow(K1)).toBeUndefined();
    expect(await endLink(G1, link1)).toEqual({ child_user_id: null });
    expect((await rpc(G1, 'my_children')).map((c: any) => c.link_id)).toEqual([link2]);

    expect(await endLink(G1, link2, 'cancelled')).toEqual({ child_user_id: null });
    expect(await openChildren(G1)).toBe(0);
    expect((await rpc(G1, 'my_household')).id).toBe(hG); // 가계부는 그대로
  });

  it('graduation: a child may self-confirm only from the 1st of the month after turning 14 (child_birth_ym)', async () => {
    const d = (await db.query<any>(
      `select to_char(public.mc_child_graduation_day('2012-12'), 'YYYY-MM-DD') a,
              to_char(public.mc_child_graduation_day('2012-01'), 'YYYY-MM-DD') b,
              public.mc_child_graduation_day('2012-13') c`)).rows[0];
    expect(d).toEqual({ a: '2027-01-01', b: '2026-02-01', c: null });

    // justUnder: 14년 전 이번 달 생 → 다음 달 1일부터 → 아직 미만
    const l = (await request(G3, justUnder, 'tokG')).link_id;
    await confirm('tokG');
    expect((await claim(K4, (await linkRow(l)).invite_code)).ok).toBe(true);
    expect((await rpc(K4, 'my_age_status')).can_self_confirm).toBe(false);
    await expect(rpc(K4, 'confirm_age_14_plus', `'web'`)).rejects.toThrow(/child_not_allowed/);
    expect(await openChildren(G3)).toBe(1);

    // 한 달이 지난 것으로(생년월을 한 달 이르게): 이제 전환 가능
    await db.query(`update child_links set child_birth_ym = $2 where id = $1`, [l, graduated]);
    expect(await rpc(K4, 'my_age_status')).toMatchObject({ status: 'child', can_self_confirm: true });
    const a = await rpc(K4, 'confirm_age_14_plus', `'web'`);
    expect(a).toMatchObject({ status: 'adult', can_self_confirm: false, child: null });
    expect(await ageRow(K4)).toMatchObject({ is_14_plus: true });
    expect(await linkRow(l)).toMatchObject({ status: 'ended', ended_reason: 'graduated', child_user_id: K4 });
    expect((await rpc(K4, 'my_household')).id).toBe(hG3); // 가계부에는 그대로 남는다
    expect(await openChildren(G3)).toBe(0);
    // 졸업한 계정의 id 는 절대 돌려주지 않는다(서버가 삭제하지 않도록)
    expect(await endLink(G3, l)).toEqual({ child_user_id: null });
    expect((await rpc(K4, 'my_household')).id).toBe(hG3);
    // 이제 성인 기능을 쓸 수 있다
    expect((await rpc(K4, 'set_ai_consent', `true, 1, 'web'`)).granted).toBe(true);
    expect(await claim(K4, 'ANYCODE234')).toEqual({ ok: false, code: 'already_adult' });
  });

  it('notification_log: written via mc_notification_log, own rows only, deleted with the guardian account', async () => {
    const id = await svc(
      `select public.mc_notification_log('guardian_consent_done', $1::uuid, null, 'g***@example.com', 'none', 'pending', null, 1) as r`, [G5]);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await sleep(5);
    await svc(`select public.mc_notification_log('guardian_consent_withdrawn', $1::uuid, null, 'g***@example.com', 'resend', 'failed', 'http_500', 2) as r`, [G5]);
    await expect(svc(`select public.mc_notification_log('marketing', $1::uuid, null, 'x', 'none', 'pending', null, 1) as r`, [G5]))
      .rejects.toThrow(/check constraint/);
    await expect(svc(`select public.mc_notification_log('guardian_consent_done', $1::uuid, null, 'x', 'smtp', 'pending', null, 1) as r`, [G5]))
      .rejects.toThrow(/check constraint/);
    await expect(svc(`select public.mc_notification_log('guardian_consent_done', $1::uuid, null, 'x', 'none', 'queued', null, 1) as r`, [G5]))
      .rejects.toThrow(/check constraint/);

    const seen = await as<any>(G5, `select kind, to_masked, provider, status, error_code, template_version from notification_log order by created_at`);
    expect(seen).toEqual([
      { kind: 'guardian_consent_done', to_masked: 'g***@example.com', provider: 'none', status: 'pending', error_code: null, template_version: 1 },
      { kind: 'guardian_consent_withdrawn', to_masked: 'g***@example.com', provider: 'resend', status: 'failed', error_code: 'http_500', template_version: 2 },
    ]);
    const seenG1 = await as<any>(G1, `select user_id from notification_log`);
    expect(seenG1.length).toBe(2);
    expect(seenG1.every((r) => r.user_id === G1)).toBe(true);
    expect(await as(G2, `select * from notification_log`)).toEqual([]);

    // link 가 지워지면 link_id 만 null
    await db.query(`delete from child_links where id = $1`, [link1]);
    expect((await db.query<any>(`select link_id from notification_log where user_id = $1`, [G1])).rows)
      .toEqual([{ link_id: null }, { link_id: null }]);

    // 보호자 계정 삭제 → 그 사람의 기록도 삭제(on delete cascade)
    await db.query(`delete from auth.users where id = $1`, [G5]);
    expect((await db.query<any>(`select count(*)::int n from notification_log where user_id = $1`, [G5])).rows[0].n).toBe(0);
    expect((await db.query<any>(`select count(*)::int n from notification_log where user_id is null`)).rows[0].n).toBe(0);
    expect((await db.query<any>(`select count(*)::int n from notification_log where user_id = $1`, [G1])).rows[0].n).toBe(2);
  });

  it('service-only functions are not executable by authenticated / anon; authenticated RPCs are not executable by anon', async () => {
    const serviceOnly = [
      'public.mc_child_consent_request(uuid, text, boolean, int, text, text)',
      'public.mc_child_consent_retoken(uuid, uuid, text)',
      'public.mc_child_consent_confirm(text)',
      'public.mc_child_invite_check(text)',
      'public.mc_child_claim(uuid, text, text, text)',
      'public.mc_child_end(uuid, uuid, text)',
      'public.mc_guardian_open_children(uuid)',
      'public.mc_notification_log(text, uuid, uuid, text, text, text, text, int)',
      'public.mc_iso_utc(timestamptz)',
      'public.mc_is_child(uuid)',
      'public.mc_is_adult(uuid)',
      'public.mc_child_graduation_day(text)',
      'public.mc_child_new_invite_code()',
      'public.mc_child_normalize_code(text)',
      'public.mc_child_issue_invite(uuid)',
      'public.ai_usage_reserve(uuid, text, int, text, numeric, jsonb, uuid, timestamptz)',
    ];
    for (const sig of serviceOnly) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon,
                has_function_privilege('service_role', '${sig}', 'execute') as svc`);
      expect({ sig, ...r.rows[0] }).toEqual({ sig, auth: false, anon: false, svc: true });
    }
    const authRpcs = [
      'public.my_age_status()', 'public.confirm_age_14_plus(text)', 'public.my_children()',
      'public.set_child_ai_consent(uuid, boolean, int)', 'public.reissue_child_invite(uuid)',
      'public.set_ai_consent(boolean, int, text)', 'public.create_household(text)', 'public.create_invite_code()',
      'public.join_household(text)', 'public.leave_household()',
    ];
    for (const sig of authRpcs) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon`);
      expect({ sig, ...r.rows[0] }).toEqual({ sig, auth: true, anon: false });
    }
    await expect(as(G1, `select public.mc_child_claim($1::uuid, 'X', null, null)`, [G1])).rejects.toThrow(/permission denied/);
    await expect(as(G1, `select public.mc_child_invite_check('X')`)).rejects.toThrow(/permission denied/);
    await expect(as(G1, `select public.mc_child_end($1::uuid, gen_random_uuid(), null)`, [G1])).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_child_invite_check('X')`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_child_consent_confirm('x')`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.my_children()`)).rejects.toThrow(/permission denied/);
  });

  it('re-running 0005 keeps data; re-running 0004 then 0005 restores the 0005 checks', async () => {
    const counts = async () => (await db.query<any>(
      `select (select count(*)::int from child_links) l, (select count(*)::int from user_age_checks) a,
              (select count(*)::int from notification_log) n`)).rows[0];
    const before = await counts();
    await db.exec(childSql);
    expect(await counts()).toEqual(before);
    const fk = await db.query<any>(
      `select confdeltype from pg_constraint where conname = 'notification_log_user_id_fkey'`);
    expect(fk.rows).toEqual([{ confdeltype: 'c' }]);

    // 0004 를 다시 실행하면 set_ai_consent 가 예전 버전(자녀 확인 없음)으로 돌아간다 → 0005 를 다시 실행하면 복구
    await db.query(`insert into user_age_checks (user_id, is_14_plus, source) values ($1, false, 'test')`, [NA2]);
    await db.exec(consentSql);
    expect((await rpc(NA2, 'set_ai_consent', `true, 1, 'web'`)).granted).toBe(true);
    await db.exec(childSql);
    await expect(rpc(NA2, 'set_ai_consent', `true, 1, 'web'`)).rejects.toThrow(/child_not_allowed/);
    await db.query(`delete from user_age_checks where user_id = $1`, [NA2]);
    await db.query(`delete from user_consents where user_id = $1`, [NA2]);
    await expect(rpc(NA2, 'create_household', `'x'`)).rejects.toThrow(/age_check_required/);
    expect(await counts()).toEqual(before);
    // 0004·0005 를 다시 실행하면 0008 의 가드가 사라지므로 마지막에 0008 을 다시 실행한다(재실행 규칙)
    await db.exec(guardSql);
  });
});

// ---------------------------------------------------------------------------
// 0006_subscriptions: 가계부 구독 / 결제 이벤트
// ---------------------------------------------------------------------------

describe('(18) subscriptions (0006)', () => {
  const S1 = '00000000-0000-0000-0000-000000000301'; // 가계부 P owner(구매자)
  const S2 = '00000000-0000-0000-0000-000000000302'; // 가계부 P member
  const S3 = '00000000-0000-0000-0000-000000000303'; // 다른 가계부 Q owner
  const S4 = '00000000-0000-0000-0000-000000000304'; // 가계부 없음
  const S5 = '00000000-0000-0000-0000-000000000305'; // 삭제 테스트용 가계부 R owner
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  const FREE_NONE = {
    plan: 'free', status: 'none', entitled: false, billing_period: null,
    period_end: null, cancel_at_period_end: false, source: null, is_purchaser: false,
  };
  const TABLES = ['household_subscriptions', 'subscription_provider_refs', 'payment_events'];
  const APPLY_SIG = 'public.mc_subscription_apply(uuid, text, text, text, timestamptz, timestamptz, boolean, uuid)';
  const RECORD_SIG = 'public.mc_payment_event_record(text, text, text, uuid, uuid, bigint, jsonb)';

  let hP: string;
  let hQ: string;

  const svc = async (sql: string, params: unknown[] = []): Promise<any> =>
    (await asService<{ r: any }>(sql, params))[0].r;
  /** 서버로 구독 반영. start/end 는 now() 기준 SQL interval 문자열. */
  const apply = (hid: string, status: string, start: string, end: string,
                 opts: { source?: string; period?: string; cancel?: boolean | null; purchaser?: string | null } = {}) =>
    svc(`select public.mc_subscription_apply($1::uuid, $2, $3, $4, now() + $5::interval, now() + $6::interval,
                                             $7::boolean, $8::uuid) as r`,
      [hid, status, opts.source ?? 'manual', opts.period ?? 'monthly', start, end,
        opts.cancel === undefined ? false : opts.cancel, opts.purchaser === undefined ? null : opts.purchaser]);
  const record = (provider: string, eventId: string, hid: string | null, uid: string | null, amount: number | null = 4900) =>
    svc(`select public.mc_payment_event_record($1, $2, 'payment.done', $3::uuid, $4::uuid, $5::bigint, $6::jsonb) as r`,
      [provider, eventId, hid, uid, amount, JSON.stringify({ raw: eventId })]);
  const forUser = (uid: string) => svc(`select public.mc_subscription_for_user($1::uuid) as r`, [uid]);

  beforeAll(async () => {
    await addUsers(S1, S2, S3, S4, S5);
    hP = await makeHousehold(S1, [S2], 'P집');
    hQ = await makeHousehold(S3, [], 'Q집');
  });

  it('tables have RLS, are not in realtime or pull_changes, and authenticated/anon cannot write', async () => {
    for (const t of TABLES) {
      const rls = await db.query<any>(`select relrowsecurity from pg_class where oid = $1::regclass`, [`public.${t}`]);
      expect(rls.rows[0].relrowsecurity).toBe(true);
      const pub = await db.query<any>(
        `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = $1`, [t]);
      expect(pub.rows).toEqual([]);
      await expect(asAnon(`select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(as(S1, `delete from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(as(S1, `update public.${t} set household_id = household_id`)).rejects.toThrow(/permission denied/);
      for (const priv of ['insert', 'update', 'delete', 'truncate']) {
        const r = await db.query<any>(
          `select has_table_privilege('authenticated', $1, $2) as auth, has_table_privilege('anon', $1, $2) as anon,
                  has_table_privilege('service_role', $1, $2) as svc`, [`public.${t}`, priv]);
        const { auth, anon, svc: service } = r.rows[0];
        expect({ t, priv, auth, anon }).toEqual({ t, priv, auth: false, anon: false });
        if (priv !== 'truncate') expect({ t, priv, service }).toEqual({ t, priv, service: true });
      }
    }
    await expect(as(S1, `insert into household_subscriptions (household_id, status, source, billing_period,
                           current_period_start, current_period_end) values ($1, 'active', 'manual', 'monthly', now(), now() + interval '1 day')`, [hP]))
      .rejects.toThrow(/permission denied/);
    await expect(as(S1, `insert into payment_events (provider, provider_event_id, event_type) values ('toss', 'x', 'y')`))
      .rejects.toThrow(/permission denied/);

    // payment_events / subscription_provider_refs 는 authenticated 도 select 할 수 없다
    await expect(as(S1, `select * from public.payment_events`)).rejects.toThrow(/permission denied/);
    await expect(as(S1, `select * from public.subscription_provider_refs`)).rejects.toThrow(/permission denied/);
    // household_subscriptions 는 select 권한만(행은 RLS 로 거름)
    expect(await as(S1, `select * from public.household_subscriptions`)).toEqual([]);

    // pull_changes 에 구독 관련 키가 없다
    const pulled = await rpc(S1, 'pull_changes');
    expect(Object.keys(pulled).filter((k) => /subscri|payment_event|provider_ref/.test(k))).toEqual([]);
  });

  it('function privileges: mc_* service_role only, my_subscription authenticated only', async () => {
    for (const sig of ['public.mc_subscription_for_user(uuid)', APPLY_SIG, RECORD_SIG,
      'public.mc_payment_event_finish(uuid, text, text)']) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon,
                has_function_privilege('service_role', '${sig}', 'execute') as svc,
                (select prosecdef from pg_proc where oid = '${sig}'::regprocedure) as definer`);
      expect({ sig, ...r.rows[0] }).toEqual({ sig, auth: false, anon: false, svc: true, definer: true });
    }
    const r = await db.query<any>(
      `select has_function_privilege('authenticated', 'public.my_subscription()', 'execute') as auth,
              has_function_privilege('anon', 'public.my_subscription()', 'execute') as anon,
              (select prosecdef from pg_proc where oid = 'public.my_subscription()'::regprocedure) as definer`);
    expect(r.rows[0]).toEqual({ auth: true, anon: false, definer: true });

    await expect(as(S1, `select public.mc_subscription_for_user($1::uuid)`, [S1])).rejects.toThrow(/permission denied/);
    await expect(as(S1, `select public.mc_subscription_apply($1::uuid, 'active', 'manual', 'monthly', now(), now() + interval '1 day', false, $2::uuid)`, [hP, S1]))
      .rejects.toThrow(/permission denied/);
    await expect(as(S1, `select public.mc_payment_event_record('toss', 'e', 't', null, null, null, null)`))
      .rejects.toThrow(/permission denied/);
    await expect(as(S1, `select public.mc_payment_event_finish(gen_random_uuid(), 'applied', null)`))
      .rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_subscription_apply(gen_random_uuid(), 'active', 'manual', 'monthly', now(), now() + interval '1 day', false, null)`))
      .rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_payment_event_record('toss', 'e', 't', null, null, null, null)`))
      .rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.my_subscription()`)).rejects.toThrow(/permission denied/);
  });

  it('no household or no subscription row → free/none', async () => {
    expect(await rpc(S4, 'my_subscription')).toEqual(FREE_NONE);
    expect(await forUser(S4)).toEqual({ household_id: null, plan: 'free', entitled: false, status: 'none', period_end: null });
    expect(await rpc(S1, 'my_subscription')).toEqual(FREE_NONE);
    expect(await forUser(S1)).toEqual({ household_id: hP, plan: 'free', entitled: false, status: 'none', period_end: null });
    await expect(svc(`select public.mc_subscription_for_user(null) as r`)).rejects.toThrow(/invalid_user/);
  });

  it('service apply → my_subscription plus/entitled; members see only their own household row; is_purchaser', async () => {
    const row = await apply(hP, 'active', '-1 day', '30 days', { source: 'web_toss', period: 'monthly', purchaser: S1 });
    expect(row).toMatchObject({
      household_id: hP, plan: 'plus', status: 'active', entitled: true, billing_period: 'monthly',
      cancel_at_period_end: false, source: 'web_toss', purchaser_user_id: S1,
    });
    expect(row.period_start).toMatch(ISO);
    expect(row.period_end).toMatch(ISO);
    await apply(hQ, 'active', '-1 day', '365 days', { source: 'ios_appstore', period: 'yearly', purchaser: S3 });

    const m1 = await rpc(S1, 'my_subscription');
    expect(m1).toEqual({
      plan: 'plus', status: 'active', entitled: true, billing_period: 'monthly', period_end: row.period_end,
      cancel_at_period_end: false, source: 'web_toss', is_purchaser: true,
    });
    expect(await rpc(S2, 'my_subscription')).toEqual({ ...m1, is_purchaser: false });
    expect(await rpc(S3, 'my_subscription')).toMatchObject({ plan: 'plus', billing_period: 'yearly', is_purchaser: true });
    expect(await rpc(S4, 'my_subscription')).toEqual(FREE_NONE);
    expect(await forUser(S2)).toEqual({ household_id: hP, plan: 'plus', entitled: true, status: 'active', period_end: row.period_end });

    // 구성원은 자기 가계부 행만 읽는다
    expect((await as<any>(S1, `select household_id from household_subscriptions`)).map((r) => r.household_id)).toEqual([hP]);
    expect((await as<any>(S2, `select household_id from household_subscriptions`)).map((r) => r.household_id)).toEqual([hP]);
    expect((await as<any>(S3, `select household_id from household_subscriptions`)).map((r) => r.household_id)).toEqual([hQ]);
    expect(await as(S3, `select * from household_subscriptions where household_id = $1`, [hP])).toEqual([]);
    expect(await as(S4, `select * from household_subscriptions`)).toEqual([]);

    // 갱신 시 구매자를 모르면(null 또는 없는 사용자) 기존 구매자 유지
    await apply(hP, 'active', '-1 day', '30 days', { source: 'web_toss', purchaser: null, cancel: null });
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ is_purchaser: true, cancel_at_period_end: false });
    const GHOST = '00000000-0000-0000-0000-0000000003ff';
    const kept = await apply(hQ, 'active', '-1 day', '365 days', { source: 'ios_appstore', period: 'yearly', purchaser: GHOST });
    expect(kept.purchaser_user_id).toBe(S3);
    // 새 행인데 없는 사용자면 null 로 저장(FK 오류로 막히지 않음)
    const S7 = '00000000-0000-0000-0000-000000000307';
    await addUsers(S7);
    const hS = await makeHousehold(S7, [], 'S집');
    const ghost = await apply(hS, 'active', '-1 day', '30 days', { purchaser: GHOST });
    expect(ghost.purchaser_user_id).toBeNull();
    expect((await rpc(S7, 'my_subscription')).is_purchaser).toBe(false);
  });

  it('apply validates input', async () => {
    await expect(apply('00000000-0000-0000-0000-0000000003fe', 'active', '0', '1 day')).rejects.toThrow(/household_not_found/);
    await expect(svc(`select public.mc_subscription_apply(null, 'active', 'manual', 'monthly', now(), now() + interval '1 day', false, null) as r`))
      .rejects.toThrow(/household_not_found/);
    await expect(apply(hP, 'trial', '0', '1 day')).rejects.toThrow(/invalid_status/);
    await expect(apply(hP, 'active', '0', '0')).rejects.toThrow(/invalid_period/);
    await expect(apply(hP, 'active', '0', '-1 day')).rejects.toThrow(/invalid_period/);
    await expect(svc(`select public.mc_subscription_apply($1::uuid, 'active', 'manual', 'monthly', null, now(), false, null) as r`, [hP]))
      .rejects.toThrow(/invalid_period/);
    await expect(apply(hP, 'active', '0', '1 day', { source: 'paypal' })).rejects.toThrow(/invalid_source/);
    await expect(apply(hP, 'active', '0', '1 day', { period: 'weekly' })).rejects.toThrow(/invalid_billing_period/);
    // 실패한 호출은 행을 바꾸지 않는다
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ plan: 'plus', status: 'active', billing_period: 'monthly' });
  });

  it('expired period, past_due, canceled → free; grace and cancel_at_period_end stay plus', async () => {
    // 기간이 끝난 active → free, status 'expired'
    await apply(hP, 'active', '-40 days', '-10 days', { purchaser: S1 });
    const expired = await rpc(S1, 'my_subscription');
    expect(expired).toMatchObject({ plan: 'free', status: 'expired', entitled: false, is_purchaser: true });
    expect(expired.period_end).toMatch(ISO);
    expect(await forUser(S1)).toMatchObject({ plan: 'free', entitled: false, status: 'expired' });

    await apply(hP, 'past_due', '-1 day', '30 days');
    expect(await rpc(S2, 'my_subscription')).toMatchObject({ plan: 'free', status: 'past_due', entitled: false });
    expect(await forUser(S2)).toMatchObject({ plan: 'free', entitled: false, status: 'past_due' });

    await apply(hP, 'canceled', '-1 day', '30 days');
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ plan: 'free', status: 'canceled', entitled: false });
    await apply(hP, 'expired', '-1 day', '30 days');
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ plan: 'free', status: 'expired', entitled: false });

    await apply(hP, 'grace', '-1 day', '3 days');
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ plan: 'plus', status: 'grace', entitled: true });
    await apply(hP, 'grace', '-10 days', '-1 day');
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ plan: 'free', status: 'expired', entitled: false });

    await apply(hP, 'active', '-1 day', '30 days', { cancel: true });
    expect(await rpc(S1, 'my_subscription')).toMatchObject({ plan: 'plus', status: 'active', entitled: true, cancel_at_period_end: true });
  });

  it('mc_payment_event_record is idempotent; mc_payment_event_finish records the result', async () => {
    const first = await record('toss', 'evt-1', hP, S1);
    expect(first).toEqual({ id: expect.any(String), duplicate: false });
    // 다른 provider 의 같은 event id 는 별개
    const other = await record('appstore', 'evt-1', hP, null, null);
    expect(other.duplicate).toBe(false);
    expect(other.id).not.toBe(first.id);
    const cnt = await db.query<any>(`select count(*)::int n from payment_events where provider_event_id = 'evt-1'`);
    expect(cnt.rows[0].n).toBe(2);

    const ev = (await db.query<any>(`select * from payment_events where id = $1`, [first.id])).rows[0];
    expect(ev).toMatchObject({ provider: 'toss', event_type: 'payment.done', household_id: hP, user_id: S1,
      status: 'received', processed_at: null, payload: { raw: 'evt-1' } });
    expect(Number(ev.amount_krw)).toBe(4900);

    await svc(`select public.mc_payment_event_finish($1::uuid, 'applied', null) as r`, [first.id]);
    const done = (await db.query<any>(`select status, error_code, processed_at from payment_events where id = $1`, [first.id])).rows[0];
    expect(done.status).toBe('applied');
    expect(done.error_code).toBeNull();
    expect(done.processed_at).not.toBeNull();
    // 처리 끝난(applied) 이벤트를 다시 기록하면 기존 id + duplicate true
    const second = await record('toss', 'evt-1', hP, S1);
    expect(second).toEqual({ id: first.id, duplicate: true });
    await svc(`select public.mc_payment_event_finish($1::uuid, 'failed', $2) as r`, [other.id, 'x'.repeat(150)]);
    const failed = (await db.query<any>(`select status, error_code from payment_events where id = $1`, [other.id])).rows[0];
    expect(failed).toEqual({ status: 'failed', error_code: 'x'.repeat(100) });

    await expect(svc(`select public.mc_payment_event_finish($1::uuid, 'received', null) as r`, [first.id])).rejects.toThrow(/invalid_status/);
    await expect(svc(`select public.mc_payment_event_finish(gen_random_uuid(), 'applied', null) as r`)).rejects.toThrow(/event_not_found/);
    await expect(record('', 'e', null, null)).rejects.toThrow(/invalid_event/);
    await expect(svc(`select public.mc_payment_event_record('toss', null, 't', null, null, null, null) as r`)).rejects.toThrow(/invalid_event/);

    // 없는 가계부·사용자는 null 로 저장(익명 기록)
    const ghost = await record('toss', 'evt-ghost', '00000000-0000-0000-0000-0000000003fd', '00000000-0000-0000-0000-0000000003fc');
    const g = (await db.query<any>(`select household_id, user_id, payload from payment_events where id = $1`, [ghost.id])).rows[0];
    expect(g).toEqual({ household_id: null, user_id: null, payload: { raw: 'evt-ghost' } });
    const nullPayload = await svc(`select public.mc_payment_event_record('toss', 'evt-np', 't', null, null, null, null) as r`);
    const np = (await db.query<any>(`select payload from payment_events where id = $1`, [nullPayload.id])).rows[0];
    expect(np.payload).toEqual({});
  });

  it('mc_payment_event_record re-opens received / failed events for a provider retry; applied / ignored stay duplicates', async () => {
    const statusOf = async (id: string) =>
      (await db.query<any>(`select status, error_code, processed_at, event_type, payload from payment_events where id = $1`, [id])).rows[0];

    // received(처리 중 끊김) → 재전송은 같은 id, duplicate false, 그대로 received
    const recv = await record('toss', 'retry-recv', hP, S1);
    expect(await record('toss', 'retry-recv', hP, S1)).toEqual({ id: recv.id, duplicate: false });
    expect(await statusOf(recv.id)).toMatchObject({ status: 'received', error_code: null, processed_at: null });

    // failed → 재전송은 같은 id, duplicate false, status / processed_at / error_code 초기화
    const fail = await record('toss', 'retry-fail', hP, S1);
    await svc(`select public.mc_payment_event_finish($1::uuid, 'failed', 'apply_failed') as r`, [fail.id]);
    expect(await statusOf(fail.id)).toMatchObject({ status: 'failed', error_code: 'apply_failed' });
    // 재전송 본문이 달라도 첫 기록(event_type, payload)은 바뀌지 않는다
    const again = await svc(`select public.mc_payment_event_record('toss', 'retry-fail', 'other.type', null, null, null, '{"raw":"second"}'::jsonb) as r`);
    expect(again).toEqual({ id: fail.id, duplicate: false });
    expect(await statusOf(fail.id)).toEqual({ status: 'received', error_code: null, processed_at: null,
      event_type: 'payment.done', payload: { raw: 'retry-fail' } });
    // 다시 처리해서 applied → 이후 재전송은 duplicate true, 상태 유지
    await svc(`select public.mc_payment_event_finish($1::uuid, 'applied', null) as r`, [fail.id]);
    expect(await record('toss', 'retry-fail', hP, S1)).toEqual({ id: fail.id, duplicate: true });
    expect(await statusOf(fail.id)).toMatchObject({ status: 'applied', error_code: null });
    expect((await statusOf(fail.id)).processed_at).not.toBeNull();

    // ignored → duplicate true, 상태 유지
    const ign = await record('toss', 'retry-ign', hP, S1);
    await svc(`select public.mc_payment_event_finish($1::uuid, 'ignored', null) as r`, [ign.id]);
    expect(await record('toss', 'retry-ign', hP, S1)).toEqual({ id: ign.id, duplicate: true });
    expect((await statusOf(ign.id)).status).toBe('ignored');

    const cnt = await db.query<any>(`select count(*)::int n from payment_events where provider_event_id like 'retry-%'`);
    expect(cnt.rows[0].n).toBe(3);
  });

  it('deleting the household deletes the subscription and provider refs; payment events stay with household_id null', async () => {
    const hR = await makeHousehold(S5, [], 'R집');
    await apply(hR, 'active', '-1 day', '30 days', { source: 'web_toss', purchaser: S5 });
    await asService(`insert into subscription_provider_refs (household_id, provider, customer_key) values ($1, 'toss', 'ck_test')`, [hR]);
    const ev = await record('toss', 'evt-r', hR, S5);
    expect(await rpc(S5, 'my_subscription')).toMatchObject({ plan: 'plus', is_purchaser: true });

    // 마지막 멤버가 떠나면 가계부가 삭제된다(0004/0005 leave_household)
    await rpc(S5, 'leave_household');
    expect((await db.query<any>(`select 1 from households where id = $1`, [hR])).rows).toEqual([]);
    expect((await db.query<any>(`select 1 from household_subscriptions where household_id = $1`, [hR])).rows).toEqual([]);
    expect((await db.query<any>(`select 1 from subscription_provider_refs where household_id = $1`, [hR])).rows).toEqual([]);
    const after = (await db.query<any>(`select household_id, user_id, provider_event_id from payment_events where id = $1`, [ev.id])).rows[0];
    expect(after).toEqual({ household_id: null, user_id: S5, provider_event_id: 'evt-r' });
    expect(await rpc(S5, 'my_subscription')).toEqual(FREE_NONE);
    // 없어진 가계부에는 반영할 수 없다
    await expect(apply(hR, 'active', '-1 day', '30 days')).rejects.toThrow(/household_not_found/);

    // 계정이 삭제되면 user_id 도 null(기록은 남음)
    await db.query(`delete from auth.users where id = $1`, [S5]);
    const anon = (await db.query<any>(`select household_id, user_id from payment_events where id = $1`, [ev.id])).rows[0];
    expect(anon).toEqual({ household_id: null, user_id: null });

    // 구매자 계정이 삭제되면 구독 행은 남고 purchaser_user_id 만 null
    const P6 = '00000000-0000-0000-0000-000000000306';
    await addUsers(P6);
    const hT = await makeHousehold(P6, [], 'T집');
    await apply(hT, 'active', '-1 day', '30 days', { purchaser: P6 });
    await db.query(`delete from household_members where user_id = $1`, [P6]);
    await db.query(`delete from auth.users where id = $1`, [P6]);
    const sub = (await db.query<any>(`select purchaser_user_id from household_subscriptions where household_id = $1`, [hT])).rows;
    expect(sub).toEqual([{ purchaser_user_id: null }]);
    await db.query(`delete from households where id = $1`, [hT]);
  });

  it('0006 does not redefine earlier functions, and re-running 0005/0006 keeps data and behaviour', async () => {
    const defined = (sql: string) =>
      [...sql.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)/gi)].map((m) => m[1].toLowerCase());
    const earlier = new Set([migrationSql, groupsSql, aiUsageSql, consentSql, childSql].flatMap(defined));
    const mine = defined(subsSql);
    expect(mine.sort()).toEqual([
      'mc_payment_event_finish', 'mc_payment_event_record', 'mc_subscription_apply',
      'mc_subscription_for_user', 'my_subscription',
    ]);
    expect(mine.filter((f) => earlier.has(f))).toEqual([]);

    const counts = async () => (await db.query<any>(
      `select (select count(*)::int from household_subscriptions) s, (select count(*)::int from payment_events) e,
              (select count(*)::int from subscription_provider_refs) r`)).rows[0];
    const before = await counts();
    const mine1 = await rpc(S1, 'my_subscription');
    await db.exec(subsSql);
    await db.exec(childSql);
    await db.exec(subsSql);
    expect(await counts()).toEqual(before);
    expect(await rpc(S1, 'my_subscription')).toEqual(mine1);
    expect(await record('toss', 'evt-1', hP, S1)).toMatchObject({ duplicate: true });
    await expect(as(S1, `select * from public.payment_events`)).rejects.toThrow(/permission denied/);
    const pubs = await db.query<any>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime'
          and tablename in ('household_subscriptions', 'subscription_provider_refs', 'payment_events')`);
    expect(pubs.rows).toEqual([]);
    // 0005·0006 을 다시 실행하면 0008 의 가드가 사라지므로 마지막에 0008 을 다시 실행한다(재실행 규칙)
    await db.exec(guardSql);
  });
});

// ---------------------------------------------------------------------------
// 0007_age_suspension: 만 14세 미만 응답 시 7일 정지
// ---------------------------------------------------------------------------

describe('(19) age suspension (0007)', () => {
  const O1 = '00000000-0000-0000-0000-000000000401'; // 가계부 H1 owner, 연령 행 없음 → 정지
  const M1 = '00000000-0000-0000-0000-000000000402'; // 가계부 H1 성인 멤버(영향 없어야 함)
  const R1 = '00000000-0000-0000-0000-000000000403'; // 기록만 남긴 사용자(가계부 떠남), 연령 행 없음
  const HC = '00000000-0000-0000-0000-000000000404'; // households.created_by 만 있는 사용자, 연령 행 없음
  const N1 = '00000000-0000-0000-0000-000000000405'; // 신규 가입자(가계부·기록 없음, 연령 행 없음)
  const AD = '00000000-0000-0000-0000-000000000406'; // 성인(가계부 없음)
  const GD = '00000000-0000-0000-0000-000000000407'; // 보호자(성인 owner, 가계부 HG)
  const KC = '00000000-0000-0000-0000-000000000408'; // 실제 자녀(false 행 + link)
  const CL = '00000000-0000-0000-0000-000000000409'; // 정지된 뒤 초대 코드로 자녀가 되는 계정
  const P1 = '00000000-0000-0000-0000-000000000411'; // 삭제 대상(멤버, 다른 사람이 남는 가계부 HP)
  const P2 = '00000000-0000-0000-0000-000000000412'; // HP owner(성인)
  const P3 = '00000000-0000-0000-0000-000000000413'; // 혼자 쓰는 가계부 HS → 삭제 대상
  const P4 = '00000000-0000-0000-0000-000000000414'; // 정지 뒤 14세 이상 확인 → 삭제되지 않음
  const P5 = '00000000-0000-0000-0000-000000000415'; // due 목록 / p_limit
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  const NONE = { suspended: false, suspended_at: null, delete_after: null, days_left: null, expired: false, membership: null };
  const SERVICE_ONLY = [
    'public.mc_is_suspended(uuid)',
    'public.mc_age_suspend(uuid, boolean, text, timestamptz)',
    'public.mc_suspended_due(timestamptz, int)',
    'public.mc_suspended_purge(uuid, boolean, boolean, timestamptz)',
  ];

  let h1: string;
  let hG: string;
  let hP: string;
  let hS: string;
  let hP4: string;
  let under14: string;

  const sha = (t: string) => createHash('sha256').update(t).digest('hex');
  const svc = async (sql: string, params: unknown[] = []): Promise<any> =>
    (await asService<{ r: any }>(sql, params))[0].r;
  /** p_now 는 SQL 식(예: "now() + interval '8 days'"). */
  const suspend = (uid: string, confirm: boolean | null, now = 'now()', source: string | null = 'web') =>
    svc(`select public.mc_age_suspend($1::uuid, $2::boolean, $3, ${now}) as r`, [uid, confirm, source]);
  const due = (now = 'now()', limit: number | null = 20) =>
    svc(`select public.mc_suspended_due(${now}, $1::int) as r`, [limit]);
  const purge = (uid: string, now = 'now()', ownerDeletes = false, deleteRows = false) =>
    svc(`select public.mc_suspended_purge($1::uuid, $2::boolean, $3::boolean, ${now}) as r`, [uid, ownerDeletes, deleteRows]);
  const isSuspended = (uid: string) => svc(`select public.mc_is_suspended($1::uuid) as r`, [uid]);
  const suspRow = async (uid: string) =>
    (await db.query<any>(`select * from user_age_suspensions where user_id = $1`, [uid])).rows[0];
  const ageRow = async (uid: string) => (await db.query<any>(`select * from user_age_checks where user_id = $1`, [uid])).rows[0];
  const dropAge = (...ids: string[]) => db.query(`delete from user_age_checks where user_id = any($1::uuid[])`, [ids]);
  const suspCount = async () => (await db.query<any>(`select count(*)::int n from user_age_suspensions`)).rows[0].n;
  const addTx = (uid: string, hid: string, memo = 'x') =>
    as(uid, `insert into transactions (household_id, id, occurred_on, type, amount, category, memo, client_updated_ms)
             values ($1, gen_random_uuid(), '2026-12-01', '지출', 100, '식비', $2, 1) returning id`, [hid, memo]);
  /** 보호자 GD 의 확인된 자녀 초대 코드 하나를 만든다. */
  const newChildCode = async (token: string): Promise<{ link: string; code: string }> => {
    const link = (await svc(`select public.mc_child_consent_request($1::uuid, $2, false, 1, $3, 'web') as r`,
      [GD, under14, sha(token)])).link_id;
    await svc(`select public.mc_child_consent_confirm($1) as r`, [sha(token)]);
    const code = (await db.query<any>(`select invite_code from child_links where id = $1`, [link])).rows[0].invite_code;
    return { link, code };
  };

  beforeAll(async () => {
    await addUsers(O1, M1, R1, HC, N1, AD, GD, KC, CL, P1, P2, P3, P4, P5);
    h1 = await makeHousehold(O1, [M1, R1], 'H1집');
    await addTx(O1, h1, 'o1');
    await addTx(M1, h1, 'm1');
    await addTx(R1, h1, 'r1');
    await rpc(R1, 'leave_household'); // R1 은 기록만 남는다
    hG = await makeHousehold(GD, [], 'HG집');
    hP = await makeHousehold(P2, [P1], 'HP집');
    await seedAll(P1, hP, 1);
    await seedAll(P2, hP, 2);
    hS = await makeHousehold(P3, [], 'HS집');
    await seedAll(P3, hS, 1);
    hP4 = await makeHousehold(P4, [], 'HP4집');
    await addTx(P4, hP4);
    await makeHousehold(P5, [], 'HP5집');
    await makeHousehold(CL, [], 'CL집');
    // households.created_by 만 남은 사용자(멤버십 없음)
    await db.query(`insert into households (name, created_by) values ('HC집', $1)`, [HC]);
    // 0005 이전부터 쓰던 계정: 연령 행 없음
    await dropAge(O1, R1, HC, N1, CL, P1, P3, P4, P5);
    // 실제 자녀: false 행 + active link
    await dropAge(KC);
    under14 = (await db.query<any>(`select to_char(public.mc_kst_day(now()) - interval '10 years', 'YYYY-MM') a`)).rows[0].a;
    const { link, code } = await newChildCode('kc');
    expect(await svc(`select public.mc_child_claim($1::uuid, $2, null, '아이') as r`, [KC, code]))
      .toEqual({ ok: true, household_id: hG, link_id: link });
  });

  it('table has RLS, is not in realtime, and has no direct access for authenticated / anon', async () => {
    const rls = await db.query<any>(`select relrowsecurity from pg_class where oid = 'public.user_age_suspensions'::regclass`);
    expect(rls.rows[0].relrowsecurity).toBe(true);
    const pub = await db.query<any>(
      `select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'user_age_suspensions'`);
    expect(pub.rows).toEqual([]);
    for (const priv of ['select', 'insert', 'update', 'delete']) {
      const r = await db.query<any>(
        `select has_table_privilege('authenticated', 'public.user_age_suspensions', $1) as auth,
                has_table_privilege('anon', 'public.user_age_suspensions', $1) as anon,
                has_table_privilege('service_role', 'public.user_age_suspensions', $1) as svc`, [priv]);
      expect({ priv, ...r.rows[0] }).toEqual({ priv, auth: false, anon: false, svc: true });
    }
    await expect(as(O1, `select * from public.user_age_suspensions`)).rejects.toThrow(/permission denied/);
    await expect(as(O1, `insert into public.user_age_suspensions (user_id, suspended_at, delete_after) values ($1, now(), now())`, [O1]))
      .rejects.toThrow(/permission denied/);
    await expect(asAnon(`select * from public.user_age_suspensions`)).rejects.toThrow(/permission denied/);
    // pull_changes 에 정지 관련 키가 없다
    expect(Object.keys(await rpc(M1, 'pull_changes')).filter((k) => /suspen/.test(k))).toEqual([]);
  });

  it('function privileges: service-only mc_* (definer), my_age_suspension / is_household_member authenticated only', async () => {
    for (const sig of SERVICE_ONLY) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon,
                has_function_privilege('service_role', '${sig}', 'execute') as svc,
                (select prosecdef from pg_proc where oid = '${sig}'::regprocedure) as definer`);
      expect({ sig, ...r.rows[0] }).toEqual({ sig, auth: false, anon: false, svc: true, definer: true });
    }
    for (const sig of ['public.my_age_suspension()', 'public.is_household_member(uuid)']) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon,
                (select prosecdef from pg_proc where oid = '${sig}'::regprocedure) as definer`);
      expect({ sig, ...r.rows[0] }).toEqual({ sig, auth: true, anon: false, definer: true });
    }
    // is_household_member 의 소유자가 mc_is_suspended 를 실행할 수 있다(RLS 안에서 소유자 권한으로 부름)
    const own = await db.query<any>(
      `select has_function_privilege((select proowner from pg_proc where oid = 'public.is_household_member(uuid)'::regprocedure),
                                     'public.mc_is_suspended(uuid)', 'execute') as ok`);
    expect(own.rows[0].ok).toBe(true);

    await expect(as(O1, `select public.mc_age_suspend($1::uuid, true)`, [O1])).rejects.toThrow(/permission denied/);
    await expect(as(O1, `select public.mc_is_suspended($1::uuid)`, [O1])).rejects.toThrow(/permission denied/);
    await expect(as(O1, `select public.mc_suspended_due()`)).rejects.toThrow(/permission denied/);
    await expect(as(O1, `select public.mc_suspended_purge($1::uuid, false, false)`, [O1])).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.my_age_suspension()`)).rejects.toThrow(/permission denied/);
    await expect(asAnon(`select public.mc_age_suspend(null, true)`)).rejects.toThrow(/permission denied/);
  });

  it('only existing accounts can be suspended; confirm_required changes nothing; adult / child are never suspended', async () => {
    const before = await suspCount();
    const NULLS = { already: false, suspended_at: null, delete_after: null, days_left: null };
    // 멤버 / 기록만 / households.created_by 만 → 확인 전에는 confirm_required, 아무것도 바뀌지 않는다
    for (const uid of [O1, R1, HC]) {
      expect({ uid, r: await suspend(uid, false) }).toEqual({ uid, r: { result: 'confirm_required', ...NULLS } });
      expect({ uid, r: await suspend(uid, null) }).toEqual({ uid, r: { result: 'confirm_required', ...NULLS } });
    }
    // 신규 가입자는 확인해도 not_existing(정지 행 없음)
    expect(await suspend(N1, false)).toEqual({ result: 'not_existing', ...NULLS });
    expect(await suspend(N1, true)).toEqual({ result: 'not_existing', ...NULLS });
    // 14세 이상 확인 / 실제 자녀는 정지하지 않는다
    expect(await suspend(M1, true)).toEqual({ result: 'already_adult', ...NULLS });
    expect(await suspend(AD, true)).toEqual({ result: 'already_adult', ...NULLS });
    expect(await suspend(KC, true)).toEqual({ result: 'child', ...NULLS });
    expect(await suspCount()).toBe(before);
    for (const uid of [O1, R1, HC, N1, M1, KC]) expect(await ageRow(uid)).toEqual(uid === M1 || uid === KC ? expect.anything() : undefined);

    // 인자 확인
    await expect(svc(`select public.mc_age_suspend(null, true) as r`)).rejects.toThrow(/invalid_user/);
    await expect(suspend(O1, true, 'now()', 'x'.repeat(21))).rejects.toThrow(/invalid_source/);
    expect(await suspCount()).toBe(before);
  });

  it('suspended member is blocked from select / insert / update / pull_changes; other members are unaffected', async () => {
    expect((await as(O1, `select id from transactions`)).length).toBe(3);
    const r = await suspend(O1, true);
    expect(r).toMatchObject({ result: 'suspended', already: false, days_left: 7 });
    expect(r.suspended_at).toMatch(ISO);
    expect(r.delete_after).toMatch(ISO);
    expect(Date.parse(r.delete_after) - Date.parse(r.suspended_at)).toBe(7 * 86400 * 1000);
    expect(await suspRow(O1)).toMatchObject({ source: 'web' });
    expect(await ageRow(O1)).toBeUndefined(); // 연령 행은 넣지 않는다
    expect(await isSuspended(O1)).toBe(true);
    expect(await isSuspended(M1)).toBe(false);
    expect(await svc(`select public.mc_is_suspended(null) as r`)).toBe(false);

    // 정지된 O1: 읽기·쓰기·pull 모두 막힘
    for (const t of DATA_TABLES) expect({ t, rows: await as(O1, `select * from ${t}`) }).toEqual({ t, rows: [] });
    expect(await as(O1, `select * from households`)).toEqual([]);
    expect(await as(O1, `select * from household_members`)).toEqual([]);
    expect(await rpc(O1, 'pull_changes')).toBeNull();
    await expect(addTx(O1, h1)).rejects.toThrow(/row-level security/);
    expect(await as(O1, `update transactions set memo = 'hacked', client_updated_ms = 999 where household_id = $1 returning id`, [h1]))
      .toEqual([]);
    expect((await db.query<any>(`select count(*)::int n from transactions where household_id = $1 and memo = 'hacked'`, [h1])).rows[0].n)
      .toBe(0);

    // 같은 가계부의 M1 은 그대로
    expect((await as(M1, `select id from transactions`)).length).toBe(3);
    expect((await as<any>(M1, `select user_id from household_members order by user_id`)).map((x) => x.user_id)).toEqual([O1, M1]);
    expect((await rpc(M1, 'pull_changes')).household_id).toBe(h1);
    expect((await addTx(M1, h1, 'm2')).length).toBe(1);
    expect((await as(M1, `update transactions set memo = 'ok', client_updated_ms = 5 where household_id = $1 and memo = 'm2' returning id`, [h1])).length)
      .toBe(1);

    // my_age_suspension
    const mine = await rpc(O1, 'my_age_suspension');
    expect(Object.keys(mine).sort()).toEqual(['days_left', 'delete_after', 'expired', 'membership', 'suspended', 'suspended_at']);
    expect(mine).toEqual({
      suspended: true, suspended_at: r.suspended_at, delete_after: r.delete_after, days_left: 7, expired: false,
      membership: 'shared', // 0008: H1 에 M1 이 함께 있다
    });
    expect(await rpc(M1, 'my_age_suspension')).toEqual(NONE);
    expect(await rpc(N1, 'my_age_suspension')).toEqual(NONE);
    // 로그인 없이
    await db.exec('set role authenticated');
    try {
      expect((await db.query<any>(`select public.my_age_suspension() as r`)).rows[0].r).toEqual(NONE);
    } finally {
      await db.exec('reset role');
    }
    // 0008: definer RPC my_household 도 정지 중에는 age_suspended 로 거절한다(같은 가계부 M1 은 그대로)
    await expect(rpc(O1, 'my_household')).rejects.toThrow(/age_suspended/);
    expect((await rpc(M1, 'my_household')).id).toBe(h1);
  });

  it('re-suspending does not extend delete_after; days_left / expired follow p_now', async () => {
    const first = await suspRow(O1);
    const again = await suspend(O1, true, `now() + interval '3 days'`);
    expect(again).toMatchObject({ result: 'suspended', already: true, days_left: 4 });
    expect(Date.parse(again.delete_after)).toBe(first.delete_after.getTime());
    expect(await suspend(O1, false, `now() + interval '6 days 23 hours'`)).toMatchObject({ result: 'suspended', already: true, days_left: 1 });
    const exp = await suspend(O1, true, `now() + interval '8 days'`);
    expect(exp).toMatchObject({ result: 'expired', already: true, days_left: 0 });
    expect(Date.parse(exp.delete_after)).toBe(first.delete_after.getTime());
    expect(await suspRow(O1)).toEqual(first);

    // my_age_suspension 은 실제 now() 기준: 기한을 지난 것으로 바꿔 보면 expired / days_left 0
    await db.query(`update user_age_suspensions set delete_after = now() - interval '1 hour' where user_id = $1`, [O1]);
    expect(await rpc(O1, 'my_age_suspension')).toMatchObject({ suspended: true, days_left: 0, expired: true });
    await db.query(`update user_age_suspensions set delete_after = now() + interval '1 day 1 second' where user_id = $1`, [O1]);
    expect(await rpc(O1, 'my_age_suspension')).toMatchObject({ suspended: true, days_left: 2, expired: false });
    await db.query(`update user_age_suspensions set delete_after = $2 where user_id = $1`, [O1, first.delete_after]);
  });

  it('confirm_age_14_plus restores the account (suspension no longer effective, stale row cleaned by due)', async () => {
    const a = await rpc(O1, 'confirm_age_14_plus', `'web'`);
    expect(a).toMatchObject({ status: 'adult' });
    expect(await isSuspended(O1)).toBe(false);
    expect(await rpc(O1, 'my_age_suspension')).toEqual(NONE);
    expect((await as(O1, `select id from transactions`)).length).toBe(4);
    expect((await rpc(O1, 'pull_changes')).household_id).toBe(h1);
    expect((await addTx(O1, h1, 'o2')).length).toBe(1);
    expect(await suspend(O1, true)).toMatchObject({ result: 'already_adult' });
    // 무효 정지 행은 남아 있다가 mc_suspended_due 가 지운다
    expect(await suspRow(O1)).toBeDefined();
    expect((await due(`now() + interval '30 days'`)).user_ids).not.toContain(O1);
    expect(await suspRow(O1)).toBeUndefined();
  });

  it('a real child (false row + link) is never suspended and still cannot self-confirm', async () => {
    expect(await ageRow(KC)).toMatchObject({ is_14_plus: false, source: 'child_claim' });
    expect(await suspend(KC, true)).toMatchObject({ result: 'child' });
    expect(await suspRow(KC)).toBeUndefined();
    expect(await isSuspended(KC)).toBe(false);
    await expect(rpc(KC, 'confirm_age_14_plus', `'web'`)).rejects.toThrow(/child_not_allowed/);
    // 정지 행이 있어도(무효) 자녀 접근은 그대로
    await db.query(`insert into user_age_suspensions (user_id, suspended_at, delete_after) values ($1, now(), now())`, [KC]);
    expect(await isSuspended(KC)).toBe(false);
    expect((await rpc(KC, 'pull_changes')).household_id).toBe(hG);
    expect(await purge(KC)).toEqual({ purged: false, reason: 'child' });
    expect(await suspRow(KC)).toBeUndefined();
    expect((await rpc(KC, 'my_household')).id).toBe(hG);
  });

  it('claiming a valid invite code turns a suspended account into a child', async () => {
    expect(await suspend(CL, true)).toMatchObject({ result: 'suspended', already: false });
    expect(await rpc(CL, 'pull_changes')).toBeNull();
    const { link, code } = await newChildCode('cl');
    expect(await svc(`select public.mc_child_claim($1::uuid, $2, null, '정지아이') as r`, [CL, code]))
      .toEqual({ ok: true, household_id: hG, link_id: link });
    expect(await isSuspended(CL)).toBe(false);
    expect(await rpc(CL, 'my_age_suspension')).toEqual(NONE);
    expect(await rpc(CL, 'my_age_status')).toMatchObject({ status: 'child' });
    expect((await rpc(CL, 'pull_changes')).household_id).toBe(hG);
    expect(await suspend(CL, true)).toMatchObject({ result: 'child' });
    expect(await purge(CL, `now() + interval '30 days'`)).toEqual({ purged: false, reason: 'child' });
    expect(await suspRow(CL)).toBeUndefined();
    expect((await rpc(CL, 'my_household')).id).toBe(hG);
  });

  it('due list: only effective suspensions past delete_after, ordered, limited', async () => {
    expect(await suspend(P1, true)).toMatchObject({ result: 'suspended' });
    await sleep(5);
    expect(await suspend(P3, true)).toMatchObject({ result: 'suspended' });
    await sleep(5);
    expect(await suspend(P5, true)).toMatchObject({ result: 'suspended' });
    expect(await suspend(P4, true)).toMatchObject({ result: 'suspended' });
    const mine = (ids: string[]) => ids.filter((x) => [P1, P3, P4, P5].includes(x));

    expect(mine((await due()).user_ids)).toEqual([]);
    expect(mine((await due(`now() + interval '6 days 23 hours'`)).user_ids)).toEqual([]);
    const later = `now() + interval '7 days 1 second'`;
    const d = (await due(later)).user_ids;
    expect(mine(d).slice(0, 2)).toEqual([P1, P3]);
    expect(mine(d).sort()).toEqual([P1, P3, P4, P5].sort());
    expect((await due(later, 1)).user_ids.length).toBe(1);
    expect((await due(later, null)).user_ids).toEqual(d);
    // 정지된 P5 의 다른 데이터는 그대로(삭제는 purge 에서만)
    expect(await isSuspended(P5)).toBe(true);
  });

  it('purge: not_suspended / not_due change nothing; 14+ confirmed accounts are never purged', async () => {
    expect(await purge(AD)).toEqual({ purged: false, reason: 'not_suspended' });
    expect(await ageRow(AD)).toMatchObject({ is_14_plus: true });
    expect(await purge(P4)).toEqual({ purged: false, reason: 'not_due' });
    expect(await ageRow(P4)).toBeUndefined(); // 기한 전에는 연령 행을 넣지 않는다
    expect(await suspRow(P4)).toBeDefined();

    // 기한이 지났어도 그 사이 14세 이상 확인을 했으면 지우지 않는다
    await rpc(P4, 'confirm_age_14_plus', `'ios'`);
    const before = await countAll(hP4);
    expect(await purge(P4, `now() + interval '8 days'`, true, true)).toEqual({ purged: false, reason: 'adult' });
    expect(await countAll(hP4)).toEqual(before);
    expect(before.households).toBe(1);
    expect(await ageRow(P4)).toMatchObject({ is_14_plus: true, source: 'ios' });
    expect(await suspRow(P4)).toBeUndefined();
    expect((await rpc(P4, 'my_household')).id).toBe(hP4);
    expect((await due(`now() + interval '30 days'`)).user_ids).not.toContain(P4);

    // 연령 행 true 인 계정에 (무효) 정지 행이 남아 있어도 지우지 않는다
    await db.query(`insert into user_age_suspensions (user_id, suspended_at, delete_after) values ($1, now() - interval '9 days', now() - interval '2 days')`, [AD]);
    expect(await purge(AD)).toEqual({ purged: false, reason: 'adult' });
    expect(await ageRow(AD)).toMatchObject({ is_14_plus: true });
    expect(await suspRow(AD)).toBeUndefined();
    await expect(svc(`select public.mc_suspended_purge(null, false, false) as r`)).rejects.toThrow(/invalid_user/);
  });

  it('purge a due member: household kept for others, suspension row kept for retry, then the auth delete cascades it', async () => {
    const later = `now() + interval '8 days'`;
    const before = await countAll(hP);
    const r = await purge(P1, later);
    expect(r).toEqual({ purged: true, reason: 'suspend_expired' });
    const after = await countAll(hP);
    expect(after.households).toBe(1);
    expect(after.household_members).toBe(before.household_members - 1);
    expect(after.transactions).toBe(before.transactions); // p_delete_created_rows = false
    expect((await db.query<any>(`select role from household_members where household_id = $1`, [hP])).rows).toEqual([{ role: 'owner' }]);
    expect((await rpc(P2, 'pull_changes')).household_id).toBe(hP);
    expect(await rpc(P1, 'my_household')).toBeNull();

    // 연령 행 false/suspend_expired → 정지는 계속 유효, 스스로 풀 수 없다
    expect(await ageRow(P1)).toMatchObject({ is_14_plus: false, source: 'suspend_expired' });
    expect(await suspRow(P1)).toBeDefined();
    expect(await isSuspended(P1)).toBe(true);
    expect(await rpc(P1, 'my_age_suspension')).toMatchObject({ suspended: true });
    await expect(rpc(P1, 'confirm_age_14_plus', `'web'`)).rejects.toThrow(/child_not_allowed/);
    expect(await suspend(P1, true, later)).toMatchObject({ result: 'expired', already: true });

    // deleteUser 가 실패했다면: 다음 due 에 다시 나오고, purge 는 멱등
    expect((await due(later)).user_ids).toContain(P1);
    expect(await purge(P1, later)).toEqual({ purged: true, reason: 'suspend_expired' });
    expect(await countAll(hP)).toEqual(after);

    // auth 사용자 삭제 → 정지 행·연령 행이 cascade 로 사라진다
    await db.query(`delete from auth.users where id = $1`, [P1]);
    expect(await suspRow(P1)).toBeUndefined();
    expect(await ageRow(P1)).toBeUndefined();
    expect((await due(later)).user_ids).not.toContain(P1);
  });

  it('purge the last member deletes the household; p_delete_created_rows soft-deletes when others remain', async () => {
    const later = `now() + interval '8 days'`;
    expect((await countAll(hS)).transactions).toBe(1);
    expect(await purge(P3, later)).toEqual({ purged: true, reason: 'suspend_expired' });
    expect(await countAll(hS)).toEqual({
      transactions: 0, categories: 0, payment_sources: 0, monthly_configs: 0, savings_accounts: 0,
      payment_groups: 0, group_budgets: 0, household_settings: 0, household_members: 0, households: 0,
    });

    // P5 를 HP 에 넣고 기록을 남긴 뒤 p_delete_created_rows = true 로 정리
    await db.query(`delete from household_members where user_id = $1`, [P5]);
    await db.query(`insert into household_members (household_id, user_id, role) values ($1, $2, 'member')`, [hP, P5]);
    await db.query(`insert into transactions (household_id, id, occurred_on, type, amount, category, memo, created_by)
                    values ($1, gen_random_uuid(), '2026-12-01', '지출', 1, '식비', 'p5', $2)`, [hP, P5]);
    expect(await purge(P5, later, false, true)).toEqual({ purged: true, reason: 'suspend_expired' });
    const rows = (await db.query<any>(`select deleted, memo from transactions where household_id = $1 and created_by = $2`, [hP, P5])).rows;
    expect(rows).toEqual([{ deleted: true, memo: '' }]);
    expect((await countAll(hP)).households).toBe(1);
    await db.query(`delete from auth.users where id = any($1::uuid[])`, [[P3, P5]]);
  });

  it('0007 redefines only is_household_member; re-running 0007 and the 0001 → 0007 chain keep data and behaviour', async () => {
    const defined = (sql: string) =>
      [...sql.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)/gi)].map((m) => m[1].toLowerCase());
    const earlier = new Set([migrationSql, groupsSql, aiUsageSql, consentSql, childSql, subsSql].flatMap(defined));
    const mine = defined(suspSql);
    expect([...mine].sort()).toEqual([
      'is_household_member', 'mc_age_suspend', 'mc_is_suspended', 'mc_suspended_due', 'mc_suspended_purge', 'my_age_suspension',
    ]);
    expect(mine.filter((f) => earlier.has(f))).toEqual(['is_household_member']);

    // 정지 상태 하나 만들기: R1(기록만 남은 사용자)을 H1 에 다시 넣고 정지
    await db.query(`insert into household_members (household_id, user_id, role) values ($1, $2, 'member')`, [h1, R1]);
    expect(await suspend(R1, true)).toMatchObject({ result: 'suspended' });
    expect(await rpc(R1, 'pull_changes')).toBeNull();
    const snap = async () => (await db.query<any>(
      `select (select count(*)::int from user_age_suspensions) s, (select count(*)::int from user_age_checks) a,
              (select count(*)::int from transactions) t`)).rows[0];
    const before = await snap();

    await db.exec(suspSql);
    expect(await snap()).toEqual(before);
    expect(await rpc(R1, 'pull_changes')).toBeNull();
    expect((await rpc(M1, 'pull_changes')).household_id).toBe(h1);

    // 0001 을 다시 실행하면 정지가 무시된다 → 0007 을 다시 실행해야 한다
    await db.exec(migrationSql);
    expect((await rpc(R1, 'pull_changes')).household_id).toBe(h1);
    for (const sql of [groupsSql, aiUsageSql, consentSql, childSql, subsSql, suspSql]) await db.exec(sql);
    expect(await snap()).toEqual(before);
    expect(await rpc(R1, 'pull_changes')).toBeNull();
    // 0001 → 0007 체인은 0008 의 가드를 되돌린다(my_household 가 다시 읽힘) → 0008 을 다시 실행하면 돌아온다
    expect((await rpc(R1, 'my_household')).id).toBe(h1);
    expect(await rpc(R1, 'my_age_suspension')).not.toHaveProperty('membership');
    await db.exec(guardSql);
    await expect(rpc(R1, 'my_household')).rejects.toThrow(/age_suspended/);
    expect(await rpc(R1, 'my_age_suspension')).toMatchObject({ suspended: true, membership: 'shared' });
    expect(await snap()).toEqual(before);
    expect(await as(R1, `select * from transactions`)).toEqual([]);
    expect((await rpc(M1, 'pull_changes')).household_id).toBe(h1);
    // 체인 뒤에도 권한은 같다
    for (const sig of SERVICE_ONLY) {
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('service_role', '${sig}', 'execute') as svc`);
      expect({ sig, ...r.rows[0] }).toEqual({ sig, auth: false, svc: true });
    }
    const hm = await db.query<any>(
      `select has_function_privilege('authenticated', 'public.is_household_member(uuid)', 'execute') as auth,
              has_function_privilege('anon', 'public.is_household_member(uuid)', 'execute') as anon`);
    expect(hm.rows[0]).toEqual({ auth: true, anon: false });
    // 0005 확인도 그대로(체인이 0005 를 다시 적용)
    await expect(rpc(R1, 'create_household', `'x'`)).rejects.toThrow(/age_check_required/);

    // 정리: 14세 이상 확인으로 풀기
    await rpc(R1, 'confirm_age_14_plus', `'web'`);
    expect((await rpc(R1, 'pull_changes')).household_id).toBe(h1);
  });
});

// ---------------------------------------------------------------------------
// 0008_suspension_guards: 7일 정지 중 API 빈틈 막기
// ---------------------------------------------------------------------------

describe('(20) suspension guards (0008)', () => {
  const SO = '00000000-0000-0000-0000-000000000501'; // 가계부 HSH owner(정지), SM 과 함께 씀 → shared
  const SM = '00000000-0000-0000-0000-000000000502'; // HSH 성인 멤버(영향 없어야 함)
  const SL = '00000000-0000-0000-0000-000000000503'; // 혼자 쓰는 가계부 HSL owner(정지) → sole, 뒤에서 기한 지나 정리
  const SN = '00000000-0000-0000-0000-000000000504'; // 가계부 없음(households.created_by 만), 정지 → none, 뒤에서 자녀가 됨
  const SG = '00000000-0000-0000-0000-000000000505'; // 보호자(성인 owner, 가계부 HSG)
  const GUARDED = ['create_invite_code', 'leave_household', 'my_age_suspension', 'my_household', 'my_subscription', 'set_ai_consent'];
  const SIGS: Record<string, string> = {
    my_household: 'public.my_household()',
    create_invite_code: 'public.create_invite_code()',
    leave_household: 'public.leave_household()',
    set_ai_consent: 'public.set_ai_consent(boolean, int, text)',
    my_subscription: 'public.my_subscription()',
    my_age_suspension: 'public.my_age_suspension()',
  };
  /** 각 함수의 0008 직전 최신 정의가 있는 파일 */
  const LATEST: Record<string, string> = {
    my_household: '0001', create_invite_code: '0005', leave_household: '0005',
    set_ai_consent: '0005', my_subscription: '0006', my_age_suspension: '0007',
  };
  const VOLATILITY: Record<string, string> = {
    my_household: 's', create_invite_code: 'v', leave_household: 'v',
    set_ai_consent: 'v', my_subscription: 's', my_age_suspension: 's',
  };
  const EARLIER: [string, string][] = [
    ['0001', migrationSql], ['0002', groupsSql], ['0003', aiUsageSql], ['0004', consentSql],
    ['0005', childSql], ['0006', subsSql], ['0007', suspSql],
  ];
  const FREE_NONE = {
    plan: 'free', status: 'none', entitled: false, billing_period: null,
    period_end: null, cancel_at_period_end: false, source: null, is_purchaser: false,
  };
  const NONE = { suspended: false, suspended_at: null, delete_after: null, days_left: null, expired: false, membership: null };
  const GUARD_BLOCK = /^[ \t]*-- \[0008 시작\][^\n]*\n[\s\S]*?^[ \t]*-- \[0008 끝\][^\n]*\n/gm;

  let hSH: string;
  let hSL: string;
  let hSG: string;
  let under14: string;

  const defined = (sql: string) =>
    [...sql.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)/gi)].map((m) => m[1].toLowerCase());
  /** sql 안의 마지막 "create or replace function public.<name>(" 부터 그 뒤 첫 "$$;" 까지. 없으면 null. */
  const defIn = (sql: string, name: string): string | null => {
    const ms = [...sql.matchAll(new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\(`, 'gi'))];
    if (ms.length === 0) return null;
    const start = ms[ms.length - 1].index!;
    const end = sql.indexOf('\n$$;', start);
    return sql.slice(start, end + '\n$$;'.length);
  };
  /** 0001 ~ 0007 중 마지막으로 정의한 파일과 그 정의 */
  const latestDef = (name: string) => {
    let found: { file: string; text: string } | null = null;
    for (const [file, sql] of EARLIER) {
      const text = defIn(sql, name);
      if (text) found = { file, text };
    }
    return found!;
  };
  const norm = (t: string) => t.replace(/\s+/g, ' ').trim();

  const sha = (t: string) => createHash('sha256').update(t).digest('hex');
  const svc = async (sql: string, params: unknown[] = []): Promise<any> =>
    (await asService<{ r: any }>(sql, params))[0].r;
  const suspend = (uid: string) =>
    svc(`select public.mc_age_suspend($1::uuid, true, 'web', now()) as r`, [uid]);
  const isSuspended = (uid: string) => svc(`select public.mc_is_suspended($1::uuid) as r`, [uid]);
  const dropAge = (...ids: string[]) => db.query(`delete from user_age_checks where user_id = any($1::uuid[])`, [ids]);
  const ageRow = async (uid: string) => (await db.query<any>(`select * from user_age_checks where user_id = $1`, [uid])).rows[0];
  const suspRow = async (uid: string) =>
    (await db.query<any>(`select * from user_age_suspensions where user_id = $1`, [uid])).rows[0];
  /** 오류를 잡아 돌려준다(SQLSTATE 확인용). */
  const rpcError = async (uid: string, fn: string, args = ''): Promise<any> => {
    try {
      await rpc(uid, fn, args);
    } catch (e) {
      return e;
    }
    throw new Error(`${fn} did not throw`);
  };
  /** 로그인 없이(auth.uid() null, authenticated 역할) 실행 */
  const noLogin = async (sql: string): Promise<any> => {
    await db.exec('set role authenticated');
    try {
      return (await db.query<any>(sql)).rows[0]?.r;
    } finally {
      await db.exec('reset role');
    }
  };
  /** 보호자 SG 의 확인된 자녀 초대 코드 하나를 만든다. */
  const newChildCode = async (token: string): Promise<{ link: string; code: string }> => {
    const link = (await svc(`select public.mc_child_consent_request($1::uuid, $2, false, 1, $3, 'web') as r`,
      [SG, under14, sha(token)])).link_id;
    await svc(`select public.mc_child_consent_confirm($1) as r`, [sha(token)]);
    const code = (await db.query<any>(`select invite_code from child_links where id = $1`, [link])).rows[0].invite_code;
    return { link, code };
  };
  const snapSH = async () => ({
    members: (await db.query<any>(
      `select user_id, role from household_members where household_id = $1 order by user_id`, [hSH])).rows,
    invite: (await db.query<any>(`select invite_code, invite_expires_at from households where id = $1`, [hSH])).rows[0],
    consents: await consentRow(SO),
    subs: (await db.query<any>(`select status, updated_at from household_subscriptions where household_id = $1`, [hSH])).rows,
  });

  beforeAll(async () => {
    // 앞 구역의 재실행 테스트가 0008 정의를 되돌렸을 수 있으므로 다시 적용한다(재실행 규칙)
    await db.exec(guardSql);
    await addUsers(SO, SM, SL, SN, SG);
    hSH = await makeHousehold(SO, [SM], 'SH집');
    hSL = await makeHousehold(SL, [], 'SL집');
    hSG = await makeHousehold(SG, [], 'SG집');
    // households.created_by 만 남은 사용자(멤버십 없음) → 기존 계정이라 정지할 수 있다
    await db.query(`insert into households (name, created_by) values ('SN집', $1)`, [SN]);
    // 정지 전 상태: SO 의 AI 동의, HSH 초대 코드, HSH 플러스 구독
    expect((await rpc(SO, 'set_ai_consent', `true, 1, 'web'`)).granted).toBe(true);
    expect(await rpc(SO, 'create_invite_code')).toMatch(/^[0-9A-F]{8}$/);
    await svc(`select public.mc_subscription_apply($1::uuid, 'active', 'manual', 'monthly', now() - interval '1 day',
                                                   now() + interval '30 days', false, $2::uuid) as r`, [hSH, SO]);
    expect(await rpc(SO, 'my_subscription')).toMatchObject({ plan: 'plus', entitled: true, is_purchaser: true });
    // 0005 이전부터 쓰던 계정(연령 행 없음) → 정지
    await dropAge(SO, SL, SN);
    for (const uid of [SO, SL, SN]) expect(await suspend(uid)).toMatchObject({ result: 'suspended', already: false });
    under14 = (await db.query<any>(`select to_char(public.mc_kst_day(now()) - interval '10 years', 'YYYY-MM') a`)).rows[0].a;
  });

  it('0008 defines exactly the 6 guarded functions, all already defined in 0001 ~ 0007, and changes no tables', async () => {
    const earlier = new Set(EARLIER.map(([, sql]) => sql).flatMap(defined));
    const mine = defined(guardSql);
    expect([...mine].sort()).toEqual(GUARDED);
    expect(mine.filter((f) => !earlier.has(f))).toEqual([]);
    for (const name of GUARDED) expect({ name, file: latestDef(name).file }).toEqual({ name, file: LATEST[name] });
    expect(guardSql).not.toMatch(/create\s+(table|index|policy|trigger)|alter\s+(table|publication)|drop\s+/i);
  });

  it('privileges, security definer, search_path, volatility, arguments and return type match the original definitions', async () => {
    const attrs = async (sig: string) => (await db.query<any>(
      `select provolatile, prosecdef, proconfig, pg_get_function_arguments(oid) args, pg_get_function_result(oid) result
         from pg_proc where oid = '${sig}'::regprocedure`)).rows[0];
    for (const name of GUARDED) {
      const sig = SIGS[name];
      const r = await db.query<any>(
        `select has_function_privilege('authenticated', '${sig}', 'execute') as auth,
                has_function_privilege('anon', '${sig}', 'execute') as anon,
                exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                         where p.oid = '${sig}'::regprocedure and a.grantee = 0) as public_grant`);
      expect({ name, ...r.rows[0] }).toEqual({ name, auth: true, anon: false, public_grant: false });
      await expect(asAnon(`select ${sig.replace('(boolean, int, text)', '(true, 1)')}`)).rejects.toThrow(/permission denied/);

      const now = await attrs(sig);
      expect({ name, v: now.provolatile, definer: now.prosecdef, config: now.proconfig })
        .toEqual({ name, v: VOLATILITY[name], definer: true, config: ['search_path=public'] });
      // 원본 정의를 트랜잭션 안에서 실행해 본 뒤 되돌린다 → 0008 과 속성이 같아야 한다
      await db.exec('begin');
      let orig: any;
      try {
        await db.exec(latestDef(name).text);
        orig = await attrs(sig);
      } finally {
        await db.exec('rollback');
      }
      expect({ name, ...now }).toEqual({ name, ...orig });
    }
    // 되돌린 뒤에도 0008 정의 그대로
    await expect(rpc(SO, 'my_household')).rejects.toThrow(/age_suspended/);
  });

  it('bodies equal the latest originals once the [0008 시작] ~ [0008 끝] blocks are removed', async () => {
    const ONE = [
      '-- [0008 시작] 7일 정지 중에는 할 수 없다.',
      'if public.mc_is_suspended(auth.uid()) then',
      "raise exception 'age_suspended';",
      'end if;',
      '-- [0008 끝]',
    ].join(' ');
    const BLOCKS: Record<string, string[]> = {
      create_invite_code: [ONE],
      leave_household: [ONE],
      set_ai_consent: [ONE],
      my_household: [[
        '-- [0008 시작] 정지 중이면 가계부 정보를 주지 않는다(가계부가 없으면 지금처럼 null).',
        'if v_result is not null and public.mc_is_suspended(v_uid) then',
        "raise exception 'age_suspended';",
        'end if;',
        '-- [0008 끝]',
      ].join(' ')],
      my_subscription: [[
        '-- [0008 시작] 정지 중이면 가계부가 없는 것으로 답한다(free / none).',
        'if public.mc_is_suspended(v_uid) then',
        'v_uid := null;',
        'end if;',
        '-- [0008 끝]',
      ].join(' ')],
    };
    for (const name of GUARDED) {
      const mine = defIn(guardSql, name)!;
      const orig = latestDef(name).text;
      expect(norm(mine)).not.toEqual(norm(orig));
      let stripped = norm(mine.replace(GUARD_BLOCK, ''));
      if (name === 'my_age_suspension') {
        // membership 키 두 곳(블록 밖, "-- 0008 추가" 표시)도 떼면 0007 본문과 같다
        expect(stripped).toContain(", 'membership', null); -- 0008 추가");
        expect(stripped).toContain(", 'membership', v_membership -- 0008 추가");
        stripped = stripped
          .replace(", 'membership', null); -- 0008 추가", ');')
          .replace(", 'membership', v_membership -- 0008 추가", '');
        expect(mine.match(GUARD_BLOCK)!.length).toBe(2);
      } else {
        expect({ name, blocks: mine.match(GUARD_BLOCK)!.map(norm) }).toEqual({ name, blocks: BLOCKS[name] });
      }
      expect({ name, body: stripped }).toEqual({ name, body: norm(orig) });
    }
  });

  it('suspended with a household: my_household / leave / create_invite_code / set_ai_consent raise age_suspended, nothing changes; my_subscription is free', async () => {
    expect(await isSuspended(SO)).toBe(true);
    const before = await snapSH();
    expect(before.members.length).toBe(2);
    expect(before.invite.invite_code).toMatch(/^[0-9A-F]{8}$/);
    expect(before.consents).toMatchObject([{ version: 1, revoked_at: null }]);

    await expect(rpc(SO, 'my_household')).rejects.toThrow(/age_suspended/);
    await expect(rpc(SO, 'leave_household')).rejects.toThrow(/age_suspended/);
    await expect(rpc(SO, 'create_invite_code')).rejects.toThrow(/age_suspended/);
    await expect(rpc(SO, 'set_ai_consent', `true, 2, 'web'`)).rejects.toThrow(/age_suspended/);
    await expect(rpc(SO, 'set_ai_consent', `false, 1, 'web'`)).rejects.toThrow(/age_suspended/);
    // 인자가 틀려도 정지 확인이 먼저다
    await expect(rpc(SO, 'set_ai_consent', `null, 0, 'web'`)).rejects.toThrow(/age_suspended/);
    // 계약: raise exception → SQLSTATE P0001, 메시지 그대로
    const e = await rpcError(SO, 'my_household');
    expect({ code: e.code, message: e.message }).toEqual({ code: 'P0001', message: 'age_suspended' });
    expect(await snapSH()).toEqual(before);

    // 구독 행(plus)이 있어도 free / none
    expect(await rpc(SO, 'my_subscription')).toEqual(FREE_NONE);
    expect(await rpc(SO, 'my_age_suspension')).toMatchObject({ suspended: true, membership: 'shared' });

    // 같은 가계부의 SM 은 그대로
    const h = await rpc(SM, 'my_household');
    expect(h).toMatchObject({ id: hSH, role: 'member' });
    expect(h.members.map((m: any) => m.user_id).sort()).toEqual([SO, SM].sort());
    expect(await rpc(SM, 'my_subscription')).toMatchObject({ plan: 'plus', status: 'active', entitled: true, is_purchaser: false });
    expect(await rpc(SM, 'my_age_suspension')).toEqual(NONE);
    expect((await rpc(SM, 'set_ai_consent', `true, 1, 'ios'`)).granted).toBe(true);
    const code = await rpc(SM, 'create_invite_code');
    expect(code).toMatch(/^[0-9A-F]{8}$/);
    expect(code).not.toBe(before.invite.invite_code);
    expect(await consentRow(SO)).toEqual(before.consents);
  });

  it('suspended without a household: my_household null, leave_household is a no-op, membership none, writes raise age_suspended', async () => {
    expect(await isSuspended(SN)).toBe(true);
    const count = async () => (await db.query<any>(
      `select (select count(*)::int from household_members where user_id = $1) m,
              (select count(*)::int from households where created_by = $1) h`, [SN])).rows[0];
    const before = await count();
    expect(before).toEqual({ m: 0, h: 1 });
    expect(await rpc(SN, 'my_household')).toBeNull();
    await rpc(SN, 'leave_household'); // 오류 없음
    expect(await count()).toEqual(before);
    expect(await rpc(SN, 'my_age_suspension')).toMatchObject({ suspended: true, membership: 'none' });
    await expect(rpc(SN, 'create_invite_code')).rejects.toThrow(/age_suspended/);
    await expect(rpc(SN, 'set_ai_consent', `true, 1, 'web'`)).rejects.toThrow(/age_suspended/);
    expect(await consentRow(SN)).toEqual([]);
    expect(await rpc(SN, 'my_subscription')).toEqual(FREE_NONE);
  });

  it('my_age_suspension membership: shared / sole / none while suspended, null otherwise', async () => {
    const keys = ['days_left', 'delete_after', 'expired', 'membership', 'suspended', 'suspended_at'];
    for (const [uid, m] of [[SO, 'shared'], [SL, 'sole'], [SN, 'none']] as const) {
      const r = await rpc(uid, 'my_age_suspension');
      expect(Object.keys(r).sort()).toEqual(keys);
      expect({ uid, r }).toMatchObject({ uid, r: { suspended: true, days_left: 7, expired: false, membership: m } });
    }
    for (const uid of [SM, SG]) expect(await rpc(uid, 'my_age_suspension')).toEqual(NONE);
    expect(Object.keys(await rpc(SM, 'my_age_suspension')).sort()).toEqual(keys);
    expect(await noLogin(`select public.my_age_suspension() as r`)).toEqual(NONE);
  });

  it('already-blocked RPCs stay blocked (join / create → age_check_required, guardian RPCs empty / not_found); status RPCs still answer', async () => {
    const codeG: string = await rpc(SG, 'create_invite_code');
    for (const uid of [SO, SN, SL]) {
      await expect(rpc(uid, 'join_household', `$1`, [codeG])).rejects.toThrow(/age_check_required/);
      await expect(rpc(uid, 'create_household', `'x'`)).rejects.toThrow(/age_check_required/);
      expect(await rpc(uid, 'my_children')).toEqual([]);
      await expect(rpc(uid, 'set_child_ai_consent', `gen_random_uuid(), true, 1`)).rejects.toThrow(/not_found/);
      await expect(rpc(uid, 'reissue_child_invite', `gen_random_uuid()`)).rejects.toThrow(/not_found/);
      expect(await rpc(uid, 'my_age_status')).toMatchObject({ status: 'unknown', can_self_confirm: true });
    }
    expect(await rpc(SO, 'my_ai_consent')).toMatchObject({ granted: true, version: 1 });
    expect(await rpc(SN, 'my_ai_consent')).toEqual({ granted: false, version: null, granted_at: null });
    // 가계부는 그대로(SO 는 HSH, SG 가계부에는 SG 만)
    expect((await db.query<any>(`select household_id from household_members where user_id = $1`, [SO])).rows)
      .toEqual([{ household_id: hSH }]);
    expect((await db.query<any>(`select count(*)::int n from household_members where household_id = $1`, [hSG])).rows[0].n).toBe(1);
  });

  it('recovery: confirm_age_14_plus brings every RPC back; a child claim turns the guard into child_not_allowed', async () => {
    expect(await rpc(SO, 'confirm_age_14_plus', `'web'`)).toMatchObject({ status: 'adult' });
    expect(await isSuspended(SO)).toBe(false);
    const h = await rpc(SO, 'my_household');
    expect(Object.keys(h).sort()).toEqual(['id', 'invite_code', 'invite_expires_at', 'members', 'name', 'role']);
    expect(h).toMatchObject({ id: hSH, name: 'SH집', role: 'owner' });
    expect(h.members.length).toBe(2);
    expect(await rpc(SO, 'my_age_suspension')).toEqual(NONE);
    expect(await rpc(SO, 'my_subscription')).toMatchObject({ plan: 'plus', entitled: true, is_purchaser: true });
    expect(await rpc(SO, 'create_invite_code')).toMatch(/^[0-9A-F]{8}$/);
    expect(await rpc(SO, 'set_ai_consent', `false, 1, 'web'`)).toEqual({ granted: false, version: null, granted_at: null });
    expect((await rpc(SO, 'set_ai_consent', `true, 2, 'web'`))).toMatchObject({ granted: true, version: 2 });
    await rpc(SO, 'leave_household');
    expect(await rpc(SO, 'my_household')).toBeNull();
    expect((await rpc(SM, 'my_household')).role).toBe('owner'); // 남은 SM 이 owner 를 이어받는다

    // 정지된 SN 이 유효한 자녀 초대 코드로 자녀가 되면: 정지가 풀리고, 가드 대신 자녀 확인에 걸린다
    const { link, code } = await newChildCode('sn');
    expect(await svc(`select public.mc_child_claim($1::uuid, $2, null, '정지아이') as r`, [SN, code]))
      .toEqual({ ok: true, household_id: hSG, link_id: link });
    expect(await isSuspended(SN)).toBe(false);
    expect(await rpc(SN, 'my_age_suspension')).toEqual(NONE);
    expect((await rpc(SN, 'my_household')).id).toBe(hSG);
    await expect(rpc(SN, 'set_ai_consent', `true, 1, 'web'`)).rejects.toThrow(/child_not_allowed/);
  });

  it('expired and purged (age row false / suspend_expired + suspension row, no membership): my_household null, writes raise age_suspended', async () => {
    const later = `now() + interval '8 days'`;
    expect(await svc(`select public.mc_suspended_purge($1::uuid, false, false, ${later}) as r`, [SL]))
      .toEqual({ purged: true, reason: 'suspend_expired' });
    expect((await countAll(hSL)).households).toBe(0); // 혼자 쓰던 가계부는 지워진다
    expect(await ageRow(SL)).toMatchObject({ is_14_plus: false, source: 'suspend_expired' });
    expect(await suspRow(SL)).toBeDefined();
    expect(await isSuspended(SL)).toBe(true);

    expect(await rpc(SL, 'my_household')).toBeNull();
    // 연령 행이 false 라 0005 확인만으로는 child_not_allowed 였지만, 정지 확인이 먼저다
    await expect(rpc(SL, 'set_ai_consent', `true, 1, 'web'`)).rejects.toThrow(/age_suspended/);
    await expect(rpc(SL, 'set_ai_consent', `false, 1, 'web'`)).rejects.toThrow(/age_suspended/);
    await expect(rpc(SL, 'create_invite_code')).rejects.toThrow(/age_suspended/);
    await rpc(SL, 'leave_household'); // 가계부가 없으면 그냥 끝
    expect(await rpc(SL, 'my_subscription')).toEqual(FREE_NONE);
    expect(await rpc(SL, 'my_age_suspension')).toMatchObject({ suspended: true, membership: 'none' });
    await expect(rpc(SL, 'confirm_age_14_plus', `'web'`)).rejects.toThrow(/child_not_allowed/);
    expect(await consentRow(SL)).toEqual([]);

    await db.query(`delete from auth.users where id = $1`, [SL]);
  });

  it('not suspended: behaviour unchanged (not logged in, child, guardian with children, anon)', async () => {
    // 로그인 없이
    expect(await noLogin(`select public.my_household() as r`)).toBeNull();
    await expect(noLogin(`select public.set_ai_consent(true, 1) as r`)).rejects.toThrow(/not_authenticated/);
    await expect(noLogin(`select public.create_invite_code() as r`)).rejects.toThrow(/not_member/);
    await noLogin(`select public.leave_household() as r`); // 가계부가 없으면 그냥 끝
    expect(await noLogin(`select public.my_subscription() as r`)).toEqual(FREE_NONE);

    // 자녀(SN, 위에서 자녀가 됨)
    await expect(rpc(SN, 'set_ai_consent', `false, 1, 'web'`)).rejects.toThrow(/child_not_allowed/);
    await expect(rpc(SN, 'create_invite_code')).rejects.toThrow(/child_not_allowed/);
    await expect(rpc(SN, 'leave_household')).rejects.toThrow(/child_not_allowed/);
    expect((await rpc(SN, 'my_household')).id).toBe(hSG);
    expect(await rpc(SN, 'my_subscription')).toEqual(FREE_NONE);

    // 열린 자녀가 있는 보호자
    await expect(rpc(SG, 'leave_household')).rejects.toThrow(/guardian_has_children/);
    expect((await rpc(SG, 'my_household')).members.map((m: any) => m.user_id).sort()).toEqual([SG, SN].sort());
    expect(await rpc(SG, 'create_invite_code')).toMatch(/^[0-9A-F]{8}$/);
    expect((await rpc(SG, 'set_ai_consent', `true, 1, 'web'`)).granted).toBe(true);

    // 가계부 없는 성인(SO, 위에서 나감)
    expect(await rpc(SO, 'my_household')).toBeNull();
    await expect(rpc(SO, 'create_invite_code')).rejects.toThrow(/not_member/);
    await rpc(SO, 'leave_household');
    expect(await rpc(SO, 'my_subscription')).toEqual(FREE_NONE);

    // anon 은 여전히 못 부른다
    for (const fn of ['my_household()', 'create_invite_code()', 'leave_household()', 'my_subscription()', 'my_age_suspension()',
      'set_ai_consent(true, 1)']) {
      await expect(asAnon(`select public.${fn}`)).rejects.toThrow(/permission denied/);
    }
  });
});
