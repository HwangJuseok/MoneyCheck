// App store (zustand vanilla). Created by createAppStore(deps) so tests can inject a memory repo.
// UI code uses the singleton in appStore.ts.

import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Session } from '@supabase/supabase-js'
import {
  addMonths,
  ALL_GROUP_KEY,
  BUDGET_PERIOD_BASIS_KEY,
  UNGROUPED_BUDGET_KEY,
  DEFAULT_BUDGET,
  DEFAULT_SALARY_DAY,
  effectiveGroupKey,
  newId,
  nextPaletteColor,
  planRecurring,
  pruneHiddenKeys,
  tabChipKeys,
  toggleAllInTab,
  toggleHiddenKey,
  type BudgetPeriodBasis,
  type CategoryDef,
  type CategoryKind,
  type GroupBudget,
  type HouseholdSetting,
  type MonthlyConfig,
  type PaymentGroup,
  type PaymentSource,
  type SavingsAccount,
  type SavingsKind,
  type Transaction,
  type TransactionType,
} from '../domain'
import { householdErrorMessage, type Household } from './household'
import { KEY_OF, mergeSnapshot, replaceByKey, type ItemOf, type ListKey } from './merge'
import {
  HIDDEN_KEYS_STORAGE_KEY,
  loadHiddenKeys,
  loadPrefs,
  loadSelectedGroupKey,
  PREF_KEYS,
  saveHiddenKeys,
  savePref,
  saveSelectedGroupKey,
  SELECTED_GROUP_KEY_STORAGE_KEY,
  type Prefs,
} from './prefs'
import { emptySnapshot, nextStampMs, type DataSnapshot, type IdTable, type PullResult, type Repo } from './repo'
import { readJson, removeKeysWithPrefix, writeJson, type KeyValueStorage } from './storage'

// ---------------------------------------------------------------------------
// Types

export type AppMode = 'supabase' | 'demo' | 'unconfigured'
export type AuthState = 'unknown' | 'signedOut' | 'signedIn'
export type SyncStatus = 'loading' | 'ready' | 'offline' | 'error'

/** Sheet router. `null` = no sheet open. */
export type Sheet =
  | {
      kind: 'form'
      txId?: string
      /** 'yyyy-MM-dd' preset for a new transaction */
      date?: string
      /** New transaction starts with 반복 on (settings 반복 관리 "반복 내역 추가"). Ignored when editing. */
      recurring?: true
    }
  | { kind: 'list' }
  | { kind: 'graph' }
  | { kind: 'search' }
  | { kind: 'settings'; page?: string }
  | { kind: 'ocr' }

/** Desktop right panel tabs. */
export type RightTab = 'day' | 'month' | 'graph'

export interface Toast {
  id: number
  message: string
  kind: 'error' | 'info'
}

export interface TransactionDraft {
  id?: string
  occurredOn: string
  type: TransactionType
  amount: number
  category: string
  memo?: string
  paymentSourceId?: string | null
  isRecurring?: boolean
}

export type TransactionPatch = Partial<Omit<Transaction, 'id' | 'householdId' | 'clientUpdatedMs' | 'deleted'>>

export interface CategoryInput {
  name: string
  iconName: string
  kind: CategoryKind
  colorHex?: string | null
}

export interface PaymentSourceInput {
  name: string
  colorHex?: string
  /** Group (lowercase uuid) or null = no group. Changing it moves the source to the end (sortOrder = max + 1). */
  groupId?: string | null
}

export interface PaymentGroupInput {
  name: string
  colorHex?: string
  /** Default monthly budget, 0 = not set. */
  defaultBudget?: number
}

export interface SavingsInput {
  name: string
  kind: SavingsKind
  amount: number
}

export interface AppState extends DataSnapshot {
  mode: AppMode
  auth: AuthState
  session: Session | null
  household: Household | null
  /** True once my_household() answered for the current session. */
  householdChecked: boolean
  status: SyncStatus
  error: string | null
  lastServerTimeMs: number | null

  prefs: Prefs
  hiddenPaymentSourceKeys: string[]
  /**
   * Stored group tab ("all" or a lowercase group uuid). May name a group not loaded yet / deleted: read
   * it through effectiveGroupKey (useSelectedGroupKey) for display.
   */
  selectedGroupKey: string
  currentDate: Date
  selectedDate: Date
  sheet: Sheet | null
  rightTab: RightTab
  toasts: Toast[]
}

export interface AppActions {
  // session / household
  setSession(session: Session | null): void
  enterDemo(household: Household): Promise<void>
  loadHousehold(): Promise<void>
  createHousehold(name: string): Promise<boolean>
  joinHousehold(code: string): Promise<boolean>
  createInviteCode(): Promise<string | null>
  leaveHousehold(): Promise<boolean>
  reset(): void

  // sync
  loadData(): Promise<void>
  pull(): Promise<void>
  applyRemote(changes: Partial<DataSnapshot>): void
  runRecurring(): Promise<void>

  // transactions
  addTransactions(drafts: readonly TransactionDraft[]): Promise<Transaction[] | null>
  updateTransaction(id: string, patch: TransactionPatch): Promise<boolean>
  deleteTransaction(id: string): Promise<boolean>
  setRecurring(id: string, isRecurring: boolean): Promise<boolean>

