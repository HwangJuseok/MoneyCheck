import { describe, expect, it } from 'vitest'
import { dayKey } from '../domain'
import { isNoise, joinWords, mergeRuns, normalizeOcrText, pageToLines, toVisionBox, type TessWord } from './lines'
import { category, isTimeOrDate, merchantText, parseDate, parseOcrLines, score } from './parser'
import type { OcrLine } from './types'

const W = 1170
const H = 2532
const TODAY = new Date(2026, 11, 7)

/** Synthetic OCR line from a pixel box (top-left origin) on a W×H screenshot. */
function L(text: string, x0: number, y0: number, x1: number, y1: number, w = W, h = H): OcrLine {
  return { text, confidence: 0.9, box: toVisionBox({ x0, y0, x1, y1 }, w, h) }
}

const summary = (lines: OcrLine[]) =>
  parseOcrLines(lines, TODAY).map((r) => ({ date: dayKey(r.date), amount: r.amount, merchant: r.merchant, type: r.type, category: r.category }))

describe('parseOcrLines', () => {
  it('reads a paper receipt as one expense: the total, store name and receipt date', () => {
    const w = 1000
    const h = 1800
    const lines = [
      L('[매장용]', 420, 150, 580, 190, w, h),
      L('스타벅스 강남역점', 300, 220, 700, 270, w, h),
      L('사업자번호 123-45-67890', 100, 300, 700, 335, w, h),
      L('2026.12.05 14:23:11', 100, 360, 600, 395, w, h),
      L('아메리카노', 100, 500, 300, 540, w, h),
      L('2', 560, 500, 580, 540, w, h),
      L('9,000', 780, 500, 900, 540, w, h),
      L('카페라떼', 100, 560, 260, 600, w, h),
      L('1', 560, 560, 580, 600, w, h),
      L('3,500', 780, 560, 900, 600, w, h),
      L('합계', 100, 700, 180, 745, w, h),
      L('12,500원', 720, 700, 900, 745, w, h),
      L('카드승인', 100, 780, 240, 820, w, h),
      L('12,500', 780, 780, 900, 820, w, h),
      L('승인번호 30012345', 100, 860, 500, 895, w, h),
    ]
    expect(summary(lines)).toEqual([
      { date: '2026-12-05', amount: 12500, merchant: '스타벅스 강남역점', type: '지출', category: '식비' },
    ])
  })

  it('reads a card-app list: one row per merchant, dates from section headers', () => {
    const lines = [
      L('9:41', 60, 30, 160, 80), // status bar (outside 0.08…0.92)
      L('이용내역', 60, 300, 330, 370),
      L('12월 이용금액', 60, 390, 330, 430),
      L('324,500원', 840, 385, 1110, 435),
      L('12월 5일 (금)', 60, 470, 330, 515),
      L('스타벅스 강남점', 60, 590, 470, 645),
      L('-5,600원', 860, 590, 1110, 645),
      L('14:23 | 신한카드', 60, 655, 390, 690),
      L('GS25 역삼점', 60, 790, 380, 845),
      L('-3,200원', 860, 790, 1110, 845),
      L('09:10', 60, 855, 190, 890),
      L('12월 4일 (목)', 60, 980, 330, 1025),
      L('카카오T 택시', 60, 1100, 380, 1155),
      L('-12,300원', 840, 1100, 1110, 1155),
      L('21:05 | 일시불', 60, 1165, 360, 1200),
    ]
    expect(summary(lines)).toEqual([
      { date: '2026-12-05', amount: 5600, merchant: '스타벅스 강남점', type: '지출', category: '식비' },
      { date: '2026-12-05', amount: 3200, merchant: 'GS25 역삼점', type: '지출', category: '마트/생필품' },
      { date: '2026-12-04', amount: 12300, merchant: '카카오T 택시', type: '지출', category: '교통/차량' },
    ])
  })

  it('uses a date on the row itself (yyyy.MM.dd) before any header', () => {
    const lines = [
      L('2026.11.30', 60, 470, 330, 515),
      L('쿠팡', 60, 590, 300, 645),
      L('2026.12.01 10:00', 60, 655, 420, 690),
      L('-23,000원', 840, 590, 1110, 645),
    ]
    expect(summary(lines)).toEqual([{ date: '2026-12-01', amount: 23000, merchant: '쿠팡', type: '지출', category: '기타' }])
  })

  it('marks 입금 rows as income (급여 → 월급)', () => {
    const lines = [
      L('(주)머니체크 급여', 60, 590, 520, 645),
      L('+3,000,000원', 760, 590, 1110, 645),
      L('입금 12.05', 60, 655, 300, 690),
      L('홍길동', 60, 900, 260, 955),
      L('50,000원', 860, 900, 1110, 955),
      L('입금', 60, 965, 160, 1000),
    ]
    expect(summary(lines)).toEqual([
      { date: '2026-12-05', amount: 3000000, merchant: '(주)머니체크 급여', type: '수입', category: '월급' },
      { date: '2026-12-05', amount: 50000, merchant: '홍길동', type: '수입', category: '기타' },
    ])
  })

  it('ignores clock times, yyyyMMdd numbers and 10-digit numbers as amounts', () => {
    const lines = [
      L('편의점', 60, 590, 300, 645),
      L('오후 12:30 1,500', 700, 590, 1110, 645),
      L('주문번호', 60, 800, 300, 855),
      L('1234567890', 700, 800, 1110, 855),
      L('거래일', 60, 1000, 300, 1055),
      L('20261205', 800, 1000, 1110, 1055),
    ]
    expect(summary(lines)).toEqual([])
  })

  it('merges an amount printed below the merchant into the merchant row', () => {
    const lines = [L('넷플릭스 정기결제', 60, 590, 520, 645), L('17,000원', 760, 700, 1110, 750)]
    expect(summary(lines)).toEqual([
      { date: '2026-12-07', amount: 17000, merchant: '넷플릭스 정기결제', type: '지출', category: '구독비' },
    ])
  })

  it('falls back to the best amount anywhere when no row has a right-side amount (iOS parseReceipt)', () => {
    const lines = [L('약국', 60, 590, 300, 645), L('결제 8,400원', 60, 700, 400, 750)]
    expect(summary(lines)).toEqual([{ date: '2026-12-07', amount: 8400, merchant: '약국', type: '지출', category: '의료비' }])
  })
})

