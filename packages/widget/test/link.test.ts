import { describe, expect, it } from 'vitest'
import { commentLink } from '../src/link'

describe('commentLink', () => {
  it('keeps the state and the hash route, and adds the code and the thread', () => {
    expect(commentLink('https://p.dev/a?state=b&q=a%20b#/x', 't1', 'co de')).toBe(
      'https://p.dev/a?state=b&q=a%20b&review=co%20de&tack=t1#/x',
    )
    expect(commentLink('https://p.dev/a', 't1', null)).toBe('https://p.dev/a?tack=t1')
  })

  it('replaces a code and a thread that are already there', () => {
    expect(commentLink('https://p.dev/a?review=old&tack=t0&s=1', 't1', 'new')).toBe(
      'https://p.dev/a?s=1&review=new&tack=t1',
    )
  })

  it('refuses an address that is not a web page', () => {
    expect(commentLink('javascript:alert(1)', 't1', null)).toBeNull()
  })
})
