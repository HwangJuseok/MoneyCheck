// /privacy, /terms and /support: a plain document page rendered without the app shell (no auth, no sync).
// Lazy-loaded from main.tsx. The text lives in privacy.ts / terms.ts / support.ts; this file only lays it out.

import { useEffect } from 'react'
import { ChevronLeft } from 'lucide-react'
import { useLaunchSplash } from '../hooks/useLaunchSplash'
import { useThemeEffect } from '../hooks/useThemeEffect'
import { PRIVACY } from './privacy'
import { LEGAL_PATHS, type LegalRoute } from './route'
import { SUPPORT } from './support'
import { TERMS } from './terms'
import type { LegalDoc, LegalSection } from './types'
import styles from './LegalPage.module.css'

const LEGAL_DOCS: Record<LegalRoute, LegalDoc> = { privacy: PRIVACY, terms: TERMS, support: SUPPORT }

const LABELS: Record<LegalRoute, string> = { privacy: '개인정보처리방침', terms: '이용약관', support: '도움말' }

/** Other pages linked from each page's footer. */
const FOOTER_LINKS: Record<LegalRoute, LegalRoute[]> = {
  privacy: ['terms'],
  terms: ['privacy'],
  support: ['privacy', 'terms'],
}

/** Order: paragraphs → table → bullets → links (paragraphs introduce the table; bullets are notes after it). */
function Section({ section }: { section: LegalSection }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>{section.heading}</h2>
      {section.paragraphs?.map((text, i) => (
        <p key={i} className={styles.paragraph}>
          {text}
        </p>
      ))}
      {section.table && (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {section.table.head.map((cell, i) => (
                  <th key={i} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} data-label={section.table?.head[c]}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {section.bullets && section.bullets.length > 0 && (
        <ul className={styles.bullets}>
          {section.bullets.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      )}
      {section.links && section.links.length > 0 && (
        <ul className={styles.links}>
          {section.links.map((link) => (
            <li key={link.href}>
              <a className={styles.link} href={link.href}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The document itself (pure: no effects), used by LegalPage and the static render test. */
export function LegalDocView({ doc, route }: { doc: LegalDoc; route?: LegalRoute }) {
  const others = route ? FOOTER_LINKS[route] : []
  return (
    <div className={styles.page}>
      <main className={styles.container}>
        <a className={styles.back} href="/">
          <ChevronLeft size={18} strokeWidth={2.4} aria-hidden="true" />
          MoneyCheck로 돌아가기
        </a>
        <header className={styles.header}>
          <h1 className={styles.title}>{doc.title}</h1>
          {doc.effectiveDate && <p className={styles.effective}>시행일: {doc.effectiveDate}</p>}
        </header>
        {doc.intro && <p className={styles.intro}>{doc.intro}</p>}
        {doc.sections.map((section, i) => (
          <Section key={i} section={section} />
        ))}
        <footer className={styles.footer}>
          {others.map((other) => (
            <a key={other} className={styles.footerLink} href={LEGAL_PATHS[other]}>
              {LABELS[other]} 보기
            </a>
          ))}
          <a className={styles.footerLink} href="/">
            MoneyCheck로 돌아가기
          </a>
        </footer>
      </main>
    </div>
  )
}

export default function LegalPage({ route }: { route: LegalRoute }) {
  const doc = LEGAL_DOCS[route]
  // Same theme / font as the app (device prefs from localStorage); the launch screen closes right away.
  useThemeEffect()
  useLaunchSplash(true)
  useEffect(() => {
    document.title = doc.title
  }, [doc.title])
  return <LegalDocView doc={doc} route={route} />
}
