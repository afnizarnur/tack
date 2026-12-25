import { readFileSync } from 'node:fs'
import preact from '@preact/preset-vite'
import { defineConfig, type Plugin } from 'vite'
import pkg from './package.json' with { type: 'json' }

const SOURCES = { loader: 'src/loader.ts', widget: 'src/main.ts', demo: 'src/demo/main.ts' }
const wanted = process.env.TACK_ENTRY
const entry = wanted === 'widget' || wanted === 'demo' ? wanted : 'loader'

// The site's icon is the one the README shows.
const icon: Plugin = {
  name: 'site-icon',
  generateBundle() {
    const source = readFileSync(new URL('../../.github/icon.svg', import.meta.url))
    this.emitFile({ type: 'asset', fileName: 'icon.svg', source })
  },
}

const PLUGINS = { loader: [icon], widget: [preact()], demo: [] }

export default defineConfig({
  plugins: PLUGINS[entry],
  define: { __TACK_VERSION__: JSON.stringify(pkg.version) },
  publicDir: entry === 'loader' ? 'public' : false,
  build: {
    outDir: 'dist',
    emptyOutDir: entry === 'loader',
    sourcemap: false,
    minify: true,
    lib: {
      entry: SOURCES[entry],
      name: `tack_${entry}`,
      formats: ['iife'],
      fileName: () => `${entry}.js`,
    },
  },
})
