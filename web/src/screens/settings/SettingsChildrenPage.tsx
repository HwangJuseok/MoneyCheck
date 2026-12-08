// 설정 → 계정 및 가족 공유 → 자녀 계정 (guardians, docs/CHILD_CONSENT_PLAN.md §3-4): the children this
// guardian consented for, their status, the invite code (copy / reissue), resend of the confirmation
// e-mail, the child's AI receipt-reading toggle, the number of entries the child made, and withdrawing the
// consent (= deleting the child account right away, N3). A withdrawn link whose child account could not be
// deleted yet shows "삭제 마무리 필요" with a retry (POST {action:'end'} again). "자녀 추가" opens the consent screen.

import { useCallback, useEffect, useState } from 'react'
import { Copy, Mail, ScanText, ListChecks, Plus, RefreshCw, UserX } from 'lucide-react'
import { actions, useApp } from '../../data/appStore'
import { currentSession } from '../../data/auth'
import {
  CHILD_DELETE_PENDING_NOTE,
  CHILD_DELETE_RETRY_LABEL,
  CHILD_END_CONFIRM,
  ChildConsentError,
  childErrorMessage,
  childStatusLabel,
  childTitle,
  endChildConsent,
  formatBirthYm,
  isEndConfirmText,
  MAX_OPEN_CHILDREN,
  myChildren,
  notificationMessage,
  openChildCount,
  reissueChildInvite,
  resendChildConsent,
  setChildAiConsent,
  type ChildLink,
} from '../../data/children'
import { AI_CONSENT_POINTS } from '../../legal/consentText'
import { copyText } from './settingsDom'
import { SettingsChildConsentForm } from './SettingsChildConsentForm'
import { SettingsDialog, SettingsGroup, SettingsPageHeader, SettingsRow, SettingsToggle } from './SettingsUI'
import { formatInviteExpiry, isInviteExpired } from './settingsUtil'
import styles from './Settings.module.css'

const errorText = (err: unknown) => (err instanceof ChildConsentError ? err.message : childErrorMessage(null))

async function accessToken(): Promise<string> {
  const token = (await currentSession())?.access_token ?? null
  if (!token) throw new ChildConsentError(childErrorMessage('unauthorized'), 401, 'unauthorized')
  return token
}

/** Withdraw the consent: typed confirmation, then POST {action:'end'}. */
function EndChildDialog({ link, onClose, onEnded }: { link: ChildLink; onClose: () => void; onEnded: (childDeleted: boolean) => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canSubmit = isEndConfirmText(text) && !busy

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      const result = await endChildConsent(await accessToken(), link.linkId)
      onEnded(result.childDeleted)
    } catch (err) {
      setBusy(false)
      setError(errorText(err))
    }
  }

  return (
    <SettingsDialog
      alert
      title="동의를 철회하고 자녀 계정을 지울까요?"
      onClose={() => !busy && onClose()}
      actions={
        <>
          <button type="button" className={styles.cancelButton} onClick={onClose} disabled={busy} data-autofocus>
            취소
          </button>
          <button type="button" className={styles.destructiveButton} onClick={() => void submit()} disabled={!canSubmit}>
            {busy ? '지우는 중…' : '철회하고 삭제'}
          </button>
        </>
      }
    >
      <ul className={styles.deleteList}>
        {link.status === 'active' ? (
          <>
            <li>자녀 계정과 로그인 정보가 바로 지워져요.</li>
            <li>자녀가 적은 내역은 가족 가계부에 그대로 남아요.</li>
          </>
        ) : (
          <li>보호자 동의가 철회되고, 자녀는 이 동의로 가입할 수 없어요.</li>
        )}
        <li>되돌릴 수 없어요. 다시 쓰려면 처음부터 동의해야 해요.</li>
      </ul>
      <label className={styles.deleteLabel}>
        계속하려면 &lsquo;{CHILD_END_CONFIRM}&rsquo;를 입력해 주세요.
        <input
          className={styles.input}
          value={text}
          placeholder={CHILD_END_CONFIRM}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void submit()
          }}
        />
      </label>
      {error && (
        <p className={styles.deleteError} role="alert">
          {error}
        </p>
      )}
    </SettingsDialog>
  )
}

