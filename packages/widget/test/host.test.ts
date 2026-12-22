import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONTAINED_EVENTS, mountHost, raiseHost, SCROLL_AREA } from '../src/host'

afterEach(() => {
  document.querySelector('tack-root')?.remove()
  vi.restoreAllMocks()
})

describe('mountHost', () => {
  it('appends <tack-root> to the document element with an open shadow root', () => {
    const { host, root } = mountHost()
    expect(host.localName).toBe('tack-root')
    expect(host.parentNode).toBe(document.documentElement)
    expect(host.shadowRoot).toBe(root)
    expect(customElements.get('tack-root')).toBeUndefined()
  })

  it('sets its own layout inline with important priority', () => {
    const { host } = mountHost()
    for (const [name, value] of [
      ['position', 'fixed'],
      ['pointer-events', 'none'],
      ['overflow', 'visible'],
      ['background', 'transparent'],
      ['margin', '0px'],
      ['padding', '0px'],
    ]) {
      expect(host.style.getPropertyValue(name)).toBe(value)
      expect(host.style.getPropertyPriority(name)).toBe('important')
    }
  })

  it('uses the popover top layer when available', () => {
    const show = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      value: show,
      configurable: true,
      writable: true,
    })
    const { host } = mountHost()
    expect(host.getAttribute('popover')).toBe('manual')
    expect(show).toHaveBeenCalledTimes(1)
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover
  })

  it('falls back to the highest z-index without the popover API', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover')
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover
    const { host } = mountHost()
    expect(host.style.getPropertyValue('z-index')).toBe('2147483647')
    expect(host.style.getPropertyPriority('z-index')).toBe('important')
    if (original) Object.defineProperty(HTMLElement.prototype, 'showPopover', original)
  })
})

describe('raiseHost', () => {
  it('hides and shows the popover again and keeps focus inside the widget', () => {
    const calls: string[] = []
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      value: () => calls.push('show'),
      configurable: true,
      writable: true,
    })
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
      value: () => calls.push('hide'),
      configurable: true,
      writable: true,
    })
    const { root } = mountHost()
    const button = document.createElement('button')
    root.append(button)
    button.focus()
    raiseHost()
    expect(calls).toEqual(['show', 'hide', 'show'])
    expect(root.activeElement).toBe(button)
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover
  })

  it('is a no-op without the popover API and never throws', () => {
    const show = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover')
    const hide = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidePopover')
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover
    const { host } = mountHost()
    expect(host.hasAttribute('popover')).toBe(false)
    expect(() => raiseHost()).not.toThrow()
    if (show) Object.defineProperty(HTMLElement.prototype, 'showPopover', show)
    if (hide) Object.defineProperty(HTMLElement.prototype, 'hidePopover', hide)
  })

  it('swallows errors from the popover API', () => {
    Object.defineProperty(HTMLElement.prototype, 'showPopover', {
      value: () => {},
      configurable: true,
      writable: true,
    })
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
      value: () => {
        throw new DOMException('nope', 'InvalidStateError')
      },
      configurable: true,
      writable: true,
    })
    mountHost()
    expect(() => raiseHost()).not.toThrow()
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover
  })
})

describe('keyboard isolation', () => {
  it('keeps key events from inside the widget away from the page', () => {
    const { host, root } = mountHost()
    const field = document.createElement('textarea')
    root.append(field)
    const seen: string[] = []
    const listener = (event: Event) => seen.push(event.type)
    for (const type of ['keydown', 'keyup', 'keypress']) document.addEventListener(type, listener)
    let reachedField = 0
    field.addEventListener('keydown', () => reachedField++)
    for (const type of ['keydown', 'keyup', 'keypress']) {
      field.dispatchEvent(new KeyboardEvent(type, { key: 'c', bubbles: true, composed: true }))
    }
    expect(reachedField).toBe(1)
    expect(seen).toEqual([])
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }))
    expect(seen).toEqual(['keydown'])
    for (const type of ['keydown', 'keyup', 'keypress'])
      document.removeEventListener(type, listener)
    expect(host.isConnected).toBe(true)
  })
})

describe('event containment', () => {
  it('keeps input, clipboard, pointer and focus events inside the widget without cancelling them', () => {
    const { root } = mountHost()
    const field = document.createElement('textarea')
    root.append(field)
    const seen: string[] = []
    const listener = (event: Event) => seen.push(event.type)
    for (const type of CONTAINED_EVENTS) document.addEventListener(type, listener)
    for (const type of CONTAINED_EVENTS) {
      const event = new Event(type, { bubbles: true, composed: true, cancelable: true })
      field.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    expect(seen).toEqual([])
    for (const type of CONTAINED_EVENTS) document.removeEventListener(type, listener)
    expect(CONTAINED_EVENTS).toEqual(
      expect.arrayContaining([
        'paste',
        'beforeinput',
        'compositionend',
        'click',
        'focusin',
        'focusout',
      ]),
    )
  })
})

describe('wheel containment', () => {
  it('keeps the wheel inside only for Tack scroll areas', () => {
    const { root } = mountHost()
    const area = document.createElement('div')
    area.setAttribute(SCROLL_AREA, '')
    const row = document.createElement('button')
    area.append(row)
    const layer = document.createElement('div')
    root.append(area, layer)
    const seen: EventTarget[] = []
    const listener = (event: Event) => seen.push(event.composedPath()[0])
    document.addEventListener('wheel', listener)
    for (const target of [row, area, layer]) {
      const event = new Event('wheel', { bubbles: true, composed: true, cancelable: true })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    document.removeEventListener('wheel', listener)
    expect(seen).toEqual([layer])
    expect(CONTAINED_EVENTS).not.toContain('wheel')
  })
})
