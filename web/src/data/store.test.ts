import { describe, expect, it } from 'vitest'
import { makeTx } from '../domain/testUtils'
import { makeDate, occurrenceId, type PaymentGroup, type PaymentSource, type Transaction } from '../domain'
import type { Household } from './household'
import { createMemoryRepo, type MemoryRepoOptions } from './memoryRepo'
import { mergeLww } from './merge'
import { HIDDEN_KEYS_STORAGE_KEY, SELECTED_GROUP_KEY_STORAGE_KEY } from './prefs'
import type { Session } from './auth'
import { createMemoryStorage, removeKeysWithPrefix } from './storage'
import type { PullResult, Repo } from './repo'
import { clearAccountData, createAppStore, HOUSEHOLD_MISMATCH_MESSAGE, WRITE_FAILED_MESSAGE } from './store'

const HID = '00000000-0000-4000-8000-0000000000aa'
const household: Household = { id: HID, name: '테스트', role: 'owner', inviteCode: null, inviteExpiresAt: null, members: [] }

function setup(options: MemoryRepoOptions = {}, today: () => Date = () => makeDate(2026, 12, 7)) {
  let clock = 1_000_000
  const now = () => ++clock
  const repo = createMemoryRepo({ household, now, ...options })
  const storage = createMemoryStorage()
  const store = createAppStore({
    repo,
    storage,
    mode: 'demo',
    now,
    today,
    isOnline: () => true,
  })
  return { repo, storage, store, now }
}

const tx = (over: Partial<Transaction> = {}) => makeTx({ householdId: HID, clientUpdatedMs: 1, ...over })

const source = (id: string, name: string, sortOrder = 0): PaymentSource => ({
  id,
  name,
  colorHex: '#FF6B6B',
  sortOrder,
  deleted: false,
  clientUpdatedMs: 1,
})

describe('mergeLww', () => {
  const keyOf = (x: { id: string }) => x.id
  it('applies newer and equal rows, ignores older ones, appends unknown ones', () => {
    const local = [
      { id: 'a', clientUpdatedMs: 10, v: 'local-a' },
      { id: 'b', clientUpdatedMs: 10, v: 'local-b' },
      { id: 'c', clientUpdatedMs: 10, v: 'local-c' },
    ]
    const merged = mergeLww(
      local,
      [
        { id: 'a', clientUpdatedMs: 11, v: 'remote-a' },
        { id: 'b', clientUpdatedMs: 9, v: 'remote-b' },
        { id: 'c', clientUpdatedMs: 10, v: 'remote-c' },
        { id: 'd', clientUpdatedMs: 1, v: 'remote-d' },
      ],
      keyOf,
    )
    expect(merged.map((x) => x.v)).toEqual(['remote-a', 'local-b', 'remote-c', 'remote-d'])
  })

  it('returns the same array when there is nothing incoming', () => {
    const local = [{ id: 'a', clientUpdatedMs: 1 }]
    expect(mergeLww(local, [], keyOf)).toBe(local)
  })
})

describe('memory repo', () => {
  it('ignores writes older than the stored row (server trigger)', async () => {
    let ms = 100
    const repo = createMemoryRepo({ household, now: () => ms })
    await repo.upsertTransactions(HID, [tx({ id: 'x', memo: 'new' })])
    ms = 50
    await repo.upsertTransactions(HID, [tx({ id: 'x', memo: 'old' })])
    const pulled = await repo.pullChanges(null)
    expect(pulled?.transactions.find((t) => t.id === 'x')?.memo).toBe('new')
  })

  it('returns deleted rows only for incremental pulls', async () => {
    const repo = createMemoryRepo({ household, seed: { transactions: [tx({ id: 'x' })] } })
    const first = await repo.pullChanges(null)
    await repo.softDelete('transactions', HID, ['x'])
    expect((await repo.pullChanges(null))?.transactions).toHaveLength(0)
    const delta = await repo.pullChanges(first!.serverTimeMs)
    expect(delta?.transactions[0]).toMatchObject({ id: 'x', deleted: true })
  })
})

