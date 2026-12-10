import { useState, type FormEvent } from 'react'
import { useIsChild } from '../data/ageGate'
import { signOut } from '../data/auth'
import { actions, useApp } from '../data/appStore'
import styles from './AuthScreens.module.css'
import { Brand } from './landing/Brand'

const CODE_LENGTH = 8

export function Onboarding() {
  const email = useApp((s) => s.session?.user.email ?? null)
  const [name, setName] = useState('우리 가계부')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  // Child accounts (만 14세 미만) join only through the guardian's invite; they cannot create / join here.
  const child = useIsChild()

  const create = async (e: FormEvent) => {
    e.preventDefault()
    setBusy('create')
    await actions().createHousehold(name.trim() || '우리 가계부')
    setBusy(null)
  }

  const join = async (e: FormEvent) => {
    e.preventDefault()
    if (code.length !== CODE_LENGTH) return
    setBusy('join')
    await actions().joinHousehold(code)
    setBusy(null)
  }

  const logout = async () => {
    try {
      await signOut()
    } catch (error) {
      actions().showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }

  if (child) {
    return (
      <div className={styles.center}>
        <div className={styles.card}>
          <Brand />
          <h1 className={styles.heading}>가계부 연결</h1>
          <p className={styles.lead}>
            {email ? `${email} 계정으로 로그인했어요. ` : ''}보호자의 가계부에 연결되어 있지 않아요. 보호자에게 물어봐 주세요.
          </p>
          <button type="button" className={styles.textButton} onClick={logout}>
            다른 계정으로 로그인
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.center}>
      <div className={styles.card}>
        <Brand />
        <h1 className={styles.heading}>가계부 연결</h1>
        <p className={styles.lead}>
          {email ? `${email} 계정으로 로그인했어요. ` : ''}새 가계부를 만들거나, 가족이 보내 준 초대 코드로 참여해 주세요.
        </p>

        <form className={styles.section} onSubmit={create}>
          <h2 className={styles.sectionTitle}>새 가계부 만들기</h2>
          <label className={styles.label} htmlFor="household-name">
            가계부 이름
          </label>
          <input
            id="household-name"
            className={styles.input}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
          <button type="submit" className={styles.primary} disabled={busy !== null}>
            {busy === 'create' ? '만드는 중…' : '만들기'}
          </button>
        </form>

        <div className={styles.divider}>
          <span>또는</span>
        </div>

        <form className={styles.section} onSubmit={join}>
          <h2 className={styles.sectionTitle}>초대 코드로 참여</h2>
          <label className={styles.label} htmlFor="invite-code">
            초대 코드 8자리
          </label>
          <input
            id="invite-code"
            className={`${styles.input} ${styles.code}`}
            value={code}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={CODE_LENGTH}
            placeholder="AB12CD34"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, CODE_LENGTH))}
          />
          <button type="submit" className={styles.secondary} disabled={busy !== null || code.length !== CODE_LENGTH}>
            {busy === 'join' ? '참여하는 중…' : '참여하기'}
          </button>
          <p className={styles.hint}>
            가족은 가계부를 만든 사람이 설정 &gt; 계정에서 만든 초대 코드(7일 동안 유효)로 같은 가계부에 참여할 수 있어요.
          </p>
        </form>

        <button type="button" className={styles.textButton} onClick={logout}>
          다른 계정으로 로그인
        </button>
      </div>
    </div>
  )
}
