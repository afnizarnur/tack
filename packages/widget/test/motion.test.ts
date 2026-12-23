import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installInput, leave, still } from '../src/ui/motion'

let layer: HTMLElement
let card: HTMLElement
let stop: () => void

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML =
    '<div id="layer"></div><div id="card" class="card" role="dialog"><textarea></textarea></div>'
  layer = document.getElementById('layer') as HTMLElement
  card = document.getElementById('card') as HTMLElement
  stop = installInput()
  window.dispatchEvent(new Event('pointerdown'))
})

afterEach(() => {
  stop()
  vi.useRealTimers()
})

describe('leave', () => {
  it('plays a copy nobody can reach, then removes it', () => {
    ;(card.querySelector('textarea') as HTMLTextAreaElement).value = 'half a thought'
    leave(card, layer)
    const copy = layer.firstElementChild as HTMLElement
    expect(copy.className).toBe('card leaving')
    expect(copy.getAttribute('aria-hidden')).toBe('true')
    expect(copy.hasAttribute('inert')).toBe(true)
    expect(copy.hasAttribute('role')).toBe(false)
    expect(copy.querySelector('textarea')?.value).toBe('half a thought')
    vi.advanceTimersByTime(1000)
    expect(layer.childElementCount).toBe(0)
  })

  it('leaves nothing in the copy that the widget looks parts up by', () => {
    card.dataset.ids = 'a'
    card.innerHTML = '<button data-thread="a" data-tack-scroll aria-label="More"></button>'
    leave(card, layer)
    const copy = layer.firstElementChild as HTMLElement
    expect(copy.dataset.ids).toBeUndefined()
    expect(copy.querySelector('[data-thread], [data-tack-scroll]')).toBeNull()
  })

  it('leaves an open tooltip out of the copy', () => {
    card.innerHTML = '<span class="tooltip">Close</span>'
    leave(card, layer)
    expect(layer.querySelector('.tooltip')).toBeNull()
  })

  it('does nothing after a key press or without a layer', () => {
    leave(card, null)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    leave(card, layer)
    expect(layer.childElementCount).toBe(0)
  })

  it('can play for a part that leaves for another reason than a key', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    leave(card, layer, true)
    expect(layer.childElementCount).toBe(1)
  })
})

describe('still', () => {
  it('marks what the keyboard opened, once', () => {
    still(card)
    expect(card.hasAttribute('data-still')).toBe(false)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }))
    still(card)
    expect(card.hasAttribute('data-still')).toBe(true)
  })
})
