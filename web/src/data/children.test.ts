import { describe, expect, it, vi } from 'vitest'
import {
  BIRTH_YM_REJECTED_MESSAGE,
  birthYmCheck,
  ChildConsentError,
  childErrorMessage,
  childStatusLabel,
  childTitle,
  consentRequestBody,
  CONSENT_PENDING_MESSAGE,
  endChildConsent,
  formatBirthYm,
  hasOpenChildrenParam,
  isEndConfirmText,
  myChildren,
  notificationMessage,
  openChildCount,
  parseChildren,
  requestChildConsent,
  resendChildConsent,
  setChildAiConsent,
  stripOpenParam,
} from './children'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const row = {
  link_id: 'L1',
  status: 'confirmed',
  child_birth_ym: '2016-03',
  child_name: null,
  child_email: null,
  ai_consent: false,
  invite_code: 'AB12CD34EF',
  invite_expires_at: '2026-12-15T00:00:00Z',
  confirm_expires_at: null,
  notification_status: 'sent',
  consented_at: '2026-12-08T00:00:00Z',
  confirmed_at: '2026-12-08T01:00:00Z',
  claimed_at: null,
  entry_count: '3',
}

describe('parseChildren', () => {
  it('maps rows, keeps ended ones (deletion to finish) and drops malformed ones', () => {
    const links = parseChildren([row, { link_id: 'L2', status: 'ended' }, null, { status: 'active' }, { link_id: 'L3', status: 'weird' }])
    expect(links).toHaveLength(2)
    expect(links[0]).toMatchObject({ linkId: 'L1', status: 'confirmed', birthYm: '2016-03', inviteCode: 'AB12CD34EF', entryCount: 3 })
    expect(links[1]).toMatchObject({ linkId: 'L2', status: 'ended', entryCount: 0 })
    expect(openChildCount(links)).toBe(1)
    expect(parseChildren(null)).toEqual([])
  })
})

describe('labels', () => {
  it('status labels of the 자녀 계정 page', () => {
    expect(childStatusLabel({ status: 'email_pending', notificationStatus: 'pending' })).toBe('확인 메일 발송 대기')
    expect(childStatusLabel({ status: 'email_pending', notificationStatus: 'failed' })).toBe('확인 메일 발송 대기')
    expect(childStatusLabel({ status: 'email_pending', notificationStatus: 'sent' })).toBe('메일 확인 필요')
    expect(childStatusLabel({ status: 'confirmed', notificationStatus: 'sent' })).toBe('초대 코드 발급됨')
    expect(childStatusLabel({ status: 'active', notificationStatus: null })).toBe('사용 중')
    expect(childStatusLabel({ status: 'ended', notificationStatus: 'sent' })).toBe('삭제 마무리 필요')
  })
  it('birth month and title', () => {
    expect(formatBirthYm('2016-03')).toBe('2016년 3월생')
    expect(formatBirthYm('2016-3')).toBeNull()
    expect(childTitle({ childName: '민지', childEmail: null, birthYm: null })).toBe('민지')
    expect(childTitle({ childName: null, childEmail: null, birthYm: '2016-03' })).toBe('자녀 (2016년 3월생)')
  })
  it('consent result messages', () => {
    expect(notificationMessage('sent', 'mom@example.com')).toBe('mom@example.com 주소로 확인 메일을 보냈어요. 메일의 링크를 눌러야 동의가 끝나요.')
    expect(notificationMessage('pending', 'mom@example.com')).toBe(CONSENT_PENDING_MESSAGE)
    expect(notificationMessage('failed', null)).toBe('지금은 확인 메일을 보낼 수 없어요(발송 대기). 메일이 확인될 때까지 자녀는 가입할 수 없어요.')
  })
  it('end confirm phrase', () => {
    expect(isEndConfirmText(' 자녀 계정 삭제 ')).toBe(true)
    expect(isEndConfirmText('계정 삭제')).toBe(false)
  })
})

describe('birthYmCheck (14+ from the 1st of the month after turning 14)', () => {
  const today = new Date(2026, 11, 8) // 2026-12-08 local
  it('under 14 → ok', () => {
    expect(birthYmCheck('2016-03', today)).toBe('ok')
    expect(birthYmCheck('2012-12', today)).toBe('ok') // turns 14 this month, adult from 2027-01-01
    expect(birthYmCheck('2026-12', today)).toBe('ok')
  })
  it('14+ or invalid', () => {
    expect(birthYmCheck('2012-11', today)).toBe('notUnder14') // adult from 2026-12-01
    expect(birthYmCheck('2000-01', today)).toBe('notUnder14')
    expect(birthYmCheck('2027-01', today)).toBe('future')
    expect(birthYmCheck('2016-13', today)).toBe('invalid')
    expect(birthYmCheck('abc', today)).toBe('invalid')
  })
})

