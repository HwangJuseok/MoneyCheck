// Ties the numbers written on the landing page (5장, 8자리, 7일) to the code that enforces them, and checks the
// figure files against the width / height written in the markup.

import { describe, expect, it } from 'vitest'
import { APP_THEMES } from '../../domain'
import { FONT_STYLES } from '../../data/prefs'
import { MAX_IMAGES } from '../OcrImport.logic'
import onboardingSource from '../Onboarding.tsx?raw'
import accountPageSource from '../settings/SettingsAccountPage.tsx?raw'
import { CLOSING, FEATURES, FOOTER, HERO, LANDING_NUMBERS, MODES, MORE, PRIVACY, START, type RichText } from './landingContent'

const migrations = import.meta.glob('../../../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>
const figureFiles = import.meta.glob('../../assets/landing/*', { query: '?inline', import: 'default', eager: true }) as Record<string, string>

/** The newest create_invite_code() (the family invite; later migrations replace earlier ones). */
function latestCreateInviteCode(): string {
  const names = Object.keys(migrations).sort()
  for (const name of names.reverse()) {
    const sql = migrations[name]
    const start = sql.lastIndexOf('create or replace function public.create_invite_code()')
    if (start >= 0) return sql.slice(start, sql.indexOf('$$;', start))
  }
  throw new Error('create_invite_code() not found in supabase/migrations')
}

const richText = (text: RichText | undefined) => (text ?? []).map((part) => (typeof part === 'string' ? part : part.label)).join('')

/** Every sentence on the page. */
const allCopy = [
  HERO.eyebrow,
  HERO.title,
  HERO.lead,
  START.title,
  START.lead,
  ...MODES.flatMap((m) => [m.title, m.body]),
  ...FEATURES.flatMap((f) => [f.label, f.title, f.body, ...(f.items ?? []), richText(f.note), f.figure.alt, f.figure.caption]),
  MORE.title,
  ...MORE.items.flatMap((i) => [i.term, i.detail]),
  MORE.figure.alt,
  MORE.figure.caption,
  PRIVACY.eyebrow,
  PRIVACY.title,
  ...PRIVACY.items,
  CLOSING.title,
  FOOTER.line,
].join('\n')

/** Width / height from a PNG (IHDR) or WebP (VP8 / VP8L / VP8X) data URL. */
function imageSize(dataUrl: string): { width: number; height: number } {
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  const ascii = (at: number, length: number) => String.fromCharCode(...bytes.slice(at, at + length))
  if (ascii(1, 3) === 'PNG') return { width: view.getUint32(16), height: view.getUint32(20) }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4)
    if (chunk === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
    if (chunk === 'VP8L') {
      const bits = view.getUint32(21, true)
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (chunk === 'VP8X') {
      const u24 = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
      return { width: u24(24) + 1, height: u24(27) + 1 }
    }
  }
  throw new Error('unknown image format')
}

describe('landing numbers match the code', () => {
  it('photos per receipt import = MAX_IMAGES', () => {
    expect(LANDING_NUMBERS.ocrMaxImages).toBe(MAX_IMAGES)
    expect(allCopy).toContain(`${MAX_IMAGES}장까지`)
  })

  it('family invite code length = create_invite_code() and the code inputs', () => {
    const fn = latestCreateInviteCode()
    const length = Number(/substr\(replace\(gen_random_uuid\(\)::text, '-', ''\), 1, (\d+)\)/.exec(fn)?.[1])
    expect(length).toBe(LANDING_NUMBERS.inviteCodeLength)
    // Onboarding / 설정 → 계정 keep their own (not exported) CODE_LENGTH.
    for (const source of [onboardingSource, accountPageSource]) {
      expect(/const CODE_LENGTH = (\d+)/.exec(source)?.[1]).toBe(String(LANDING_NUMBERS.inviteCodeLength))
    }
    expect(allCopy).toContain(`초대 코드 ${LANDING_NUMBERS.inviteCodeLength}자리`)
  })

  it('family invite code is valid for the days in create_invite_code()', () => {
    const days = Number(/invite_expires_at = now\(\) \+ interval '(\d+) days'/.exec(latestCreateInviteCode())?.[1])
    expect(days).toBe(LANDING_NUMBERS.inviteValidDays)
    expect(allCopy).toContain(`${LANDING_NUMBERS.inviteValidDays}일 유효`)
  })

  it('theme and font counts', () => {
    expect(APP_THEMES).toHaveLength(5)
    expect(FONT_STYLES).toHaveLength(5)
    expect(allCopy).toContain('테마 5종·글꼴 5종')
  })

  it('no other numbers of photos or AI limits on the page (limits change; the page links to 도움말)', () => {
    const photoCounts = [...allCopy.matchAll(/(\d+)장/g)].map((m) => Number(m[1]))
    expect(new Set(photoCounts)).toEqual(new Set([MAX_IMAGES]))
  })
})

describe('landing copy', () => {
  it('uses the confirmed h1 and keeps the old tagline in the footer', () => {
    expect(HERO.title).toBe('달력에 적는 우리 집 가계부')
    expect(FOOTER.line).toBe('MoneyCheck — 달력으로 보는 우리 집 가계부')
  })

  it('features 01–04 in order', () => {
    expect(FEATURES.map((f) => f.number)).toEqual(['01', '02', '03', '04'])
  })
})

describe('landing figures', () => {
  const figures = [...FEATURES.map((f) => f.figure), MORE.figure]

  it('every figure has a file with the written size, alt text and a demo-data caption', () => {
    expect(figures).toHaveLength(5)
    figures.forEach((figure, i) => {
      const file = figureFiles[`../../assets/landing/${figure.file}`]
      expect(file, figure.file).toBeTypeOf('string')
      expect(imageSize(file), figure.file).toEqual({ width: figure.width, height: figure.height })
      expect(figure.alt.length).toBeGreaterThan(10)
      expect(figure.caption).toMatch(new RegExp(`^그림 ${i + 1} — .+ \\(데모 데이터\\)$`))
      expect(figure.caption).not.toContain('AI 결과')
    })
  })
})
