import { describe, expect, it } from 'vitest'
import { stateKey } from '../src/state-key'

const at = (rest: string) => stateKey(`https://proto.test/page${rest}`)

describe('stateKey', () => {
  it('is the same whatever the order of the parameters', () => {
    expect(at('?b=2&a=1')).toBe(at('?a=1&b=2'))
    expect(at('?a=1')).not.toBe(at('?a=2'))
    expect(at('?a=1')).not.toBe(at(''))
  })

  it('ignores what Tack and link tracking add', () => {
    expect(at('?review=x&tack=t1&tack-key=k&utm_source=slack')).toBe('')
    expect(at('?a=1&review=x')).toBe(at('?a=1'))
    expect(at('?tackle=1')).not.toBe('')
  })

  it('keeps the order of a repeated parameter', () => {
    expect(at('?a=1&a=2')).not.toBe(at('?a=2&a=1'))
  })

  it('ignores the hash, and survives broken input', () => {
    expect(at('?a=1#x')).toBe(at('?a=1'))
    expect(() => at('?a=%E0%A4%A')).not.toThrow()
    expect(stateKey('not a url')).toBe('')
  })
})
