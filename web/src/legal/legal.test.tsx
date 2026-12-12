import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LegalDocView } from './LegalPage'
import { OPERATOR } from './operator'
import { PRIVACY } from './privacy'
import { LEGAL_PATHS, legalRouteFor } from './route'
import { SUPPORT } from './support'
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
  it('matches /support', () => {
    expect(LEGAL_PATHS.support).toBe('/support')
    expect(legalRouteFor('/support')).toBe('support')
    expect(legalRouteFor('/support/')).toBe('support')
    expect(legalRouteFor('/Support')).toBe('support')
    expect(legalRouteFor('/support/faq')).toBeNull()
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
      expect(doc.effectiveDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(html).toContain(`시행일: ${doc.effectiveDate}`)
      for (const section of doc.sections) expect(html).toContain(escape(section.heading))
      expect(html.match(/<h2/g)?.length).toBe(doc.sections.length)
      expect(html).toContain('href="/"')
      expect(html).toContain('MoneyCheck로 돌아가기')
    })
  }

  it('tells device-only users that downloading a font leaves an access log on the server', () => {
    const intro = PRIVACY.sections.find((s) => s.heading.startsWith('1.'))?.paragraphs?.join(' ') ?? ''
    expect(intro).toContain('운영자가 개인정보를 받지 않습니다.')
    expect(intro).toContain(
      '다만 웹이나 아이폰 앱의 글꼴 설정에서 내려받는 글꼴을 고르면, 글꼴 파일을 받을 때 운영 서버(Vercel)에 접속 기록(IP 주소, 시각, 기기 정보)이 남을 수 있습니다.',
    )
  })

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

  it('says an under-14 account in use is suspended for 7 days, not deleted at once', () => {
    const child = PRIVACY.sections.find((s) => s.heading.startsWith('8.'))?.bullets?.join(' ') ?? ''
    expect(child).toContain('새 계정은 그 자리에서 바로 삭제합니다')
    expect(child).toContain('7일 동안 이용을 정지')
    expect(child).toContain('정보를 처리하지 않고 보관만 합니다')
    expect(child).toContain('7일이 지난 뒤 계정을 삭제합니다')
    expect(child).not.toContain('확인되는 대로 지체 없이 삭제')
    const guide = PRIVACY.sections.find((s) => s.heading.startsWith('12.'))?.bullets?.join(' ') ?? ''
    expect(guide).toContain('7일 동안 멈춰')
    const account = TERMS.sections.find((s) => s.heading.startsWith('제4조'))?.bullets?.join(' ') ?? ''
    expect(account).toContain('새 계정은 바로 삭제됩니다')
    expect(account).toContain('7일 동안 이용이 정지되며')
    expect(account).toContain('7일 안에 연령을 바로잡거나 보호자의 동의를 받아 자녀 초대 코드를 입력하지 않으면 삭제됩니다')
    expect(account).not.toContain('로그인된 계정은 삭제됩니다')
  })

  it('renders the help page: no effective date, every FAQ heading, links to privacy and terms', () => {
    expect(SUPPORT.title).toBe('MoneyCheck 도움말')
    expect(SUPPORT.effectiveDate).toBeUndefined()
    const html = renderToStaticMarkup(<LegalDocView doc={SUPPORT} route="support" />)
    expect(html).toContain('<h1 class')
    expect(html).toContain(escape(SUPPORT.title))
    expect(html).not.toContain('시행일')
    const headings = SUPPORT.sections.map((s) => s.heading)
    expect(headings).toEqual([
      '로그인은 어떻게 하나요?',
      '영수증 사진은 어떻게 읽나요?',
      'AI 인식은 얼마나 쓸 수 있나요?',
      '가족과 함께 쓰려면 어떻게 하나요?',
      '나이 확인과 보호자 동의는 어떻게 하나요?',
      '계정은 어떻게 삭제하나요?',
      '문의하기',
    ])
    for (const heading of headings) expect(html).toContain(escape(heading))
    expect(html.match(/<h2/g)?.length).toBe(SUPPORT.sections.length)
    // AI limits (web/api/_lib/aiConfig.ts DEFAULT_AI_CONFIG.limits).
    expect(html).toContain('<td data-label="하루">20장</td>')
    expect(html).toContain('<td data-label="한 달">150장</td>')
    expect(html).toContain('<td data-label="하루">40장</td>')
    expect(html).toContain('<td data-label="한 달">300장</td>')
    expect(html).toContain('Apple 로그인은 준비 중이에요')
    expect(html).toContain('가계부를 7일 동안 멈춰요')
    expect(html).toContain('설정 → 계정 및 가족 공유 → 계정 삭제')
    // Contact from operator.ts.
    expect(html).toContain(`이메일: ${escape(OPERATOR.contactEmail)}`)
    expect(html).toContain(`개인정보 보호책임자: ${escape(OPERATOR.privacyOfficer)}`)
    // Section links and footer links to both legal pages.
    expect(html.match(/href="\/privacy"/g)?.length).toBe(2)
    expect(html.match(/href="\/terms"/g)?.length).toBe(2)
    expect(html).toContain('개인정보처리방침 보기')
    expect(html).toContain('이용약관 보기')
    expect(html).toContain('MoneyCheck로 돌아가기')
  })

  it('omits the effective date line when a document has none', () => {
    const html = renderToStaticMarkup(<LegalDocView doc={{ title: '날짜 없는 문서', sections: [{ heading: '항목' }] }} />)
    expect(html).toContain('날짜 없는 문서')
    expect(html).not.toContain('시행일')
    const dated = renderToStaticMarkup(
      <LegalDocView doc={{ title: '날짜 있는 문서', effectiveDate: '2026-12-09', sections: [{ heading: '항목' }] }} />,
    )
    expect(dated).toContain('시행일: 2026-12-09')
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
