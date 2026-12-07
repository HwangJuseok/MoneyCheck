// MoneyCheck 로고(파란 바탕 + 금색 동전 + 흰 체크)로 웹·아이폰 아이콘을 모두 만듭니다.
// 사용법: node scripts/make-icons.mjs   (Playwright Chromium 필요: npx playwright install chromium)
// 결과: web/public/ 의 웹 아이콘 5종 + MoneyCheck/Assets.xcassets/AppIcon.appiconset/ 의 아이폰 아이콘 3종

import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url))
const IOS_DIR = fileURLToPath(new URL('../../MoneyCheck/Assets.xcassets/AppIcon.appiconset/', import.meta.url))

const DEFS = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3A95FF"/>
      <stop offset="1" stop-color="#0068F0"/>
    </linearGradient>
    <linearGradient id="coin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFD66B"/>
      <stop offset="1" stop-color="#F5A623"/>
    </linearGradient>
  </defs>`

/** 512 단위 동전(그림자 + 동전 + 테두리 + 체크). scale로 크기 조절. */
const coin = ({ scale = 1, fill = 'url(#coin)', ring = '#FFFFFF', check = '#FFFFFF', shadow = '#0050C0', shadowOpacity = 0.35 } = {}) => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <circle cx="256" cy="268" r="160" fill="${shadow}" opacity="${shadowOpacity}"/>
    <circle cx="256" cy="256" r="160" fill="${fill}"/>
    <circle cx="256" cy="256" r="126" fill="none" stroke="${ring}" stroke-opacity="0.55" stroke-width="10"/>
    <polyline points="186,262 236,310 330,212" fill="none" stroke="${check}" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}${body}</svg>\n`

/** 모서리가 둥근 아이콘(파비콘, 웹 "any" 아이콘, 앱 화면 안 로고) */
const rounded = svg(`<rect width="512" height="512" rx="112" fill="url(#bg)"/>${coin()}`)
/** 꽉 찬 정사각형(아이폰·안드로이드가 모서리를 직접 깎음). maskable은 안전 영역(가운데 80% 원) 안으로 줄임 */
const fullBleed = (scale) => svg(`<rect width="512" height="512" fill="url(#bg)"/>${coin({ scale })}`)
/** 아이폰 다크 모드 아이콘 */
const dark = svg(`<rect width="512" height="512" fill="#141518"/>${coin({ shadow: '#000000', shadowOpacity: 0.5 })}`)
/** 아이폰 틴트 아이콘(시스템이 색을 입히므로 흑백) */
const tinted = svg(`<rect width="512" height="512" fill="#000000"/>${coin({ fill: '#E6E6E6', ring: '#FFFFFF', check: '#3A3A3A', shadow: '#000000', shadowOpacity: 0 })}`)

const OUTPUTS = [
  { path: PUBLIC_DIR + 'icon-192.png', size: 192, svg: rounded, transparent: true },
  { path: PUBLIC_DIR + 'icon-512.png', size: 512, svg: rounded, transparent: true },
  { path: PUBLIC_DIR + 'maskable-512.png', size: 512, svg: fullBleed(0.8) },
  { path: PUBLIC_DIR + 'apple-touch-icon.png', size: 180, svg: fullBleed(1) },
  { path: IOS_DIR + 'AppIcon-1024.png', size: 1024, svg: fullBleed(1) },
  { path: IOS_DIR + 'AppIcon-1024-dark.png', size: 1024, svg: dark },
  { path: IOS_DIR + 'AppIcon-1024-tinted.png', size: 1024, svg: tinted },
]

await writeFile(PUBLIC_DIR + 'favicon.svg', rounded)
await writeFile(PUBLIC_DIR + 'logo.svg', rounded)

const browser = await chromium.launch()
try {
  for (const { path, size, svg: source, transparent } of OUTPUTS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`
    await page.setContent(
      `<html><body style="margin:0;background:${transparent ? 'transparent' : '#000'}"><img src="${dataUrl}" width="${size}" height="${size}" style="display:block"></body></html>`,
    )
    await page.waitForFunction(() => document.images[0]?.complete)
    // 아이폰 아이콘은 알파 채널이 없어야 하므로 투명 배경을 쓰지 않습니다.
    await page.screenshot({ path, omitBackground: Boolean(transparent), clip: { x: 0, y: 0, width: size, height: size } })
    await page.close()
    console.log(`wrote ${path}`)
  }
} finally {
  await browser.close()
}
