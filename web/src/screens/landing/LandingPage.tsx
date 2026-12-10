// Landing page shown while signed out (docs/EDITORIAL_REDESIGN_PLAN.md §3): header band, hero, the sign-in block
// (<section id="start">, rendered once), then what the app does. Phone: one column with the sign-in block right
// under the hero. Desktop (≥1024): 12 columns, hero and sections on the left 7, the sign-in card sticky on the
// right 4. DOM order = Tab order: header → sign-in → the rest. Home-screen app: only hero, sign-in and footer.

import { Fragment } from 'react'
import { Brand } from './Brand'
import { CLOSING, FEATURES, FOOTER, HELP_LINK, HERO, MODES, MORE, PRIVACY, START, type LandingFigure, type RichText } from './landingContent'
import { LoginPanel } from './LoginPanel'
import styles from './Landing.module.css'

function Rich({ text }: { text: RichText }) {
  return (
    <>
      {text.map((part, i) =>
        typeof part === 'string' ? <Fragment key={i}>{part}</Fragment> : <a key={i} href={part.href}>{part.label}</a>,
      )}
    </>
  )
}

function Figure({ figure, wide = false }: { figure: LandingFigure; wide?: boolean }) {
  return (
    <figure className={`${styles.figure} ${wide ? styles.figureWide : styles.figurePhone}`}>
      <div className={styles.frame}>
        <img src={figure.src} width={figure.width} height={figure.height} alt={figure.alt} loading="lazy" decoding="async" />
      </div>
      <figcaption>{figure.caption}</figcaption>
    </figure>
  )
}

export function LandingPage() {
  return (
    <div className={styles.page}>
      <header className={styles.band}>
        <div className={styles.bandInner}>
          <Brand />
          <nav className={styles.bandNav} aria-label="바로 가기">
            <a className={styles.bandLink} href={HELP_LINK.href}>
              {HELP_LINK.label}
            </a>
            <a className={styles.bandStart} href="#start">
              {START.title}
            </a>
          </nav>
        </div>
      </header>

      <main className={styles.main}>
        <div className={styles.layout}>
          <section className={styles.hero} aria-labelledby="landing-title">
            <p className={styles.eyebrow}>{HERO.eyebrow}</p>
            <h1 className={styles.title} id="landing-title">
              {HERO.title}
            </h1>
            <p className={styles.lead}>{HERO.lead}</p>
          </section>

          <section className={styles.start} id="start" aria-labelledby="start-title">
            <div className={styles.startCard}>
              <div className={styles.startHead}>
                <h2 className={styles.startTitle} id="start-title">
                  {START.title}
                </h2>
                <p className={styles.startLead}>{START.lead}</p>
              </div>
              <LoginPanel />
            </div>
          </section>

          <div className={styles.rest}>
            <section className={styles.modes} aria-label="혼자 쓸 때와 가족과 쓸 때">
              {MODES.map((mode) => (
                <div key={mode.title} className={styles.mode}>
                  <h2 className={styles.modeTitle}>{mode.title}</h2>
                  <p className={styles.prose}>{mode.body}</p>
                </div>
              ))}
            </section>

            {FEATURES.map((feature) => (
              <section
                key={feature.id}
                className={`${styles.section} ${styles.feature}`}
                data-figure={feature.figure.width > feature.figure.height ? 'wide' : 'phone'}
                aria-labelledby={`feature-${feature.id}`}
              >
                <div className={styles.featureText}>
                  <p className={styles.eyebrow}>
                    <span className={styles.number}>{feature.number}</span> {feature.label}
                  </p>
                  <h2 className={styles.sectionTitle} id={`feature-${feature.id}`}>
                    {feature.title}
                  </h2>
                  <p className={styles.prose}>{feature.body}</p>
                  {feature.items && (
                    <ul className={styles.items}>
                      {feature.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                  {feature.note && (
                    <p className={styles.note}>
                      <Rich text={feature.note} />
                    </p>
                  )}
                </div>
                <Figure figure={feature.figure} wide={feature.figure.width > feature.figure.height} />
              </section>
            ))}

            <section className={styles.section} aria-labelledby="landing-more">
              <h2 className={styles.sectionTitle} id="landing-more">
                {MORE.title}
              </h2>
              <dl className={styles.more}>
                {MORE.items.map((item) => (
                  <div key={item.term} className={styles.moreRow}>
                    <dt>{item.term}</dt>
                    <dd>{item.detail}</dd>
                  </div>
                ))}
              </dl>
              <Figure figure={MORE.figure} wide />
            </section>

            <section className={styles.section} aria-labelledby="landing-privacy">
              <p className={styles.eyebrow}>{PRIVACY.eyebrow}</p>
              <h2 className={styles.sectionTitle} id="landing-privacy">
                {PRIVACY.title}
              </h2>
              <ul className={styles.items}>
                {PRIVACY.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className={styles.linkRow}>
                {PRIVACY.links.map((link) => (
                  <a key={link.href} href={link.href}>
                    {link.label}
                  </a>
                ))}
              </p>
            </section>
          </div>
        </div>

        <section className={styles.closing} aria-labelledby="landing-closing">
          <h2 className={styles.sectionTitle} id="landing-closing">
            {CLOSING.title}
          </h2>
          <a className={styles.closingAction} href="#start">
            {CLOSING.action}
          </a>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <p className={styles.footerLine}>{FOOTER.line}</p>
          <nav className={styles.linkRow} aria-label="약관과 도움말">
            {FOOTER.links.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  )
}
