import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountHost } from '../src/host'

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
