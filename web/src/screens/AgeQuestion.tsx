// "만 14세 이상인가요?" with two choices and the always-visible note that under 14 needs the guardian's
// invite code; under 14 shows the guardian guidance and the 10-character invite code input. Shared by the
// login screen and the age-check screen (App phase 'ageGate').

import {
  AGE_ADULT_LABEL,
  AGE_CHILD_LABEL,
  AGE_CHOICE_NOTE,
  AGE_QUESTION,
  CHILD_CODE_LENGTH,
  CHILD_GUIDE_TEXT,
  CHILD_GUIDE_TITLE,
  normalizeChildCode,
  type AgeAnswer,
} from '../data/ageGate'
import styles from './AuthScreens.module.css'

interface AgeQuestionProps {
  answer: AgeAnswer | null
  onAnswer: (answer: AgeAnswer) => void
  code: string
  onCode: (code: string) => void
  error?: string | null
  disabled?: boolean
  /** Enter in the code field. */
  onSubmitCode?: () => void
}

export function AgeQuestion({ answer, onAnswer, code, onCode, error, disabled, onSubmitCode }: AgeQuestionProps) {
  return (
    <>
      <p className={styles.question} id="age-question">
        {AGE_QUESTION}
      </p>
      <div className={styles.choices} role="radiogroup" aria-labelledby="age-question">
        <button
          type="button"
          role="radio"
          aria-checked={answer === 'adult'}
          className={styles.choice}
          disabled={disabled}
          onClick={() => onAnswer('adult')}
        >
          {AGE_ADULT_LABEL}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={answer === 'child'}
          className={styles.choice}
          disabled={disabled}
          onClick={() => onAnswer('child')}
        >
          {AGE_CHILD_LABEL}
        </button>
      </div>
      <p className={styles.hint}>{AGE_CHOICE_NOTE}</p>
      {answer === 'child' && (
        <div className={`${styles.notice} ${styles.guide}`}>
          <strong>{CHILD_GUIDE_TITLE}</strong>
          <p>{CHILD_GUIDE_TEXT}</p>
          <input
            className={`${styles.input} ${styles.code}`}
            style={{ width: '100%', boxSizing: 'border-box' }}
            value={code}
            placeholder={`자녀 초대 코드 ${CHILD_CODE_LENGTH}자리`}
            aria-label="자녀 초대 코드"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            onChange={(e) => onCode(normalizeChildCode(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSubmitCode?.()
            }}
          />
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </>
  )
}
