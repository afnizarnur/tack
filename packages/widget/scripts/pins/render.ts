// Draws the push pins in public/pins: bun packages/widget/scripts/pins/render.ts
// Three.js is only needed here, so it goes in a temporary folder and not in package.json.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const THREE = 'three@0.188.0'
const COLORS = {
  red: '#e0230f',
  black: '#141517',
  blue: '#0b5cf0',
  green: '#00834c',
  yellow: '#ffbf00',
  white: '#f4f2ee',
}
const STUCK = { lean: [0.45, 0.56, 0.69], sunk: 0.2, size: 1100, type: 'image/webp' }
// Upright and seen a little from above, as it goes into a page that lies flat.
const STANDING = { lean: [0.1, 0.86, 0.5], size: 360, type: 'image/webp' }
const LOGO = { lean: [0.5, 0.72, 0.42], size: 160, type: 'image/webp' }

type Drawing = {
  color: string
  lean: number[]
  sunk?: number
  only?: 'pin' | 'shadow'
  size: number
  type: string
}
declare global {
  interface Window {
    drawPin(drawing: Drawing): string
  }
}

const out = join(import.meta.dir, '../../public/pins')
const work = mkdtempSync(join(tmpdir(), 'tack-pins-'))

const PAGE = `<!doctype html><script type="importmap">{"imports":{
"three":"/node_modules/three/build/three.module.js",
"three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module" src="/scene.js"></script>`

try {
  writeFileSync(join(work, 'package.json'), '{}')
  const add = Bun.spawnSync(['bun', 'add', THREE], { cwd: work })
  if (add.exitCode !== 0) throw new Error(add.stderr.toString())

  const server = Bun.serve({
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === '/') return new Response(PAGE, { headers: { 'Content-Type': 'text/html' } })
      const from = pathname === '/scene.js' ? import.meta.dir : work
      return new Response(Bun.file(join(from, pathname)))
    },
  })
  const browser = await chromium.launch()
  const page = await browser.newPage()
  await page.goto(server.url.href)
  await page.waitForFunction(() => 'drawPin' in window)

  const draw = async (path: string, drawing: Drawing) => {
    const url = await page.evaluate((d) => window.drawPin(d), drawing)
    writeFileSync(path, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
  }
  mkdirSync(out, { recursive: true })
  for (const [name, color] of Object.entries(COLORS)) {
    await draw(join(out, `${name}.webp`), { color, ...STUCK, only: 'pin' })
    await draw(join(out, `${name}-logo.webp`), { color, ...LOGO })
    await draw(join(out, `${name}-standing.webp`), { color, ...STANDING })
  }
  await draw(join(out, 'shadow.webp'), { color: COLORS.red, ...STUCK, only: 'shadow' })
  await browser.close()
  server.stop(true)
} finally {
  rmSync(work, { recursive: true, force: true })
}
