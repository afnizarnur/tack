import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

const SOURCES = { loader: 'src/loader.ts', widget: 'src/main.ts', demo: 'src/demo/main.ts' }
const wanted = process.env.TACK_ENTRY
const entry = wanted === 'widget' || wanted === 'demo' ? wanted : 'loader'

export default defineConfig({
  plugins: entry === 'widget' ? [preact()] : [],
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
