import type { ReactionSummary, ThreadEvent } from '@stet/shared'
import { describe, expect, it } from 'vitest'
import {
  bodyParts,
  excerpt,
  historySentence,
  linkEnd,
  MAX_LINK,
  mergeReaction,
  reactionNames,
  toggleReaction,
} from '../src/thread'

const person = (name: string, isAgent = false) => ({ id: `id-${name}`, name, isAgent })
const event = (type: ThreadEvent['type'], name: string, isAgent = false): ThreadEvent => ({
  id: `e-${type}`,
  type,
  actor: person(name, isAgent),
  createdAt: 1,
})

describe('historySentence', () => {
  it('writes each event type as a plain sentence', () => {
    expect(historySentence(event('created', 'Rodrigo'))).toBe('Rodrigo commented')
    expect(historySentence(event('replied', 'Nico'))).toBe('Nico replied')
    expect(historySentence(event('edited', 'Nico'))).toBe('Nico edited a comment')
    expect(historySentence(event('deleted', 'Nico'))).toBe('Nico deleted a comment')
    expect(historySentence(event('resolved', 'Nico'))).toBe('Nico resolved')
    expect(historySentence(event('reopened', 'Rodrigo'))).toBe('Rodrigo reopened')
  })

  it("keeps an agent's name as the API sends it", () => {
    expect(historySentence(event('replied', 'Claude, for Rodrigo', true))).toBe(
      'Claude, for Rodrigo replied',
    )
  })
})

const r = (emoji: ReactionSummary['emoji'], count: number, mine: boolean, names: string[]) => ({
  emoji,
  count,
  mine,
  names,
})

describe('toggleReaction', () => {
  it('adds a new emoji in the fixed order', () => {
    const before = [r('👍', 1, false, ['Nico']), r('🔥', 2, false, ['Nico', 'Ann'])]
    expect(toggleReaction(before, '🎉', true, 'Rodrigo')).toEqual([
      r('👍', 1, false, ['Nico']),
      r('🎉', 1, true, ['Rodrigo']),
      r('🔥', 2, false, ['Nico', 'Ann']),
    ])
  })

  it("adds to someone else's emoji", () => {
    expect(toggleReaction([r('👍', 1, false, ['Nico'])], '👍', true, 'Rodrigo')).toEqual([
      r('👍', 2, true, ['Nico', 'Rodrigo']),
    ])
  })

  it('removes yours and drops an emoji that reaches zero', () => {
    expect(toggleReaction([r('👍', 2, true, ['Nico', 'Rodrigo'])], '👍', false, 'Rodrigo')).toEqual(
      [r('👍', 1, false, ['Nico'])],
    )
    expect(
      toggleReaction(
        [r('👍', 1, true, ['Rodrigo']), r('👀', 1, false, ['Ann'])],
        '👍',
        false,
        'Rodrigo',
      ),
    ).toEqual([r('👀', 1, false, ['Ann'])])
  })

  it('does nothing when the state already matches', () => {
    const list = [r('👍', 1, true, ['Rodrigo'])]
    expect(toggleReaction(list, '👍', true, 'Rodrigo')).toEqual(list)
    expect(toggleReaction([], '👍', false, 'Rodrigo')).toEqual([])
  })
})

describe('mergeReaction', () => {
  it('takes one emoji from the source and keeps the others', () => {
    const current = [r('👍', 2, true, ['Nico', 'Rodrigo']), r('🎉', 1, true, ['Rodrigo'])]
    const server = [r('👍', 3, true, ['Nico', 'Ann', 'Rodrigo'])]
    expect(mergeReaction(current, server, '👍')).toEqual([
      r('👍', 3, true, ['Nico', 'Ann', 'Rodrigo']),
      r('🎉', 1, true, ['Rodrigo']),
    ])
  })

  it('rolls back an optimistic add and an optimistic remove', () => {
    const before = [r('👍', 1, false, ['Nico'])]
    const added = toggleReaction(before, '❤️', true, 'Rodrigo')
    const both = toggleReaction(added, '👍', true, 'Rodrigo')
    expect(mergeReaction(both, before, '❤️')).toEqual([r('👍', 2, true, ['Nico', 'Rodrigo'])])
    expect(mergeReaction(mergeReaction(both, before, '❤️'), before, '👍')).toEqual(before)
    const removed = toggleReaction([r('😂', 1, true, ['Rodrigo'])], '😂', false, 'Rodrigo')
    expect(mergeReaction(removed, [r('😂', 1, true, ['Rodrigo'])], '😂')).toEqual([
      r('😂', 1, true, ['Rodrigo']),
    ])
  })

  it('puts a merged emoji back in the fixed order', () => {
    expect(mergeReaction([r('🔥', 1, false, ['Ann'])], [r('👍', 1, true, ['Me'])], '👍')).toEqual([
      r('👍', 1, true, ['Me']),
      r('🔥', 1, false, ['Ann']),
    ])
  })
})

