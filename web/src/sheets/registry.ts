// Sheet router registry: which component renders each `sheet.kind`.
// To plug in a real screen, replace the Component (and title if needed) of its entry.
// The screens load lazily (./views.ts); SheetHost shows the sheet frame while a chunk loads.

import { OcrImportLazy } from '../screens/OcrImportLazy'
import type { SheetViews } from './types'
import { formSheetView, graphSheetView, listSheetView, searchSheetView, settingsSheetView } from './views'

export const SHEET_VIEWS: SheetViews = {
  form: { title: (sheet, { hasTransaction }) => (sheet.txId && hasTransaction ? '내역 편집' : '내역 추가'), Component: formSheetView.Component },
  list: { title: () => '목록', Component: listSheetView.Component },
  graph: { title: () => '그래프', Component: graphSheetView.Component },
  search: { title: () => '필터 및 검색', Component: searchSheetView.Component },
  settings: { title: () => '설정', Component: settingsSheetView.Component },
  ocr: { title: () => '영수증 가져오기', Component: OcrImportLazy },
}
