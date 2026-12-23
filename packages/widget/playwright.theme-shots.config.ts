import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  timeout: 15_000,
  testMatch: 'theme-shots.ts',
  projects: [{ name: 'theme-shots' }],
})
