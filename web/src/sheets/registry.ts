// Sheet router registry: which component renders each `sheet.kind`.
// To plug in a real screen, replace the Component (and title if needed) of its entry.

import { GraphSheet } from '../screens/GraphSheet'
import { ListSheet } from '../screens/ListSheet'
import { OcrImportLazy } from '../screens/OcrImportLazy'
import { SearchSheet } from '../screens/SearchSheet'
import { TransactionFormSheet } from '../screens/TransactionForm'
import { SettingsSheet } from '../screens/settings/SettingsSheet'
import type { SheetViews } from './types'

export const SHEET_VIEWS: SheetViews = {
  form: { title: (sheet, { hasTransaction }) => (sheet.txId && hasTransaction ? '내역 편집' : '내역 추가'), Component: TransactionFormSheet },
  list: { title: () => '목록', Component: ListSheet },
  graph: { title: () => '그래프', Component: GraphSheet },
  search: { title: () => '필터 및 검색', Component: SearchSheet },
  settings: { title: () => '설정', Component: SettingsSheet },
  ocr: { title: () => '영수증 가져오기', Component: OcrImportLazy },
}
