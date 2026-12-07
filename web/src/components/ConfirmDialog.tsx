import { useId } from 'react'
import { Overlay } from './Overlay'
import styles from './ConfirmDialog.module.css'

export interface ConfirmDialogProps {
  title: string
  message?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Red confirm button (delete). Default true. */
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** iOS-style alert with 취소 / 확인 buttons. Esc or the backdrop cancels; focus starts on 취소. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = '삭제',
  cancelLabel = '취소',
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId()
  const messageId = useId()
  return (
    <Overlay onClose={onCancel} role="alertdialog" labelledBy={titleId} describedBy={message ? messageId : undefined} className={styles.dialog}>
      <div className={styles.text}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {message && (
          <p id={messageId} className={styles.message}>
            {message}
          </p>
        )}
      </div>
      <div className={styles.buttons}>
        <button type="button" className={styles.button} onClick={onCancel} data-autofocus>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={styles.button}
          data-kind={destructive ? 'danger' : 'primary'}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Overlay>
  )
}
