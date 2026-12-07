// 카카오톡·문자 등 링크 미리보기용 대표 이미지(1200x630)를 만듭니다.
// 사용법: node scripts/make-og.mjs   (make-icons.mjs를 먼저 실행해 public/logo.svg가 있어야 합니다)

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url))
const logo = await readFile(PUBLIC_DIR + 'logo.svg', 'utf8')
const logoUrl = `data:image/svg+xml;base64,${Buffer.from(logo).toString('base64')}`

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; width: 1200px; height: 630px; background: #F7F2E6; font-family: "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif; }
  .wrap { height: 100%; display: flex; align-items: center; justify-content: center; gap: 64px; }
  img { width: 260px; height: 260px; border-radius: 58px; box-shadow: 0 18px 40px rgba(0, 80, 192, 0.28); }
  h1 { margin: 0 0 18px; font-size: 92px; font-weight: 800; color: #1C1C1E; letter-spacing: -2px; }
  p { margin: 0; font-size: 40px; font-weight: 600; color: #3A3A3C; }
  .sub { margin-top: 14px; font-size: 30px; font-weight: 500; color: #8A8478; }
  .dots { position: absolute; left: 0; right: 0; bottom: 0; height: 14px; background: linear-gradient(90deg, #3A95FF, #0068F0); }
</style></head><body>
  <div class="wrap">
    <img src="${logoUrl}" alt="">
    <div>
      <h1>MoneyCheck</h1>
      <p>달력으로 보는 우리 집 가계부</p>
      <p class="sub">가족과 함께 쓰고, 아이폰 앱과 자동으로 맞춰져요</p>
    </div>
  </div>
  <div class="dots"></div>
</body></html>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.setContent(html)
  await page.waitForFunction(() => document.images[0]?.complete)
  await page.screenshot({ path: PUBLIC_DIR + 'og-image.png', type: 'png' })
  console.log('wrote public/og-image.png')
} finally {
  await browser.close()
}