function ChildCard({
  link,
  now,
  busy,
  onCopy,
  onReissue,
  onResend,
  onToggleAi,
  onEnd,
  onRetryDelete,
}: {
  link: ChildLink
  now: number
  busy: boolean
  onCopy: () => void
  onReissue: () => void
  onResend: () => void
  onToggleAi: (next: boolean) => void
  onEnd: () => void
  onRetryDelete: () => void
}) {
  const birth = formatBirthYm(link.birthYm)
  const codeExpired = isInviteExpired(link.inviteExpiresAt, now)
  const showCode = link.status === 'confirmed' && link.inviteCode && !codeExpired
  const expiry = formatInviteExpiry(link.inviteExpiresAt)
  if (link.status === 'ended') {
    // Consent withdrawn, the child account is not deleted yet: only the retry is offered.
    return (
      <SettingsGroup title={childTitle(link)} footer={CHILD_DELETE_PENDING_NOTE}>
        <SettingsRow title="상태" subtitle={birth ?? undefined} value={childStatusLabel(link)} />
        <SettingsRow
          icon={RefreshCw}
          title={busy ? '지우는 중…' : CHILD_DELETE_RETRY_LABEL}
          danger
          chevron={false}
          disabled={busy}
          onClick={onRetryDelete}
        />
      </SettingsGroup>
    )
  }
  return (
    <SettingsGroup title={childTitle(link)}>
      <SettingsRow
        title="상태"
        subtitle={[birth, link.status === 'active' ? link.childEmail : null].filter(Boolean).join(' · ') || undefined}
        value={childStatusLabel(link)}
      />
      {link.status === 'confirmed' && (
        <div className={styles.cardPadded} style={{ display: 'flex', flexDirection: 'column' }}>
          {showCode ? (
            <>
              <div className={styles.code} aria-label={`자녀 초대 코드 ${link.inviteCode!.split('').join(' ')}`}>
                {link.inviteCode}
              </div>
              {expiry && (
                <span className={styles.periodText} style={{ textAlign: 'center' }}>
                  {expiry}
                </span>
              )}
            </>
          ) : (
            <p className={styles.consentText}>초대 코드가 만료됐어요. 새 코드를 발급해 주세요.</p>
          )}
          <div className={styles.buttonRow}>
            {showCode && (
              <button type="button" className={styles.smallButton} style={{ minHeight: 44 }} onClick={onCopy} disabled={busy}>
                <Copy size={15} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />
                복사
              </button>
            )}
            <button type="button" className={styles.smallButton} style={{ minHeight: 44 }} onClick={onReissue} disabled={busy}>
              <RefreshCw size={15} style={{ verticalAlign: '-2px', marginRight: 4 }} aria-hidden="true" />새 코드 발급
            </button>
          </div>
          <p className={styles.footer} style={{ margin: 0 }}>
            자녀가 로그인 화면에서 &lsquo;아니요, 만 14세 미만이에요&rsquo;를 고르고 이 코드를 적으면 가입돼요. 코드는 한 번만 쓸 수 있어요.
          </p>
        </div>
      )}
      {link.status === 'email_pending' && (
        <SettingsRow icon={Mail} title="확인 메일 다시 보내기" chevron={false} disabled={busy} onClick={onResend} />
      )}
      <SettingsRow
        icon={ScanText}
        title="자녀의 AI 영수증 인식"
        subtitle={link.aiConsent ? '영수증 사진을 Anthropic의 Claude AI로 보내 읽어요' : '사진을 기기 안에서만 읽어요'}
        trailing={<SettingsToggle label="자녀의 AI 영수증 인식" checked={link.aiConsent} disabled={busy} onChange={onToggleAi} />}
      />
      {link.status === 'active' && <SettingsRow icon={ListChecks} title={`자녀가 입력한 내역 ${link.entryCount}건`} />}
      <SettingsRow icon={UserX} title="동의 철회 및 자녀 계정 삭제" danger chevron={false} disabled={busy} onClick={onEnd} />
    </SettingsGroup>
  )
}

