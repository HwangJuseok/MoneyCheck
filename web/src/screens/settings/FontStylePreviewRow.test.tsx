import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FontChoiceRow, FontStylePreviewRow } from './FontStylePreviewRow'
import { SettingsSheet } from './SettingsSheet'

const noop = () => undefined

describe('글꼴 rows (FontStylePreviewRow)', () => {
  it('draws the name in the font itself, with the download line for a downloadable style', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="jua" selected={false} onSelect={noop} />)
    expect(html).toContain('role="radio"')
    expect(html).toContain('aria-checked="false"')
    expect(html).toContain('data-font="jua"')
    expect(html).toContain('font-family:&#x27;MC Jua&#x27;, &#x27;MC Preview Jua&#x27;, var(--font-download-fallback)')
    expect(html).toContain('>주아</span>')
    expect(html).toContain('굵고 동글동글 · 처음 고를 때 2.1MB를 내려받아요')
    expect(html).not.toContain('한국어/English')
    expect(html).not.toContain('<svg') // no checkmark when not selected
  })

  it('uses the data-font stack for built-in styles, no second line, and the checkmark when selected', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="serif" selected onSelect={noop} />)
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain('data-font="serif"')
    expect(html).not.toContain('font-family:')
    expect(html).toContain('>명조체</span>')
    expect(html.match(/<svg/g)).toHaveLength(1) // the settings checkmark
  })

  it('is a plain row other font lists can reuse', () => {
    const html = renderToStaticMarkup(
      <FontChoiceRow name="동글" nameStyle={{ fontFamily: "'MoneyCheck Dongle'" }} selected={false} onSelect={noop} />,
    )
    expect(html).toContain('>동글</span>')
    expect(html).toContain('font-family:&#x27;MoneyCheck Dongle&#x27;')
    expect(html).not.toContain('data-font')
  })

  it('lists every style on the 글꼴 page without a separate preview block', () => {
    const html = renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings', page: 'font' }} close={noop} />)
    for (const name of ['시스템 폰트', '명조체', '둥근 고딕', '고정폭 폰트', '얇은 캡션', 'Pretendard', '주아', '개구', '고운돋움']) {
      expect(html).toContain(`>${name}</span>`)
    }
    expect(html.split('role="radio"')).toHaveLength(10)
    expect(html).not.toContain('꼬박꼬박')
  })
})
