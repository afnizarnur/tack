import { expect, test } from 'bun:test'
import { originAllowed, validOriginPattern } from '../src/origins'

test('originAllowed', () => {
  expect(originAllowed('http://localhost:3000', [])).toBe(true)
  expect(originAllowed('http://127.0.0.1:5173', [])).toBe(true)
  expect(originAllowed('https://proto.pages.dev', ['https://proto.pages.dev'])).toBe(true)
  expect(originAllowed('https://proto-git-x-team.vercel.app', ['https://proto-*.vercel.app'])).toBe(
    true,
  )
  expect(originAllowed('https://evil.com', ['https://proto-*.vercel.app'])).toBe(false)
  expect(originAllowed('https://proto-a.evil.vercel.app', ['https://proto-*.vercel.app'])).toBe(
    false,
  )
  expect(originAllowed('https://proto.pages.dev.evil.com', ['https://proto.pages.dev'])).toBe(false)
})

test('validOriginPattern', () => {
  expect(validOriginPattern('https://*.pages.dev')).toBe(true)
  expect(validOriginPattern('https://proto-*.vercel.app')).toBe(true)
  expect(validOriginPattern('https://proto-*.vercel.app:8443')).toBe(true)
  expect(validOriginPattern('http://localhost:3000')).toBe(true)
  expect(validOriginPattern('https://*.com')).toBe(false)
  expect(validOriginPattern('https://*.*')).toBe(false)
  expect(validOriginPattern('https://**.pages.dev')).toBe(false)
  expect(validOriginPattern('https://a.*.dev')).toBe(false)
  expect(validOriginPattern('https://*')).toBe(false)
})
