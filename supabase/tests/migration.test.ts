import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(join(here, '..', 'migrations', '0001_init.sql'), 'utf8');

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
grant usage on schema public to anon, authenticated;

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
  // 두 번 실행해도 오류가 없어야 한다(재실행 가능).
  await db.exec(migrationSql);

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
      'household_members',
      'monthly_configs',
      'payment_sources',
      'savings_accounts',
      'transactions',
    ]);
    const rls = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity from pg_class
        where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`,
    );
    expect(rls.rows.length).toBe(7);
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
    });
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
    expect(full.payment_sources[0]).toMatchObject({ id: pay, name: '아빠카드', color_hex: '#2E86DE', sort_order: 0 });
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
    for (const t of ['transactions', 'categories', 'payment_sources', 'monthly_configs', 'savings_accounts']) {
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
