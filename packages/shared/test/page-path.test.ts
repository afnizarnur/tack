import { expect, test } from 'bun:test'
import { pagePath } from '../src/page-path'

test('pagePath', () => {
  expect(pagePath('https://a.vercel.app/profile/')).toBe('/profile')
  expect(pagePath('https://a.vercel.app/')).toBe('/')
  expect(pagePath('https://a.vercel.app/p?option=b')).toBe('/p')
  expect(pagePath('https://a.vercel.app/#/settings')).toBe('/#/settings')
  expect(pagePath('https://a.vercel.app/p#section')).toBe('/p')
})
