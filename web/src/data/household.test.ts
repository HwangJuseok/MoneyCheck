import { describe, expect, it } from 'vitest'
import { householdErrorMessage, parseHousehold } from './household'
import { parsePullResult } from './repo'

describe('household helpers', () => {
  it('maps RPC error codes to Korean messages', () => {
    expect(householdErrorMessage({ message: 'invalid_code' })).toContain('초대 코드가 올바르지 않아요')
    expect(householdErrorMessage({ message: 'expired_code' })).toContain('만료')
    expect(householdErrorMessage(new Error('already_member'))).toContain('이미 가계부에 참여')
    expect(householdErrorMessage('boom')).toContain('boom')
  })

  it('maps age_suspended (0008) to the suspension message', () => {
    const message = '나이 확인이 끝날 때까지 가계부를 쓸 수 없어요. 앱을 다시 열어 확인해 주세요.'
    expect(householdErrorMessage('age_suspended')).toBe(message)
    // PostgREST error shape: {code:'P0001', message:'age_suspended'}
    expect(householdErrorMessage({ code: 'P0001', message: 'age_suspended' })).toBe(message)
    // Does not swallow the other age code.
    expect(householdErrorMessage({ message: 'age_check_required' })).toContain('나이 확인이 필요해요')
  })

  it('parses my_household() JSON', () => {
    const h = parseHousehold({
      id: 'ABCDEF00-0000-4000-8000-000000000000',
      name: '우리집',
      role: 'owner',
      invite_code: 'AB12CD34',
      invite_expires_at: '2026-12-14T03:00:00.123+00:00',
      members: [{ user_id: 'U1', display_name: '엄마', email: 'a@b.c', role: 'member' }],
    })
    expect(h).toEqual({
      id: 'abcdef00-0000-4000-8000-000000000000',
      name: '우리집',
      role: 'owner',
      inviteCode: 'AB12CD34',
      inviteExpiresAt: '2026-12-14T03:00:00.123+00:00',
      members: [{ userId: 'u1', displayName: '엄마', email: 'a@b.c', role: 'member' }],
    })
    expect(parseHousehold(null)).toBeNull()
  })

  it('parses pull_changes() JSON into domain models', () => {
    const result = parsePullResult({
      household_id: 'H',
      server_time_ms: 123,
      transactions: [
        {
          household_id: 'H',
          id: 'T',
          occurred_on: '2026-12-01',
          type: '지출',
          amount: '1200.50',
          category: '식비',
          memo: '',
          payment_source_id: null,
          is_recurring: false,
          is_applied_recurring: false,
          recurring_series_id: null,
          deleted: false,
          client_updated_ms: 5,
        },
      ],
      categories: [],
      payment_sources: [],
      monthly_configs: [{ year_month: '2026-12', salary_day: 10, budget: 300000, deleted: false, client_updated_ms: 1 }],
      savings_accounts: [],
    })
    expect(result?.householdId).toBe('h')
    expect(result?.serverTimeMs).toBe(123)
    expect(result?.transactions[0]).toMatchObject({ id: 't', amount: 1200.5, occurredOn: '2026-12-01' })
    expect(result?.monthlyConfigs[0]).toMatchObject({ yearMonth: '2026-12', salaryDay: 10, budget: 300000 })
    expect(parsePullResult(null)).toBeNull()
  })
})
