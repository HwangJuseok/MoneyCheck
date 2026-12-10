// Usage (from web/): node scripts/gen-display-font.mjs node_modules/@fontsource/noto-serif-kr 700 > /tmp/blocks.css
// then replace the web-font @font-face blocks in src/styles/fonts.css with the output (keep the header and fallback faces).
// Needed whenever @fontsource/noto-serif-kr is upgraded (package.json pins the exact version).
// Generates @font-face blocks for the display serif from Fontsource's 700.css:
// renamed family, woff2 only, cyrillic/vietnamese dropped.
import fs from 'node:fs';
const [, , pkgDir, weight = '700'] = process.argv;
const css = fs.readFileSync(`${pkgDir}/${weight}.css`, 'utf8');
const blocks = css.split(/(?=\/\* noto-serif-kr-)/).filter((b) => b.includes('@font-face'));
const out = [];
for (const b of blocks) {
  const name = b.match(/\/\* (noto-serif-kr-[^ ]+) \*\//)[1];
  if (/cyrillic|vietnamese/.test(name)) continue;
  const file = b.match(/url\(\.\/files\/([^)]+\.woff2)\)/)[1];
  const range = b.match(/unicode-range: ([^;]+);/)[1];
  out.push(
    `@font-face {\n  font-family: 'MoneyCheck Display';\n  font-style: normal;\n  font-weight: ${weight};\n  font-display: swap;\n  src: url('@fontsource/noto-serif-kr/files/${file}') format('woff2');\n  unicode-range: ${range};\n}`,
  );
}
process.stdout.write(out.join('\n') + '\n');
process.stderr.write(`blocks: ${out.length}\n`);