describe('parser helpers', () => {
  it('isTimeOrDate', () => {
    expect(isTimeOrDate(1500, '오후 12:30 1,500')).toBe(true)
    expect(isTimeOrDate(20261205, '20261205')).toBe(true)
    expect(isTimeOrDate(12500, '12,500원')).toBe(false)
  })

  it('parseDate', () => {
    const key = (t: string) => {
      const d = parseDate(t, TODAY)
      return d ? dayKey(d) : null
    }
    expect(key('2026.12.05 14:23')).toBe('2026-12-05')
    expect(key('26-12-05')).toBe('2026-12-05')
    expect(key('2026년 12월 5일')).toBe('2026-12-05')
    expect(key('12/05 14:23')).toBe('2026-12-05')
    expect(key('12월 4일 (목)')).toBe('2026-12-04')
    expect(key('입금 12.05')).toBe('2026-12-05')
    expect(key('128 5일 금요일')).toBe('2026-12-05')
    expect(key('13.45 test')).toBeNull()
    expect(key('14:23')).toBeNull()
    expect(key('12,500원')).toBeNull()
  })

  it('merchantText skips clocks, short dates, LTE and battery', () => {
    expect(merchantText('9:41')).toBe(false)
    expect(merchantText('12.05')).toBe(false)
    expect(merchantText('LTE')).toBe(false)
    expect(merchantText('87%')).toBe(false)
    expect(merchantText('스타벅스')).toBe(true)
  })

  it('score matches the iOS formula', () => {
    expect(score({ y: 0.5, height: 0.02, value: 12500, signed: true, currency: true, keyword: true, x: 0.8 })).toBe(250 + 6 + 12 + 220 + 100 + 80 + 25)
  })

  it('category keys', () => {
    expect(category('카페 라떼', '지출')).toBe('식비')
    expect(category('버스', '지출')).toBe('교통/차량')
    expect(category('보너스 입금', '수입')).toBe('보너스')
    expect(category('무언가', '지출')).toBe('기타')
  })
})

