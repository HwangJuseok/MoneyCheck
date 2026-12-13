#!/usr/bin/env node
// Which Hangul syllables of the app's own text are missing from 주아 (the default 글꼴)?
//
// Jua has 2,367 of the 11,172 Hangul syllables. A missing syllable is drawn by the next font of the stack (web
// --font-download-fallback = Apple SD Gothic Neo / Noto Sans KR / Malgun Gothic / system sans; iOS: the system
// font via Core Text cascade), so it shows in a thin gothic in the middle of a bold rounded word. This lists every
// syllable of fixed text (string literals and JSX text in web/src, string literals in MoneyCheck/**/*.swift; comments,
// regular expressions and tests are skipped) that the font does not have, with where it is used.
//
//     node tools/jua-tabular/audit_glyphs.mjs            # report (exit 1 if a non-legal syllable is missing)
//     node tools/jua-tabular/audit_glyphs.mjs --json     # machine-readable
//     node tools/jua-tabular/audit_glyphs.mjs --font tools/free-fonts/src/gaegu/Gaegu-Regular.ttf   # another TTF/OTF
//
// Legal texts (privacy / terms / consent, web/src/legal and the iOS legal views) are listed separately: their wording
// is not changed for a font, so they are reported but do not fail the run. User-entered text (memos, category names
// typed by the user) is not in the source and falls back the same way.
//
// Needs web/node_modules (typescript), i.e. `npm ci` in web/ first.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const fontArg = process.argv.indexOf('--font')
const FONT = fontArg > 0 ? resolve(process.argv[fontArg + 1]) : join(ROOT, 'MoneyCheck', 'Fonts', 'MoneyCheckJua-Regular.ttf')
const require = createRequire(join(ROOT, 'web', 'package.json'))
const ts = require('typescript')

const isHangulSyllable = (cp) => cp >= 0xac00 && cp <= 0xd7a3

/** Paths (relative to the repo) whose text is legal wording: reported, never reworded. */
const LEGAL_PATTERNS = [
  /^web\/src\/legal\/(privacy|terms|consentText|guardianConsentText|support|operator)\.ts$/,
  /Legal|Privacy|Terms|Consent/,
]
const isLegal = (path) => LEGAL_PATTERNS.some((re) => re.test(path))

// ---- font: Unicode cmap (formats 4 and 12) ----

function readCmap(path) {
  const buf = readFileSync(path)
  const numTables = buf.readUInt16BE(4)
  let cmapOffset = -1
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16
    if (buf.toString('latin1', rec, rec + 4) === 'cmap') cmapOffset = buf.readUInt32BE(rec + 8)
  }
  if (cmapOffset < 0) throw new Error('no cmap')
  const codepoints = new Set()
  const subtables = buf.readUInt16BE(cmapOffset + 2)
  for (let i = 0; i < subtables; i++) {
    const rec = cmapOffset + 4 + i * 8
    const platform = buf.readUInt16BE(rec)
    const encoding = buf.readUInt16BE(rec + 2)
    if (!(platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)))) continue
    const off = cmapOffset + buf.readUInt32BE(rec + 4)
    const format = buf.readUInt16BE(off)
    if (format === 4) {
      const segX2 = buf.readUInt16BE(off + 6)
      const ends = off + 14
      const starts = ends + segX2 + 2
      const deltas = starts + segX2
      const rangeOffsets = deltas + segX2
      for (let s = 0; s < segX2 / 2; s++) {
        const end = buf.readUInt16BE(ends + s * 2)
        const start = buf.readUInt16BE(starts + s * 2)
        const delta = buf.readInt16BE(deltas + s * 2)
        const ro = buf.readUInt16BE(rangeOffsets + s * 2)
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let glyph
          if (ro === 0) glyph = (c + delta) & 0xffff
          else {
            const at = rangeOffsets + s * 2 + ro + (c - start) * 2
            glyph = buf.readUInt16BE(at)
            if (glyph !== 0) glyph = (glyph + delta) & 0xffff
          }
          if (glyph !== 0) codepoints.add(c)
        }
      }
    } else if (format === 12) {
      const groups = buf.readUInt32BE(off + 12)
      for (let g = 0; g < groups; g++) {
        const at = off + 16 + g * 12
        const start = buf.readUInt32BE(at)
        const end = buf.readUInt32BE(at + 4)
        const glyph = buf.readUInt32BE(at + 8)
        for (let c = start; c <= end; c++) if (glyph + (c - start) !== 0) codepoints.add(c)
      }
    }
  }
  return codepoints
}

// ---- sources ----

function walk(dir, accept, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, accept, out)
    else if (accept(path)) out.push(path)
  }
  return out
}

