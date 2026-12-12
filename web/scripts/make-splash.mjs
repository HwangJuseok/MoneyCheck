// 아이폰 "홈 화면에 추가" 앱의 실행 화면(apple-touch-startup-image)을 만듭니다.
// 사용법: node scripts/make-splash.mjs   (Playwright Chromium 필요: npx playwright install chromium)
// 결과: web/public/splash/
//   - wordmark-light.png / wordmark-dark.png : "MoneyCheck" 글자 이미지(투명 배경). 실행 화면과 앱 안 첫 화면이
//     같은 그림을 쓰므로 글꼴 차이 없이 똑같이 보입니다.
//   - splash-{w}x{h}@{r}x-{light|dark}.png : 기기별 세로 실행 화면
// 배치(로고 26vw, 간격 5vw, 글자 높이 9vw, 화면 정가운데)는 index.html의 #launch-splash 스타일과
// src/screens/Splash.module.css 와 같아야 합니다. 바꾸면 세 곳을 함께 바꾸고 이 스크립트를 다시 실행하세요.
// index.html의 <link rel="apple-touch-startup-image"> 목록은 실행 끝에 출력되는 내용과 같아야 합니다.

import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url))
const OUT_DIR = PUBLIC_DIR + 'splash/'

/** 실행 화면 색. index.html(#launch-splash)과 같아야 합니다. */
const SCHEMES = {
  light: { bg: '#F7F2E6', text: '#1C1C1E' },
  dark: { bg: '#211E1A', text: '#FFFFFF' }, // 앱 다크 테마 배경(--bg)과 같음
}

/** 세로 방향 기기 CSS 크기 @ 배율 */
const DEVICES = [
  [320, 568, 2], // iPhone SE 1세대, 5s
  [375, 667, 2], // iPhone SE 2·3세대, 6–8
  [414, 736, 3], // iPhone 6–8 Plus
  [375, 812, 3], // iPhone X, XS, 11 Pro
  [360, 780, 3], // iPhone 12 mini, 13 mini
  [414, 896, 2], // iPhone XR, 11
  [414, 896, 3], // iPhone XS Max, 11 Pro Max
  [390, 844, 3], // iPhone 12, 13, 14, 16e
  [428, 926, 3], // iPhone 12/13 Pro Max, 14 Plus
  [393, 852, 3], // iPhone 14 Pro, 15, 15 Pro, 16
  [430, 932, 3], // iPhone 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [402, 874, 3], // iPhone 16 Pro, 17, 17 Pro
  [440, 956, 3], // iPhone 16 Pro Max, 17 Pro Max
]

const WORD_FONT_PX = 64
const WORD_SCALE = 3

const FONT_STACK = `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI Variable Display', 'Segoe UI', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif`

const wordmarkHtml = (color) => `<!doctype html><html><head><style>
  html, body { margin: 0; background: transparent; }
  span {
    display: inline-block;
    font: 800 ${WORD_FONT_PX}px/1.25 ${FONT_STACK};
    letter-spacing: -0.02em;
    padding: 0 0.15em;
    color: ${color};
    white-space: nowrap;
  }
</style></head><body><span>MoneyCheck</span></body></html>`

const splashHtml = (scheme, logoUrl, wordUrl) => `<!doctype html><html><head><style>
  html, body { margin: 0; height: 100%; background: ${scheme.bg}; }
  .ls {
    position: fixed; inset: 0;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: ${scheme.bg};
  }
  .logo { display: block; width: 26vw; height: 26vw; }
  .word { display: block; height: 9vw; width: auto; margin-top: 5vw; }
</style></head><body><div class="ls"><img class="logo" src="${logoUrl}" alt=""><img class="word" src="${wordUrl}" alt=""></div></body></html>`

const toDataUrl = (buf, type) => `data:${type};base64,${buf.toString('base64')}`

await mkdir(OUT_DIR, { recursive: true })
const logoUrl = toDataUrl(await readFile(PUBLIC_DIR + 'logo.svg'), 'image/svg+xml')

const browser = await chromium.launch()
const links = []
try {
  // 1) 글자 이미지
  const wordUrls = {}
  for (const [name, scheme] of Object.entries(SCHEMES)) {
    const page = await browser.newPage({ viewport: { width: 800, height: 200 }, deviceScaleFactor: WORD_SCALE })
    await page.setContent(wordmarkHtml(scheme.text))
    await page.evaluate(() => document.fonts.ready)
    const png = await page.locator('span').screenshot({ omitBackground: true })
    await page.close()
    const path = `${OUT_DIR}wordmark-${name}.png`
    await writeFile(path, png)
    wordUrls[name] = toDataUrl(png, 'image/png')
    console.log(`wrote ${path} (${(png.length / 1024).toFixed(1)} KB)`)
  }

  // 2) 기기별 실행 화면
  for (const [w, h, r] of DEVICES) {
    for (const [name, scheme] of Object.entries(SCHEMES)) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r })
      await page.setContent(splashHtml(scheme, logoUrl, wordUrls[name]))
      await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0))
      const file = `splash-${w}x${h}@${r}x-${name}.png`
      await page.screenshot({ path: OUT_DIR + file, clip: { x: 0, y: 0, width: w, height: h } })
      await page.close()
      const { size } = await stat(OUT_DIR + file)
      console.log(`wrote ${file} ${w * r}x${h * r} (${(size / 1024).toFixed(1)} KB)`)
      const media = `screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`
      links.push({ name, tag: `<link rel="apple-touch-startup-image" media="${media}${name === 'dark' ? ' and (prefers-color-scheme: dark)' : ''}" href="/splash/${file}" />` })
    }
  }
} finally {
  await browser.close()
}

// 밝은 화면을 먼저, 어두운 화면(prefers-color-scheme: dark)을 뒤에 둡니다. 뒤에 있는 것이 우선합니다.
console.log('\n<!-- index.html 용 -->')
for (const { tag } of [...links.filter((l) => l.name === 'light'), ...links.filter((l) => l.name === 'dark')]) {
  console.log('    ' + tag)
}