export function SettingsChildrenPage({ onBack }: { onBack: () => void }) {
  const guardianEmail = useApp((s) => s.session?.user.email ?? null)
  const [links, setLinks] = useState<ChildLink[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [ending, setEnding] = useState<ChildLink | null>(null)
  const [askAi, setAskAi] = useState<ChildLink | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    try {
      const next = await myChildren()
      setLinks(next)
      setLoadError(null)
      setNow(Date.now())
    } catch (err) {
      setLoadError(errorText(err))
    }
  }, [])

  useEffect(() => {
    let alive = true
    myChildren()
      .then((next) => {
        if (alive) setLinks(next)
      })
      .catch((err: unknown) => {
        if (alive) setLoadError(errorText(err))
      })
    return () => {
      alive = false
    }
  }, [])

  const run = async (link: ChildLink, task: () => Promise<void>) => {
    setBusyId(link.linkId)
    try {
      await task()
    } catch (err) {
      actions().showToast(errorText(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const copy = async (link: ChildLink) => {
    if (!link.inviteCode) return
    const ok = await copyText(link.inviteCode)
    actions().showToast(ok ? '자녀 초대 코드를 복사했어요' : '복사하지 못했어요. 코드를 직접 적어 주세요.', ok ? 'info' : 'error')
  }

  const reissue = (link: ChildLink) =>
    run(link, async () => {
      await reissueChildInvite(link.linkId)
      await load()
      actions().showToast('새 자녀 초대 코드를 발급했어요. 이전 코드는 쓸 수 없어요.')
    })

  const resend = (link: ChildLink) =>
    run(link, async () => {
      const result = await resendChildConsent(await accessToken(), link.linkId)
      setMessage(notificationMessage(result.notification, guardianEmail))
      await load()
    })

  // The consent is already withdrawn (status 'ended'): finish deleting the child account.
  const retryDelete = (link: ChildLink) =>
    run(link, async () => {
      const result = await endChildConsent(await accessToken(), link.linkId)
      actions().showToast(result.childDeleted ? '자녀 계정을 지웠어요' : '자녀 계정 삭제를 마쳤어요')
      await load()
    })

  const saveAi = (link: ChildLink, granted: boolean) =>
    run(link, async () => {
      setLinks(await setChildAiConsent(link.linkId, granted))
      actions().showToast(granted ? '자녀의 AI 영수증 인식을 켰어요' : '자녀의 AI 영수증 인식을 껐어요. 사진은 기기 안에서 읽어요.')
    })

  if (adding) {
    return (
      <SettingsChildConsentForm
        guardianEmail={guardianEmail}
        onBack={() => setAdding(false)}
        onDone={(text) => {
          setAdding(false)
          setMessage(text)
          void load()
        }}
      />
    )
  }

  const full = openChildCount(links ?? []) >= MAX_OPEN_CHILDREN

  return (
    <>
      <SettingsPageHeader title="자녀 계정" onBack={onBack} backLabel="계정 및 가족 공유" />

      {message && (
        <p className={styles.resultMessage} role="status">
          {message}
        </p>
      )}

      {loadError && (
        <SettingsGroup padded>
          <p className={styles.deleteError} role="alert">
            {loadError}
          </p>
          <button type="button" className={styles.smallButton} style={{ minHeight: 44 }} onClick={() => void load()}>
            다시 불러오기
          </button>
        </SettingsGroup>
      )}

      {links === null && !loadError && <p className={styles.footer}>불러오는 중…</p>}

      {links?.map((link) => (
        <ChildCard
          key={link.linkId}
          link={link}
          now={now}
          busy={busyId === link.linkId}
          onCopy={() => void copy(link)}
          onReissue={() => void reissue(link)}
          onResend={() => void resend(link)}
          onToggleAi={(next) => (next ? setAskAi(link) : void saveAi(link, false))}
          onEnd={() => setEnding(link)}
          onRetryDelete={() => void retryDelete(link)}
        />
      ))}

      <SettingsGroup
        footer={
          full
            ? `자녀 계정은 ${MAX_OPEN_CHILDREN}명까지 만들 수 있어요.`
            : '만 14세 미만 자녀는 보호자가 동의해야 가입할 수 있어요. 동의하면 보호자 계정 이메일로 확인 메일이 가고, 메일의 링크를 누르면 자녀 초대 코드가 만들어져요.'
        }
      >
        <SettingsRow icon={Plus} title="자녀 추가" accent disabled={links === null || full} onClick={() => setAdding(true)} />
      </SettingsGroup>

      {ending && (
        <EndChildDialog
          link={ending}
          onClose={() => setEnding(null)}
          onEnded={(childDeleted) => {
            setEnding(null)
            actions().showToast(childDeleted ? '동의를 철회하고 자녀 계정을 지웠어요' : '동의를 철회했어요')
            void load()
          }}
        />
      )}

      {askAi && (
        <SettingsDialog
          title="자녀의 영수증 사진을 AI로 읽을까요?"
          onClose={() => setAskAi(null)}
          actions={
            <>
              <button type="button" className={styles.cancelButton} onClick={() => setAskAi(null)} data-autofocus>
                취소
              </button>
              <button
                type="button"
                className={styles.confirmButton}
                onClick={() => {
                  const link = askAi
                  setAskAi(null)
                  void saveAi(link, true)
                }}
              >
                동의하고 켜기
              </button>
            </>
          }
        >
          <ul className={styles.consentList}>
            {AI_CONSENT_POINTS.slice(0, 3).map((point) => (
              <li key={point}>{point}</li>
            ))}
            <li>언제든 이 화면에서 끌 수 있어요. 끄면 자녀의 사진은 기기 안에서만 읽어요.</li>
          </ul>
        </SettingsDialog>
      )}
    </>
  )
}
