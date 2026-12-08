import { useState } from 'react'
import { getDeletedNotice, setDeletedNotice } from '../data/accountDelete'
import { checkChildInvite, clearAgeGate, inviteCheckMessage, isChildCodeComplete, saveAgeGate, type AgeAnswer } from '../data/ageGate'
import { appleSignInEnabled, signInWithApple, signInWithGoogle } from '../data/auth'
import { LEGAL_PATHS } from '../legal/route'
import { actions, useApp } from '../data/appStore'
import { browserStorage } from '../data/storage'
import { AgeQuestion } from './AgeQuestion'
import styles from './AuthScreens.module.css'

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.4 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.8-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-4.1-13.6-9.9l-7.8 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  )
}

function AppleMark() {
  return (
    <svg width="17" height="20" viewBox="0 0 17 20" aria-hidden="true" fill="currentColor">
      <path d="M14.04 10.62c-.02-2.33 1.9-3.45 1.99-3.5-1.08-1.59-2.77-1.8-3.37-1.83-1.43-.15-2.8.85-3.53.85-.73 0-1.85-.83-3.04-.81-1.56.02-3 .91-3.8 2.31-1.63 2.82-.42 6.99 1.17 9.28.78 1.12 1.7 2.38 2.91 2.33 1.17-.05 1.61-.75 3.02-.75 1.41 0 1.81.75 3.04.73 1.26-.02 2.05-1.14 2.82-2.27.89-1.3 1.25-2.56 1.27-2.62-.03-.01-2.44-.94-2.48-3.72zM11.72 3.77c.64-.78 1.08-1.86.96-2.94-.93.04-2.05.62-2.71 1.39-.6.69-1.12 1.79-.98 2.85 1.03.08 2.09-.53 2.73-1.3z" />
    </svg>
  )
}

type Provider = 'google' | 'apple'

export function LoginScreen() {
  const mode = useApp((s) => s.mode)
  const configured = mode === 'supabase'
  const showApple = appleSignInEnabled()
  const [busy, setBusy] = useState<Provider | null>(null)
  // Shown once right after the account was deleted (memory only).
  const [deletedNotice] = useState(getDeletedNotice)

  // 만 14세 question first (docs/CHILD_CONSENT_PLAN.md §3-1): sign-in stays disabled until answered;
  // under 14 needs a valid guardian invite code. The answer is kept for 30 min (mc.ageGate).
  const [answer, setAnswer] = useState<AgeAnswer | null>(null)
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)
  const ready = answer === 'adult' || (answer === 'child' && isChildCodeComplete(code))

  const signIn = async (provider: Provider) => {
    if (!answer || !ready) return
    setDeletedNotice(null)
    setCodeError(null)
    setBusy(provider)
    const storage = browserStorage()
    if (answer === 'child') {
      const message = inviteCheckMessage(await checkChildInvite(code))
      if (message) {
        setCodeError(message)
        setBusy(null)
        return
      }
    }
    saveAgeGate(storage, answer, answer === 'child' ? code : null, Date.now())
    try {
      await (provider === 'apple' ? signInWithApple() : signInWithGoogle())
    } catch (error) {
      clearAgeGate(storage)
      actions().showToast(error instanceof Error ? error.message : String(error), 'error')
      setBusy(null)
    }
  }

  return (
    <div className={styles.center}>
      <div className={styles.card}>
        <img className={styles.logo} src="/logo.svg" alt="" aria-hidden="true" width={72} height={72} />
        <h1 className={styles.appName}>MoneyCheck</h1>
        <p className={styles.lead}>
          달력으로 보는 우리 집 가계부.
          <br />
          가족과 같은 가계부를 함께 쓰고, 아이폰 앱과 자동으로 맞춰져요.
        </p>

        {deletedNotice && (
          <div className={styles.notice} role="status">
            <strong>{deletedNotice[0]}</strong>
            {deletedNotice.slice(1).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}

        <AgeQuestion
          answer={answer}
          onAnswer={(next) => {
            setAnswer(next)
            setCodeError(null)
          }}
          code={code}
          onCode={(next) => {
            setCode(next)
            setCodeError(null)
          }}
          error={codeError}
          disabled={busy !== null}
        />

        <button type="button" className={styles.google} onClick={() => void signIn('google')} disabled={!configured || !ready || busy !== null}>
          <GoogleMark />
          {busy === 'google' ? '이동 중…' : 'Google로 계속하기'}
        </button>
        {showApple && (
          <button type="button" className={styles.apple} onClick={() => void signIn('apple')} disabled={!configured || !ready || busy !== null}>
            <AppleMark />
            {busy === 'apple' ? '이동 중…' : 'Apple로 계속하기'}
          </button>
        )}

        <p className={styles.legal}>
          계속하면 <a href={LEGAL_PATHS.terms}>이용약관</a>과 <a href={LEGAL_PATHS.privacy}>개인정보처리방침</a>에 동의하는 것으로 봐요.
        </p>

        {!configured && (
          <div className={styles.notice} role="note">
            <strong>서버 설정이 필요해요</strong>
            <p>
              <code>web/.env.local</code>에 <code>VITE_SUPABASE_URL</code>과 <code>VITE_SUPABASE_ANON_KEY</code>를 넣고 다시
              실행하면 Google 로그인을 쓸 수 있어요. (Vercel에서는 프로젝트 환경 변수에 같은 이름으로 넣어요.)
            </p>
            <a className={styles.demoLink} href="?demo=1">
              데모로 둘러보기
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