  // categories
  addCategory(input: CategoryInput): Promise<CategoryDef | null>
  updateCategory(id: string, patch: Partial<CategoryInput & { sortOrder: number }>): Promise<boolean>
  deleteCategory(id: string): Promise<boolean>

  // payment sources
  addPaymentSource(input: PaymentSourceInput): Promise<PaymentSource | null>
  updatePaymentSource(id: string, patch: Partial<PaymentSourceInput & { sortOrder: number }>): Promise<boolean>
  deletePaymentSource(id: string): Promise<boolean>
  reorderPaymentSources(orderedIds: readonly string[]): Promise<boolean>

  // groups (그룹)
  addPaymentGroup(input: PaymentGroupInput): Promise<PaymentGroup | null>
  updatePaymentGroup(id: string, patch: Partial<PaymentGroupInput & { sortOrder: number }>): Promise<boolean>
  /** Soft delete. Sources keep their group_id (read as "no group"). The tab falls back to "all". */
  deletePaymentGroup(id: string): Promise<boolean>
  reorderPaymentGroups(orderedIds: readonly string[]): Promise<boolean>
  /** Month budget of a group; null clears the override (row kept with budget null, never deleted). */
  setGroupMonthBudget(groupId: string, yearMonth: string, budget: number | null): Promise<boolean>
  /** Household-wide budget period basis (household_settings 'budget_period_basis'). */
  setBudgetPeriodBasis(basis: BudgetPeriodBasis): Promise<boolean>
  /** "그룹 없는 지출" budget (household_settings 'ungrouped_budget', whole won, 0 = not set). */
  setUngroupedBudget(budget: number): Promise<boolean>

  // savings
  addSavingsAccount(input: SavingsInput): Promise<SavingsAccount | null>
  updateSavingsAccount(id: string, patch: Partial<SavingsInput>): Promise<boolean>
  deleteSavingsAccount(id: string): Promise<boolean>

  // monthly config
  setMonthlyConfig(yearMonth: string, patch: { budget?: number; salaryDay?: number }): Promise<boolean>

  // bulk import (backup restore merge): upserts the given rows as they are, then runs recurring generation
  importRows(rows: Partial<DataSnapshot>): Promise<boolean>

  // UI
  setCurrentDate(date: Date): void
  setSelectedDate(date: Date): void
  /** Calendar tap: selects the day and moves to its month when it is outside the current month. */
  selectDay(date: Date): void
  moveMonth(delta: number): void
  goToday(): void
  /** Group tab tap: "all" or a group id. Persisted per device; an unknown group selects "all". */
  selectGroupTab(key: string): void
  /**
   * Chip tap: adds / removes only that key in the one hidden set (other tabs' keys are kept). Hiding the
   * last visible chip keeps everything hidden (contract §4).
   */
  toggleSourceKey(key: string): void
  /** "전체" chip tap in the current tab: none of the tab's chips hidden → hide them all; otherwise show them. */
  toggleAllSources(): void
  showAllSources(): void
  openSheet(sheet: Sheet): void
  closeSheet(): void
  setRightTab(tab: RightTab): void
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void
  showToast(message: string, kind?: Toast['kind']): void
  dismissToast(id: number): void
}

export type AppStore = AppState & AppActions

export interface StoreDeps {
  repo: Repo
  storage: KeyValueStorage
  mode: AppMode
  now?: () => number
  today?: () => Date
  /** navigator.onLine; used to tell 'offline' from 'error'. */
  isOnline?: () => boolean
  /**
   * Debounce (ms) of the light pull run after successful writes, so a server row that won LWW over our
   * write (newer client_updated_ms) comes back. null = off. Default: 1000 for Supabase, off for memory.
   */
  postWritePullDelayMs?: number | null
}

// ---------------------------------------------------------------------------
// Cache (fast first paint)

const CACHE_VERSION = 2
const LAST_HOUSEHOLD_KEY = 'mc.cache.lastHousehold'
const cacheKey = (hid: string) => `mc.cache.v${CACHE_VERSION}.${hid}`
const CACHE_PREFIX = 'mc.cache.'

/**
 * Removes the 가계부 data this browser keeps for the signed-in account (user decision: logging out /
 * leaving removes it from the device): every "mc.cache." key (snapshots + last household) and the
 * payment-source filter / group tab / last used source, which belong to that 가계부. Device prefs (theme, font,
 * calendar start weekday, yearly total) stay.
 */
export function clearAccountData(storage: KeyValueStorage): void {
  removeKeysWithPrefix(storage, CACHE_PREFIX)
  try {
    storage.removeItem(HIDDEN_KEYS_STORAGE_KEY)
    storage.removeItem(SELECTED_GROUP_KEY_STORAGE_KEY)
    storage.removeItem(PREF_KEYS.lastPaymentSourceID)
  } catch {
    // best effort
  }
}

interface CachedSnapshot extends DataSnapshot {
  version: number
  serverTimeMs: number | null
}

interface CachedHousehold {
  userId: string | null
  household: Household
}

export const WRITE_FAILED_MESSAGE = '저장하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.'
export const HOUSEHOLD_MISMATCH_MESSAGE = '가계부 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'

let toastSeq = 0

