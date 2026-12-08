import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_CONFIG, parseLimits } from './aiConfig'
import { DEFAULT_PLAN_LIMITS, effectiveLimits, loadBillingConfig, parsePlanLimits, paymentsEnabledFrom } from './billingConfig'

describe('billingConfig', () => {
  it('PAYMENTS_ENABLED is on only for "1" / "true"', () => {
    expect(paymentsEnabledFrom({})).toBe(false)
    for (const v of ['1', 'true', ' TRUE ', 'True']) expect(paymentsEnabledFrom({ PAYMENTS_ENABLED: v })).toBe(true)
    for (const v of ['', '0', 'false', 'yes', 'on', '2']) expect(paymentsEnabledFrom({ PAYMENTS_ENABLED: v })).toBe(false)
  })

  it('defaults: free 30 / 30, plus 200 / 200, payments off', () => {
    expect(loadBillingConfig({})).toEqual({
      paymentsEnabled: false,
      planLimits: { free: { householdMonthlyImages: 30, userMonthlyImages: 30 }, plus: { householdMonthlyImages: 200, userMonthlyImages: 200 } },
    })
    // A copy: changing it does not change the defaults.
    const config = loadBillingConfig({})
    ;(config.planLimits.free as { householdMonthlyImages?: number }).householdMonthlyImages = 1
    expect(DEFAULT_PLAN_LIMITS.free.householdMonthlyImages).toBe(30)
  })

  it('PLAN_AI_LIMITS: per plan partial merge; null drops the plan override; bad input warns and keeps defaults', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(parsePlanLimits('{"free":{"householdMonthlyImages":10,"userMonthlyImages":null,"bogus":1}}')).toEqual({
      free: { householdMonthlyImages: 10 },
      plus: DEFAULT_PLAN_LIMITS.plus,
    })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(parsePlanLimits('{nope')).toEqual(DEFAULT_PLAN_LIMITS)
    expect(parsePlanLimits('[1]')).toEqual(DEFAULT_PLAN_LIMITS)
    expect(parsePlanLimits('{"plus":"x"}')).toEqual(DEFAULT_PLAN_LIMITS)
    expect(warn).toHaveBeenCalledTimes(4)
    warn.mockRestore()
  })

  it('effective limits = AI_LIMITS with the plan keys on top (a dropped key falls back to AI_LIMITS)', () => {
    expect(effectiveLimits(DEFAULT_AI_CONFIG.limits, 'free')).toEqual({ ...DEFAULT_AI_CONFIG.limits, householdMonthlyImages: 30, userMonthlyImages: 30 })
    expect(effectiveLimits(DEFAULT_AI_CONFIG.limits, 'plus', { free: {}, plus: { householdMonthlyImages: 1 } })).toEqual({
      ...DEFAULT_AI_CONFIG.limits,
      householdMonthlyImages: 1,
    })
  })

  it('aiConfig.parseLimits is exported and names the variable in its warnings', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(parseLimits('{"userDailyImages":3,"x":1}', { userDailyImages: 20 }, 'TEST_LIMITS')).toEqual({ userDailyImages: 3 })
    expect(warn).toHaveBeenCalledWith('[ai-config] TEST_LIMITS: unknown key ignored', 'x')
    warn.mockRestore()
  })
})