describe('error mapping', () => {
  it('codes, RPC exception texts and statuses → Korean', () => {
    expect(childErrorMessage('too_many_children', 409)).toBe('자녀 계정은 5명까지 만들 수 있어요.')
    expect(childErrorMessage('age_check_required', 403)).toContain('만 14세 이상 확인')
    expect(childErrorMessage('not_member', 403)).toBe('가계부에 참여한 뒤에 할 수 있어요.')
    expect(childErrorMessage('confirm_mismatch', 400)).toBe("확인 문구가 맞지 않아요. '자녀 계정 삭제'를 정확히 입력해 주세요.")
    expect(childErrorMessage('invalid_status')).toContain('새 초대 코드를 발급할 수 없어요')
    expect(childErrorMessage('P0001: not_found')).toBe('자녀 정보를 찾지 못했어요. 목록을 새로 불러와 주세요.')
    expect(childErrorMessage(null, null)).toBe('서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.')
    expect(childErrorMessage(null, 429)).toBe('잠시 뒤에 다시 시도해 주세요.')
    expect(childErrorMessage('whatever', 500)).toBe('처리하지 못했어요. 잠시 후 다시 시도해 주세요.')
  })
})

describe('POST /api/child-consent', () => {
  it('request body and result', async () => {
    expect(consentRequestBody({ birthYm: '2016-03', aiConsent: true })).toEqual({
      action: 'request',
      birthYm: '2016-03',
      isGuardian: true,
      aiConsent: true,
      consentVersion: 1,
      source: 'web',
    })
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: true, linkId: 'L1', notification: 'sent' }))
    expect(await requestChildConsent('tok', { birthYm: '2016-03', aiConsent: false }, fetchImpl as unknown as typeof fetch)).toEqual({
      linkId: 'L1',
      notification: 'sent',
    })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/child-consent')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })
  it('errors become ChildConsentError with Korean text', async () => {
    const answer = (s: number, body: unknown) => (async () => jsonResponse(s, body)) as unknown as typeof fetch
    await expect(requestChildConsent('t', { birthYm: '2016-03', aiConsent: false }, answer(409, { code: 'too_many_children' }))).rejects.toMatchObject({
      message: '자녀 계정은 5명까지 만들 수 있어요.',
      status: 409,
      code: 'too_many_children',
    })
    await expect(requestChildConsent('t', { birthYm: '2030-01', aiConsent: false }, answer(400, { code: 'bad_request' }))).rejects.toMatchObject({
      message: BIRTH_YM_REJECTED_MESSAGE,
    })
    const offline = (async () => Promise.reject(new Error('x'))) as unknown as typeof fetch
    await expect(resendChildConsent('t', 'L1', offline)).rejects.toBeInstanceOf(ChildConsentError)
  })
  it('resend and end bodies', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: true, linkId: 'L1', notification: 'pending', childDeleted: true }))
    expect(await resendChildConsent('t', 'L1', fetchImpl as unknown as typeof fetch)).toEqual({ linkId: 'L1', notification: 'pending' })
    expect(await endChildConsent('t', 'L1', fetchImpl as unknown as typeof fetch)).toEqual({ childDeleted: true })
    const bodies = fetchImpl.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string))
    expect(bodies).toEqual([
      { action: 'resend', linkId: 'L1' },
      { action: 'end', linkId: 'L1', confirm: '자녀 계정 삭제' },
    ])
  })
})

describe('RPC wrappers', () => {
  it('my_children / set_child_ai_consent', async () => {
    const rpc = vi.fn(async () => [row])
    expect((await myChildren(rpc))[0].linkId).toBe('L1')
    await setChildAiConsent('L1', true, rpc)
    expect(rpc).toHaveBeenLastCalledWith('set_child_ai_consent', { p_link_id: 'L1', p_granted: true, p_version: 1 })
  })
  it('RPC exceptions are mapped', async () => {
    const rpc = vi.fn(async () => {
      throw new Error('not_found')
    })
    await expect(myChildren(rpc)).rejects.toMatchObject({ message: '자녀 정보를 찾지 못했어요. 목록을 새로 불러와 주세요.' })
  })
})

describe('?open=children', () => {
  it('detects and strips the parameter', () => {
    expect(hasOpenChildrenParam('?open=children')).toBe(true)
    expect(hasOpenChildrenParam('?demo=1&open=children')).toBe(true)
    expect(hasOpenChildrenParam('?open=account')).toBe(false)
    expect(hasOpenChildrenParam('')).toBe(false)
    expect(stripOpenParam('https://mnck.vercel.app/?open=children')).toBe('https://mnck.vercel.app/')
    expect(stripOpenParam('https://mnck.vercel.app/?a=1&open=children#x')).toBe('https://mnck.vercel.app/?a=1#x')
  })
})
