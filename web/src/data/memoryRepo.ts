// In-memory Repo for demo mode and tests. Mimics the server: LWW trigger (older client_updated_ms ignored),
// soft delete, pull_changes semantics (null → live rows, since → every row updated after it).

import type {
  CategoryDef,
  GroupBudget,
  HouseholdSetting,
  MonthlyConfig,
  PaymentGroup,
  PaymentSource,
  SavingsAccount,
  Transaction,
} from '../domain'
import type { Household } from './household'
import {
  emptySnapshot,
  RepoError,
  stamp,
  type DataSnapshot,
  type IdTable,
  type PullResult,
  type Repo,
  type UpsertOptions,
} from './repo'

interface Stored<T> {
  item: T
  updatedAt: number
}

type Synced = { clientUpdatedMs: number; deleted: boolean }

class Table<T extends Synced> {
  readonly rows = new Map<string, Stored<T>>()
  constructor(private readonly keyOf: (item: T) => string) {}

  write(item: T, serverTime: number): void {
    const key = this.keyOf(item).toLowerCase()
    const existing = this.rows.get(key)
    if (existing && item.clientUpdatedMs < existing.item.clientUpdatedMs) return // trigger: older write ignored
    this.rows.set(key, { item: { ...item }, updatedAt: serverTime })
  }

  pull(sinceMs: number | null): T[] {
    return [...this.rows.values()]
      .filter((r) => (sinceMs == null ? !r.item.deleted : r.updatedAt > sinceMs))
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .map((r) => ({ ...r.item }))
  }
}

export interface MemoryRepoOptions {
  household?: Household | null
  seed?: Partial<DataSnapshot>
  now?: () => number
  /** Artificial latency in ms (demo). */
  latencyMs?: number
}

export interface MemoryRepo extends Repo {
  /** Makes every following write (and pull) fail until set back to false. Tests / offline simulation. */
  setFailing(failing: boolean): void
  readonly tables: {
    transactions: Table<Transaction>
    categories: Table<CategoryDef>
    payment_sources: Table<PaymentSource>
    monthly_configs: Table<MonthlyConfig>
    savings_accounts: Table<SavingsAccount>
    payment_groups: Table<PaymentGroup>
    group_budgets: Table<GroupBudget>
    household_settings: Table<HouseholdSetting>
  }
}

