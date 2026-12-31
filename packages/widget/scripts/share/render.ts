// Draws the picture a shared link shows, and the icons that cannot be an SVG: bun packages/widget/scripts/share/render.ts
// Run it again after a change to the logo, the red pin, the paper or the headline.
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const pub = join(import.meta.dir, '../../public')
const file = async (path: string, type: string) =>
  `data:${type};base64,${Buffer.from(await Bun.file(join(pub, path)).arrayBuffer()).toString('base64')}`

const icon = await Bun.file(join(import.meta.dir, '../../../../.github/icon.svg')).text()
const [title, body, pin, shadow, logo, photo, shade, light, holes] = await Promise.all([
  file('fonts/gabarito.woff2', 'font/woff2'),
  file('fonts/inter.woff2', 'font/woff2'),
  file('pins/red.webp', 'image/webp'),
  file('pins/shadow.webp', 'image/webp'),
  file('logo.svg', 'image/svg+xml'),
  file('people/elon-tusk.webp', 'image/webp'),
  file('textures/paper-shade.webp', 'image/webp'),
  file('textures/paper-light.webp', 'image/webp'),
  file('textures/holes-shade.webp', 'image/webp'),
])

const share = `<style>
@font-face { font-family: Gabarito; src: url(${title}); font-weight: 400 900 }
@font-face { font-family: Inter; src: url(${body}); font-weight: 100 900 }
* { box-sizing: border-box; margin: 0 }
body { position: relative; width: 1200px; height: 630px; overflow: hidden; padding: 64px 72px; background: #ffc4d2; color: #3d0a14; isolation: isolate }
body::before, body::after { content: ""; position: absolute; z-index: -1; inset: 0 }
body::before { background: rgb(61 10 20 / .36); mask: url(${shade}) 0 0 / 380px }
body::after { background: rgb(255 255 255 / .5); mask: url(${light}) 0 0 / 380px }
.holes { position: absolute; left: 540px; top: 14px; width: 300px; aspect-ratio: 480 / 260; background: rgb(61 10 20 / .42); mask: url(${holes}) center / contain }
.logo { display: flex; align-items: center; gap: 14px; font: 800 46px/1 Gabarito; letter-spacing: -.03em }
.logo i { height: 50px; aspect-ratio: 1; margin-left: -4px; background: currentColor; mask: url(${logo}) center / contain no-repeat }
h1 { margin-top: 52px; font: 800 90px/.98 Gabarito; letter-spacing: -.035em }
.page { position: absolute; left: 72px; right: 72px; top: 420px; height: 300px; padding: 26px 36px; border-radius: 24px; background: #fff; box-shadow: 0 30px 80px -20px rgb(0 0 0 / .38); color: #22252b; font: 600 24px/1.4 Inter }
.page div { display: flex; justify-content: space-between; margin: 0 -36px; padding: 0 36px 22px; border-bottom: 1px solid #e6e7ea }
.page span { color: #5b606a; font-weight: 400 }
.page p { margin-top: 26px; font-size: 34px; letter-spacing: -.015em }
.pin, .shadow { position: absolute; top: 20px; left: 690px; width: 640px; height: 640px }
.pin { background: url(${pin}) center / contain }
.shadow { background: #3d0a14c7; mask: url(${shadow}) center / contain }
.mark { position: absolute; left: 556px; top: 500px; width: 68px; height: 68px; border: 4px solid #fff; border-radius: 50% 50% 50% 8px; background: url(${photo}) center / cover; box-shadow: 0 4px 14px rgb(0 0 0 / .28) }
.note { position: absolute; left: 640px; top: 506px; padding: 18px 26px 40px; border-radius: 18px; background: #fff; box-shadow: 0 0 0 1px rgb(0 0 0 / .07), 0 16px 40px -10px rgb(0 0 0 / .34); color: #22252b; font: 400 25px/1.4 Inter; letter-spacing: -.01em }
.note b { display: block; font-weight: 600 }
</style>
<div class="holes"></div>
<div class="logo"><i></i>Tack</div>
<h1>Comment on the<br>prototype itself</h1>
<div class="page"><div>Harbour Coffee <span>Checkout</span></div><p>Where should we send it?</p></div>
<div class="shadow"></div><div class="pin"></div>
<div class="mark"></div>
<div class="note"><b>Elon Tusk</b>I blinked and the total jumped.</div>`

// Phones round the corners themselves, and paint a see-through icon black.
const touch = `<style>* { margin: 0 } body { background: #ffc4d2; color: #3d0a14 } svg { display: block; width: 116px; margin: 32px }</style>${icon.replaceAll('#e0230f', 'currentColor')}`
// For browsers that do not take an SVG in the tab.
const tab = `<style>* { margin: 0 } svg { display: block; width: 96px }</style>${icon}`

const browser = await chromium.launch()
for (const [name, html, width, height] of [
  ['share.png', share, 1200, 630],
  ['touch-icon.png', touch, 180, 180],
  ['favicon.png', tab, 96, 96],
] as const) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(pub, name), omitBackground: true })
}
await browser.close()
