// Outgoing e-mail for the guardian consent flow (docs/CHILD_CONSENT_PLAN.md §2).
// Resend (https://resend.com) when RESEND_API_KEY and NOTIFY_FROM_EMAIL are set; otherwise a no-op that
// reports 'pending' so the consent stays "발송 대기" until the operator configures sending.
//
// Env (server only, Vercel → Settings → Environment Variables; never a VITE_ variable):
//   RESEND_API_KEY      re_… key from resend.com
//   NOTIFY_FROM_EMAIL   sender, e.g. "MoneyCheck <no-reply@example.com>" (domain verified in Resend)
//
// send() never throws and never logs the key, the recipient or the provider's response body.

export const RESEND_API_URL = 'https://api.resend.com/emails'
/** Per send. */
export const NOTIFY_TIMEOUT_MS = 8_000

export type NotifyStatus = 'sent' | 'pending' | 'failed'
export type NotifyProvider = 'resend' | 'none'

export interface NotifyMessage {
  to: string
  subject: string
  text: string
}

export interface NotifyResult {
  status: NotifyStatus
  provider: NotifyProvider
  /** Short code only (e.g. http_403, timeout, network); never a message from the provider. */
  errorCode?: string
}

export interface Notifier {
  send(message: NotifyMessage): Promise<NotifyResult>
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

type Env = Record<string, string | undefined>

/** 'abcd@gmail.com' → 'ab***@gmail.com'. Never returns the full local part; '***' when it is not an address. */
export function maskEmail(email: string): string {
  const value = email.trim()
  const at = value.lastIndexOf('@')
  if (at <= 0 || at === value.length - 1) return '***'
  const local = value.slice(0, at)
  const domain = value.slice(at + 1)
  const keep = local.length > 2 ? 2 : 1
  return `${local.slice(0, keep)}***@${domain}`
}

/** No sending configured: no network call, the message stays pending. */
export const noopNotifier: Notifier = {
  async send() {
    return { status: 'pending', provider: 'none' }
  },
}

export function createResendNotifier(apiKey: string, from: string, fetchFn: FetchLike, timeoutMs = NOTIFY_TIMEOUT_MS): Notifier {
  return {
    async send(message) {
      const controller = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<NotifyResult>((resolve) => {
        timer = setTimeout(() => {
          controller.abort()
          resolve({ status: 'failed', provider: 'resend', errorCode: 'timeout' })
        }, timeoutMs)
      })
      const run = async (): Promise<NotifyResult> => {
        let res: Response
        try {
          res = await fetchFn(RESEND_API_URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
            signal: controller.signal,
          })
        } catch {
          return { status: 'failed', provider: 'resend', errorCode: controller.signal.aborted ? 'timeout' : 'network' }
        }
        if (res.ok) return { status: 'sent', provider: 'resend' }
        return { status: 'failed', provider: 'resend', errorCode: `http_${res.status}` }
      }
      try {
        return await Promise.race([run(), timeout])
      } catch {
        return { status: 'failed', provider: 'resend', errorCode: 'unknown' }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

/** Resend when RESEND_API_KEY and NOTIFY_FROM_EMAIL are both set, otherwise the no-op notifier. */
export function createNotifierFromEnv(env: Env, fetchFn: FetchLike): Notifier {
  const apiKey = env.RESEND_API_KEY?.trim() ?? ''
  const from = env.NOTIFY_FROM_EMAIL?.trim() ?? ''
  if (!apiKey || !from) return noopNotifier
  return createResendNotifier(apiKey, from, fetchFn)
}
