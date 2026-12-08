import { describe, expect, it } from 'vitest'
import { CloudOcrError, cloudFallbackNotice, isUpgradeError, requestCloudOcr, type CloudRequestBody } from './cloud'

const body: CloudRequestBody = { images: [], today: '2026-12-08', selectedDate: '2026-12-08', categories: [] }

const respond = (status: number, payload: unknown) =>
  (async () => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })) as typeof fetch

async function failure(status: number, payload: unknown): Promise<CloudOcrError> {
  const error = await requestCloudOcr(body, 'tok', respond(status, payload)).catch((e: unknown) => e)
  expect(error).toBeInstanceOf(CloudOcrError)
  return error as CloudOcrError
}

describe('CloudOcrError.upgrade (docs/SUBSCRIPTION_PLAN.md §1-2)', () => {
  it('is set only by a 429 body with upgrade: true', async () => {
    const limit = await failure(429, { error: '이번 달 가족 AI 인식 30장을 다 썼어요.', code: 'household_monthly', plan: 'free', upgrade: true })
    expect(limit.upgrade).toBe(true)
    expect(isUpgradeError(limit)).toBe(true)
    expect(limit.code).toBe('household_monthly')
    // The toast keeps the server sentence.
    expect(cloudFallbackNotice(limit)).toBe('이번 달 가족 AI 인식 30장을 다 썼어요. 기기 안에서 인식했어요.')

    expect((await failure(429, { error: 'x', code: 'user_daily' })).upgrade).toBe(false)
    expect((await failure(429, { error: 'x', code: 'user_daily', upgrade: 'true' })).upgrade).toBe(false)
    expect((await failure(403, { error: 'x', code: 'consent_required', upgrade: true })).upgrade).toBe(false)
  })
  it('defaults to false', () => {
    expect(new CloudOcrError('network').upgrade).toBe(false)
    expect(isUpgradeError(new CloudOcrError('x', 429, 'household_monthly'))).toBe(false)
    expect(isUpgradeError(new Error('x'))).toBe(false)
  })
})
