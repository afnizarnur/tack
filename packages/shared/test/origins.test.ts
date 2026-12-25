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

test('wildcards take at least one letter, digit or dash each, and never a dot', () => {
  const ok = (origin: string, pattern: string) => originAllowed(origin, [pattern])
  expect(ok('https://a-1-b-2.example.com', 'https://a-*-b-*.example.com')).toBe(true)
  expect(ok('https://a--b-2.example.com', 'https://a-*-b-*.example.com')).toBe(false)
  expect(ok('https://xaxa.example.com', 'https://*a.example.com')).toBe(true)
  expect(ok('https://ab.example.com', 'https://ab*b.example.com')).toBe(false)
  expect(ok('https://a.b.example.com', 'https://*.example.com')).toBe(false)
  expect(ok('https://a_b.example.com', 'https://*.example.com')).toBe(false)
  expect(ok('https://p-x.vercel.app:8443', 'https://p-*.vercel.app:8443')).toBe(true)
  expect(ok('https://p-x.vercel.app', 'https://p-*.vercel.app:8443')).toBe(false)
})

test('many wildcards are checked quickly', () => {
  const pattern = `https://${'a*'.repeat(10)}b.example.com`
  const started = performance.now()
  expect(originAllowed(`https://${'a'.repeat(50)}.example.com`, [pattern])).toBe(false)
  expect(performance.now() - started).toBeLessThan(20)
})
