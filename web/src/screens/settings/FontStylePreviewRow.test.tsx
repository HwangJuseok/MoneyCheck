import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FontChoiceRow, FontStylePreviewRow } from './FontStylePreviewRow'
import { SettingsSheet } from './SettingsSheet'

const noop = () => undefined

describe('글꼴 rows (FontStylePreviewRow)', () => {
  it('draws the name in the font itself, with the download line for a downloadable style', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="gaegu" selected={false} onSelect={noop} />)
    expect(html).toContain('role="radio"')
    expect(html).toContain('aria-checked="false"')
    expect(html).toContain('data-font="gaegu"')
    expect(html).toContain('font-family:&#x27;MC Gaegu&#x27;, &#x27;MC Preview Gaegu&#x27;, var(--font-download-fallback)')
    expect(html).toContain('>개구</span>')
    expect(html).toContain('귀여운 손글씨 · 처음 고를 때 0.8MB를 내려받아요')
    expect(html).not.toContain('한국어/English')
    expect(html).not.toContain('<svg') // no checkmark when not selected
  })

  it('draws the default 주아 (shipped, not downloaded) through data-font, with no download line', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="jua" selected={false} onSelect={noop} />)
    expect(html).toContain('data-font="jua"')
    expect(html).not.toContain('font-family:')
    expect(html).toContain('>주아(기본)</span>')
    expect(html).not.toContain('내려받')
  })

  it('uses the data-font stack for built-in styles, no second line, and the checkmark when selected', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="rounded" selected onSelect={noop} />)
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain('data-font="rounded"')
    expect(html).not.toContain('font-family:')
    expect(html).toContain('>둥근 고딕</span>')
    expect(html).not.toContain('내려받')
    expect(html.match(/<svg/g)).toHaveLength(1) // the settings checkmark
  })

  it('draws 명조체 with 고운바탕 (preview subset until downloaded) and shows its download line', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="serif" selected={false} onSelect={noop} />)
    expect(html).toContain('data-font="serif"')
    expect(html).toContain(
      'font-family:&#x27;MC Gowun Batang&#x27;, &#x27;MC Preview Gowun Batang&#x27;, var(--font-serif-fallback)',
    )
    expect(html).toContain('>명조체</span>')
    expect(html).toContain('부드러운 바탕 · 처음 고를 때 1.0MB를 내려받아요')
  })

  it('is a plain row other font lists can reuse', () => {
    const html = renderToStaticMarkup(
      <FontChoiceRow name="동글" nameStyle={{ fontFamily: "'MoneyCheck Dongle'" }} selected={false} onSelect={noop} />,
    )
    expect(html).toContain('>동글</span>')
    expect(html).toContain('font-family:&#x27;MoneyCheck Dongle&#x27;')
    expect(html).not.toContain('data-font')
  })

  it('lists every style on the 글꼴 page (주아 (기본), free fonts, system styles, handmade last) without a separate preview block', () => {
    const html = renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings', page: 'font' }} close={noop} />)
    const names = [
      '주아(기본)',
      'Pretendard',
      '개구',
      '고운돋움',
      '도현',
      '감자꽃',
      '펜 손글씨',
      '하이멜로디',
      '해바라기',
      '베이글',
      '시스템 폰트',
      '명조체',
      '둥근 고딕',
      '고정폭 폰트',
      '얇은 캡션',
      '동글',
      '뚱글',
      '말랑',
      '쓱싹',
      '콩알',
    ]
    const at = names.map((name) => html.indexOf(`>${name}</span>`))
    for (const [i, index] of at.entries()) expect(index, names[i]).toBeGreaterThan(0)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(html.split('role="radio"')).toHaveLength(21)
    expect(html).not.toContain('꼬박꼬박')
    // The default (주아, nothing saved) is the checked row.
    expect(html).toMatch(/aria-checked="true"[^]*?>주아\(기본\)<\/span>/)
    expect(html).toContain('크기가 적힌 글꼴은 처음 고를 때 한 번만 내려받아요')
    expect(html.split('aria-checked="true"')).toHaveLength(2)
  })

  it('draws a handmade font row with that font through data-font (no inline family, no download line)', () => {
    const html = renderToStaticMarkup(<FontStylePreviewRow style="ttunggle" selected={false} onSelect={noop} />)
    expect(html).toContain('data-font="ttunggle"')
    expect(html).not.toContain('font-family:')
    expect(html).toContain('>뚱글</span>')
    expect(html).not.toContain('내려받')
  })

  it('opens 글꼴 for the former 숫자 글꼴 deep link and has no 숫자 글꼴 row in the hub', () => {
    const page = renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings', page: 'numberFont' }} close={noop} />)
    expect(page).toContain('>뚱글</span>')
    const hub = renderToStaticMarkup(<SettingsSheet sheet={{ kind: 'settings' }} close={noop} />)
    expect(hub).toContain('글꼴')
    expect(hub).toContain('주아(기본)')
    expect(hub).not.toContain('숫자 글꼴')
  })
})
