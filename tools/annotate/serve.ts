// Shows the local site with the Agentation toolbar, for marking up designs.
// Run "bunx wrangler dev" in packages/api first. Nothing here reaches the build.
const SITE = 'http://localhost:8787'
const PORT = 8788
const SCRIPT = '/__annotate.js'

const built = await Bun.build({
  entrypoints: [new URL('./toolbar.js', import.meta.url).pathname],
  target: 'browser',
  minify: true,
  define: { 'process.env.NODE_ENV': '"development"' },
})
const toolbar = await built.outputs[0]?.text()
if (!toolbar) throw new Error('The toolbar did not build')

Bun.serve({
  hostname: 'localhost',
  port: PORT,
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname === SCRIPT) {
      return new Response(toolbar, { headers: { 'Content-Type': 'text/javascript' } })
    }
    if (url.pathname.startsWith('/sketches/')) {
      // Mockups that are never committed. They live in the ignored folder of this checkout.
      const name = url.pathname.slice('/sketches/'.length)
      const file = Bun.file(new URL(`../../.superpowers/design/${name}`, import.meta.url))
      if (name.includes('..') || !(await file.exists())) return new Response('Not found', { status: 404 })
      if (!name.endsWith('.html')) return new Response(file)
      const sketch = `${await file.text()}<script src="${SCRIPT}" defer></script>`
      return new Response(sketch, { headers: { 'Content-Type': 'text/html' } })
    }
    const page = await fetch(new Request(SITE + url.pathname + url.search, request), {
      redirect: 'manual',
    })
    const headers = new Headers(page.headers)
    headers.delete('Content-Encoding')
    headers.delete('Content-Length')
    if (!headers.get('Content-Type')?.includes('text/html') || url.pathname === '/theme-sample') {
      return new Response(page.body, { status: page.status, headers })
    }
    // The site's policy blocks the toolbar's styles.
    headers.delete('Content-Security-Policy')
    const html = (await page.text()).replace(
      '</body>',
      `<script src="${SCRIPT}" defer></script></body>`,
    )
    return new Response(html, { status: page.status, headers })
  },
})

console.log(`Mark up the site at http://localhost:${PORT}`)
