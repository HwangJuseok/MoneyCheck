import { describe, expect, it } from 'vitest'
import { CLOUD_FALLBACK, cloudFallbackNotice, CloudOcrError, isConsentRequiredError } from './cloud'

describe('cloudFallbackNotice for the age check / child codes (403)', () => {
  it('shows the server sentence + " 기기 안에서 인식했어요."', () => {
    expect(cloudFallbackNotice(new CloudOcrError('나이 확인이 필요해요.', 403, 'age_check_required'))).toBe(
      '나이 확인이 필요해요. 기기 안에서 인식했어요.',
    )
    expect(cloudFallbackNotice(new CloudOcrError('자녀 계정이 아직 쓸 수 없는 상태예요', 403, 'child_inactive'))).toBe(
      '자녀 계정이 아직 쓸 수 없는 상태예요. 기기 안에서 인식했어요.',
    )
    expect(cloudFallbackNotice(new CloudOcrError('보호자가 AI 인식을 허락하지 않았어요.', 403, 'guardian_ai_consent_required'))).toBe(
      '보호자가 AI 인식을 허락하지 않았어요. 기기 안에서 인식했어요.',
    )
  })
  it('falls back to the generic text without a usable sentence; consent_required unchanged', () => {
    expect(cloudFallbackNotice(new CloudOcrError('HTTP 403', 403, 'child_inactive'))).toBe(CLOUD_FALLBACK)
    expect(cloudFallbackNotice(new CloudOcrError('  ', 403, 'age_check_required'))).toBe(CLOUD_FALLBACK)
    expect(isConsentRequiredError(new CloudOcrError('x', 403, 'guardian_ai_consent_required'))).toBe(false)
    expect(cloudFallbackNotice(new CloudOcrError('AI 인식 동의가 필요해요.', 403, 'consent_required'))).toBe('AI 인식 동의가 필요해요. 기기 안에서 인식했어요.')
  })
})
