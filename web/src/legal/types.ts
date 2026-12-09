// Shapes for the public legal / help pages (/privacy, /terms, /support). Content lives in privacy.ts /
// terms.ts / support.ts (written by hand from what the code actually does); LegalPage.tsx only renders these.

export interface LegalTable {
  head: string[]
  rows: string[][]
}

export interface LegalLink {
  label: string
  /** Same-site path, e.g. LEGAL_PATHS.privacy */
  href: string
}

export interface LegalSection {
  /** e.g. "제1조 (목적)" or "1. 처리하는 개인정보 항목" */
  heading: string
  paragraphs?: string[]
  bullets?: string[]
  table?: LegalTable
  /** Links shown at the end of the section. */
  links?: LegalLink[]
}

export interface LegalDoc {
  title: string
  /** yyyy-MM-dd. Omitted for pages without one (the help page); the "시행일" line is then not shown. */
  effectiveDate?: string
  intro?: string
  sections: LegalSection[]
}
