import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { GuardianConfirmView } from './GuardianConfirmPage'
import { confirmGuardianConsent, guardianConfirmMessage, guardianConfirmOutcome, stripTokenParam, tokenFromSearch } from './guardianConfirm'
import {
  GUARDIAN_CHECK_AI,
  GUARDIAN_CHECK_IS_GUARDIAN,
  GUARDIAN_CHECK_PRIVACY,
  GUARDIAN_CONFIRM_ALREADY,
  GUARDIAN_CONFIRM_SUCCESS,
  GUARDIAN_CONSENT_REFUSAL,
  GUARDIAN_CONSENT_SECTIONS,
  GUARDIAN_CONSENT_VERSION,
} from './guardianConsentText'
import { isGuardianConfirmPath, legalRouteFor } from './route'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('/guardian-confirm route', () => {
  it('matches the path with or without trailing slashes', () => {
    expect(isGuardianConfirmPath('/guardian-confirm')).toBe(true)
    expect(isGuardianConfirmPath('/guardian-confirm/')).toBe(true)
    expect(isGuardianConfirmPath('/Guardian-Confirm')).toBe(true)
    expect(isGuardianConfirmPath('/')).toBe(false)
    expect(isGuardianConfirmPath('/guardian-confirm/x')).toBe(false)
    expect(legalRouteFor('/guardian-confirm')).toBeNull()
  })
})

describe('token and outcome', () => {
  it('reads and strips the token', () => {
    expect(tokenFromSearch('?token=abc_-1')).toBe('abc_-1')
    expect(tokenFromSearch('?token=')).toBeNull()
    expect(tokenFromSearch('')).toBeNull()
    expect(stripTokenParam('https://mnck.vercel.app/guardian-confirm?token=abc')).toBe('https://mnck.vercel.app/guardian-confirm')
  })
  it('maps statuses and codes', () => {
    expect(guardianConfirmOutcome(200, { ok: true, already: false })).toBe('confirmed')
    expect(guardianConfirmOutcome(200, { ok: true, already: true })).toBe('alreadyConfirmed')
    expect(guardianConfirmOutcome(400, { code: 'invalid_token' })).toBe('invalid')
    expect(guardianConfirmOutcome(410, { code: 'expired_token' })).toBe('expired')
    expect(guardianConfirmOutcome(429, {})).toBe('rateLimited')
    expect(guardianConfirmOutcome(503, { code: 'confirm_unavailable' })).toBe('failed')
    expect(guardianConfirmOutcome(500, { code: 'confirm_failed', retryable: true })).toBe('failed')
    expect(guardianConfirmOutcome(null, null)).toBe('failed')
    expect(guardianConfirmMessage('confirmed')).toBe('동의가 확인됐어요. 설정의 자녀 계정에서 초대 코드를 자녀에게 알려 주세요.')
    expect(guardianConfirmMessage('alreadyConfirmed')).toBe('이미 동의가 확인됐어요. 설정의 자녀 계정에서 초대 코드를 확인해 주세요.')
    expect(guardianConfirmMessage('failed')).toBe('지금은 확인할 수 없어요. 잠시 후 다시 시도해 주세요.')
  })
  it('POSTs the token without login', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: true, already: false }))
    expect(await confirmGuardianConsent('tok', fetchImpl as unknown as typeof fetch)).toBe('confirmed')
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/child-consent-confirm')
    expect(JSON.parse(init.body as string)).toEqual({ token: 'tok' })
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
    const offline = (async () => Promise.reject(new Error('x'))) as unknown as typeof fetch
    expect(await confirmGuardianConsent('tok', offline)).toBe('failed')
  })
})

describe('GuardianConfirmView', () => {
  it('shows the explanation and the button before confirming', () => {
    const html = renderToStaticMarkup(<GuardianConfirmView hasToken state="idle" />)
    expect(html).toContain('자녀 계정 동의 확인')
    expect(html).toContain('동의 확인</button>')
    expect(html).not.toContain('disabled')
  })
  it('success replaces the button with the message', () => {
    const html = renderToStaticMarkup(<GuardianConfirmView hasToken state="confirmed" />)
    expect(html).toContain(GUARDIAN_CONFIRM_SUCCESS)
    expect(html).not.toContain('<button')
  })
  it('a repeated click shows the already-confirmed success message without the button', () => {
    const html = renderToStaticMarkup(<GuardianConfirmView hasToken state="alreadyConfirmed" />)
    expect(html).toContain(GUARDIAN_CONFIRM_ALREADY)
    expect(html).toContain('role="status"')
    expect(html).not.toContain('<button')
  })
  it('a failure keeps the button for a retry; no token = invalid link', () => {
    const failed = renderToStaticMarkup(<GuardianConfirmView hasToken state="failed" />)
    expect(failed).toContain('지금은 확인할 수 없어요.')
    expect(failed).toContain('<button')
    const noToken = renderToStaticMarkup(<GuardianConfirmView hasToken={false} state="idle" />)
    expect(noToken).toContain('이미 확인했거나 맞지 않는 링크예요. 설정의 자녀 계정에서 상태를 확인해 주세요.')
    expect(noToken).not.toContain('<button')
  })
})

describe('guardian consent text', () => {
  it('has the required parts and the exact plan strings', () => {
    expect(GUARDIAN_CONSENT_VERSION).toBe(1)
    expect(GUARDIAN_CONSENT_SECTIONS.map((s) => s.heading)).toEqual(['수집·이용 목적', '수집하는 항목', '보유 기간'])
    expect(GUARDIAN_CONSENT_SECTIONS.every((s) => s.bullets.length > 0)).toBe(true)
    expect(GUARDIAN_CONSENT_REFUSAL).toBe('동의하지 않을 수 있어요. 동의하지 않으면 자녀는 MoneyCheck에 가입할 수 없어요.')
    expect(GUARDIAN_CHECK_IS_GUARDIAN).toBe('본인은 이 아동의 법정대리인입니다')
    expect(GUARDIAN_CHECK_PRIVACY).toBe('자녀의 개인정보 수집·이용에 동의합니다')
    expect(GUARDIAN_CHECK_AI).toBe('자녀의 영수증 사진을 AI(Anthropic, 미국)로 보내는 것에 동의합니다')
  })
})
