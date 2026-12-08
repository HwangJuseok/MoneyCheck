import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_AI_CONFIG, loadAiConfig, parseEffort } from './aiConfig'

describe('loadAiConfig', () => {
  it('returns the defaults without env (and does not share objects with them)', () => {
    const config = loadAiConfig({})
    expect(config).toEqual(DEFAULT_AI_CONFIG)
    expect(config.model).toBe('claude-haiku-5-5')
    expect(config.limits).toEqual({
      userDailyImages: 20,
      userMonthlyImages: 150,
      householdDailyImages: 40,
      householdMonthlyImages: 300,
      userDailyAttempts: 60,
      globalDailyCostKrw: 5000,
    })
    config.limits.userDailyImages = 1
    expect(DEFAULT_AI_CONFIG.limits.userDailyImages).toBe(20)
  })

  it('applies model / effort / fallbacks / exchange rate overrides', () => {
    const config = loadAiConfig({
      CLAUDE_OCR_MODEL: ' claude-haiku-5-5 ',
      CLAUDE_OCR_EFFORT: 'HIGH',
      CLAUDE_OCR_FALLBACKS: 'OFF',
      AI_KRW_PER_USD: '1400.5',
    })
    expect(config).toMatchObject({ model: 'claude-haiku-5-5', effort: 'high', fallbacks: false, krwPerUsd: 1400.5 })
    expect(loadAiConfig({ CLAUDE_OCR_EFFORT: 'fast' }).effort).toBe('medium')
  })

  it('merges a partial AI_LIMITS; null removes a limit; bad values are ignored', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const config = loadAiConfig({ AI_LIMITS: '{"userDailyImages":5,"globalDailyCostKrw":null,"householdDailyImages":-1,"bogus":3}' })
    expect(config.limits).toEqual({
      userDailyImages: 5,
      userMonthlyImages: 150,
      householdDailyImages: 40,
      householdMonthlyImages: 300,
      userDailyAttempts: 60,
    })
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('invalid AI_LIMITS JSON / exchange rate → defaults with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(loadAiConfig({ AI_LIMITS: '{userDailyImages:5' }).limits).toEqual(DEFAULT_AI_CONFIG.limits)
    expect(loadAiConfig({ AI_LIMITS: '[1,2]' }).limits).toEqual(DEFAULT_AI_CONFIG.limits)
    expect(loadAiConfig({ AI_KRW_PER_USD: 'abc' }).krwPerUsd).toBe(1330)
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
  })

  it('AI consent is required (version 1) unless AI_CONSENT_REQUIRED=off', () => {
    expect(loadAiConfig({})).toMatchObject({ consentRequired: true, consentMinVersion: 1 })
    expect(loadAiConfig({ AI_CONSENT_REQUIRED: ' OFF ' }).consentRequired).toBe(false)
    expect(loadAiConfig({ AI_CONSENT_REQUIRED: 'on' }).consentRequired).toBe(true)
    expect(loadAiConfig({ AI_CONSENT_REQUIRED: '0' }).consentRequired).toBe(true)
    expect(loadAiConfig({}).ageCheckRequired).toBe(true)
    expect(loadAiConfig({ AGE_CHECK_REQUIRED: ' Off ' }).ageCheckRequired).toBe(false)
    expect(loadAiConfig({ AGE_CHECK_REQUIRED: 'on' }).ageCheckRequired).toBe(true)
    expect(loadAiConfig({ AGE_CHECK_REQUIRED: 'false' }).ageCheckRequired).toBe(true)
  })

  it('AI_OCR_DISABLED=1 / true pauses AI reading', () => {
    expect(loadAiConfig({ AI_OCR_DISABLED: '1' }).disabled).toBe(true)
    expect(loadAiConfig({ AI_OCR_DISABLED: 'TRUE' }).disabled).toBe(true)
    expect(loadAiConfig({ AI_OCR_DISABLED: '0' }).disabled).toBe(false)
  })

  it('parses effort', () => {
    expect(parseEffort('xhigh')).toBe('xhigh')
    expect(parseEffort(undefined)).toBe('medium')
  })
})
