// Shared OCR types. Boxes use Vision's normalized coordinates (origin bottom-left, 0…1) so the parser
// thresholds ported from iOS OCRParserService behave the same.

import type { TransactionType } from '../domain'

export interface OcrBox {
  /** Left edge, 0…1 of the image width. */
  minX: number
  /** Vertical center, 0…1 of the image height measured from the BOTTOM (Vision). */
  midY: number
  width: number
  height: number
}

/** One recognized text run (iOS OCRLine). */
export interface OcrLine {
  text: string
  /** 0…1 */
  confidence: number
  box: OcrBox
}

/** iOS ParsedOCRResult; `category` is a category KEY (built-in rawValue). */
export interface ParsedOcrResult {
  date: Date
  amount: number
  merchant: string
  type: Extract<TransactionType, '수입' | '지출'>
  category: string
}