describe('app store', () => {
  it('loads data and runs planRecurring, upserting generated occurrences', async () => {
    const template = tx({ id: '11111111-2222-3333-4444-555555555555', occurredOn: '2026-11-30', isRecurring: true, type: '고정 지출' })
    const { store, repo } = setup({ seed: { transactions: [template] } })
    await store.getState().enterDemo(household)

    const state = store.getState()
    expect(state.status).toBe('ready')
    const dec = occurrenceId(template.id, '2026-12')
    const jan = occurrenceId(template.id, '2027-01')
    expect(dec).toBe('3a5e1ac8-d4f8-53a2-99b8-6f1b98f96b17')
    const byId = new Map(state.transactions.map((t) => [t.id, t]))
    expect(byId.get(dec)?.occurredOn).toBe('2026-12-30')
    expect(byId.get(jan)?.occurredOn).toBe('2027-01-30')
    expect(byId.get(template.id)?.isAppliedRecurring).toBe(true)

    // Persisted to the repo too.
    const server = await repo.pullChanges(null)
    expect(server?.transactions.map((t) => t.id).sort()).toEqual([template.id, dec, jan].sort())

    // Running again is a no-op.
    const before = store.getState().transactions
    await store.getState().runRecurring()
    expect(store.getState().transactions).toBe(before)
  })

  it('setRecurring turns a row into a template and generates the following months', async () => {
    const row = tx({ id: '22222222-2222-4222-8222-222222222222', occurredOn: '2026-12-31' })
    const { store } = setup({ seed: { transactions: [row] } })
    await store.getState().enterDemo(household)
    expect(store.getState().transactions).toHaveLength(1)

    expect(await store.getState().setRecurring(row.id, true)).toBe(true)
    const jan = store.getState().transactions.find((t) => t.id === occurrenceId(row.id, '2027-01'))
    expect(jan?.occurredOn).toBe('2027-01-31')
    expect(jan?.recurringSeriesId).toBe(row.id)
  })

  it('reverts an optimistic add on failure and shows a toast', async () => {
    const { store, repo } = setup()
    await store.getState().enterDemo(household)
    repo.setFailing(true)

    const pendingAdd = store.getState().addTransactions([
      { occurredOn: '2026-12-07', type: '지출', amount: 5000, category: '식비', memo: '점심' },
    ])
    // Optimistic: visible immediately.
    expect(store.getState().transactions.some((t) => t.memo === '점심')).toBe(true)

    expect(await pendingAdd).toBeNull()
    expect(store.getState().transactions.some((t) => t.memo === '점심')).toBe(false)
    expect(store.getState().toasts.at(-1)?.message).toBe(WRITE_FAILED_MESSAGE)
  })

  it('reverts an optimistic update and delete on failure', async () => {
    const row = tx({ id: 'row-1', memo: '원래' })
    const { store, repo } = setup({ seed: { transactions: [row] } })
    await store.getState().enterDemo(household)
    repo.setFailing(true)

    expect(await store.getState().updateTransaction('row-1', { memo: '바꿈' })).toBe(false)
    expect(store.getState().transactions[0].memo).toBe('원래')

    expect(await store.getState().deleteTransaction('row-1')).toBe(false)
    expect(store.getState().transactions[0].deleted).toBe(false)

    repo.setFailing(false)
    expect(await store.getState().deleteTransaction('row-1')).toBe(true)
    expect(store.getState().transactions[0].deleted).toBe(true)
    expect((await repo.pullChanges(null))?.transactions).toHaveLength(0)
  })

  it('stamps client_updated_ms on writes', async () => {
    const { store, repo } = setup()
    await store.getState().enterDemo(household)
    const created = await store.getState().addTransactions([
      { occurredOn: '2026-12-07', type: '수입', amount: 1, category: '월급' },
    ])
    const stored = repo.tables.transactions.rows.get(created![0].id)
    expect(stored?.item.clientUpdatedMs).toBeGreaterThan(1_000_000)
    expect(store.getState().transactions[0].clientUpdatedMs).toBe(stored?.item.clientUpdatedMs)
  })

  it('applies remote rows last-writer-wins', async () => {
    const row = tx({ id: 'row-1', memo: 'v1', clientUpdatedMs: 100 })
    const { store } = setup({ seed: { transactions: [row] } })
    await store.getState().enterDemo(household)

    store.getState().applyRemote({ transactions: [{ ...row, memo: 'older', clientUpdatedMs: 50 }] })
    expect(store.getState().transactions[0].memo).toBe('v1')

    store.getState().applyRemote({ transactions: [{ ...row, memo: 'newer', clientUpdatedMs: 150 }] })
    expect(store.getState().transactions[0].memo).toBe('newer')

    store.getState().applyRemote({ transactions: [{ ...row, deleted: true, clientUpdatedMs: 200 }] })
    expect(store.getState().transactions[0].deleted).toBe(true)
  })

  it('incremental pull merges changes made by another device', async () => {
    const row = tx({ id: 'row-1', memo: 'v1' })
    const { store, repo } = setup({ seed: { transactions: [row] } })
    await store.getState().enterDemo(household)

    await repo.upsertTransactions(HID, [{ ...row, memo: 'from phone' }])
    await repo.upsertTransactions(HID, [tx({ id: 'row-2', memo: 'new' })])
    await store.getState().pull()

    const memos = store.getState().transactions.map((t) => t.memo).sort()
    expect(memos).toEqual(['from phone', 'new'])
  })

  describe('recurring writes never win over real edits (contract §5)', () => {
    const T = 'aaaaaaaa-1111-4111-8111-111111111111'
    // A template whose next occurrence (2027-02) is outside the window until "today" moves into January.
    const template = () => tx({ id: T, occurredOn: '2027-01-10', isRecurring: true, recurringSeriesId: T, memo: 'local' })
    const feb = occurrenceId(T, '2027-02')

    function setupMovingToday() {
      let day = makeDate(2026, 12, 7)
      const env = setup({ seed: { transactions: [template()] } }, () => day)
      return { ...env, moveTo: (d: Date) => (day = d) }
    }

    it('a stale local template change does not overwrite a newer edit on the server', async () => {
      const { store, repo, moveTo } = setupMovingToday()
      await store.getState().enterDemo(household)
      expect(store.getState().transactions).toHaveLength(1)

      // Another device edits the template (stamped with its current time); this store has not pulled yet.
      const [phone] = await repo.upsertTransactions(HID, [{ ...template(), memo: 'phone' }])
      moveTo(makeDate(2027, 1, 5))
      await store.getState().runRecurring()

      // Local: marked applied with previous + 1, new occurrence with 1.
      const local = new Map(store.getState().transactions.map((t) => [t.id, t]))
      expect(local.get(T)).toMatchObject({ isAppliedRecurring: true, clientUpdatedMs: 2 })
      expect(local.get(feb)).toMatchObject({ clientUpdatedMs: 1, memo: 'local' })
      // Server: the user's edit survived; the generated occurrence was stored.
      expect(repo.tables.transactions.rows.get(T)?.item).toMatchObject({ memo: 'phone', isAppliedRecurring: false })
      expect(repo.tables.transactions.rows.get(T)?.item.clientUpdatedMs).toBe(phone.clientUpdatedMs)
      expect(repo.tables.transactions.rows.get(feb)?.item.clientUpdatedMs).toBe(1)

      // After the next pull the store takes the server's template and marks it applied over it (ms + 1).
      await store.getState().pull()
      const server = repo.tables.transactions.rows.get(T)?.item
      expect(server).toMatchObject({ memo: 'phone', isAppliedRecurring: true, clientUpdatedMs: phone.clientUpdatedMs + 1 })
      expect(store.getState().transactions.find((t) => t.id === T)).toMatchObject({ memo: 'phone', isAppliedRecurring: true })
    })

    it('a generated occurrence (ms 1) does not overwrite an existing server row with the same id', async () => {
      const { store, repo, moveTo } = setupMovingToday()
      await store.getState().enterDemo(household)

      // Another device already generated February and the user edited it; this store does not have it yet.
      const edited = tx({ id: feb, occurredOn: '2027-02-10', isRecurring: true, recurringSeriesId: T, memo: 'phone edit', amount: 999 })
      const [phone] = await repo.upsertTransactions(HID, [edited])
      moveTo(makeDate(2027, 1, 5))
      await store.getState().runRecurring()

      expect(store.getState().transactions.find((t) => t.id === feb)?.clientUpdatedMs).toBe(1)
      const server = repo.tables.transactions.rows.get(feb)?.item
      expect(server).toMatchObject({ memo: 'phone edit', amount: 999, clientUpdatedMs: phone.clientUpdatedMs })
      // The template had no newer edit, so marking it applied (1 + 1) went through.
      expect(repo.tables.transactions.rows.get(T)?.item).toMatchObject({ isAppliedRecurring: true, clientUpdatedMs: 2 })

      await store.getState().pull()
      expect(store.getState().transactions.find((t) => t.id === feb)).toMatchObject({ memo: 'phone edit', amount: 999 })
    })
  })

  it('toggles payment-source chips, persists hidden keys and keeps all hidden', async () => {
    const a = source('aaaaaaaa-0000-4000-8000-000000000001', '아빠카드', 0)
    const b = source('aaaaaaaa-0000-4000-8000-000000000002', '내카드', 1)
    const { store, storage } = setup({
      seed: { paymentSources: [a, b], transactions: [tx({ paymentSourceId: a.id }), tx({ paymentSourceId: null })] },
    })
    await store.getState().enterDemo(household)

    store.getState().toggleSourceKey(a.id)
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([a.id])
    expect(JSON.parse(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)!)).toEqual([a.id])

    // Turning off the last chip individually keeps everything hidden.
    store.getState().toggleSourceKey(b.id)
    store.getState().toggleSourceKey('unassigned')
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([a.id, b.id, 'unassigned'])
    expect(JSON.parse(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)!)).toEqual([a.id, b.id, 'unassigned'])

    // "전체" with anything hidden → show all; with nothing hidden → hide every chip.
    store.getState().toggleAllSources()
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
    store.getState().toggleAllSources()
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([a.id, b.id, 'unassigned'])
    store.getState().toggleAllSources()
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
    store.getState().toggleSourceKey(b.id)
    store.getState().toggleAllSources()
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
  })

  it('toggles from what the chips show and prunes hidden keys of deleted sources', async () => {
    const a = source('aaaaaaaa-0000-4000-8000-000000000001', '아빠카드', 0)
    const b = source('aaaaaaaa-0000-4000-8000-000000000002', '내카드', 1)
    const gone = 'aaaaaaaa-0000-4000-8000-0000000000ff'
    const storage = createMemoryStorage()
    // Stale key of a source deleted elsewhere, plus every live chip hidden.
    storage.setItem(HIDDEN_KEYS_STORAGE_KEY, JSON.stringify([gone, a.id, b.id]))
    const repo = createMemoryRepo({ household, seed: { paymentSources: [a, b], transactions: [tx({ paymentSourceId: a.id })] } })
    const store = createAppStore({ repo, storage, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    await store.getState().enterDemo(household)

    // Pruned after the first pull: the stale key is gone, the live ones stay (still all hidden).
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([a.id, b.id])
    expect(JSON.parse(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)!)).toEqual([a.id, b.id])

    // Every chip hidden: tapping B shows B again.
    store.getState().toggleSourceKey(b.id)
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([a.id])

    // A source deleted on another device drops its key on the next sync.
    store.getState().applyRemote({ paymentSources: [{ ...a, deleted: true, clientUpdatedMs: 9_000_000 }] })
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
  })

  it('adds payment sources with palette colors and remembers the last used source', async () => {
    const { store } = setup()
    await store.getState().enterDemo(household)
    const first = await store.getState().addPaymentSource({ name: '아빠카드' })
    const second = await store.getState().addPaymentSource({ name: '내카드' })
    expect(first?.colorHex).toBe('#FF6B6B')
    expect(second?.colorHex).toBe('#FF9F43')
    expect(second?.sortOrder).toBe(1)

    await store.getState().addTransactions([
      { occurredOn: '2026-12-07', type: '지출', amount: 1, category: '식비', paymentSourceId: second!.id },
    ])
    expect(store.getState().prefs.lastPaymentSourceID).toBe(second!.id)
  })

  it('writes monthly config with defaults for missing fields', async () => {
    const { store, repo } = setup()
    await store.getState().enterDemo(household)
    expect(await store.getState().setMonthlyConfig('2026-12', { budget: 500_000 })).toBe(true)
    const pulled = await repo.pullChanges(null)
    expect(pulled?.monthlyConfigs).toEqual([
      expect.objectContaining({ yearMonth: '2026-12', budget: 500_000, salaryDay: 25 }),
    ])
  })

  it('selectDay moves to the month of an adjacent-month day', async () => {
    const { store } = setup()
    store.getState().selectDay(makeDate(2026, 11, 30))
    expect(store.getState().currentDate.getMonth()).toBe(10)
    store.getState().moveMonth(1)
    expect(store.getState().currentDate.getMonth()).toBe(11)
    store.getState().goToday()
    expect(store.getState().selectedDate.getDate()).toBe(7)
  })
})

