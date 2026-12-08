// One-time notice on a child account's first screen (docs/CHILD_CONSENT_PLAN.md §3-7).

import { useId, useState } from 'react'
import { CHILD_INTRO_MESSAGE, childIntroSeen, markChildIntroSeen, useAgeGate } from '../data/ageGate'
import { browserStorage } from '../data/storage'
import { Overlay } from '../components/Overlay'
import styles from '../components/ConfirmDialog.module.css'

export function ChildIntroNotice() {
  const userId = useAgeGate((s) => (s.status === 'child' ? s.userId : null))
  const [closedFor, setClosedFor] = useState<string | null>(null)
  const titleId = useId()
  const messageId = useId()
  if (!userId || closedFor === userId || childIntroSeen(browserStorage(), userId)) return null

  const close = () => {
    markChildIntroSeen(browserStorage(), userId)
    setClosedFor(userId)
  }

  return (
    <Overlay onClose={close} role="alertdialog" labelledBy={titleId} describedBy={messageId} className={styles.dialog}>
      <div className={styles.text}>
        <h2 id={titleId} className={styles.title}>
          반가워요!
        </h2>
        <p id={messageId} className={styles.message} style={{ textAlign: 'left', lineHeight: 1.6 }}>
          {CHILD_INTRO_MESSAGE}
        </p>
      </div>
      <div className={styles.buttons} style={{ gridTemplateColumns: '1fr' }}>
        <button type="button" className={styles.button} onClick={close} data-autofocus>
          알겠어요
        </button>
      </div>
    </Overlay>
  )
}
