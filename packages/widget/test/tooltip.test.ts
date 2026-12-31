import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { h, render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createState } from '../src/state'
import { Composer } from '../src/ui/Composer'
import { isApple, sendKeys } from '../src/ui/Keys'
import { Launcher } from '../src/ui/Launcher'
import { CommentRow, ThreadView } from '../src/ui/ThreadCard'
import { Tip, TOOLTIP_DELAY_MS } from '../src/ui/Tooltip'

let root: HTMLElement
let keyboard = true
const matches = Element.prototype.matches

beforeEach(() => {
  keyboard = true
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
    if (selector === ':focus-visible') return keyboard && this === document.activeElement
    return matches.call(this, selector)
  })
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 21, 12))
  root = document.createElement('div')
  document.body.append(root)
})

afterEach(() => {
  act(() => render(null, root))
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'platform')
  document.body.innerHTML = ''
  document.head.innerHTML = ''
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
    const style = document.createElement('style')
    style.textContent = readFileSync(
      join(import.meta.dirname, '..', 'src', 'ui', 'styles.css'),
      'utf8',
    )
    document.head.append(style)
    const { button, tip } = mountTip()
    act(() => button.focus())
    expect(tip.hidden).toBe(false)
    expect(getComputedStyle(tip).pointerEvents).toBe('none')
    expect(getComputedStyle(tip).position).toBe('fixed')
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

  it('does not pop up when focus arrives without the keyboard', () => {
    const { button, tip } = mountTip()
    keyboard = false
    pointer(button, 'pointerdown')
    act(() => button.focus())
    expect(tip.hidden).toBe(true)
    act(() => button.blur())
    keyboard = true
    act(() => button.focus())
    expect(tip.hidden).toBe(false)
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

const REAL_KEYS = new Set(['⇧', 'C', 'Esc', '⌘', 'Ctrl', '↵'])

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
    expect(kbds(root)).toEqual(['C', '⇧', 'C'])
    act(() => {
      state.mode.value = 'comment'
    })
    expect(kbds(root)).toEqual(['C', 'Esc'])
    expect(root.textContent).toContain('Click anywhere to comment')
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
      author: {
        id: 'p1',
        name: 'Ann',
        isAgent: false,
        picture: null,
        signedIn: false,
        guest: false,
      },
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
      author: {
        id: 'p1',
        name: 'Ann',
        isAgent: false,
        picture: null,
        signedIn: false,
        guest: false,
      },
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

function onPlatform(platform: string) {
  Object.defineProperty(navigator, 'platform', { value: platform, configurable: true })
}

function hintOf(el: Element): string {
  return (el.querySelector('.keys')?.textContent ?? '').trim()
}

describe('send hints match the keys that send', () => {
  const me = {
    id: 'p1',
    name: 'Ann',
    picture: null,
    isOwner: false,
    isBlocked: false,
    guest: false,
  }
  const comment = {
    id: 'c1',
    threadId: 't1',
    author: { id: 'p1', name: 'Ann', isAgent: false, picture: null, signedIn: false, guest: false },
    body: 'Hello',
    createdAt: Date.now(),
    editedAt: null,
    mine: true,
    reactions: [],
  }

  for (const [platform, keys] of [
    ['MacIntel', '⌘↵'],
    ['Win32', 'Ctrl↵'],
  ] as const) {
    it(`uses ${keys} on ${platform} where Cmd or Ctrl plus Enter sends`, () => {
      onPlatform(platform)
      act(() => render(h(CommentRow, { comment, now: Date.now(), editing: 'Hello again' }), root))
      expect(hintOf(root)).toBe(`${keys}to save`)
      const state = createState()
      state.me.value = me
      const el = document.createElement('p')
      document.body.append(el)
      const draft = {
        el,
        x: 10,
        y: 10,
        anchor: { selector: 'p', text: '', offsetX: 0, offsetY: 0 },
        record: { text: '', values: {}, markup: '' },
        pageUrl: 'http://localhost/',
        viewport: { width: 1, height: 1 },
        theme: 'light' as const,
      }
      act(() => render(h(Composer, { state, draft }), root))
      expect(hintOf(root)).toBe(`${keys}to post`)
    })
  }

  it('offers Resolve and Place on page only to someone who can use them', () => {
    const shown = (person: typeof me | null) => {
      const state = createState()
      state.me.value = person
      state.openDetail.value = {
        id: 't1',
        status: 'open',
        comments: [],
        createdBy: comment.author,
      } as never
      const props = {
        state,
        threadId: 't1',
        now: Date.now(),
        focusCard: () => {},
        cancelRef: { current: null },
        onClose: () => {},
      }
      act(() => render(null, root))
      act(() => render(h(ThreadView, props), root))
      act(() => root.querySelector<HTMLElement>('[aria-label="More"]')?.click())
      const names = Array.from(
        root.querySelectorAll('button'),
        (b) => b.getAttribute('aria-label') ?? b.textContent,
      )
      return ['Resolve', 'Place on page', 'Copy link'].filter((name) => names.includes(name))
    }
    expect(shown(me)).toEqual(['Resolve', 'Place on page', 'Copy link'])
    expect(shown(null)).toEqual(['Copy link'])
    expect(shown({ ...me, isBlocked: true })).toEqual(['Copy link'])
  })

  it('says Enter sends in the reply field, on every platform', () => {
    for (const platform of ['MacIntel', 'Win32']) {
      onPlatform(platform)
      const state = createState()
      state.me.value = me
      act(() =>
        render(
          h(ThreadView, {
            state,
            threadId: 't1',
            now: Date.now(),
            focusCard: () => {},
            cancelRef: { current: null },
            onClose: () => {},
          }),
          root,
        ),
      )
      const reply = root.querySelector('.reply') as HTMLElement
      expect(hintOf(reply)).toBe('↵to send')
      act(() => render(null, root))
    }
  })
})
