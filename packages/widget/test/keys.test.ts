import { afterEach, describe, expect, it } from 'vitest'
import { cloneKey, installShortcut, pageEscape, shortcutAction } from '../src/keys'
import { createState } from '../src/state'

function press(target: EventTarget, init: KeyboardEventInit) {
  let event: KeyboardEvent | undefined
  const listener = (e: Event) => {
    event = e as KeyboardEvent
  }
  window.addEventListener('keydown', listener, true)
  target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, composed: true, ...init }))
  window.removeEventListener('keydown', listener, true)
  if (!event) throw new Error('no event')
  return event
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('shortcutAction', () => {
  it('toggles on c and C, leaves on Escape only in comment mode', () => {
    expect(shortcutAction(press(document.body, { key: 'c' }), 'idle', true)).toBe('toggle')
    expect(shortcutAction(press(document.body, { key: 'C' }), 'comment', true)).toBe('toggle')
    expect(shortcutAction(press(document.body, { key: 'Escape' }), 'comment', true)).toBe('leave')
    expect(shortcutAction(press(document.body, { key: 'Escape' }), 'idle', true)).toBeNull()
    expect(shortcutAction(press(document.body, { key: 'x' }), 'idle', true)).toBeNull()
  })

  it('ignores modifiers, repeats and composition', () => {
    for (const init of [
      { key: 'c', metaKey: true },
      { key: 'c', ctrlKey: true },
      { key: 'c', altKey: true },
      { key: 'C', shiftKey: true, metaKey: true },
      { key: 'Escape', shiftKey: true },
      { key: 'c', repeat: true },
      { key: 'c', isComposing: true },
      { key: 'Escape', metaKey: true },
    ]) {
      expect(shortcutAction(press(document.body, init), 'comment', true)).toBeNull()
    }
  })

  it('hides and shows pins on Shift+C, only where c works', () => {
    const shiftC = { key: 'C', shiftKey: true }
    expect(shortcutAction(press(document.body, shiftC), 'idle', true)).toBe('pins')
    expect(shortcutAction(press(document.body, { key: 'c', shiftKey: true }), 'idle', true)).toBe(
      'pins',
    )
    expect(shortcutAction(press(document.body, shiftC), 'idle', false)).toBeNull()
    document.body.innerHTML = '<input id="i">'
    const field = document.getElementById('i') as HTMLElement
    expect(shortcutAction(press(field, shiftC), 'idle', true)).toBeNull()
  })

  it('ignores c when the shortcut is off but still leaves on Escape', () => {
    expect(shortcutAction(press(document.body, { key: 'c' }), 'idle', false)).toBeNull()
    expect(shortcutAction(press(document.body, { key: 'Escape' }), 'comment', false)).toBe('leave')
  })

  it('ignores text fields and editable regions', () => {
    document.body.innerHTML =
      '<input id="i"><textarea id="t"></textarea><select id="s"></select><div contenteditable="true"><span id="e">x</span></div><div contenteditable="false"><span id="n">x</span></div>'
    for (const id of ['i', 't', 's', 'e']) {
      const el = document.getElementById(id) as HTMLElement
      expect(shortcutAction(press(el, { key: 'c' }), 'idle', true)).toBeNull()
      expect(shortcutAction(press(el, { key: 'Escape' }), 'comment', true)).toBeNull()
    }
    const plain = document.getElementById('n') as HTMLElement
    expect(shortcutAction(press(plain, { key: 'c' }), 'idle', true)).toBe('toggle')
  })

  it('looks through shadow roots to the real target', () => {
    const host = document.createElement('tack-root')
    document.body.append(host)
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = '<textarea></textarea><button type="button">b</button>'
    const field = root.querySelector('textarea') as HTMLElement
    const button = root.querySelector('button') as HTMLElement
    expect(shortcutAction(press(field, { key: 'c' }), 'idle', true)).toBeNull()
    expect(shortcutAction(press(button, { key: 'c' }), 'idle', true)).toBe('toggle')
  })
})

describe('installShortcut', () => {
  it('handles the shortcut on window and stops it reaching the page', () => {
    const state = createState()
    const seen: string[] = []
    const pageListener = (e: Event) => seen.push((e as KeyboardEvent).key)
    document.addEventListener('keydown', pageListener)
    const stop = installShortcut(state, true)
    const c = press(document.body, { key: 'c', cancelable: true })
    expect(c.defaultPrevented).toBe(true)
    expect(state.mode.value).toBe('comment')
    press(document.body, { key: 'x', cancelable: true })
    press(document.body, { key: 'Escape', cancelable: true })
    expect(state.mode.value).toBe('idle')
    stop()
    press(document.body, { key: 'c' })
    expect(state.mode.value).toBe('idle')
    document.removeEventListener('keydown', pageListener)
    expect(seen).toEqual(['x', 'c'])
  })
})

describe('Escape from the page', () => {
  it('counts only plain Escape from outside the widget and outside text fields', () => {
    expect(pageEscape(press(document.body, { key: 'Escape' }))).toBe(true)
    expect(pageEscape(press(document.body, { key: 'Escape', shiftKey: true }))).toBe(false)
    const input = document.createElement('input')
    document.body.append(input)
    expect(pageEscape(press(input, { key: 'Escape' }))).toBe(false)
    const host = document.createElement('tack-root')
    const inner = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'))
    document.body.append(host)
    expect(pageEscape(press(inner, { key: 'Escape' }))).toBe(false)
  })

  it('closes the open card first and the list second', () => {
    const state = createState()
    state.booted.value = true
    state.threads.value = []
    const stop = installShortcut(state, true)
    state.toggleList()
    state.openThreadId.value = 't1'
    const first = press(document.body, { key: 'Escape', cancelable: true })
    expect(first.defaultPrevented).toBe(true)
    expect(state.openThreadId.value).toBeNull()
    expect(state.listOpen.value).toBe(true)
    press(document.body, { key: 'Escape', cancelable: true })
    expect(state.listOpen.value).toBe(false)
    const idle = press(document.body, { key: 'Escape', cancelable: true })
    expect(idle.defaultPrevented).toBe(false)
    stop()
  })
})

describe('cloneKey', () => {
  it('keeps the key details in a plain event that cannot leave the shadow root', () => {
    const original = new KeyboardEvent('keydown', {
      key: 'Enter',
      metaKey: true,
      bubbles: true,
      cancelable: true,
      composed: true,
    })
    const copy = cloneKey(original)
    expect(copy).not.toBeInstanceOf(KeyboardEvent)
    expect(copy).toMatchObject({ type: 'keydown', key: 'Enter', metaKey: true, ctrlKey: false })
    expect([copy.bubbles, copy.cancelable, copy.composed]).toEqual([true, true, false])
  })
})
