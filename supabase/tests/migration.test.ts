import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(join(here, '..', 'migrations', '0001_init.sql'), 'utf8');
const groupsSql = readFileSync(join(here, '..', 'migrations', '0002_groups.sql'), 'utf8');
const aiUsageSql = readFileSync(join(here, '..', 'migrations', '0003_ai_usage.sql'), 'utf8');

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
  // 0001 → 0002 → 0003 을 다시 실행해도 오류가 없어야 한다(재실행 가능).
  await db.exec(migrationSql);
  await db.exec(groupsSql);
  await db.exec(aiUsageSql);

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
    expect(rls.rows.length).toBe(11); // 0003 의 ai_usage 포함 (실시간 발행에는 없음)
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
