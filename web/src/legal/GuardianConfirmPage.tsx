// /guardian-confirm?token=…: short explanation + "동의 확인" button (lazy-loaded from main.tsx, no app boot).

import { useEffect, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useLaunchSplash } from '../hooks/useLaunchSplash'
import { useThemeEffect } from '../hooks/useThemeEffect'
import {
  confirmGuardianConsent,
  guardianConfirmMessage,
  isGuardianConfirmSuccess,
  stripTokenParam,
  tokenFromSearch,
  type GuardianConfirmOutcome,
} from './guardianConfirm'
import { GUARDIAN_CONFIRM_BUTTON, GUARDIAN_CONFIRM_EXPLAIN, GUARDIAN_CONFIRM_TITLE } from './guardianConsentText'
import legal from './LegalPage.module.css'
import styles from './GuardianConfirmPage.module.css'

export type GuardianConfirmViewState = 'idle' | 'busy' | GuardianConfirmOutcome

/** The page itself (pure: no effects), used by GuardianConfirmPage and the static render test. */
export function GuardianConfirmView({
  hasToken,
  state,
  onConfirm,
}: {
  hasToken: boolean
  state: GuardianConfirmViewState
  onConfirm?: () => void
}) {
  const outcome = state === 'idle' || state === 'busy' ? (hasToken ? null : 'invalid') : state
  const success = isGuardianConfirmSuccess(outcome)
  const done = success || outcome === 'invalid' || outcome === 'expired'
  return (
    <div className={legal.page}>
      <main className={legal.container}>
        <a className={legal.back} href="/">
          <ChevronLeft size={18} strokeWidth={2.4} aria-hidden="true" />
          MoneyCheck로 돌아가기
        </a>
        <header className={legal.header}>
          <h1 className={legal.title}>{GUARDIAN_CONFIRM_TITLE}</h1>
        </header>
        <section className={legal.section}>
          {GUARDIAN_CONFIRM_EXPLAIN.map((text) => (
            <p key={text} className={legal.paragraph}>
              {text}
            </p>
          ))}
        </section>
        {outcome && (
          <p className={success ? styles.success : styles.error} role={success ? 'status' : 'alert'}>
            {guardianConfirmMessage(outcome)}
          </p>
        )}
        {!done && (
          <button type="button" className={styles.button} onClick={onConfirm} disabled={!hasToken || state === 'busy'}>
            {state === 'busy' ? '확인 중…' : GUARDIAN_CONFIRM_BUTTON}
          </button>
        )}
      </main>
    </div>
  )
}

export default function GuardianConfirmPage() {
  useThemeEffect()
  useLaunchSplash(true)
  // Read once; the token then leaves the address bar / history.
  const [token] = useState(() => (typeof window === 'undefined' ? null : tokenFromSearch(window.location.search)))
  const [state, setState] = useState<GuardianConfirmViewState>('idle')

  useEffect(() => {
    document.title = GUARDIAN_CONFIRM_TITLE
    if (tokenFromSearch(window.location.search)) {
      window.history.replaceState(window.history.state, '', stripTokenParam(window.location.href))
    }
  }, [])

  const confirm = async () => {
    if (!token) return
    setState('busy')
    setState(await confirmGuardianConsent(token))
  }

  return <GuardianConfirmView hasToken={token != null} state={state} onConfirm={() => void confirm()} />
}
