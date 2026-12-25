import { expect, test } from 'bun:test'
import { isLocalAddress } from '../src/origins'
import { cleanAddress, withReviewCode } from '../src/review-link'

test('cleans an address', () => {
  expect(cleanAddress('https://p.example.com/a/?v=2&review=abc&tack=t1#top')).toBe(
    'https://p.example.com/a/?v=2',
  )
  expect(cleanAddress('https://p.example.com/a/?review=abc#/settings')).toBe(
    'https://p.example.com/a/#/settings',
  )
})

test('adds the review code before the hash', () => {
  expect(withReviewCode('https://p.example.com/a/', 'c1')).toBe(
    'https://p.example.com/a/?review=c1',
  )
  expect(withReviewCode('https://p.example.com/?v=2#/settings', 'c1')).toBe(
    'https://p.example.com/?v=2&review=c1#/settings',
  )
})

test('knows a local address', () => {
  for (const url of [
    'http://localhost:3000/',
    'http://127.0.0.1/',
    'http://[::1]:80/',
    'http://app.localhost/',
  ]) {
    expect(isLocalAddress(url)).toBe(true)
  }
  expect(isLocalAddress('https://localhost.example.com/')).toBe(false)
})
