// 개인정보 및 약관: AI receipt-reading consent toggle (server record via data/consent.ts) and links to the
// public /terms, /privacy and /support pages. Turning the toggle on shows the same consent points as the OCR sheet.

import { useState } from 'react'
import { CircleHelp, FileText, ScanText, ShieldCheck } from 'lucide-react'
import { CHILD_AI_BY_GUARDIAN, useAgeGate } from '../../data/ageGate'
import { actions, appMode, useApp } from '../../data/appStore'
import { aiConsent, isConsentCurrent, useAiConsent } from '../../data/consent'
import { AI_CONSENT_AGREE, AI_CONSENT_POINTS, AI_CONSENT_TITLE } from '../../legal/consentText'
import { LEGAL_PATHS } from '../../legal/route'
import { SettingsDialog, SettingsGroup, SettingsRow, SettingsToggle } from './SettingsUI'
import styles from './Settings.module.css'

const SAVE_FAILED = '설정을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.'

export function SettingsPrivacyGroup() {
  const signedIn = useApp((s) => s.auth === 'signedIn')
  const available = appMode === 'supabase' && signedIn
  const granted = useAiConsent((s) => isConsentCurrent(s.record))
  const status = useAiConsent((s) => s.status)
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState(false)
  // Child account: the guardian decides (set in the guardian's 자녀 계정 page), so no toggle here.
  const childAi = useAgeGate((s) => (s.status === 'child' ? (s.child?.aiConsent === true ? 'on' : 'off') : null))

  const save = async (next: boolean) => {
    setSaving(true)
    try {
      await aiConsent.setConsent(next)
      actions().showToast(next ? 'AI 영수증 인식을 켰어요' : 'AI 영수증 인식을 껐어요. 사진은 기기 안에서 읽어요.')
    } catch {
      actions().showToast(SAVE_FAILED, 'error')
    } finally {
      setSaving(false)
    }
  }

  const onToggle = (next: boolean) => {
    if (next) setAsking(true)
    else void save(false)
  }

  const subtitle = !available
    ? '데모 모드에서는 사진을 기기 안에서만 읽어요'
    : status === 'error'
      ? '동의 상태를 불러오지 못했어요'
      : '영수증 사진을 Anthropic의 Claude AI로 보내 읽어요'

  return (
    <>
      <SettingsGroup title="개인정보 및 약관" footer="AI 영수증 인식을 끄면 사진을 이 기기 안에서만 읽어요.">
        {childAi ? (
          <SettingsRow icon={ScanText} title="AI 영수증 인식" subtitle={CHILD_AI_BY_GUARDIAN} value={childAi === 'on' ? '켜짐' : '꺼짐'} />
        ) : (
          <SettingsRow
            icon={ScanText}
            title="AI 영수증 인식"
            subtitle={subtitle}
            trailing={
              <SettingsToggle
                label="AI 영수증 인식"
                checked={available && granted}
                disabled={!available || saving || status === 'loading'}
                onChange={onToggle}
              />
            }
          />
        )}
        <SettingsRow icon={FileText} title="이용약관" href={LEGAL_PATHS.terms} />
        <SettingsRow icon={ShieldCheck} title="개인정보처리방침" href={LEGAL_PATHS.privacy} />
        <SettingsRow icon={CircleHelp} title="도움말 및 문의" href={LEGAL_PATHS.support} />
      </SettingsGroup>

      {asking && (
        <SettingsDialog
          title={AI_CONSENT_TITLE}
          onClose={() => setAsking(false)}
          actions={
            <>
              <button type="button" className={styles.cancelButton} onClick={() => setAsking(false)} data-autofocus>
                취소
              </button>
              <button
                type="button"
                className={styles.confirmButton}
                onClick={() => {
                  setAsking(false)
                  void save(true)
                }}
              >
                {AI_CONSENT_AGREE}
              </button>
            </>
          }
        >
          <ul className={styles.consentList}>
            {AI_CONSENT_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </SettingsDialog>
      )}
    </>
  )
}
