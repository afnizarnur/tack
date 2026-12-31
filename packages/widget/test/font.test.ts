import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadFont } from '../src/font'

const fonts = { add: vi.fn(), delete: vi.fn() }

function withFonts(load: () => Promise<unknown>) {
  const made: unknown[][] = []
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(...args: unknown[]) {
        made.push(args)
      }
      load = load
    },
  )
  Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
  return made
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  Reflect.deleteProperty(document, 'fonts')
})

describe('loadFont', () => {
  it('gets Inter from the Tack server and takes it away again', () => {
    const made = withFonts(() => Promise.resolve())
    const remove = loadFont('https://tack.example.com')
    expect(made[0].slice(0, 2)).toEqual([
      'Tack Inter',
      'url("https://tack.example.com/fonts/inter.woff2")',
    ])
    expect(fonts.add).toHaveBeenCalledTimes(1)
    remove()
    expect(fonts.delete).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when the page blocks it', async () => {
    withFonts(() => Promise.reject(new Error('blocked')))
    expect(() => loadFont('https://tack.example.com')).not.toThrow()
    await Promise.resolve()
  })

  it('does nothing where fonts cannot be added', () => {
    vi.stubGlobal('FontFace', undefined)
    expect(() => loadFont('https://tack.example.com')()).not.toThrow()
  })
})