describe('reactionNames', () => {
  it('lists names and how many more there are', () => {
    expect(reactionNames(r('👍', 2, true, ['Nico', 'Rodrigo']))).toBe('Nico, Rodrigo')
    expect(reactionNames(r('👍', 12, false, ['A', 'B']))).toBe('A, B and 10 more')
  })
})

describe('bodyParts', () => {
  it('links only http and https URLs', () => {
    expect(
      bodyParts('See https://example.com/a?b=1, or javascript:alert(1) and ftp://x.y'),
    ).toEqual([
      { text: 'See ' },
      { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
      { text: ', or javascript:alert(1) and ftp://x.y' },
    ])
  })

  it('leaves trailing punctuation out of a link', () => {
    expect(bodyParts('(http://a.test/x).')).toEqual([
      { text: '(' },
      { text: 'http://a.test/x', href: 'http://a.test/x' },
      { text: ').' },
    ])
  })

  it('keeps a closing bracket that belongs to the URL', () => {
    expect(bodyParts('https://en.wikipedia.org/wiki/Stet_(disambiguation)')).toEqual([
      {
        text: 'https://en.wikipedia.org/wiki/Stet_(disambiguation)',
        href: 'https://en.wikipedia.org/wiki/Stet_(disambiguation)',
      },
    ])
    expect(bodyParts('(see https://example.com/a)')).toEqual([
      { text: '(see ' },
      { text: 'https://example.com/a', href: 'https://example.com/a' },
      { text: ')' },
    ])
  })

  it('trims at most ten trailing characters', () => {
    expect(linkEnd('https://a.test/x...')).toBe('https://a.test/x'.length)
    const dots = `https://a.test/x${'.'.repeat(30)}`
    expect(linkEnd(dots)).toBe(dots.length - 10)
  })

  it('leaves a link longer than 2000 characters as text', () => {
    const long = `https://a.test/${'a'.repeat(MAX_LINK)}`
    expect(bodyParts(`go ${long}`)).toEqual([{ text: `go ${long}` }])
    const ok = `https://a.test/${'a'.repeat(MAX_LINK - 20)}`
    expect(bodyParts(ok)).toEqual([{ text: ok, href: ok }])
  })

  it('stays fast on crafted 5000-character bodies', () => {
    const bodies = [
      `https://a.test/${'('.repeat(4985)}`,
      `https://a.test/${')'.repeat(4985)}`,
      'https://a.test/ '.repeat(312),
      `https://a.test/${'.)'.repeat(2492)}`,
      'http://'.repeat(714),
    ]
    for (const body of bodies) bodyParts(body)
    const runs = 20
    const start = performance.now()
    for (let i = 0; i < runs; i++) for (const body of bodies) bodyParts(body)
    const average = (performance.now() - start) / (runs * bodies.length)
    expect(average).toBeLessThan(5)
  })

  it('keeps markup as text', () => {
    expect(bodyParts('<b>bold</b>')).toEqual([{ text: '<b>bold</b>' }])
  })
})

describe('excerpt', () => {
  it('cuts to 80 characters on one line', () => {
    expect(excerpt('Short\nline')).toBe('Short line')
    const long = 'x'.repeat(100)
    expect(excerpt(long)).toBe(`${'x'.repeat(80)}…`)
  })

  it('counts and cuts by code points, never splitting an emoji', () => {
    expect(excerpt('😀'.repeat(80))).toBe('😀'.repeat(80))
    expect(excerpt(`${'a'.repeat(79)}😀😀`)).toBe(`${'a'.repeat(79)}😀…`)
  })
})