function maxSortOrder(items: readonly { sortOrder: number; deleted: boolean }[]): number {
  return items.filter((i) => !i.deleted).reduce((max, i) => Math.max(max, i.sortOrder), -1)
}

/** Data lists of a cached snapshot (lists missing in the cache → empty). */
function cachedLists(snap: Partial<DataSnapshot>): DataSnapshot {
  return {
    transactions: snap.transactions ?? [],
    categories: snap.categories ?? [],
    paymentSources: snap.paymentSources ?? [],
    monthlyConfigs: snap.monthlyConfigs ?? [],
    savingsAccounts: snap.savingsAccounts ?? [],
    paymentGroups: snap.paymentGroups ?? [],
    groupBudgets: snap.groupBudgets ?? [],
    householdSettings: snap.householdSettings ?? [],
  }
}

export function createAppStore(deps: StoreDeps): StoreApi<AppStore> {
  const { repo, storage, mode } = deps
  const now = deps.now ?? Date.now
  const today = deps.today ?? (() => new Date())
  const isOnline = deps.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false)
  const postWritePullDelayMs =
    deps.postWritePullDelayMs !== undefined ? deps.postWritePullDelayMs : repo.kind === 'supabase' ? 1000 : null

  const initialToday = today()

  return createStore<AppStore>()((set, get) => {
    let recurringRunning = false
    let recurringAgain = false
    let postWritePullTimer: ReturnType<typeof setTimeout> | null = null
    /** Household whose pull disagreed with the current one and is being re-checked (loop guard). */
    let householdRecheck: string | null = null
    /** Rows of in-flight writes; a full pull keeps them (LWW) so optimistic edits do not flicker away. */
    const pending: { [K in ListKey]: Set<ItemOf<K>> } = {
      transactions: new Set(),
      categories: new Set(),
      paymentSources: new Set(),
      monthlyConfigs: new Set(),
      savingsAccounts: new Set(),
      paymentGroups: new Set(),
      groupBudgets: new Set(),
      householdSettings: new Set(),
    }

    const hid = (): string | null => get().household?.id ?? null

    const saveCache = () => {
      const s = get()
      if (!s.household) return
      const cached: CachedSnapshot = {
        version: CACHE_VERSION,
        serverTimeMs: s.lastServerTimeMs,
        ...snapshotOf(s),
      }
      writeJson(storage, cacheKey(s.household.id), cached)
    }

    const saveHousehold = (household: Household | null) => {
      if (!household) {
        storage.removeItem(LAST_HOUSEHOLD_KEY)
        return
      }
      const cached: CachedHousehold = { userId: get().session?.user.id ?? null, household }
      writeJson(storage, LAST_HOUSEHOLD_KEY, cached)
    }

    const toast = (message: string, kind: Toast['kind'] = 'error') => {
      toastSeq += 1
      set((s) => ({ toasts: [...s.toasts, { id: toastSeq, message, kind }] }))
    }

    const failStatus = (error: unknown) => {
      if (!isOnline()) set({ status: 'offline', error: null })
      else set({ status: 'error', error: error instanceof Error ? error.message : String(error) })
    }

    const setHiddenKeys = (keys: readonly string[]) => {
      set({ hiddenPaymentSourceKeys: [...keys] })
      saveHiddenKeys(storage, keys)
    }

    /** Drops hidden keys of payment sources that no longer exist, once the data came from the server. */
    const pruneStaleHiddenKeys = () => {
      const s = get()
      if (s.lastServerTimeMs == null || s.hiddenPaymentSourceKeys.length === 0) return
      const next = pruneHiddenKeys(s.hiddenPaymentSourceKeys, s.paymentSources)
      if (next !== s.hiddenPaymentSourceKeys) setHiddenKeys(next)
    }

    const setSelectedGroupKey = (key: string) => {
      set({ selectedGroupKey: key })
      saveSelectedGroupKey(storage, key)
    }

    /** Falls back to the "all" tab when the selected group was deleted / is gone, once data came from the server. */
    const resetStaleGroupTab = () => {
      const s = get()
      if (s.lastServerTimeMs == null || s.selectedGroupKey === ALL_GROUP_KEY) return
      if (effectiveGroupKey(s.selectedGroupKey, s.paymentGroups) === ALL_GROUP_KEY) setSelectedGroupKey(ALL_GROUP_KEY)
    }

    /** Removes the previous account / household's device data (cache, filter, group tab, last used source). */
    const dropAccountData = () => {
      clearAccountData(storage)
      set({
        hiddenPaymentSourceKeys: [],
        selectedGroupKey: ALL_GROUP_KEY,
        prefs: { ...get().prefs, lastPaymentSourceID: null },
      })
    }

    /** Light pull shortly after successful writes (debounced): returns server rows that beat ours (LWW). */
    const schedulePostWritePull = () => {
      if (postWritePullDelayMs == null) return
      if (postWritePullTimer) clearTimeout(postWritePullTimer)
      postWritePullTimer = setTimeout(() => {
        postWritePullTimer = null
        if (get().household && get().lastServerTimeMs != null) void get().pull()
      }, postWritePullDelayMs)
    }

    /**
     * The pull answered for another household than the current one (joined / switched on another device):
     * re-read the membership instead of mixing the two households' data. Returns true when handled.
     */
    const householdMismatch = async (householdId: string, result: PullResult): Promise<boolean> => {
      if (result.householdId.toLowerCase() === householdId.toLowerCase()) return false
      if (householdRecheck === householdId) {
        // my_household() still says the old one: do not loop, keep the local data as it is.
        failStatus(new Error(HOUSEHOLD_MISMATCH_MESSAGE))
        return true
      }
      householdRecheck = householdId
      try {
        await get().loadHousehold()
      } finally {
        householdRecheck = null
      }
      return true
    }

    /**
     * Optimistic write: puts `items` into the store, sends them, then LWW-merges the stamped copies the
     * repo returns. On failure, rows that still hold our optimistic copy are reverted and a toast shown.
     */
    async function commit<K extends ListKey>(
      key: K,
      items: ItemOf<K>[],
      send: (householdId: string, items: ItemOf<K>[]) => Promise<ItemOf<K>[]>,
    ): Promise<boolean> {
      const householdId = hid()
      if (!householdId || items.length === 0) return items.length === 0
      const keyOf = KEY_OF[key] as (item: ItemOf<K>) => string
      const list = () => get()[key] as ItemOf<K>[]
      const before = new Map(items.map((item) => [keyOf(item), list().find((x) => keyOf(x) === keyOf(item))]))
      // Monotonic LWW stamps: always above the row being replaced, even when this clock is behind.
      items = items.map((item) => {
        const prevMs = before.get(keyOf(item))?.clientUpdatedMs
        const ms = nextStampMs(item.clientUpdatedMs, prevMs)
        return ms === item.clientUpdatedMs ? item : ({ ...item, clientUpdatedMs: ms } as ItemOf<K>)
      })
      set({ [key]: replaceByKey(list(), items, keyOf) } as Partial<AppStore>)
      const inFlight = pending[key] as Set<ItemOf<K>>
      items.forEach((item) => inFlight.add(item))
      try {
        const saved = await send(householdId, items)
        if (hid() !== householdId) return true
        set(mergeSnapshot(snapshotOf(get()), { [key]: saved }) as Partial<AppStore>)
        if (get().status === 'offline' || get().status === 'error') set({ status: 'ready', error: null })
        if (key === 'paymentSources') pruneStaleHiddenKeys()
        if (key === 'paymentGroups') resetStaleGroupTab()
        saveCache()
        schedulePostWritePull()
        return true
      } catch {
        if (hid() !== householdId) return false
        const optimistic = new Set(items)
        let next = list()
        for (const [k, prev] of before) {
          const current = next.find((x) => keyOf(x) === k)
          if (!current || !optimistic.has(current)) continue // changed again meanwhile; keep newer
          next = prev ? next.map((x) => (keyOf(x) === k ? prev : x)) : next.filter((x) => keyOf(x) !== k)
        }
        set({ [key]: next } as Partial<AppStore>)
        toast(WRITE_FAILED_MESSAGE)
        return false
      } finally {
        items.forEach((item) => inFlight.delete(item))
      }
    }

    async function softDelete<K extends 'transactions' | 'categories' | 'paymentSources' | 'savingsAccounts' | 'paymentGroups'>(
      key: K,
      table: IdTable,
      id: string,
    ): Promise<boolean> {
      const lower = id.toLowerCase()
      const current = (get()[key] as ItemOf<K>[]).find((x) => x.id.toLowerCase() === lower)
      if (!current || current.deleted) return false
      const deleted = { ...current, deleted: true, clientUpdatedMs: nextStampMs(now(), current.clientUpdatedMs) } as ItemOf<K>
      return commit(key, [deleted], async (householdId, items) => {
        const ms = await repo.softDelete(table, householdId, [lower], items[0].clientUpdatedMs)
        return items.map((item) => ({ ...item, clientUpdatedMs: ms }))
      })
    }

    const findTx = (id: string) => get().transactions.find((t) => t.id.toLowerCase() === id.toLowerCase())

    const applyPull = (result: PullResult, full: boolean) => {
      const merged = full
        ? // Full pull = the server's live rows, plus in-flight local writes when they are newer.
          mergeSnapshot(snapshotOf(result), {
            transactions: [...pending.transactions],
            categories: [...pending.categories],
            paymentSources: [...pending.paymentSources],
            monthlyConfigs: [...pending.monthlyConfigs],
            savingsAccounts: [...pending.savingsAccounts],
            paymentGroups: [...pending.paymentGroups],
            groupBudgets: [...pending.groupBudgets],
            householdSettings: [...pending.householdSettings],
          })
        : mergeSnapshot(snapshotOf(get()), snapshotOf(result))
      set({ ...merged, lastServerTimeMs: result.serverTimeMs, status: 'ready', error: null })
      pruneStaleHiddenKeys()
      resetStaleGroupTab()
      saveCache()
    }

    return {
      ...emptySnapshot(),
      mode,
      auth: mode === 'supabase' ? 'unknown' : 'signedOut',
      session: null,
      household: null,
      householdChecked: false,
      status: 'loading',
      error: null,
      lastServerTimeMs: null,
      prefs: loadPrefs(storage),
      hiddenPaymentSourceKeys: loadHiddenKeys(storage),
      selectedGroupKey: loadSelectedGroupKey(storage),
      currentDate: initialToday,
      selectedDate: initialToday,
      sheet: null,
      rightTab: 'day',
      toasts: [],

      // ----- session / household -----

      setSession(session) {
        const prevUser = get().session?.user.id ?? null
        const nextUser = session?.user.id ?? null
        set({ session, auth: session ? 'signedIn' : 'signedOut' })
        if (prevUser !== null && prevUser !== nextUser) {
          // Signed out (or another account signed in): drop the previous account's 가계부 data.
          // Not on initial load (prevUser is null then), so the cached first paint still works.
          dropAccountData()
        } else if (nextUser !== null && prevUser !== nextUser) {
          // First session of this page: data left by another account whose session ended without an
          // explicit logout (expired / revoked) must not show up for this one.
          const cached = readJson<CachedHousehold>(storage, LAST_HOUSEHOLD_KEY)
          if (cached && cached.userId !== nextUser) dropAccountData()
        }
        if (prevUser !== nextUser) {
          set({ ...emptySnapshot(), household: null, householdChecked: false, lastServerTimeMs: null, status: 'loading' })
          if (session) {
            // Fast first paint from the last household of this user.
            const cached = readJson<CachedHousehold>(storage, LAST_HOUSEHOLD_KEY)
            if (cached && cached.userId === nextUser) {
              set({ household: cached.household })
              const snap = readJson<CachedSnapshot>(storage, cacheKey(cached.household.id))
              if (snap && snap.version === CACHE_VERSION) set(cachedLists(snap))
            }
          }
        }
      },

      async enterDemo(household) {
        set({ auth: 'signedIn', household, householdChecked: true })
        await get().loadData()
      },

      async loadHousehold() {
        try {
          const household = await repo.myHousehold()
          const previous = get().household?.id ?? null
          const changed = household?.id !== previous
          if (changed) {
            // Moved to another household (or removed): the old one's cache / filter must not linger.
            if (previous !== null) dropAccountData()
            set({ ...emptySnapshot(), lastServerTimeMs: null, status: 'loading' })
          }
          set({ household, householdChecked: true })
          saveHousehold(household)
          if (household) await get().loadData()
        } catch (error) {
          set({ householdChecked: get().household != null })
          failStatus(error)
        }
      },

      async createHousehold(name) {
        try {
          const household = await repo.createHousehold(name)
          set({ household, householdChecked: true, ...emptySnapshot(), lastServerTimeMs: null, status: 'loading' })
          saveHousehold(household)
          await get().loadData()
          return true
        } catch (error) {
          toast(householdErrorMessage(error))
          return false
        }
      },

      async joinHousehold(code) {
        try {
          const household = await repo.joinHousehold(code)
          set({ household, householdChecked: true, ...emptySnapshot(), lastServerTimeMs: null, status: 'loading' })
          saveHousehold(household)
          await get().loadData()
          return true
        } catch (error) {
          toast(householdErrorMessage(error))
          return false
        }
      },

      async createInviteCode() {
        try {
          const code = await repo.createInviteCode()
          const household = await repo.myHousehold()
          if (household) {
            set({ household })
            saveHousehold(household)
          }
          return code
        } catch (error) {
          toast(householdErrorMessage(error))
          return null
        }
      },

      async leaveHousehold() {
        try {
          await repo.leaveHousehold()
          clearAccountData(storage)
          set({
            ...emptySnapshot(),
            household: null,
            householdChecked: true,
            lastServerTimeMs: null,
            sheet: null,
            hiddenPaymentSourceKeys: [],
            selectedGroupKey: ALL_GROUP_KEY,
            prefs: { ...get().prefs, lastPaymentSourceID: null },
          })
          return true
        } catch (error) {
          toast(householdErrorMessage(error))
          return false
        }
      },

      reset() {
        set({
          ...emptySnapshot(),
          session: null,
          auth: mode === 'supabase' ? 'signedOut' : get().auth,
          household: null,
          householdChecked: false,
          lastServerTimeMs: null,
          status: 'loading',
          error: null,
          sheet: null,
        })
      },

      // ----- sync -----

      async loadData() {
        const householdId = hid()
        if (!householdId) return
        if (get().transactions.length === 0) {
          const snap = readJson<CachedSnapshot>(storage, cacheKey(householdId))
          if (snap && snap.version === CACHE_VERSION) set(cachedLists(snap))
        }
        try {
          const result = await repo.pullChanges(null)
          if (hid() !== householdId) return
          if (!result) {
            set({ household: null, householdChecked: true, ...emptySnapshot() })
            saveHousehold(null)
            return
          }
          if (await householdMismatch(householdId, result)) return
          applyPull(result, true)
          await get().runRecurring()
        } catch (error) {
          failStatus(error)
        }
      },

      async pull() {
        const householdId = hid()
        if (!householdId) return
        const since = get().lastServerTimeMs
        if (since == null) return get().loadData()
        try {
          const result = await repo.pullChanges(since - 10_000)
          if (hid() !== householdId) return
          if (!result) {
            set({ household: null, householdChecked: true, ...emptySnapshot() })
            saveHousehold(null)
            return
          }
          if (await householdMismatch(householdId, result)) return
          applyPull(result, false)
          await get().runRecurring()
        } catch (error) {
          failStatus(error)
        }
      },

      applyRemote(changes) {
        set(mergeSnapshot(snapshotOf(get()), changes) as Partial<AppStore>)
        if (changes.paymentSources?.length) pruneStaleHiddenKeys()
        if (changes.paymentGroups?.length) resetStaleGroupTab()
        saveCache()
      },

      async runRecurring() {
        if (recurringRunning) {
          recurringAgain = true
          return
        }
        recurringRunning = true
        try {
          do {
            recurringAgain = false
            const plan = planRecurring(get().transactions, today())
            if (plan.upserts.length === 0) break
            // Automatic changes keep their low stamps (previous + 1, new rows 1; contract §5) so they never
            // win last-write-wins over a real edit made elsewhere. commit()'s monotonic restamp keeps them.
            const ok = await commit('transactions', plan.upserts, (householdId, items) =>
              repo.upsertTransactions(householdId, items, { keepStamps: true }),
            )
            if (!ok) break
          } while (recurringAgain)
        } finally {
          recurringRunning = false
        }
      },

      // ----- transactions -----

      async addTransactions(drafts) {
        const householdId = hid()
        if (!householdId || drafts.length === 0) return null
        const ms = now()
        const created: Transaction[] = drafts.map((d) => ({
          id: (d.id ?? newId()).toLowerCase(),
          householdId,
          occurredOn: d.occurredOn,
          type: d.type,
          amount: Math.max(0, d.amount),
          category: d.category,
          memo: d.memo ?? '',
          paymentSourceId: d.paymentSourceId ? d.paymentSourceId.toLowerCase() : null,
          isRecurring: d.isRecurring ?? false,
          isAppliedRecurring: false,
          recurringSeriesId: null,
          deleted: false,
          clientUpdatedMs: ms,
        }))
        const last = created[created.length - 1].paymentSourceId
        if (last) get().setPref('lastPaymentSourceID', last)
        const ok = await commit('transactions', created, repo.upsertTransactions)
        if (!ok) return null
        if (created.some((t) => t.isRecurring)) await get().runRecurring()
        return created.map((t) => findTx(t.id) ?? t)
      },

      async updateTransaction(id, patch) {
        const current = findTx(id)
        if (!current || current.deleted) return false
        const next: Transaction = {
          ...current,
          ...patch,
          paymentSourceId:
            patch.paymentSourceId === undefined
              ? current.paymentSourceId
              : patch.paymentSourceId
                ? patch.paymentSourceId.toLowerCase()
                : null,
          clientUpdatedMs: now(),
        }
        if (patch.paymentSourceId) get().setPref('lastPaymentSourceID', patch.paymentSourceId.toLowerCase())
        const ok = await commit('transactions', [next], repo.upsertTransactions)
        if (ok && (current.isRecurring || next.isRecurring)) await get().runRecurring()
        return ok
      },

      deleteTransaction(id) {
        return softDelete('transactions', 'transactions', id)
      },

      async setRecurring(id, isRecurring) {
        const current = findTx(id)
        if (!current || current.deleted) return false
        // Turning on makes this row a template; turning off ends the series (contract §4).
        const patch: TransactionPatch = isRecurring ? { isRecurring: true, isAppliedRecurring: false } : { isRecurring: false }
        return get().updateTransaction(id, patch)
      },

      // ----- categories -----

      async addCategory(input) {
        const item: CategoryDef = {
          id: newId(),
          name: input.name.trim(),
          iconName: input.iconName,
          kind: input.kind,
          colorHex: input.colorHex ?? null,
          sortOrder: maxSortOrder(get().categories) + 1,
          deleted: false,
          clientUpdatedMs: now(),
        }
        const ok = await commit('categories', [item], repo.upsertCategories)
        return ok ? (get().categories.find((c) => c.id === item.id) ?? item) : null
      },

      async updateCategory(id, patch) {
        const current = get().categories.find((c) => c.id === id.toLowerCase())
        if (!current || current.deleted) return false
        const next: CategoryDef = {
          ...current,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim() : current.name,
          colorHex: patch.colorHex !== undefined ? patch.colorHex : current.colorHex,
          clientUpdatedMs: now(),
        }
        return commit('categories', [next], repo.upsertCategories)
      },

      deleteCategory(id) {
        return softDelete('categories', 'categories', id)
      },

      // ----- payment sources -----

      async addPaymentSource(input) {
        const live = get().paymentSources.filter((p) => !p.deleted)
        const item: PaymentSource = {
          id: newId(),
          name: input.name.trim(),
          colorHex: input.colorHex ?? nextPaletteColor(live.length),
          sortOrder: maxSortOrder(get().paymentSources) + 1,
          groupId: input.groupId ? input.groupId.toLowerCase() : null,
          deleted: false,
          clientUpdatedMs: now(),
        }
        const ok = await commit('paymentSources', [item], repo.upsertPaymentSources)
        return ok ? (get().paymentSources.find((p) => p.id === item.id) ?? item) : null
      },

      async updatePaymentSource(id, patch) {
        const current = get().paymentSources.find((p) => p.id === id.toLowerCase())
        if (!current || current.deleted) return false
        const currentGroup = current.groupId ? current.groupId.toLowerCase() : null
        const groupId = patch.groupId === undefined ? currentGroup : patch.groupId ? patch.groupId.toLowerCase() : null
        // Moving into / out of a group puts the source at the end (GROUPS_PLAN §4), unless an order is given.
        const sortOrder =
          patch.sortOrder ?? (groupId !== currentGroup ? maxSortOrder(get().paymentSources) + 1 : current.sortOrder)
        const next: PaymentSource = {
          ...current,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim() : current.name,
          colorHex: patch.colorHex ?? current.colorHex,
          groupId,
          sortOrder,
          clientUpdatedMs: now(),
        }
        return commit('paymentSources', [next], repo.upsertPaymentSources)
      },

      async deletePaymentSource(id) {
        const ok = await softDelete('paymentSources', 'payment_sources', id)
        if (ok) {
          const key = id.toLowerCase()
          const hidden = get().hiddenPaymentSourceKeys
          if (hidden.includes(key)) setHiddenKeys(hidden.filter((k) => k !== key))
        }
        return ok
      },

      async reorderPaymentSources(orderedIds) {
        const ms = now()
        const byId = new Map(get().paymentSources.map((p) => [p.id, p]))
        const changed: PaymentSource[] = []
        orderedIds.forEach((id, index) => {
          const p = byId.get(id.toLowerCase())
          if (p && !p.deleted && p.sortOrder !== index) changed.push({ ...p, sortOrder: index, clientUpdatedMs: ms })
        })
        return commit('paymentSources', changed, repo.upsertPaymentSources)
      },

      // ----- groups -----

      async addPaymentGroup(input) {
        const live = get().paymentGroups.filter((g) => !g.deleted)
        const item: PaymentGroup = {
          id: newId(),
          name: input.name.trim(),
          colorHex: input.colorHex ?? nextPaletteColor(live.length),
          sortOrder: maxSortOrder(get().paymentGroups) + 1,
          defaultBudget: Math.max(0, input.defaultBudget ?? 0),
          deleted: false,
          clientUpdatedMs: now(),
        }
        const ok = await commit('paymentGroups', [item], repo.upsertPaymentGroups)
        return ok ? (get().paymentGroups.find((g) => g.id === item.id) ?? item) : null
      },

      async updatePaymentGroup(id, patch) {
        const current = get().paymentGroups.find((g) => g.id === id.toLowerCase())
        if (!current || current.deleted) return false
        const next: PaymentGroup = {
          ...current,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim() : current.name,
          colorHex: patch.colorHex ?? current.colorHex,
          defaultBudget: patch.defaultBudget !== undefined ? Math.max(0, patch.defaultBudget) : current.defaultBudget,
          clientUpdatedMs: now(),
        }
        return commit('paymentGroups', [next], repo.upsertPaymentGroups)
      },

      async deletePaymentGroup(id) {
        const ok = await softDelete('paymentGroups', 'payment_groups', id)
        if (ok && get().selectedGroupKey === id.toLowerCase()) setSelectedGroupKey(ALL_GROUP_KEY)
        return ok
      },

      async reorderPaymentGroups(orderedIds) {
        const ms = now()
        const byId = new Map(get().paymentGroups.map((g) => [g.id, g]))
        const changed: PaymentGroup[] = []
        orderedIds.forEach((id, index) => {
          const g = byId.get(id.toLowerCase())
          if (g && !g.deleted && g.sortOrder !== index) changed.push({ ...g, sortOrder: index, clientUpdatedMs: ms })
        })
        return commit('paymentGroups', changed, repo.upsertPaymentGroups)
      },

      async setGroupMonthBudget(groupId, yearMonth, budget) {
        const key = groupId.toLowerCase()
        const current = get().groupBudgets.find((b) => b.groupId === key && b.yearMonth === yearMonth)
        const next: GroupBudget = {
          groupId: key,
          yearMonth,
          budget: budget == null || !Number.isFinite(budget) ? null : Math.max(0, budget),
          deleted: false,
          clientUpdatedMs: now(),
        }
        if (current && !current.deleted && current.budget === next.budget) return true
        return commit('groupBudgets', [next], repo.upsertGroupBudgets)
      },

      async setBudgetPeriodBasis(basis) {
        const next: HouseholdSetting = { key: BUDGET_PERIOD_BASIS_KEY, value: basis, deleted: false, clientUpdatedMs: now() }
        return commit('householdSettings', [next], repo.upsertHouseholdSettings)
      },

      async setUngroupedBudget(budget) {
        const value = String(Number.isFinite(budget) ? Math.max(0, Math.round(budget)) : 0)
        const current = get().householdSettings.find((s) => s.key === UNGROUPED_BUDGET_KEY)
        if (current && !current.deleted && current.value === value) return true
        const next: HouseholdSetting = { key: UNGROUPED_BUDGET_KEY, value, deleted: false, clientUpdatedMs: now() }
        return commit('householdSettings', [next], repo.upsertHouseholdSettings)
      },

      // ----- savings -----

      async addSavingsAccount(input) {
        const item: SavingsAccount = {
          id: newId(),
          name: input.name.trim(),
          kind: input.kind,
          amount: input.amount,
          deleted: false,
          clientUpdatedMs: now(),
        }
        const ok = await commit('savingsAccounts', [item], repo.upsertSavingsAccounts)
        return ok ? (get().savingsAccounts.find((s) => s.id === item.id) ?? item) : null
      },

      async updateSavingsAccount(id, patch) {
        const current = get().savingsAccounts.find((s) => s.id === id.toLowerCase())
        if (!current || current.deleted) return false
        const next: SavingsAccount = {
          ...current,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim() : current.name,
          clientUpdatedMs: now(),
        }
        return commit('savingsAccounts', [next], repo.upsertSavingsAccounts)
      },

      deleteSavingsAccount(id) {
        return softDelete('savingsAccounts', 'savings_accounts', id)
      },

      // ----- monthly config -----

      async setMonthlyConfig(yearMonth, patch) {
        const current = get().monthlyConfigs.find((m) => m.yearMonth === yearMonth && !m.deleted)
        const next: MonthlyConfig = {
          yearMonth,
          budget: patch.budget ?? current?.budget ?? DEFAULT_BUDGET,
          salaryDay: Math.min(31, Math.max(1, Math.trunc(patch.salaryDay ?? current?.salaryDay ?? DEFAULT_SALARY_DAY))),
          deleted: false,
          clientUpdatedMs: now(),
        }
        return commit('monthlyConfigs', [next], repo.upsertMonthlyConfigs)
      },

      // ----- bulk import -----

      async importRows(rows) {
        // Referenced rows first (groups → sources → …) so a row never points at one that failed to save.
        let ok = true
        if (rows.paymentGroups?.length) ok = (await commit('paymentGroups', rows.paymentGroups, repo.upsertPaymentGroups)) && ok
        if (rows.paymentSources?.length) ok = (await commit('paymentSources', rows.paymentSources, repo.upsertPaymentSources)) && ok
        if (rows.categories?.length) ok = (await commit('categories', rows.categories, repo.upsertCategories)) && ok
        if (rows.savingsAccounts?.length) ok = (await commit('savingsAccounts', rows.savingsAccounts, repo.upsertSavingsAccounts)) && ok
        if (rows.monthlyConfigs?.length) ok = (await commit('monthlyConfigs', rows.monthlyConfigs, repo.upsertMonthlyConfigs)) && ok
        if (rows.transactions?.length) {
          ok = (await commit('transactions', rows.transactions, repo.upsertTransactions)) && ok
          await get().runRecurring()
        }
        // Same order as the iOS push (GROUPS_PLAN §5): group budgets and household settings last.
        if (rows.groupBudgets?.length) ok = (await commit('groupBudgets', rows.groupBudgets, repo.upsertGroupBudgets)) && ok
        if (rows.householdSettings?.length) {
          ok = (await commit('householdSettings', rows.householdSettings, repo.upsertHouseholdSettings)) && ok
        }
        return ok
      },

      // ----- UI -----

      setCurrentDate(date) {
        set({ currentDate: date })
      },
      setSelectedDate(date) {
        set({ selectedDate: date })
      },
      selectDay(date) {
        const { currentDate } = get()
        const sameMonth = date.getFullYear() === currentDate.getFullYear() && date.getMonth() === currentDate.getMonth()
        set(sameMonth ? { selectedDate: date } : { selectedDate: date, currentDate: date })
      },
      moveMonth(delta) {
        set({ currentDate: addMonths(get().currentDate, delta) })
      },
      goToday() {
        const t = today()
        set({ currentDate: t, selectedDate: t })
      },
      selectGroupTab(key) {
        setSelectedGroupKey(effectiveGroupKey(key, get().paymentGroups))
      },
      toggleSourceKey(key) {
        // Only this key changes in the one hidden set: keys of other tabs (and of chips not shown now) stay.
        // A chip's key is in the set exactly when the chip shows as hidden, so a tap is never a no-op.
        setHiddenKeys([...toggleHiddenKey(new Set(get().hiddenPaymentSourceKeys), key.toLowerCase())])
      },
      toggleAllSources() {
        const s = get()
        const tabKeys = tabChipKeys(s.transactions, s.paymentSources, s.paymentGroups, s.selectedGroupKey)
        setHiddenKeys(toggleAllInTab(s.hiddenPaymentSourceKeys, tabKeys))
      },
      showAllSources() {
        setHiddenKeys([])
      },
      openSheet(sheet) {
        set({ sheet })
      },
      closeSheet() {
        set({ sheet: null })
      },
      setRightTab(tab) {
        set({ rightTab: tab })
      },
      setPref(key, value) {
        set((s) => ({ prefs: { ...s.prefs, [key]: value } }))
        savePref(storage, key, value)
      },
      showToast(message, kind = 'info') {
        toast(message, kind)
      },
      dismissToast(id) {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
      },
    }
  })
}

export function snapshotOf(s: DataSnapshot): DataSnapshot {
  return {
    transactions: s.transactions,
    categories: s.categories,
    paymentSources: s.paymentSources,
    monthlyConfigs: s.monthlyConfigs,
    savingsAccounts: s.savingsAccounts,
    paymentGroups: s.paymentGroups,
    groupBudgets: s.groupBudgets,
    householdSettings: s.householdSettings,
  }
}
