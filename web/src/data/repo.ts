// Data access. `Repo` has a Supabase implementation (below) and an in-memory one (memoryRepo.ts, demo / tests).

import {
  categoryFromRow,
  categoryToRow,
  groupBudgetFromRow,
  groupBudgetToRow,
  householdSettingFromRow,
  householdSettingToRow,
  monthlyConfigFromRow,
  monthlyConfigToRow,
  paymentSourceFromRow,
  paymentSourceToRow,
  paymentGroupFromRow,
  paymentGroupToRow,
  savingsAccountFromRow,
  savingsAccountToRow,
  transactionFromRow,
  transactionToRow,
  type CategoryDef,
  type GroupBudget,
  type HouseholdSetting,
  type MonthlyConfig,
  type PaymentGroup,
  type PaymentSource,
  type SavingsAccount,
  type Transaction,
} from '../domain'
import * as households from './household'
import type { Household } from './household'
import { getSupabase } from './supabase'

export const DATA_TABLES = [
  'transactions',
  'categories',
  'payment_sources',
  'monthly_configs',
  'savings_accounts',
  'payment_groups',
  'group_budgets',
  'household_settings',
] as const
export type DataTable = (typeof DATA_TABLES)[number]
/**
 * Tables keyed by (household_id, id) (soft delete). monthly_configs, group_budgets (budget null instead of
 * deleting) and household_settings are not.
 */
export type IdTable = Exclude<DataTable, 'monthly_configs' | 'group_budgets' | 'household_settings'>

export interface DataSnapshot {
  transactions: Transaction[]
  categories: CategoryDef[]
  paymentSources: PaymentSource[]
  monthlyConfigs: MonthlyConfig[]
  savingsAccounts: SavingsAccount[]
  paymentGroups: PaymentGroup[]
  groupBudgets: GroupBudget[]
  householdSettings: HouseholdSetting[]
}

export interface PullResult extends DataSnapshot {
  householdId: string
  serverTimeMs: number
}

export function emptySnapshot(): DataSnapshot {
  return {
    transactions: [],
    categories: [],
    paymentSources: [],
    monthlyConfigs: [],
    savingsAccounts: [],
    paymentGroups: [],
    groupBudgets: [],
    householdSettings: [],
  }
}

export interface UpsertOptions {
  /**
   * Send the items with their own clientUpdatedMs instead of raising them to now(). For automatic
   * changes (recurring generation, contract §5) that must not win last-write-wins over real edits.
   */
  keepStamps?: boolean
}

export interface Repo {
  readonly kind: 'supabase' | 'memory'

  myHousehold(): Promise<Household | null>
  createHousehold(name: string): Promise<Household>
  joinHousehold(code: string): Promise<Household>
  createInviteCode(): Promise<string>
  leaveHousehold(): Promise<void>

  /** null → all live rows; a value → every row changed after it (deleted included). null result: no household. */
  pullChanges(sinceMs: number | null): Promise<PullResult | null>

  // Upserts stamp client_updated_ms = max(now(), item's clientUpdatedMs) and return the stamped models.
  // upsertTransactions with { keepStamps: true } sends the items' own stamps unchanged.
  upsertTransactions(householdId: string, items: readonly Transaction[], options?: UpsertOptions): Promise<Transaction[]>
  upsertCategories(householdId: string, items: readonly CategoryDef[]): Promise<CategoryDef[]>
  upsertPaymentSources(householdId: string, items: readonly PaymentSource[]): Promise<PaymentSource[]>
  upsertMonthlyConfigs(householdId: string, items: readonly MonthlyConfig[]): Promise<MonthlyConfig[]>
  upsertSavingsAccounts(householdId: string, items: readonly SavingsAccount[]): Promise<SavingsAccount[]>
  upsertPaymentGroups(householdId: string, items: readonly PaymentGroup[]): Promise<PaymentGroup[]>
  /** on_conflict (household_id, group_id, year_month). Rows are never deleted: budget null = no override. */
  upsertGroupBudgets(householdId: string, items: readonly GroupBudget[]): Promise<GroupBudget[]>
  /** on_conflict (household_id, key). */
  upsertHouseholdSettings(householdId: string, items: readonly HouseholdSetting[]): Promise<HouseholdSetting[]>

  /**
   * Soft delete: update {deleted: true, client_updated_ms}. The ms used is max(now(), minMs) so it stays
   * above the row's previous stamp even when this device's clock is behind. Returns the ms used.
   */
  softDelete(table: IdTable, householdId: string, ids: readonly string[], minMs?: number): Promise<number>
}

/**
 * Monotonic LWW stamp for a write over a row last stamped `previousMs`: now, or previousMs + 1 when the
 * clock is behind (clock skew between devices), so a local edit never loses to the version it replaces.
 */
export function nextStampMs(nowMs: number, previousMs: number | null | undefined): number {
  return previousMs == null ? nowMs : Math.max(nowMs, previousMs + 1)
}

