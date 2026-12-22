import { h, render } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { guardHandlers } from '../src/ui/handlers'

guardHandlers()

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('guardHandlers', () => {
  it('catches a throwing onClick and logs it once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const errors: unknown[] = []
    const onError = (event: ErrorEvent) => errors.push(event.error)
    window.addEventListener('error', onError)
    const box = document.createElement('div')
    document.body.append(box)
    render(
      h('button', {
        onClick: () => {
          throw new Error('handlers-test click failure')
        },
      }),
      box,
    )
    const button = box.querySelector('button') as HTMLButtonElement
    button.click()
    button.click()
    window.removeEventListener('error', onError)
    expect(errors).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      '[tack]',
      expect.objectContaining({ message: 'handlers-test click failure' }),
    )
  })

  it('keeps one wrapper per handler across renders', () => {
    const onInput = () => {}
    const first = h('input', { onInput }).props as { onInput: unknown }
    const second = h('input', { onInput }).props as { onInput: unknown }
    expect(first.onInput).not.toBe(onInput)
    expect(first.onInput).toBe(second.onInput)
    const again = h('input', { onInput: first.onInput as () => void }).props as {
      onInput: unknown
    }
    expect(again.onInput).toBe(first.onInput)
  })

  it('passes this, arguments and the return value through', () => {
    const seen: unknown[] = []
    const onKeyDown = function (this: unknown, ...args: unknown[]) {
      seen.push(this, ...args)
      return 42
    }
    const wrapped = (h('div', { onKeyDown }).props as { onKeyDown: typeof onKeyDown }).onKeyDown
    const self = { me: true }
    expect(wrapped.call(self, 'a', 2)).toBe(42)
    expect(seen).toEqual([self, 'a', 2])
  })

  it('handles a rejected promise from an async handler', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onClick = async () => {
      throw new Error('handlers-test async failure')
    }
    const wrapped = (h('button', { onClick }).props as { onClick: () => Promise<void> }).onClick
    await wrapped().catch(() => {})
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(warn).toHaveBeenCalledWith(
      '[tack]',
      expect.objectContaining({ message: 'handlers-test async failure' }),
    )
  })

  it('leaves component props and non-function on* values alone', () => {
    const onConfirm = () => {}
    const Child = (_: { onConfirm: () => void }) => null
    expect((h(Child, { onConfirm }).props as { onConfirm: unknown }).onConfirm).toBe(onConfirm)
    expect((h('div', { one: 'x' } as never).props as { one: unknown }).one).toBe('x')
  })
})
