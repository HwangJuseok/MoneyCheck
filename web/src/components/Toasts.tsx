import { useEffect } from 'react'
import { CircleAlert, X } from 'lucide-react'
import { actions, useApp } from '../data/appStore'
import type { Toast } from '../data/store'
import styles from './Toasts.module.css'

const DURATION_MS = 3500

function ToastItem({ toast }: { toast: Toast }) {
  useEffect(() => {
    const timer = setTimeout(() => actions().dismissToast(toast.id), DURATION_MS)
    return () => clearTimeout(timer)
  }, [toast.id])

  return (
    <div className={styles.toast} data-kind={toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>
      {toast.kind === 'error' && <CircleAlert className={styles.icon} size={20} strokeWidth={1.75} aria-hidden="true" />}
      <span className={styles.message}>{toast.message}</span>
      <button type="button" className={styles.dismiss} aria-label="알림 닫기" onClick={() => actions().dismissToast(toast.id)}>
        <X size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </div>
  )
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  return (
    <div className={styles.region} aria-live="polite">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  )
}
