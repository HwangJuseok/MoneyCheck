import { describe, expect, it, vi } from 'vitest'
import { createNotifierFromEnv, createResendNotifier, maskEmail, RESEND_API_URL, type FetchLike } from './notifier'

const message = { to: 'parent@example.com', subject: '제목', text: '본문' }

describe('maskEmail', () => {
  it('keeps two characters of the local part and the domain', () => {
    expect(maskEmail('abcd@gmail.com')).toBe('ab***@gmail.com')
    expect(maskEmail('  parent@example.com ')).toBe('pa***@example.com')
    expect(maskEmail('abc@x.kr')).toBe('ab***@x.kr')
    expect(maskEmail('ab@x.kr')).toBe('a***@x.kr')
    expect(maskEmail('a@x.kr')).toBe('a***@x.kr')
  })

  it('never returns the input when it is not an address', () => {
    for (const bad of ['', 'abcd', '@gmail.com', 'abcd@']) expect(maskEmail(bad)).toBe('***')
  })
})

describe('createNotifierFromEnv', () => {
  it('without RESEND_API_KEY or NOTIFY_FROM_EMAIL: pending / none and no network call', async () => {
    const fetchFn = vi.fn<FetchLike>()
    for (const env of [{}, { RESEND_API_KEY: 're_x' }, { NOTIFY_FROM_EMAIL: 'a@b.c' }, { RESEND_API_KEY: ' ', NOTIFY_FROM_EMAIL: 'a@b.c' }]) {
      expect(await createNotifierFromEnv(env, fetchFn).send(message)).toEqual({ status: 'pending', provider: 'none' })
    }
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('with both: POSTs to Resend with the bearer key, sender and recipient', async () => {
    const fetchFn = vi.fn<FetchLike>(async () => new Response('{"id":"x"}', { status: 200 }))
    const notifier = createNotifierFromEnv({ RESEND_API_KEY: ' re_test ', NOTIFY_FROM_EMAIL: 'MoneyCheck <no-reply@example.com>' }, fetchFn)
    expect(await notifier.send(message)).toEqual({ status: 'sent', provider: 'resend' })
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe(RESEND_API_URL)
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_test')
    expect(JSON.parse(init.body as string)).toEqual({ from: 'MoneyCheck <no-reply@example.com>', to: ['parent@example.com'], subject: '제목', text: '본문' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('createResendNotifier', () => {
  it('non-2xx → failed with only the status code', async () => {
    const fetchFn: FetchLike = async () => new Response('{"message":"secret detail"}', { status: 403 })
    expect(await createResendNotifier('k', 'f@x.kr', fetchFn).send(message)).toEqual({ status: 'failed', provider: 'resend', errorCode: 'http_403' })
  })

  it('network error → failed / network, never throws', async () => {
    const fetchFn: FetchLike = async () => Promise.reject(new Error('boom'))
    expect(await createResendNotifier('k', 'f@x.kr', fetchFn).send(message)).toEqual({ status: 'failed', provider: 'resend', errorCode: 'network' })
  })

  it('timeout → failed / timeout and the request is aborted', async () => {
    let signal: AbortSignal | undefined
    const fetchFn: FetchLike = (_url, init) => {
      signal = init.signal ?? undefined
      return new Promise<Response>(() => {})
    }
    expect(await createResendNotifier('k', 'f@x.kr', fetchFn, 20).send(message)).toEqual({ status: 'failed', provider: 'resend', errorCode: 'timeout' })
    expect(signal?.aborted).toBe(true)
  })

  it('a fetch that throws synchronously is still a failed result', async () => {
    const fetchFn: FetchLike = () => {
      throw new Error('sync')
    }
    expect(await createResendNotifier('k', 'f@x.kr', fetchFn).send(message)).toMatchObject({ status: 'failed', provider: 'resend' })
  })
})