describe('Tesseract lines', () => {
  const word = (text: string, x0: number, x1: number, confidence = 90): TessWord => ({ text, confidence, bbox: { x0, y0: 590, x1, y1: 640 } })

  it('splits a row at wide gaps and converts boxes to Vision coordinates', () => {
    const page = {
      blocks: [
        {
          paragraphs: [
            {
              lines: [
                {
                  bbox: { x0: 60, y0: 590, x1: 1110, y1: 640 },
                  words: [word('스타벅스', 60, 240), word('강남점', 260, 400), word('-5,600원', 860, 1110), word('~', 1120, 1130, 5)],
                },
              ],
            },
          ],
        },
      ],
    }
    const lines = pageToLines(page, W, H)
    expect(lines.map((l) => l.text)).toEqual(['스타벅스 강남점', '-5,600원'])
    expect(lines[0].box.minX).toBeCloseTo(60 / W)
    expect(lines[0].box.midY).toBeCloseTo(1 - 615 / H)
    expect(lines[1].box.width).toBeCloseTo(250 / W)
    expect(lines[0].box.height).toBeCloseTo(50 / H)
  })

  it('glues Hangul syllables Tesseract split apart, keeps real spaces', () => {
    const w = (text: string, x0: number, x1: number): TessWord => ({ text, confidence: 90, bbox: { x0, y0: 0, x1, y1: 54 } })
    expect(joinWords([w('스', 395, 450), w('타', 458, 513), w('벅스', 512, 601), w('강', 644, 695), w('남', 705, 752), w('점', 760, 805)])).toBe('스타벅스 강남점')
    expect(joinWords([w('로', 790, 822), w('390', 822, 892)])).toBe('로 390')
  })

  it('merges sparse-mode fragments on one baseline', () => {
    const w = (text: string, x0: number, x1: number, y0 = 590): TessWord => ({ text, confidence: 90, bbox: { x0, y0, x1, y1: y0 + 50 } })
    const runs = mergeRuns([[w('선릉점', 500, 640)], [w('이디야커피', 220, 470)], [w('-4,500원', 900, 1110)], [w('일시불', 220, 330, 660)]])
    expect(runs.map((r) => joinWords(r))).toEqual(['이디야커피 선릉점', '일시불', '-4,500원'])
  })

  it('drops icon and ruler fragments', () => {
    expect(isNoise('o', 0.73)).toBe(true)
    expect(isNoise('이', 0.17)).toBe(true)
    expect(isNoise('---', 0.9)).toBe(true)
    expect(isNoise('1', 0.96)).toBe(false)
    expect(isNoise('4,500', 0.43)).toBe(false)
  })

  it('normalizes OCR slips in amounts', () => {
    expect(normalizeOcrText('W12,500')).toBe('₩12,500')
    expect(normalizeOcrText('−5,600윈')).toBe('-5,600원')
    expect(normalizeOcrText('1O,000 원')).toBe('10,000 원')
    expect(normalizeOcrText('12.500원')).toBe('12,500원')
    expect(normalizeOcrText('12, 500')).toBe('12,500')
    expect(normalizeOcrText('2026.12.05')).toBe('2026.12.05')
    expect(normalizeOcrText('１２，５００')).toBe('12,500')
    expect(normalizeOcrText('-12,300 운')).toBe('-12,300원')
    expect(normalizeOcrText('12 월 4 일 목요일')).toBe('12월 4일 목요일')
    expect(normalizeOcrText('급여 ( 주 ) 머니체크')).toBe('급여 (주) 머니체크')
  })
})
