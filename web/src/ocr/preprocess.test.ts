import { describe, expect, it } from 'vitest'
import { draftsFromItems, itemFromResult } from '../screens/OcrImport.logic'
import { chooseScale, normalizeGray, otsu, sauvola } from './preprocess'

describe('preprocess', () => {
  it('upscales small screenshots, keeps phone screenshots, shrinks large photos', () => {
    expect(chooseScale(390, 844)).toBe(2)
    expect(chooseScale(1170, 2532)).toBe(1)
    expect(chooseScale(4032, 3024)).toBeCloseTo(3000 / 4032)
    // Tall scroll capture: the short side stays at least 800 px.
    expect(chooseScale(1080, 9000)).toBeCloseTo(800 / 1080)
    expect(chooseScale(500, 9000)).toBe(1.6)
  })

  it('inverts dark-mode images and stretches contrast', () => {
    const gray = new Uint8ClampedArray(100).fill(30)
    for (let i = 0; i < 10; i++) gray[i] = 200
    expect(normalizeGray(gray)).toBe(true)
    expect(gray[50]).toBe(255) // dark background → white
    expect(gray[0]).toBe(0) // light text → black
  })

  it('otsu separates two levels', () => {
    const gray = new Uint8ClampedArray([20, 25, 30, 220, 230, 240])
    expect([...otsu(gray)]).toEqual([0, 0, 0, 255, 255, 255])
  })

  it('sauvola keeps dark strokes on a light, unevenly lit background', () => {
    const w = 60
    const h = 40
    const gray = new Uint8ClampedArray(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) gray[y * w + x] = 255 - x // gradient background
    for (let y = 10; y < 30; y++) gray[y * w + 30] = 40 // a vertical stroke
    const out = sauvola(gray, w, h)
    expect(out[20 * w + 30]).toBe(0)
    expect(out[20 * w + 10]).toBe(255)
    expect(out[20 * w + 50]).toBe(255)
  })
})

describe('OCR import logic', () => {
  it('maps parsed results to items and selected items to drafts', () => {
    const item = itemFromResult({ date: new Date(2026, 11, 5), amount: 12500, merchant: '스타벅스', type: '지출', category: '식비' }, 'abc')
    expect(item).toMatchObject({ date: '2026-12-05', amount: 12500, memo: '스타벅스', type: '지출', category: '식비', selected: true, paymentSourceId: 'abc' })
    const off = { ...item, id: 'x', selected: false }
    expect(draftsFromItems([item, off])).toEqual([
      { occurredOn: '2026-12-05', type: '지출', amount: 12500, category: '식비', memo: '스타벅스', paymentSourceId: 'abc' },
    ])
  })
})
