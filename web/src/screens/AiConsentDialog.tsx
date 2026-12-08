import { useId } from 'react'
import { Overlay } from '../components/Overlay'
import type { AiConsentChoice } from '../data/consent'
import { AI_CONSENT_AGREE, AI_CONSENT_DECLINE, AI_CONSENT_POINTS, AI_CONSENT_TITLE } from '../legal/consentText'
import { LEGAL_PATHS } from '../legal/route'
import styles from './OcrImport.module.css'

/**
 * Asked once before the first AI receipt reading (data/consent.ts ensure()). Closing it without a choice
 * (Esc / backdrop) cancels this import run.
 */
export function AiConsentDialog({ onChoose }: { onChoose: (choice: AiConsentChoice) => void }) {
  const titleId = useId()
  const listId = useId()
  return (
    <Overlay onClose={() => onChoose('cancel')} placement="bottom" labelledBy={titleId} describedBy={listId} className={styles.editPanel}>
      <div className={styles.consent}>
        <h2 id={titleId} className={styles.editTitle}>
          {AI_CONSENT_TITLE}
        </h2>
        <ul id={listId} className={styles.consentPoints}>
          {AI_CONSENT_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <a className={styles.consentLink} href={LEGAL_PATHS.privacy} target="_blank" rel="noopener noreferrer">
          개인정보처리방침 보기
        </a>
        <div className={styles.consentButtons}>
          <button type="button" className={styles.primaryButton} onClick={() => onChoose('agree')} data-autofocus>
            {AI_CONSENT_AGREE}
          </button>
          <button type="button" className={styles.secondaryButton} onClick={() => onChoose('decline')}>
            {AI_CONSENT_DECLINE}
          </button>
        </div>
      </div>
    </Overlay>
  )
}
