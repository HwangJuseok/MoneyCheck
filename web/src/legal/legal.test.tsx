import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LegalDocView } from './LegalPage'
import { PRIVACY } from './privacy'
import { legalRouteFor } from './route'
import { TERMS } from './terms'
import type { LegalDoc } from './types'

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')

describe('legalRouteFor', () => {
  it('matches /privacy and /terms with or without trailing slashes', () => {
    expect(legalRouteFor('/privacy')).toBe('privacy')
    expect(legalRouteFor('/privacy/')).toBe('privacy')
    expect(legalRouteFor('/terms')).toBe('terms')
    expect(legalRouteFor('/terms//')).toBe('terms')
    expect(legalRouteFor('/Terms')).toBe('terms')
  })
  it('leaves every other path to the app', () => {
    expect(legalRouteFor('/')).toBeNull()
    expect(legalRouteFor('')).toBeNull()
    expect(legalRouteFor('/privacy/more')).toBeNull()
    expect(legalRouteFor('/privacy-policy')).toBeNull()
    expect(legalRouteFor('/api/ocr')).toBeNull()
  })
})

describe('LegalDocView', () => {
  const cases: [string, LegalDoc, 'privacy' | 'terms'][] = [
    ['PRIVACY', PRIVACY, 'privacy'],
    ['TERMS', TERMS, 'terms'],
  ]
  for (const [name, doc, route] of cases) {
    it(`renders the ${name} title, effective date and every section heading`, () => {
      const html = renderToStaticMarkup(<LegalDocView doc={doc} route={route} />)
      expect(html).toContain(`<h1`)
      expect(html).toContain(escape(doc.title))
      expect(html).toContain(escape(doc.effectiveDate))
      for (const section of doc.sections) expect(html).toContain(escape(section.heading))
      expect(html.match(/<h2/g)?.length).toBe(doc.sections.length)
      expect(html).toContain('href="/"')
      expect(html).toContain('MoneyCheck로 돌아가기')
    })
  }

  it('renders intro, paragraphs, bullets and tables', () => {
    const doc: LegalDoc = {
      title: '테스트 문서',
      effectiveDate: '2026-12-08',
      intro: '머리말',
      sections: [
        { heading: '1. 항목', paragraphs: ['문단 하나', '문단 둘'], bullets: ['가', '나'] },
        { heading: '2. 표', table: { head: ['항목', '기간'], rows: [['이메일', '탈퇴 시까지']] } },
      ],
    }
    const html = renderToStaticMarkup(<LegalDocView doc={doc} route="privacy" />)
    expect(html).toContain('머리말')
    expect(html).toContain('문단 둘')
    expect(html).toContain('<li>나</li>')
    expect(html).toContain('<th scope="col">기간</th>')
    expect(html).toContain('<td data-label="기간">탈퇴 시까지</td>')
    // Link to the other document.
    expect(html).toContain('href="/terms"')
  })
})
