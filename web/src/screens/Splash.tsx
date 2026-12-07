import { useEffect, useState } from 'react'
import { actions, useApp } from '../data/appStore'
import { isStandalone, useStartupFailed } from '../hooks/useLaunchSplash'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useOnline } from '../hooks/useOnline'
import styles from './AuthScreens.module.css'
import launch from './Splash.module.css'

/**
 * Loading screen. When the first household lookup fails (no cached 가계부 to show), it turns into an
 * error state with a retry button, and retries by itself when the connection comes back.
 * In the home-screen app the loading state uses the launch-image layout (logo + wordmark) in the app's theme;
 * the very first load is covered by #launch-splash in index.html (src/hooks/useLaunchSplash.ts).
 */
export function Splash() {
  const failed = useStartupFailed()
  const theme = useApp((s) => s.prefs.theme)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const status = useApp((s) => s.status)
  const error = useApp((s) => s.error)
  const online = useOnline()
  const [retrying, setRetrying] = useState(false)

  const retry = async () => {
    setRetrying(true)
    try {
      await actions().loadHousehold()
    } finally {
      setRetrying(false)
    }
  }

  useEffect(() => {
    if (failed && online) void actions().loadHousehold()
  }, [failed, online])

  if (failed && !retrying) {
    const offline = status === 'offline' || !online
    return (
      <div className={styles.center}>
        <div className={styles.card} role="alert">
          <img className={styles.logo} src="/logo.svg" alt="" aria-hidden="true" width={72} height={72} />
          <h1 className={styles.heading} style={{ textAlign: 'center' }}>
            {offline ? '인터넷에 연결되어 있지 않아요' : '가계부를 불러오지 못했어요'}
          </h1>
          <p className={styles.lead}>
            {offline ? '연결되면 자동으로 다시 불러올게요.' : `잠시 후 다시 시도해 주세요.${error ? ` (${error})` : ''}`}
          </p>
          <button type="button" className={styles.primary} onClick={() => void retry()}>
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  if (isStandalone()) {
    const dark = theme === 'Dark' || theme === 'BlackPink' || (theme === 'System' && systemDark)
    return (
      <div className={launch.launch} role="status" aria-label="불러오는 중">
        <img className={launch.logo} src="/logo.svg" alt="" aria-hidden="true" />
        <img className={launch.word} src={dark ? '/splash/wordmark-dark.png' : '/splash/wordmark-light.png'} alt="MoneyCheck" />
        <span className={launch.spinner} aria-hidden="true" />
      </div>
    )
  }

  return (
    <div className={styles.center} role="status" aria-label="불러오는 중">
      <img className={styles.logo} src="/logo.svg" alt="" aria-hidden="true" width={72} height={72} />
      <span className={styles.spinner} aria-hidden="true" />
    </div>
  )
}