/** Text pieces of a TypeScript / TSX file: string and template literals and JSX text (not comments or regexps). */
function tsTexts(path) {
  const source = readFileSync(path, 'utf8')
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out = []
  const visit = (node) => {
    switch (node.kind) {
      case ts.SyntaxKind.StringLiteral:
      case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
      case ts.SyntaxKind.TemplateHead:
      case ts.SyntaxKind.TemplateMiddle:
      case ts.SyntaxKind.TemplateTail:
      case ts.SyntaxKind.JsxText:
        out.push({ text: node.text, line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1 })
        break
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return out
}

/**
 * Text pieces of a Swift file: the contents of string literals ("…", """…""", #"…"#), with comments (// and nested block
 * comments) skipped. Interpolations \( … ) are scanned as code, so strings inside them are found too.
 */
function swiftTexts(path) {
  const s = readFileSync(path, 'utf8')
  const out = []
  let i = 0
  let line = 1
  const lineAt = () => line
  const advance = () => {
    if (s[i] === '\n') line++
    i++
  }

  const code = (untilParen) => {
    let depth = 0
    while (i < s.length) {
      const c = s[i]
      if (c === '/' && s[i + 1] === '/') {
        while (i < s.length && s[i] !== '\n') advance()
      } else if (c === '/' && s[i + 1] === '*') {
        let nest = 0
        do {
          if (s[i] === '/' && s[i + 1] === '*') { nest++; advance(); advance() }
          else if (s[i] === '*' && s[i + 1] === '/') { nest--; advance(); advance() }
          else advance()
        } while (i < s.length && nest > 0)
      } else if (c === '"' || (c === '#' && (s[i + 1] === '"' || s[i + 1] === '#'))) {
        string()
      } else if (untilParen && c === '(') {
        depth++
        advance()
      } else if (untilParen && c === ')') {
        if (depth === 0) { advance(); return }
        depth--
        advance()
      } else advance()
    }
  }

  const string = () => {
    let hashes = 0
    while (s[i] === '#') { hashes++; advance() }
    const multi = s.startsWith('"""', i)
    const quote = multi ? '"""' : '"'
    for (let k = 0; k < quote.length; k++) advance()
    const close = quote + '#'.repeat(hashes)
    const escape = '\\' + '#'.repeat(hashes)
    let piece = ''
    const start = lineAt()
    const flush = () => {
      if (piece) out.push({ text: piece, line: start })
      piece = ''
    }
    while (i < s.length) {
      if (s.startsWith(close, i)) {
        for (let k = 0; k < close.length; k++) advance()
        break
      }
      if (s.startsWith(escape, i)) {
        for (let k = 0; k < escape.length; k++) advance()
        if (s[i] === '(') {
          advance()
          flush()
          code(true)
        } else advance()
        continue
      }
      if (!multi && s[i] === '\n') break // unterminated (should not happen in valid code)
      piece += s[i]
      advance()
    }
    flush()
  }

  code(false)
  return out
}

// ---- audit ----

const cmap = readCmap(FONT)
const webFiles = walk(join(ROOT, 'web', 'src'), (p) => /\.(ts|tsx)$/.test(p) && !/\.test\.(ts|tsx)$/.test(p))
const swiftFiles = walk(join(ROOT, 'MoneyCheck'), (p) => p.endsWith('.swift'))

/** syllable → [{ path, line, text }] */
const missing = new Map()
const used = new Set()
/** other non-ASCII character (symbols, punctuation, emoji) the font lacks → number of uses (informational) */
const otherMissing = new Map()
for (const [files, read] of [[webFiles, tsTexts], [swiftFiles, swiftTexts]]) {
  for (const path of files) {
    const rel = relative(ROOT, path)
    for (const { text, line } of read(path)) {
      for (const ch of text) {
        const cp = ch.codePointAt(0)
        if (!isHangulSyllable(cp)) {
          if (cp > 0x7f && !cmap.has(cp) && !/\s/.test(ch)) otherMissing.set(ch, (otherMissing.get(ch) ?? 0) + 1)
          continue
        }
        used.add(ch)
        if (cmap.has(cp)) continue
        if (!missing.has(ch)) missing.set(ch, [])
        missing.get(ch).push({ path: rel, line, text: text.trim().replace(/\s+/g, ' ').slice(0, 60) })
      }
    }
  }
}

const rows = [...missing.entries()]
  .sort(([a], [b]) => a.localeCompare(b, 'ko'))
  .map(([syllable, places]) => ({ syllable, legalOnly: places.every((p) => isLegal(p.path)), places }))

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ font: relative(ROOT, FONT), usedSyllables: used.size, missing: rows, otherMissing: Object.fromEntries(otherMissing) }, null, 2))
} else {
  console.log(`font ${relative(ROOT, FONT)}: ${[...cmap].filter(isHangulSyllable).length} Hangul syllables`)
  console.log(`app text uses ${used.size} distinct syllables (${webFiles.length} web files, ${swiftFiles.length} Swift files)`)
  const fixed = rows.filter((r) => !r.legalOnly)
  const legal = rows.filter((r) => r.legalOnly)
  console.log(`\nmissing outside legal texts: ${fixed.length}`)
  for (const r of fixed) {
    console.log(`  ${r.syllable}`)
    for (const p of r.places) console.log(`      ${p.path}:${p.line}  ${p.text}`)
  }
  console.log(`\nmissing only in legal texts (not reworded): ${legal.length}  ${legal.map((r) => r.syllable).join(' ')}`)
  for (const r of legal) {
    const files = [...new Set(r.places.map((p) => `${p.path}:${p.line}`))]
    console.log(`  ${r.syllable}  ${files.slice(0, 4).join(', ')}${files.length > 4 ? ` (+${files.length - 4})` : ''}`)
  }
  const others = [...otherMissing.entries()].sort((a, b) => b[1] - a[1])
  console.log(`\nother characters not in the font (drawn by the fallback, informational): ${others.length}`)
  console.log(`  ${others.map(([ch, n]) => `${ch} U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')} ×${n}`).join(', ')}`)
  process.exitCode = fixed.length > 0 ? 1 : 0
}