describe('household change on pull', () => {
  const OTHER = '00000000-0000-4000-8000-0000000000bb'
  const otherHousehold: Household = { ...household, id: OTHER, name: '다른 가계부' }

  /** Memory repo whose membership can be switched to another household (joined on another device). */
  function switchableRepo(serverHousehold: () => Household, myHousehold: () => Household) {
    const repoA = createMemoryRepo({ household, seed: { transactions: [tx({ id: 'a-row', memo: 'A' })] } })
    const repoB = createMemoryRepo({ household: otherHousehold, seed: { transactions: [tx({ id: 'b-row', memo: 'B', householdId: OTHER })] } })
    const pick = () => (serverHousehold().id === HID ? repoA : repoB)
    const repo: Repo = {
      ...repoA,
      myHousehold: async () => myHousehold(),
      pullChanges: (since): Promise<PullResult | null> => pick().pullChanges(since),
    }
    return repo
  }

  it('reloads the household instead of mixing two households on pull', async () => {
    let current = household
    const repo = switchableRepo(() => current, () => current)
    const storage = createMemoryStorage()
    const store = createAppStore({ repo, storage, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    await store.getState().enterDemo(household)
    expect(store.getState().transactions.map((t) => t.id)).toEqual(['a-row'])
    expect(storage.getItem(`mc.cache.v2.${HID}`)).not.toBeNull()
    storage.setItem(HIDDEN_KEYS_STORAGE_KEY, '["unassigned"]')

    current = otherHousehold
    await store.getState().pull()
    expect(store.getState().household?.id).toBe(OTHER)
    expect(store.getState().transactions.map((t) => t.id)).toEqual(['b-row'])
    expect(storage.getItem(`mc.cache.v2.${HID}`)).toBeNull()
    expect(storage.getItem(`mc.cache.v2.${OTHER}`)).not.toBeNull()
    expect(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)).toBeNull()
  })

  it('does not loop or mix data when my_household() still names the old household', async () => {
    let server = household
    const repo = switchableRepo(() => server, () => household)
    const store = createAppStore({ repo, storage: createMemoryStorage(), mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    await store.getState().enterDemo(household)

    server = otherHousehold
    await store.getState().loadData()
    expect(store.getState().household?.id).toBe(HID)
    expect(store.getState().transactions.map((t) => t.id)).toEqual(['a-row'])
    expect(store.getState().status).toBe('error')
    expect(store.getState().error).toBe(HOUSEHOLD_MISMATCH_MESSAGE)
  })
})

describe('monotonic LWW stamps', () => {
  const FUTURE = 5_000_000_000_000 // stamped by a device whose clock is far ahead

  it('stamps an edit above the row it replaces even when this clock is behind', async () => {
    const row = tx({ id: 'row-1', memo: 'phone', clientUpdatedMs: FUTURE })
    const { store, repo } = setup({ seed: { transactions: [row] } })
    await store.getState().enterDemo(household)

    expect(await store.getState().updateTransaction('row-1', { memo: 'web' })).toBe(true)
    expect(store.getState().transactions[0]).toMatchObject({ memo: 'web', clientUpdatedMs: FUTURE + 1 })
    expect(repo.tables.transactions.rows.get('row-1')?.item).toMatchObject({ memo: 'web', clientUpdatedMs: FUTURE + 1 })

    expect(await store.getState().deleteTransaction('row-1')).toBe(true)
    expect(store.getState().transactions[0]).toMatchObject({ deleted: true, clientUpdatedMs: FUTURE + 2 })
    expect(repo.tables.transactions.rows.get('row-1')?.item).toMatchObject({ deleted: true, clientUpdatedMs: FUTURE + 2 })
  })

  it('uses the current time when it is ahead of the previous stamp', async () => {
    const row = tx({ id: 'row-1', clientUpdatedMs: 5 })
    const { store } = setup({ seed: { transactions: [row] } })
    await store.getState().enterDemo(household)
    await store.getState().updateTransaction('row-1', { memo: 'x' })
    expect(store.getState().transactions[0].clientUpdatedMs).toBeGreaterThan(1_000_000)
  })

  it('pulls after a write so a newer server row that beat it comes back', async () => {
    let clock = 1_000_000
    const now = () => ++clock
    const repo = createMemoryRepo({ household, now, seed: { transactions: [tx({ id: 'row-1', memo: 'v1', clientUpdatedMs: 100 })] } })
    const store = createAppStore({
      repo,
      storage: createMemoryStorage(),
      mode: 'demo',
      now,
      today: () => makeDate(2026, 12, 7),
      isOnline: () => true,
      postWritePullDelayMs: 0,
    })
    await store.getState().enterDemo(household)

    // Another device (clock ahead) wrote first; this store has not seen it yet.
    await repo.upsertTransactions(HID, [tx({ id: 'row-1', memo: 'phone', clientUpdatedMs: FUTURE })])
    expect(await store.getState().updateTransaction('row-1', { memo: 'web' })).toBe(true)
    // The server ignored our older write; locally we still show it until the follow-up pull.
    expect(repo.tables.transactions.rows.get('row-1')?.item.memo).toBe('phone')

    await new Promise((r) => setTimeout(r, 20))
    expect(store.getState().transactions[0]).toMatchObject({ memo: 'phone', clientUpdatedMs: FUTURE })
  })
})

describe('account data on sign-out / leave', () => {
  const USER = 'aaaaaaaa-0000-4000-8000-000000000001'
  const session = (id: string) => ({ user: { id } }) as unknown as Session

  function seededStorage() {
    const storage = createMemoryStorage()
    storage.setItem(`mc.cache.v2.${HID}`, JSON.stringify({ version: 2, serverTimeMs: 1, transactions: [tx({ id: 'x' })], categories: [], paymentSources: [], monthlyConfigs: [], savingsAccounts: [] }))
    storage.setItem('mc.cache.v2.other-household', '{}')
    storage.setItem('mc.cache.lastHousehold', JSON.stringify({ userId: USER, household }))
    storage.setItem('mc.theme', 'Dark')
    storage.setItem('mc.fontStyle', 'serif')
    storage.setItem('mc.calendarStartWeekday', '2')
    storage.setItem('mc.showYearlyTotal', 'false')
    storage.setItem(HIDDEN_KEYS_STORAGE_KEY, '["unassigned"]')
    storage.setItem('mc.lastPaymentSourceID', 'bbbbbbbb-0000-4000-8000-000000000001')
    storage.setItem(SELECTED_GROUP_KEY_STORAGE_KEY, '99999999-0000-4000-8000-000000000001')
    return storage
  }

  const KEPT = { 'mc.theme': 'Dark', 'mc.fontStyle': 'serif', 'mc.calendarStartWeekday': '2', 'mc.showYearlyTotal': 'false' }
  function expectCleared(storage: ReturnType<typeof createMemoryStorage>) {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
    expect(keys.filter((k) => k?.startsWith('mc.cache.'))).toEqual([])
    expect(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)).toBeNull()
    expect(storage.getItem('mc.lastPaymentSourceID')).toBeNull()
    expect(storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)).toBeNull()
    for (const [key, value] of Object.entries(KEPT)) expect(storage.getItem(key)).toBe(value)
  }

  it('keeps the cache on initial load and clears it when the user signs out', () => {
    const storage = seededStorage()
    const store = createAppStore({ repo: createMemoryRepo({ household }), storage, mode: 'supabase', isOnline: () => true })
    expect(store.getState().hiddenPaymentSourceKeys).toEqual(['unassigned'])

    // Initial session: cached first paint is used, nothing is removed.
    store.getState().setSession(session(USER))
    expect(store.getState().household?.id).toBe(HID)
    expect(store.getState().transactions).toHaveLength(1)
    expect(storage.getItem(`mc.cache.v2.${HID}`)).not.toBeNull()

    store.getState().setSession(null)
    expectCleared(storage)
    expect(store.getState().selectedGroupKey).toBe('all')
    expect(store.getState().transactions).toEqual([])
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
    expect(store.getState().prefs).toMatchObject({ theme: 'Dark', fontStyle: 'serif', lastPaymentSourceID: null })
  })

  it('clears data left by another account when a different user signs in first', () => {
    const storage = seededStorage()
    const store = createAppStore({ repo: createMemoryRepo({ household }), storage, mode: 'supabase', isOnline: () => true })
    store.getState().setSession(session('bbbbbbbb-0000-4000-8000-000000000009'))
    expectCleared(storage)
    expect(store.getState().household).toBeNull()
    expect(store.getState().transactions).toEqual([])
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
    expect(store.getState().prefs.lastPaymentSourceID).toBeNull()
  })

  it('does not clear anything when the first session event is "signed out"', () => {
    const storage = seededStorage()
    const store = createAppStore({ repo: createMemoryRepo({ household }), storage, mode: 'supabase', isOnline: () => true })
    store.getState().setSession(null)
    expect(storage.getItem('mc.cache.lastHousehold')).not.toBeNull()
    expect(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)).not.toBeNull()
  })

  it('clears the same data when leaving the household', async () => {
    const storage = seededStorage()
    const store = createAppStore({ repo: createMemoryRepo({ household }), storage, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    await store.getState().enterDemo(household)
    expect(await store.getState().leaveHousehold()).toBe(true)
    expectCleared(storage)
    expect(store.getState().selectedGroupKey).toBe('all')
    expect(store.getState().household).toBeNull()
    expect(store.getState().hiddenPaymentSourceKeys).toEqual([])
    expect(store.getState().prefs.lastPaymentSourceID).toBeNull()
  })
})

describe('groups (GROUPS_PLAN)', () => {
  const G1 = '99999999-0000-4000-8000-000000000001'
  const G2 = '99999999-0000-4000-8000-000000000002'
  const A = 'aaaaaaaa-0000-4000-8000-000000000001' // G1
  const B = 'aaaaaaaa-0000-4000-8000-000000000002' // G2
  const C = 'aaaaaaaa-0000-4000-8000-000000000003' // G1
  const D = 'aaaaaaaa-0000-4000-8000-000000000004' // no group
  const group = (id: string, name: string, sortOrder: number, over: Partial<PaymentGroup> = {}): PaymentGroup => ({
    id,
    name,
    colorHex: '#10B981',
    sortOrder,
    defaultBudget: 0,
    deleted: false,
    clientUpdatedMs: 1,
    ...over,
  })
  const seed = () => ({
    paymentGroups: [group(G1, '주석', 0, { defaultBudget: 500_000 }), group(G2, '예주', 1)],
    paymentSources: [
      { ...source(A, '주석카드', 0), groupId: G1 },
      { ...source(B, '예주카드', 1), groupId: G2 },
      { ...source(C, '주석현금', 2), groupId: G1 },
      source(D, '현금', 3),
    ],
    transactions: [tx({ paymentSourceId: A }), tx({ paymentSourceId: B }), tx({ paymentSourceId: D }), tx({ paymentSourceId: null })],
  })

  it('adds, updates, reorders and deletes groups; sources keep their group_id', async () => {
    const { store, repo } = setup()
    await store.getState().enterDemo(household)
    const first = await store.getState().addPaymentGroup({ name: ' 주석 ', defaultBudget: 400_000 })
    const second = await store.getState().addPaymentGroup({ name: '예주' })
    expect(first).toMatchObject({ name: '주석', colorHex: '#FF6B6B', sortOrder: 0, defaultBudget: 400_000 })
    expect(second).toMatchObject({ name: '예주', colorHex: '#FF9F43', sortOrder: 1, defaultBudget: 0 })

    expect(await store.getState().updatePaymentGroup(first!.id, { name: '주석2', defaultBudget: -1 })).toBe(true)
    expect(repo.tables.payment_groups.rows.get(first!.id)?.item).toMatchObject({ name: '주석2', defaultBudget: 0 })

    expect(await store.getState().reorderPaymentGroups([second!.id, first!.id])).toBe(true)
    expect(store.getState().paymentGroups.map((g) => [g.name, g.sortOrder])).toEqual([['주석2', 1], ['예주', 0]])

    const card = await store.getState().addPaymentSource({ name: '카드', groupId: first!.id.toUpperCase() })
    expect(card?.groupId).toBe(first!.id)
    expect(repo.tables.payment_sources.rows.get(card!.id)?.item.groupId).toBe(first!.id)

    expect(await store.getState().deletePaymentGroup(first!.id)).toBe(true)
    expect(repo.tables.payment_groups.rows.get(first!.id)?.item.deleted).toBe(true)
    expect((await repo.pullChanges(null))?.paymentGroups.map((g) => g.id)).toEqual([second!.id])
    // The source is not touched: its stale group id reads as "no group".
    expect(store.getState().paymentSources.find((p) => p.id === card!.id)?.groupId).toBe(first!.id)
  })

  it('moving a source into / out of a group puts it at the end', async () => {
    const { store } = setup({ seed: seed() })
    await store.getState().enterDemo(household)
    expect(await store.getState().updatePaymentSource(D, { groupId: G2 })).toBe(true)
    expect(store.getState().paymentSources.find((p) => p.id === D)).toMatchObject({ groupId: G2, sortOrder: 4 })
    // Same group again / other fields only: order unchanged.
    expect(await store.getState().updatePaymentSource(D, { groupId: G2.toUpperCase(), name: '현금2' })).toBe(true)
    expect(store.getState().paymentSources.find((p) => p.id === D)).toMatchObject({ groupId: G2, sortOrder: 4, name: '현금2' })
    expect(await store.getState().updatePaymentSource(A, { groupId: null })).toBe(true)
    expect(store.getState().paymentSources.find((p) => p.id === A)).toMatchObject({ groupId: null, sortOrder: 5 })
    // Back-to-back moves get distinct orders.
    void store.getState().updatePaymentSource(B, { groupId: G1 })
    await store.getState().updatePaymentSource(C, { groupId: G2 })
    const order = (id: string) => store.getState().paymentSources.find((p) => p.id === id)?.sortOrder
    expect([order(B), order(C)]).toEqual([6, 7])
  })

  it('persists the selected tab and falls back to "all" when the group is deleted', async () => {
    const env = setup({ seed: seed() })
    await env.store.getState().enterDemo(household)
    expect(env.store.getState().selectedGroupKey).toBe('all')
    env.store.getState().selectGroupTab(G1.toUpperCase())
    expect(env.store.getState().selectedGroupKey).toBe(G1)
    expect(env.storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)).toBe(G1)
    env.store.getState().selectGroupTab('12345678-0000-4000-8000-000000000000')
    expect(env.store.getState().selectedGroupKey).toBe('all')
    env.store.getState().selectGroupTab(G2)

    // A new page load reads it back (before any pull, the stored tab is kept as is).
    const reloaded = createAppStore({ repo: env.repo, storage: env.storage, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    expect(reloaded.getState().selectedGroupKey).toBe(G2)
    await reloaded.getState().enterDemo(household)
    expect(reloaded.getState().selectedGroupKey).toBe(G2)

    // Deleted here → "all".
    expect(await reloaded.getState().deletePaymentGroup(G2)).toBe(true)
    expect(reloaded.getState().selectedGroupKey).toBe('all')
    expect(env.storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)).toBe('all')

    // Deleted on another device → "all" on the next sync.
    reloaded.getState().selectGroupTab(G1)
    reloaded.getState().applyRemote({ paymentGroups: [group(G1, '주석', 0, { deleted: true, clientUpdatedMs: 9_000_000 })] })
    expect(reloaded.getState().selectedGroupKey).toBe('all')
    expect(env.storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)).toBe('all')
  })

  it('a stored tab of a group that no longer exists resets after the first pull', async () => {
    const storage = createMemoryStorage()
    storage.setItem(SELECTED_GROUP_KEY_STORAGE_KEY, '12345678-0000-4000-8000-000000000000')
    const repo = createMemoryRepo({ household, seed: seed() })
    const store = createAppStore({ repo, storage, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    expect(store.getState().selectedGroupKey).toBe('12345678-0000-4000-8000-000000000000')
    await store.getState().enterDemo(household)
    expect(store.getState().selectedGroupKey).toBe('all')
    expect(storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)).toBe('all')
  })

  it('chip toggles in a group tab keep the hidden keys of other tabs', async () => {
    const storage = createMemoryStorage()
    storage.setItem(HIDDEN_KEYS_STORAGE_KEY, JSON.stringify([B, 'unassigned']))
    const repo = createMemoryRepo({ household, seed: seed() })
    const store = createAppStore({ repo, storage, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    await store.getState().enterDemo(household)
    const hidden = () => store.getState().hiddenPaymentSourceKeys
    const stored = () => JSON.parse(storage.getItem(HIDDEN_KEYS_STORAGE_KEY)!)

    store.getState().selectGroupTab(G1)
    store.getState().toggleSourceKey(A)
    expect(hidden()).toEqual([B, 'unassigned', A])
    // "전체" in G1: some of G1 hidden → show G1's chips only.
    store.getState().toggleAllSources()
    expect(hidden()).toEqual([B, 'unassigned'])
    // Nothing of G1 hidden → hide G1's chips, keep the rest.
    store.getState().toggleAllSources()
    expect(hidden()).toEqual([B, 'unassigned', A, C])
    expect(stored()).toEqual([B, 'unassigned', A, C])
    store.getState().toggleSourceKey(C)
    expect(hidden()).toEqual([B, 'unassigned', A])

    // Other tab: only its own keys change.
    store.getState().selectGroupTab(G2)
    store.getState().toggleSourceKey(B)
    expect(hidden()).toEqual(['unassigned', A])

    // A sync prunes only by allKeys: keys of other tabs survive.
    await store.getState().pull()
    expect(hidden()).toEqual(['unassigned', A])

    // "all" tab "전체": anything hidden → show everything.
    store.getState().selectGroupTab('all')
    store.getState().toggleAllSources()
    expect(hidden()).toEqual([])
    store.getState().toggleAllSources()
    expect(hidden()).toEqual([A, C, B, D, 'unassigned'])
  })

  it('group month budget: set, clear with null (row kept), budget period basis', async () => {
    const { store, repo } = setup({ seed: seed() })
    await store.getState().enterDemo(household)
    expect(await store.getState().setGroupMonthBudget(G1.toUpperCase(), '2026-12', 300_000)).toBe(true)
    expect(store.getState().groupBudgets).toEqual([expect.objectContaining({ groupId: G1, yearMonth: '2026-12', budget: 300_000 })])
    expect(await store.getState().setGroupMonthBudget(G1, '2026-12', null)).toBe(true)
    const row = repo.tables.group_budgets.rows.get(`${G1}|2026-12`)?.item
    expect(row).toMatchObject({ budget: null, deleted: false })
    expect((await repo.pullChanges(null))?.groupBudgets).toEqual([expect.objectContaining({ groupId: G1, budget: null })])
    expect(store.getState().groupBudgets).toHaveLength(1)

    expect(await store.getState().setBudgetPeriodBasis('calendar')).toBe(true)
    expect(store.getState().householdSettings).toEqual([expect.objectContaining({ key: 'budget_period_basis', value: 'calendar' })])
    expect(repo.tables.household_settings.rows.get('budget_period_basis')?.item.value).toBe('calendar')
    await store.getState().setBudgetPeriodBasis('salary')
    expect(store.getState().householdSettings).toEqual([expect.objectContaining({ value: 'salary' })])
  })

  it('그룹 없는 지출 budget (household_settings ungrouped_budget) and group edits that keep the default budget', async () => {
    const { store, repo } = setup({ seed: seed() })
    await store.getState().enterDemo(household)
    expect(await store.getState().setUngroupedBudget(200_000.4)).toBe(true)
    expect(repo.tables.household_settings.rows.get('ungrouped_budget')?.item.value).toBe('200000')
    await store.getState().setUngroupedBudget(-5)
    expect(store.getState().householdSettings).toEqual([expect.objectContaining({ key: 'ungrouped_budget', value: '0' })])
    expect((await repo.pullChanges(null))?.householdSettings).toEqual([expect.objectContaining({ key: 'ungrouped_budget', value: '0' })])

    // 그룹 수정 (name / color only) keeps default_budget.
    expect(await store.getState().updatePaymentGroup(G1, { name: '주석2', colorHex: '#2E86DE' })).toBe(true)
    expect(repo.tables.payment_groups.rows.get(G1)?.item).toMatchObject({ name: '주석2', defaultBudget: 500_000 })
    expect(await store.getState().updatePaymentGroup(G1, { defaultBudget: 450_000 })).toBe(true)
    expect(repo.tables.payment_groups.rows.get(G1)?.item).toMatchObject({ name: '주석2', defaultBudget: 450_000 })
  })

  it('caches the new lists (v2) and ignores a v1 cache', async () => {
    const { store, storage } = setup({ seed: seed() })
    await store.getState().enterDemo(household)
    await store.getState().setGroupMonthBudget(G1, '2026-12', 1)
    const cached = JSON.parse(storage.getItem(`mc.cache.v2.${HID}`)!)
    expect(cached.version).toBe(2)
    expect(cached.paymentGroups).toHaveLength(2)
    expect(cached.groupBudgets).toHaveLength(1)
    expect(cached.householdSettings).toEqual([])

    const old = createMemoryStorage()
    old.setItem(`mc.cache.v1.${HID}`, JSON.stringify({ version: 1, serverTimeMs: 1, transactions: [tx({ id: 'x' })], categories: [], paymentSources: [], monthlyConfigs: [], savingsAccounts: [] }))
    const failing = createMemoryRepo({ household })
    failing.setFailing(true)
    const offline = createAppStore({ repo: failing, storage: old, mode: 'demo', isOnline: () => true, today: () => makeDate(2026, 12, 7) })
    await offline.getState().enterDemo(household)
    expect(offline.getState().transactions).toEqual([])
  })

  it('importRows writes groups before sources and group budgets / settings after', async () => {
    const { store, repo } = setup()
    await store.getState().enterDemo(household)
    const calls: string[] = []
    for (const name of ['upsertPaymentGroups', 'upsertPaymentSources', 'upsertTransactions', 'upsertGroupBudgets', 'upsertHouseholdSettings'] as const) {
      const original = repo[name].bind(repo) as (...args: unknown[]) => Promise<unknown>
      ;(repo as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
        calls.push(name)
        return original(...args)
      }
    }
    const data = seed()
    const ok = await store.getState().importRows({
      ...data,
      groupBudgets: [{ groupId: G1, yearMonth: '2026-12', budget: 5, deleted: false, clientUpdatedMs: 1 }],
      householdSettings: [{ key: 'budget_period_basis', value: 'calendar', deleted: false, clientUpdatedMs: 1 }],
    })
    expect(ok).toBe(true)
    expect(calls).toEqual(['upsertPaymentGroups', 'upsertPaymentSources', 'upsertTransactions', 'upsertGroupBudgets', 'upsertHouseholdSettings'])
    expect(store.getState().paymentGroups).toHaveLength(2)
    expect(store.getState().householdSettings).toHaveLength(1)
  })

  it('clearAccountData removes the tab key', () => {
    const storage = createMemoryStorage()
    storage.setItem(SELECTED_GROUP_KEY_STORAGE_KEY, G1)
    storage.setItem('mc.theme', 'Dark')
    clearAccountData(storage)
    expect(storage.getItem(SELECTED_GROUP_KEY_STORAGE_KEY)).toBeNull()
    expect(storage.getItem('mc.theme')).toBe('Dark')
  })
})

describe('removeKeysWithPrefix', () => {
  it('removes only matching keys', () => {
    const storage = createMemoryStorage()
    for (const key of ['mc.cache.a', 'mc.cache.b', 'mc.cachex', 'mc.theme']) storage.setItem(key, '1')
    removeKeysWithPrefix(storage, 'mc.cache.')
    expect(['mc.cache.a', 'mc.cache.b', 'mc.cachex', 'mc.theme'].map((k) => storage.getItem(k))).toEqual([null, null, '1', '1'])
  })
})
