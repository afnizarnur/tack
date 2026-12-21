import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

const entry = process.env.STET_ENTRY === 'widget' ? 'widget' : 'loader'
const source = entry === 'widget' ? 'src/main.ts' : 'src/loader.ts'

export default defineConfig({
  plugins: entry === 'widget' ? [preact()] : [],
  define: { __STET_VERSION__: JSON.stringify(pkg.version) },
  publicDir: entry === 'loader' ? 'public' : false,
  build: {
    outDir: 'dist',
    emptyOutDir: entry === 'loader',
    sourcemap: false,
    minify: true,
    lib: { entry: source, name: `stet_${entry}`, formats: ['iife'], fileName: () => `${entry}.js` },
  },
})
