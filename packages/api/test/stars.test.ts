import { afterEach, describe, expect, it, vi } from 'vitest'
import { countStars } from '../src/services/stars'
import { call } from './helpers'

const HOUR = 60 * 60_000
const github = (answer: () => Promise<Response> | Response) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => answer())
const says = (stars: unknown) => () => Response.json({ stargazers_count: stars })
const down = () => new Response('slow down', { status: 403 })
const place = () => `http://${crypto.randomUUID()}.test`

afterEach(() => {
  vi.restoreAllMocks()
})

describe('countStars', () => {
  it('asks GitHub once an hour', async () => {
    const at = place()
    const asked = github(says(1))
    expect(await countStars(at, undefined, 0)).toBe(1)
    github(says(2))
    expect(await countStars(at, undefined, HOUR - 1)).toBe(1)
    expect(await countStars(at, undefined, HOUR + 1)).toBe(2)
    expect(asked.mock.calls[0][0]).toBe('https://api.github.com/repos/afnizarnur/tack')
  })

  it('keeps the last number while GitHub does not answer, and asks again soon', async () => {
    const at = place()
    github(says(40))
    await countStars(at, undefined, 0)
    const asked = github(down)
    expect(await countStars(at, undefined, HOUR + 1)).toBe(40)
    expect(await countStars(at, undefined, HOUR + 2)).toBe(40)
    // The first visit, and one try after an hour.
    expect(asked).toHaveBeenCalledTimes(2)
    github(says(41))
    expect(await countStars(at, undefined, HOUR + 6 * 60_000)).toBe(41)
  })

  it.each([
    ['an error', down],
    ['text', says('many')],
    ['less than none', says(-1)],
  ])('has no number when GitHub sends %s', async (_, answer) => {
    github(answer)
    expect(await countStars(place(), undefined, 0)).toBeNull()
  })

  it('starts with the number from the deploy, until GitHub gives one', async () => {
    const at = place()
    github(down)
    expect(await countStars(at, '12', 0)).toBe(12)
    expect(await countStars(at, '12', 1)).toBe(12)
    github(says(13))
    expect(await countStars(at, '12', HOUR)).toBe(13)
    github(down)
    expect(await countStars(at, '12', 3 * HOUR)).toBe(13)
    expect(await countStars(place(), 'many', 0)).toBeNull()
  })

  it('has no number when GitHub cannot be reached', async () => {
    github(() => Promise.reject(new Error('offline')))
    expect(await countStars(place(), undefined, 0)).toBeNull()
  })
})

it('GET /stars gives the number to the site', async () => {
  github(says(7))
  const res = await call('/stars')
  expect(res.headers.get('Cache-Control')).toBe('public, max-age=3600')
  expect(await res.json()).toEqual({ stars: 7 })
})