/** Stamps every item with max(ms, its own clientUpdatedMs) (never lowers a stamp the store already raised). */
export function stamp<T extends { clientUpdatedMs: number }>(items: readonly T[], ms: number): T[] {
  return items.map((item) => ({ ...item, clientUpdatedMs: Math.max(ms, item.clientUpdatedMs) }))
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object') : []
}

/** pull_changes() JSON → domain models. */
export function parsePullResult(json: unknown): PullResult | null {
  if (!json || typeof json !== 'object') return null
  const o = json as Record<string, unknown>
  if (typeof o.household_id !== 'string') return null
  return {
    householdId: o.household_id.toLowerCase(),
    serverTimeMs: Number(o.server_time_ms) || Date.now(),
    transactions: rows(o.transactions).map(transactionFromRow),
    categories: rows(o.categories).map(categoryFromRow),
    paymentSources: rows(o.payment_sources).map(paymentSourceFromRow),
    monthlyConfigs: rows(o.monthly_configs).map(monthlyConfigFromRow),
    savingsAccounts: rows(o.savings_accounts).map(savingsAccountFromRow),
    // Missing before the 0002 migration: empty lists.
    paymentGroups: rows(o.payment_groups).map(paymentGroupFromRow),
    groupBudgets: rows(o.group_budgets).map(groupBudgetFromRow),
    householdSettings: rows(o.household_settings).map(householdSettingFromRow),
  }
}

const CHUNK = 200

export class RepoError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RepoError'
  }
}

export function createSupabaseRepo(now: () => number = Date.now): Repo {
  async function upsert(table: DataTable, payload: object[], onConflict: string): Promise<void> {
    const supabase = getSupabase()
    for (let i = 0; i < payload.length; i += CHUNK) {
      const { error } = await supabase
        .from(table)
        .upsert(payload.slice(i, i + CHUNK), { onConflict, ignoreDuplicates: false, defaultToNull: false })
      if (error) throw new RepoError(error.message)
    }
  }

  return {
    kind: 'supabase',
    myHousehold: households.myHousehold,
    createHousehold: households.createHousehold,
    joinHousehold: households.joinHousehold,
    createInviteCode: households.createInviteCode,
    leaveHousehold: households.leaveHousehold,

    async pullChanges(sinceMs) {
      const { data, error } = await getSupabase().rpc('pull_changes', {
        p_since_ms: sinceMs == null ? null : Math.trunc(sinceMs),
      })
      if (error) throw new RepoError(error.message)
      return parsePullResult(data)
    },

    async upsertTransactions(hid, items, options) {
      const stamped = options?.keepStamps ? [...items] : stamp(items, now())
      await upsert('transactions', stamped.map((t) => transactionToRow(t, hid)), 'household_id,id')
      return stamped
    },
    async upsertCategories(hid, items) {
      const stamped = stamp(items, now())
      await upsert('categories', stamped.map((c) => categoryToRow(c, hid)), 'household_id,id')
      return stamped
    },
    async upsertPaymentSources(hid, items) {
      const stamped = stamp(items, now())
      await upsert('payment_sources', stamped.map((p) => paymentSourceToRow(p, hid)), 'household_id,id')
      return stamped
    },
    async upsertMonthlyConfigs(hid, items) {
      const stamped = stamp(items, now())
      await upsert('monthly_configs', stamped.map((m) => monthlyConfigToRow(m, hid)), 'household_id,year_month')
      return stamped
    },
    async upsertSavingsAccounts(hid, items) {
      const stamped = stamp(items, now())
      await upsert('savings_accounts', stamped.map((s) => savingsAccountToRow(s, hid)), 'household_id,id')
      return stamped
    },
    async upsertPaymentGroups(hid, items) {
      const stamped = stamp(items, now())
      await upsert('payment_groups', stamped.map((g) => paymentGroupToRow(g, hid)), 'household_id,id')
      return stamped
    },
    async upsertGroupBudgets(hid, items) {
      const stamped = stamp(items, now())
      await upsert('group_budgets', stamped.map((b) => groupBudgetToRow(b, hid)), 'household_id,group_id,year_month')
      return stamped
    },
    async upsertHouseholdSettings(hid, items) {
      const stamped = stamp(items, now())
      await upsert('household_settings', stamped.map((s) => householdSettingToRow(s, hid)), 'household_id,key')
      return stamped
    },

    async softDelete(table, hid, ids, minMs) {
      const ms = Math.max(now(), minMs ?? 0)
      if (ids.length === 0) return ms
      const supabase = getSupabase()
      const lower = ids.map((id) => id.toLowerCase())
      for (let i = 0; i < lower.length; i += CHUNK) {
        const { error } = await supabase
          .from(table)
          .update({ deleted: true, client_updated_ms: ms })
          .eq('household_id', hid.toLowerCase())
          .in('id', lower.slice(i, i + CHUNK))
        if (error) throw new RepoError(error.message)
      }
      return ms
    },
  }
}
