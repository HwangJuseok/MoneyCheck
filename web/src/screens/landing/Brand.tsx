import styles from '../AuthScreens.module.css'

/** Small logo + "MoneyCheck": the landing header band and the top of the auth screens (plan §2-6, §3-1). */
export function Brand({ className }: { className?: string }) {
  return (
    <p className={className ? `${styles.brand} ${className}` : styles.brand}>
      <img className={styles.brandLogo} src="/logo.svg" alt="" aria-hidden="true" width={28} height={28} />
      <span>MoneyCheck</span>
    </p>
  )
}
