import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NumberedText } from './NumberedText'

describe('NumberedText', () => {
  it('wraps only the number runs (with their units) in the numeral-font span', () => {
    const html = renderToStaticMarkup(<NumberedText text="2026년 12월 12일 토요일" />)
    const spans = [...html.matchAll(/<span class="([^"]*)">([^<]*)<\/span>/g)]
    expect(spans.map((m) => m[2])).toEqual(['2026년', '12월', '12일'])
    for (const [, cls] of spans) expect(cls).toMatch(/num/)
    // The rest is plain text: the 일 of 토요일 is not inside a span.
    expect(html.endsWith('</span> 토요일')).toBe(true)
    expect(html.replace(/<[^>]+>/g, '')).toBe('2026년 12월 12일 토요일')
  })

  it('renders prose without numbers as plain text', () => {
    expect(renderToStaticMarkup(<NumberedText text="예산이 설정되지 않았어요" />)).toBe('예산이 설정되지 않았어요')
  })
})
