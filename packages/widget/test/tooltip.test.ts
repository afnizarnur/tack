import { h, render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createState } from '../src/state'
import { isApple, sendKeys } from '../src/ui/Keys'
import { Launcher } from '../src/ui/Launcher'
import { CommentRow } from '../src/ui/ThreadCard'
import { Tip, TOOLTIP_DELAY_MS } from '../src/ui/Tooltip'

let root: HTMLElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 21, 12))
  root = document.createElement('div')
  document.body.append(root)
})

afterEach(() => {
  act(() => render(null, root))
  vi.useRealTimers()
  document.body.innerHTML = ''
})

function mountTip(keys?: string[]) {
  act(() =>
    render(
      h(Tip, {
        label: 'Resolve',
        keys,
        children: h('button', { type: 'button', 'aria-label': 'Resolve' }),
      }),
      root,
    ),
  )
  const wrap = root.querySelector('.tip-wrap') as HTMLElement
  const button = root.querySelector('button') as HTMLButtonElement
  const tip = root.querySelector('[role=tooltip]') as HTMLElement
  return { wrap, button, tip }
}

function pointer(el: Element, type: string) {
  act(() => {
    el.dispatchEvent(
      new PointerEvent(type, {
        pointerType: 'mouse',
        bubbles: type !== 'pointerenter' && type !== 'pointerleave',
      }),
    )
  })
}

function later(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('Tip', () => {
  it('shows on hover only after the delay', () => {
    const { wrap, tip } = mountTip()
    expect(tip.hidden).toBe(true)
    pointer(wrap, 'pointerenter')
    later(TOOLTIP_DELAY_MS - 1)
    expect(tip.hidden).toBe(true)
    later(1)
    expect(tip.hidden).toBe(false)
    expect(tip.textContent).toBe('Resolve')
  })

  it('never takes pointer events, so it cannot block a click', () => {
    const { tip } = mountTip()
    expect(tip.classList.contains('tooltip')).toBe(true)
    expect(tip.getAttribute('role')).toBe('tooltip')
  })

  it('hides when the pointer leaves, and a leave before the delay cancels it', () => {
    const { wrap, tip } = mountTip()
    pointer(wrap, 'pointerenter')
    later(TOOLTIP_DELAY_MS / 2)
    pointer(wrap, 'pointerleave')
    later(TOOLTIP_DELAY_MS)
    expect(tip.hidden).toBe(true)
    later(1000)
    pointer(wrap, 'pointerenter')
    later(TOOLTIP_DELAY_MS)
    expect(tip.hidden).toBe(false)
    pointer(wrap, 'pointerleave')
    expect(tip.hidden).toBe(true)
  })

  it('shows at once on keyboard focus and hides on blur', () => {
    const { button, tip } = mountTip()
    act(() => button.focus())
    expect(tip.hidden).toBe(false)
    act(() => button.blur())
    expect(tip.hidden).toBe(true)
  })

  it('does not pop up when a click puts focus on the control', () => {
    const { button, tip } = mountTip()
    pointer(button, 'pointerdown')
    act(() => button.focus())
    expect(tip.hidden).toBe(true)
  })

  it('hides on Escape without swallowing the key', () => {
    const { button, tip } = mountTip()
    act(() => button.focus())
    expect(tip.hidden).toBe(false)
    const press = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    const seen = vi.fn()
    document.addEventListener('keydown', seen)
    act(() => {
      button.dispatchEvent(press)
    })
    document.removeEventListener('keydown', seen)
    expect(tip.hidden).toBe(true)
    expect(seen).toHaveBeenCalledTimes(1)
    expect(press.defaultPrevented).toBe(false)
  })

  it('shows its key hint next to the label', () => {
    const { button, tip } = mountTip(['C'])
    act(() => button.focus())
    expect(Array.from(tip.querySelectorAll('kbd'), (k) => k.textContent)).toEqual(['C'])
  })
})

const REAL_KEYS = new Set(['C', 'Esc', '⌘', 'Ctrl', '↵'])

function kbds(el: Element): string[] {
  return Array.from(el.querySelectorAll('kbd'), (k) => k.textContent ?? '')
}

describe('key hints', () => {
  it('uses Cmd on Apple platforms and Ctrl elsewhere', () => {
    expect(sendKeys(true)).toEqual(['⌘', '↵'])
    expect(sendKeys(false)).toEqual(['Ctrl', '↵'])
    expect(isApple({ platform: 'MacIntel', userAgent: '' })).toBe(true)
    expect(isApple({ platform: '', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' })).toBe(
      true,
    )
    expect(isApple({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' })).toBe(false)
    expect(isApple({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux)' })).toBe(false)
  })

  it('shows only the shortcuts that exist on the toolbar', () => {
    const state = createState()
    act(() => render(h(Launcher, { state, shortcut: true }), root))
    expect(kbds(root)).toEqual(['C'])
    act(() => {
      state.mode.value = 'comment'
    })
    expect(kbds(root)).toEqual(['C', 'Esc'])
    expect(root.textContent).toContain('Click anything to comment')
    act(() => render(h(Launcher, { state, shortcut: false }), root))
    expect(kbds(root)).toEqual(['Esc'])
    expect(root.querySelector('[aria-keyshortcuts]')).toBeNull()
  })

  it('never hints at a shortcut that does not exist', () => {
    const state = createState()
    act(() => render(h(Launcher, { state, shortcut: true }), root))
    const comment = {
      id: 'c1',
      threadId: 't1',
      author: { id: 'p1', name: 'Ann', isAgent: false },
      body: 'Hello',
      createdAt: Date.now(),
      editedAt: null,
      mine: true,
      reactions: [{ emoji: '👍' as const, count: 1, mine: true, names: ['Ann'] }],
    }
    const row = document.createElement('div')
    document.body.append(row)
    act(() => render(h(CommentRow, { comment, now: Date.now(), pickerOpen: true }), row))
    for (const key of [...kbds(root), ...kbds(row)]) expect(REAL_KEYS.has(key)).toBe(true)
    expect(kbds(row)).toEqual([])
    act(() => render(null, row))
  })
})

describe('comment actions', () => {
  it('puts Add reaction, Edit and Delete in one group on your own comment', () => {
    const comment = {
      id: 'c1',
      threadId: 't1',
      author: { id: 'p1', name: 'Ann', isAgent: false },
      body: 'Hello',
      createdAt: Date.now(),
      editedAt: null,
      mine: true,
      reactions: [],
    }
    act(() => render(h(CommentRow, { comment, now: Date.now() }), root))
    const group = root.querySelector('.comment-tools') as HTMLElement
    expect(
      Array.from(group.querySelectorAll('button'), (b) => b.getAttribute('aria-label')),
    ).toEqual(['Add reaction', 'Edit', 'Delete'])
    for (const button of group.querySelectorAll('button')) expect(button.tabIndex).toBe(0)
    act(() =>
      render(h(CommentRow, { comment: { ...comment, mine: false }, now: Date.now() }), root),
    )
    expect(
      Array.from(root.querySelectorAll('.comment-tools button'), (b) =>
        b.getAttribute('aria-label'),
      ),
    ).toEqual(['Add reaction'])
  })
})
