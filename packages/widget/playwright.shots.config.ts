import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: 'shots.ts',
  fullyParallel: false,
  projects: [{ name: 'shots' }],
})