export function createMemoryRepo(options: MemoryRepoOptions = {}): MemoryRepo {
  const now = options.now ?? Date.now
  let household = options.household ?? null
  let failing = false
  let lastServerTime = 0
  const serverTime = () => (lastServerTime = Math.max(now(), lastServerTime + 1))

  const tables = {
    transactions: new Table<Transaction>((t) => t.id),
    categories: new Table<CategoryDef>((c) => c.id),
    payment_sources: new Table<PaymentSource>((p) => p.id),
    monthly_configs: new Table<MonthlyConfig>((m) => m.yearMonth),
    savings_accounts: new Table<SavingsAccount>((s) => s.id),
    payment_groups: new Table<PaymentGroup>((g) => g.id),
    group_budgets: new Table<GroupBudget>((b) => `${b.groupId}|${b.yearMonth}`),
    household_settings: new Table<HouseholdSetting>((s) => s.key),
  }

  const seed = { ...emptySnapshot(), ...options.seed }
  const seedTime = serverTime()
  seed.transactions.forEach((t) => tables.transactions.write(t, seedTime))
  seed.categories.forEach((c) => tables.categories.write(c, seedTime))
  seed.paymentSources.forEach((p) => tables.payment_sources.write(p, seedTime))
  seed.monthlyConfigs.forEach((m) => tables.monthly_configs.write(m, seedTime))
  seed.savingsAccounts.forEach((s) => tables.savings_accounts.write(s, seedTime))
  seed.paymentGroups.forEach((g) => tables.payment_groups.write(g, seedTime))
  seed.groupBudgets.forEach((b) => tables.group_budgets.write(b, seedTime))
  seed.householdSettings.forEach((s) => tables.household_settings.write(s, seedTime))

  async function gate(): Promise<void> {
    if (options.latencyMs) await new Promise((r) => setTimeout(r, options.latencyMs))
    if (failing) throw new RepoError('network error (simulated)')
  }

  function requireHousehold(hid: string): void {
    if (!household || household.id !== hid.toLowerCase()) throw new RepoError('not_member')
  }

  async function upsertInto<T extends Synced>(
    table: Table<T>,
    hid: string,
    items: readonly T[],
    options?: UpsertOptions,
  ): Promise<T[]> {
    await gate()
    requireHousehold(hid)
    const stamped = options?.keepStamps ? items.map((item) => ({ ...item })) : stamp(items, now())
    const time = serverTime()
    stamped.forEach((item) => table.write(item, time))
    return stamped
  }

  const memberSelf = { userId: 'demo-user', displayName: '나', email: null, role: 'owner' as const }

  return {
    kind: 'memory',
    tables,
    setFailing(value) {
      failing = value
    },

    async myHousehold() {
      await gate()
      return household
    },
    async createHousehold(name) {
      await gate()
      if (household) throw new RepoError('already_member')
      household = {
        id: '00000000-0000-4000-8000-00000000d3e0',
        name: name.trim() || '우리 가계부',
        role: 'owner',
        inviteCode: null,
        inviteExpiresAt: null,
        members: [memberSelf],
      }
      return household
    },
    async joinHousehold(code) {
      await gate()
      if (!household || household.inviteCode !== code.trim().toUpperCase()) throw new RepoError('invalid_code')
      return household
    },
    async createInviteCode() {
      await gate()
      if (!household) throw new RepoError('not_member')
      const code = Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0')
      household = {
        ...household,
        inviteCode: code,
        inviteExpiresAt: new Date(now() + 7 * 24 * 3600 * 1000).toISOString(),
      }
      return code
    },
    async leaveHousehold() {
      await gate()
      household = null
    },

    async pullChanges(sinceMs): Promise<PullResult | null> {
      await gate()
      if (!household) return null
      return {
        householdId: household.id,
        serverTimeMs: serverTime(),
        transactions: tables.transactions.pull(sinceMs),
        categories: tables.categories.pull(sinceMs),
        paymentSources: tables.payment_sources.pull(sinceMs),
        monthlyConfigs: tables.monthly_configs.pull(sinceMs),
        savingsAccounts: tables.savings_accounts.pull(sinceMs),
        paymentGroups: tables.payment_groups.pull(sinceMs),
        groupBudgets: tables.group_budgets.pull(sinceMs),
        householdSettings: tables.household_settings.pull(sinceMs),
      }
    },

    upsertTransactions: (hid, items, options) => upsertInto(tables.transactions, hid, items, options),
    upsertCategories: (hid, items) => upsertInto(tables.categories, hid, items),
    upsertPaymentSources: (hid, items) => upsertInto(tables.payment_sources, hid, items),
    upsertMonthlyConfigs: (hid, items) => upsertInto(tables.monthly_configs, hid, items),
    upsertSavingsAccounts: (hid, items) => upsertInto(tables.savings_accounts, hid, items),
    upsertPaymentGroups: (hid, items) => upsertInto(tables.payment_groups, hid, items),
    upsertGroupBudgets: (hid, items) => upsertInto(tables.group_budgets, hid, items),
    upsertHouseholdSettings: (hid, items) => upsertInto(tables.household_settings, hid, items),

    async softDelete(table: IdTable, hid, ids, minMs) {
      await gate()
      requireHousehold(hid)
      const ms = Math.max(now(), minMs ?? 0)
      const time = serverTime()
      const target = tables[table] as unknown as Table<Synced & { id: string }>
      for (const id of ids) {
        const row = target.rows.get(id.toLowerCase())
        if (row) target.write({ ...row.item, deleted: true, clientUpdatedMs: ms }, time)
      }
      return ms
    },
  }
}
