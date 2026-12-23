import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const OUTPUT = join(ROOT, 'generated/tokens.css')

export async function buildCss(): Promise<string> {
  const outDir = mkdtempSync(join(tmpdir(), 'tack-tokens-'))
  try {
    const run = Bun.spawn(['bunx', '--no-install', 'tz', 'build'], {
      cwd: ROOT,
      env: { ...process.env, TACK_TOKENS_OUT: outDir },
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const [code, out, err] = await Promise.all([
      run.exited,
      new Response(run.stdout).text(),
      new Response(run.stderr).text(),
    ])
    if (code !== 0) throw new Error(`Terrazzo failed\n${out}${err}`)
    return readFileSync(join(outDir, 'tokens.css'), 'utf8')
  } finally {
    rmSync(outDir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const css = await buildCss()
  if (!process.argv.includes('--check')) writeFileSync(OUTPUT, css)
  else if (readFileSync(OUTPUT, 'utf8') !== css) {
    console.error('Tokens are out of date. Run bun run --cwd packages/tokens build')
    process.exit(1)
  }
}
