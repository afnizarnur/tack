import { join, normalize } from 'node:path'

const root = join(import.meta.dir, 'fixtures')
const dist = join(import.meta.dir, '../dist')
const BUILT = /^\/(demo|widget)\.js$/
const port = Number(process.env.PORT ?? 4173)
const PROJECTS = 2000
const REVIEW_CODE = 'e2e-review-code1'
const LOADER = /<script src="http:\/\/localhost:8787\/loader\.js"[^>]*><\/script>/
const KEY = /^pk_e2e_\d{21}$/

let next = 1

function projectKey(index: number) {
  return `pk_e2e_${String(index).padStart(21, '0')}`
}

const THEME_ATTRS = ['theme', 'mode', 'pin', 'avatar', 'sidebar', 'rows', 'accent']
const THEME_VALUE = /^#?[a-z0-9]+$/

const TEST_ID = /^[\w-]{1,60}$/

function removeScript(params: URLSearchParams) {
  const id = params.get('tack-remove') ?? ''
  if (!TEST_ID.test(id)) return ''
  return `<script>document.querySelector('[data-testid="${id}"]')?.remove()</script>\n`
}

function loaderTag(params: URLSearchParams) {
  const key = params.get('tack-key') ?? ''
  const port = params.get('tack-api') === 'guests' ? 8788 : 8787
  const attrs = [
    `src="http://localhost:${port}/loader.js"`,
    `data-tack-key="${KEY.test(key) ? key : projectKey(0)}"`,
  ]
  if (params.get('tack-shortcut') === 'off') attrs.push('data-tack-shortcut="off"')
  for (const name of THEME_ATTRS) {
    const value = params.get(`tack-${name}`) ?? ''
    if (THEME_VALUE.test(value)) attrs.push(`data-tack-${name}="${value}"`)
  }
  const tag = `<script ${attrs.join(' ')} defer></script>`
  return params.get('tack-loaders') === '2' ? `${tag}\n${tag}` : tag
}

Bun.serve({
  port,
  hostname: 'localhost',
  async fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === '/__project') {
      if (next >= PROJECTS) return Response.json({ error: 'project pool used up' }, { status: 503 })
      return Response.json({ key: projectKey(next++), reviewCode: REVIEW_CODE })
    }
    const path = normalize(decodeURIComponent(url.pathname))
    if (path.includes('..')) return new Response('not found', { status: 404 })
    const folder = BUILT.test(path) ? dist : root
    const file = Bun.file(join(folder, path === '/' ? 'basic.html' : path))
    if (!(await file.exists())) return new Response('not found', { status: 404 })
    const headers = { 'Cache-Control': 'no-store', 'Content-Type': file.type }
    if (!path.endsWith('.html')) return new Response(file, { headers })
    const html = (await file.text())
      .replace(LOADER, () => loaderTag(url.searchParams))
      .replace('</body>', () => `${removeScript(url.searchParams)}</body>`)
    return new Response(html, { headers })
  },
})
