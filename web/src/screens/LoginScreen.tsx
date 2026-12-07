import { useState } from 'react'
import { signInWithGoogle } from '../data/auth'
import { actions, useApp } from '../data/appStore'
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

export function LoginScreen() {
  const mode = useApp((s) => s.mode)
  const configured = mode === 'supabase'
  const [busy, setBusy] = useState(false)

  const signIn = async () => {
    setBusy(true)
    try {
      await signInWithGoogle()
    } catch (error) {
      actions().showToast(error instanceof Error ? error.message : String(error), 'error')
      setBusy(false)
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

        <button type="button" className={styles.google} onClick={signIn} disabled={!configured || busy}>
          <GoogleMark />
          {busy ? '이동 중…' : 'Google로 계속하기'}
        </button>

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
