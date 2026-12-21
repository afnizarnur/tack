import { join, normalize } from 'node:path'

const root = join(import.meta.dir, 'fixtures')
const port = Number(process.env.PORT ?? 4173)

Bun.serve({
  port,
  hostname: 'localhost',
  async fetch(req) {
    const path = normalize(decodeURIComponent(new URL(req.url).pathname))
    if (path.includes('..')) return new Response('not found', { status: 404 })
    const file = Bun.file(join(root, path === '/' ? 'basic.html' : path))
    if (!(await file.exists())) return new Response('not found', { status: 404 })
    return new Response(file, { headers: { 'Cache-Control': 'no-store' } })
  },
})
