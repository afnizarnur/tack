import { afterEach, describe, expect, it } from 'vitest'
import { canFocus } from '../src/ui/focus'

afterEach(() => {
  document.body.innerHTML = ''
})

function host() {
  const el = document.createElement('stet-root')
  const root = el.attachShadow({ mode: 'open' })
  const button = document.createElement('button')
  root.append(button)
  document.body.append(el)
  return { el, root, button }
}

describe('canFocus', () => {
  it('lets Stet take focus when nothing on the page has it', () => {
    expect(document.activeElement).toBe(document.body)
    expect(canFocus()).toBe(true)
    const empty = {
      activeElement: null,
      body: document.body,
      documentElement: document.documentElement,
    }
    expect(canFocus(null, empty)).toBe(true)
  })

  it('lets Stet take focus when its host is focused with nothing inside', () => {
    const { el, root } = host()
    const doc = {
      activeElement: el,
      body: document.body,
      documentElement: document.documentElement,
    }
    expect(root.activeElement).toBeNull()
    expect(canFocus(null, doc)).toBe(true)
  })

  it('only moves focus within Stet when focus is already inside it', () => {
    const { el, root, button } = host()
    button.focus()
    expect(document.activeElement).toBe(el)
    expect(root.activeElement).toBe(button)
    expect(canFocus()).toBe(false)
    expect(canFocus(button)).toBe(true)
    expect(canFocus(document.createElement('div'))).toBe(false)
  })

  it('never takes focus from a page input or an iframe', () => {
    const input = document.createElement('input')
    document.body.append(input)
    input.focus()
    expect(document.activeElement).toBe(input)
    const { button } = host()
    expect(canFocus()).toBe(false)
    expect(canFocus(button)).toBe(false)
    const frame = document.createElement('iframe')
    const doc = {
      activeElement: frame,
      body: document.body,
      documentElement: document.documentElement,
    }
    expect(canFocus(null, doc)).toBe(false)
    expect(canFocus(button, doc)).toBe(false)
  })
})
