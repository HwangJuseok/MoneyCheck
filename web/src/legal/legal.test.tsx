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

  it('covers children under 14 in the privacy policy', () => {
    const headings = PRIVACY.sections.map((s) => s.heading)
    expect(headings).toContain('8. 만 14세 미만 아동과 법정대리인')
    // The plain-language guide for children is the last section.
    expect(headings[headings.length - 1]).toBe('12. 어린이를 위한 쉬운 안내')
    const html = renderToStaticMarkup(<LegalDocView doc={PRIVACY} route="privacy" />)
    expect(html).toContain('8. 만 14세 미만 아동과 법정대리인')
    expect(html).toContain('12. 어린이를 위한 쉬운 안내')
    expect(html).toContain('<td data-label="업체(국가)">Resend, Inc.(미국)</td>')
    expect(html).toContain('resend.com/legal/privacy-policy')
    for (const item of ['연령 확인', '법정대리인 동의 기록']) {
      expect(html).toContain(`<td data-label="구분">${escape(item)}</td>`)
    }
  })

  it('covers child members in the terms, numbered without gaps', () => {
    const html = renderToStaticMarkup(<LegalDocView doc={TERMS} route="terms" />)
    expect(html).toContain('제6조 (만 14세 미만 회원)')
    const numbers = TERMS.sections.map((s) => s.heading.match(/^제(\d+)조/)?.[1]).filter(Boolean).map(Number)
    expect(numbers).toEqual(numbers.map((_, i) => i + 1))
    // Cross references point at the right articles.
    const text = TERMS.sections.flatMap((s) => [...(s.paragraphs ?? []), ...(s.bullets ?? [])]).join('\n')
    expect(TERMS.sections.find((s) => s.heading.startsWith('제5조'))?.heading).toBe('제5조 (가족 공유 가계부)')
    expect(text).toContain('제5조에 따라')
    expect(text).toContain('(제6조)')
    // Members under 14 agree through their guardian's consent.
    expect(TERMS.sections.find((s) => s.heading.startsWith('제3조'))?.bullets?.join('\n')).toContain(
      '만 14세 미만 회원은 제6조에 따른 법정대리인의 동의로',
    )
  })

  it('deletes the guardian consent and send records with the guardian account', () => {
    const retention = PRIVACY.sections.find((s) => s.heading.startsWith('2.'))?.bullets?.join('\n') ?? ''
    expect(retention).toContain('확인 메일 발송 기록')
    expect(retention).toContain('보호자가 탈퇴하면 함께 파기합니다')
    expect(retention).not.toContain('연결을 끊고 가린 주소')
  })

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
