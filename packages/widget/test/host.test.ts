import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountHost, raiseHost } from '../src/host'

afterEach(() => {
  document.querySelector('stet-root')?.remove()
  vi.restoreAllMocks()
})

describe('mountHost', () => {
  it('appends <stet-root> to the document element with an open shadow root', () => {
    const { host, root } = mountHost()
    expect(host.localName).toBe('stet-root')
    expect(host.parentNode).toBe(document.documentElement)
    expect(host.shadowRoot).toBe(root)
    expect(customElements.get('stet-root')).toBeUndefined()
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
