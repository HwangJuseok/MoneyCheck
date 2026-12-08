// Shapes for the public legal pages (/privacy, /terms). Content lives in privacy.ts / terms.ts (written by
// hand from what the code actually collects); LegalPage.tsx only renders these structures.

export interface LegalTable {
  head: string[]
  rows: string[][]
}

export interface LegalSection {
  /** e.g. "제1조 (목적)" or "1. 처리하는 개인정보 항목" */
  heading: string
  paragraphs?: string[]
  bullets?: string[]
  table?: LegalTable
}

export interface LegalDoc {
  title: string
  /** yyyy-MM-dd or a "[채워야 함]" placeholder */
  effectiveDate: string
  intro?: string
  sections: LegalSection[]
}
