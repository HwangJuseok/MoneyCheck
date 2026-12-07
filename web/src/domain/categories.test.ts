import { describe, expect, it } from 'vitest'
import { availableCategories, customKey, parseCustomKey, resolveCategory, transactionTypeColor } from './categories'
import { nextPaletteColor, PALETTE } from './palette'
import type { CategoryDef } from './types'

const def = (over: Partial<CategoryDef>): CategoryDef => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: '커피',
  iconName: 'cup.and.saucer.fill',
  kind: '지출',
  colorHex: '#FF9F43',
  sortOrder: 0,
  deleted: false,
  clientUpdatedMs: 0,
  ...over,
})

describe('categories', () => {
  it('customKey round trip', () => {
    expect(customKey('ABCDEF00-0000-4000-8000-000000000001')).toBe('custom:abcdef00-0000-4000-8000-000000000001')
    expect(parseCustomKey('custom:ABC')).toBe('abc')
    expect(parseCustomKey('식비')).toBeNull()
  })

  it('resolves built-in, custom and fallback', () => {
    expect(resolveCategory('식비', [])).toMatchObject({ key: '식비', iconName: 'fork.knife', color: '#FF9500', isBuiltIn: true })
    const coffee = def({})
    expect(resolveCategory(customKey(coffee.id), [coffee])).toMatchObject({ name: '커피', color: '#FF9F43', isBuiltIn: false })
    expect(resolveCategory(customKey(coffee.id), [{ ...coffee, deleted: true }])).toMatchObject({ key: '기타', name: '기타' })
    expect(resolveCategory('없는카테고리', [])).toMatchObject({ key: '기타' })
  })

  it('pink theme colors', () => {
    expect(resolveCategory('식비', [], 'Pink').color).toBe('#FF6B8B')
    expect(resolveCategory('교통/차량', [], 'Pink').color).toBe('#FFB7C5')
    expect(resolveCategory('의료비', [], 'Pink').color).toBe('rgba(255, 107, 139, 0.82)')
    expect(resolveCategory('기타', [], 'Pink').color).toBe('#8A7B8C')
    expect(resolveCategory('월급', [], 'BlackPink').color).toBe('#10B981')
    expect(transactionTypeColor('수입')).toBe('#007AFF')
    expect(transactionTypeColor('고정 지출', 'Pink')).toBe('rgba(255, 107, 139, 0.78)')
  })

  it('availableCategories orders built-ins then customs by sortOrder, name', () => {
    const defs = [
      def({ id: 'a', name: '택시', sortOrder: 1 }),
      def({ id: 'b', name: '간식', sortOrder: 1 }),
      def({ id: 'c', name: '용돈', kind: '수입' }),
      def({ id: 'd', name: '삭제됨', deleted: true }),
      def({ id: 'e', name: '커피', sortOrder: 0 }),
    ]
    expect(availableCategories('지출', defs).map((c) => c.name)).toEqual([
      '식비', '교통/차량', '의료비', '문화생활', '마트/생필품', '교육', '구독비', '기타', '커피', '간식', '택시',
    ])
    expect(availableCategories('고정 지출', defs).map((c) => c.key).slice(-1)).toEqual(['custom:a'])
    expect(availableCategories('수입', defs).map((c) => c.name)).toEqual(['월급', '보너스', '기타', '용돈'])
  })

  it('palette', () => {
    expect(PALETTE).toHaveLength(12)
    expect(nextPaletteColor(0)).toBe('#FF6B6B')
    expect(nextPaletteColor(13)).toBe('#FF9F43')
  })
})
