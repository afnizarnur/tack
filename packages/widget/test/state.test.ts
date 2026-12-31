import type { ThreadDetail } from '@tack/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api'
import { createState, pageUrlFor, saveErrorText, type ThreadApi } from '../src/state'

const me = {
  id: 'a1',
  name: 'Rodrigo',
  picture: null,
  isOwner: false,
  isBlocked: false,
  guest: false,
}

afterEach(() => {
  document.body.innerHTML = ''
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('state', () => {
  it('starts idle with nothing loaded', () => {
    const state = createState()
    expect(state.mode.value).toBe('idle')
    expect(state.error.value).toBeNull()
    expect(state.project.value).toBeNull()
    expect(state.me.value).toBeNull()
    expect(state.listOpen.value).toBe(false)
  })

  it('toggles and leaves comment mode', () => {
    const state = createState()
    state.toggleMode()
    expect(state.mode.value).toBe('comment')
    state.toggleMode()
    expect(state.mode.value).toBe('idle')
    state.toggleMode()
    state.leaveMode()
    expect(state.mode.value).toBe('idle')
  })

  it('pick leaves comment mode and opens a draft', () => {
    const state = createState()
    const el = document.createElement('h1')
    el.textContent = 'Hello there'
    document.body.append(el)
    state.toggleMode()
    state.pick(el, 10, 20)
    expect(state.mode.value).toBe('idle')
    expect(state.draft.value?.el).toBe(el)
    expect(state.draft.value?.x).toBe(10)
    expect(state.draft.value?.y).toBe(20)
  })

  it('pick on empty space opens a draft that keeps its spot and has no element', () => {
    const state = createState()
    state.toggleMode()
    state.pick(null, 10, 20)
    expect(state.mode.value).toBe('idle')
    expect(state.draft.value?.el).toBeNull()
    expect(state.draft.value?.anchor).toMatchObject({ selector: '', text: '', spot: { y: 20 } })
    expect(state.draft.value?.record).toEqual({ text: '', values: {}, markup: '' })
  })

  it('toggles the list placeholder', () => {
    const state = createState()
    state.toggleList()
    expect(state.listOpen.value).toBe(true)
    state.toggleList()
    expect(state.listOpen.value).toBe(false)
  })
})

function detail(overrides: Partial<ThreadDetail> = {}): ThreadDetail {
  return {
    id: 't1',
    pagePath: '/',
    pageUrl: 'http://localhost:3000/',
    anchor: { selector: 'h1', text: 'Hello there', index: 0, offsetX: 50, offsetY: 50 },
    element: { text: 'Hello there', values: {}, markup: '<h1>Hello there</h1>' },
    viewport: { width: 1024, height: 768 },
    size: 'desktop',
    theme: 'light',
    deployVersion: null,
    kind: null,
    status: 'open',
    createdBy: {
      id: 'a1',
      name: 'Rodrigo',
      isAgent: false,
      picture: null,
      signedIn: false,
      guest: false,
    },
    createdAt: 1,
    resolvedBy: null,
    resolvedAt: null,
    resolvedVersion: null,
    resolvedChanges: null,
    commentCount: 1,
    lastActivityAt: 1,
    comments: [],
    events: [],
    ...overrides,
  }
}

function setup(createThread = vi.fn(async () => detail())) {
  const state = createState()
  state.attach({ createThread } as unknown as ThreadApi, 'v42')
  state.me.value = me
  const card = document.createElement('div')
  card.innerHTML = '<h1>Hello there</h1><input value="typed secret">'
  document.body.append(card)
  const el = card.querySelector('h1') as Element
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 40 }) as DOMRect
  return { state, createThread, el, card }
}

describe('drafts', () => {
  it('captures the anchor and record at pick time', () => {
    const { state, el } = setup()
    state.pick(el, 25, 10)
    el.textContent = 'Changed later'
    expect(state.draft.value?.anchor).toMatchObject({
      text: 'Hello there',
      offsetX: 25,
      offsetY: 25,
    })
    expect(state.draft.value?.record.text).toBe('Hello there')
  })

  it('cancelDraft discards the draft', () => {
    const { state, el } = setup()
    state.pick(el, 25, 10)
    state.cancelDraft()
    expect(state.draft.value).toBeNull()
  })

  it('submits the thread with page context and opens it on success', async () => {
    const { state, el, createThread } = setup()
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    state.pick(el, 25, 10)
    state.toggleMode()
    expect(await state.submitDraft('  Too tight  ')).toBe(true)
    expect(createThread).toHaveBeenCalledTimes(1)
    const input = createThread.mock.calls[0][0 as never] as Record<string, unknown>
    expect(input).toMatchObject({
      pageUrl: location.href,
      anchor: { text: 'Hello there' },
      element: { text: 'Hello there', values: {} },
      viewport: { width: innerWidth, height: innerHeight },
      theme: 'dark',
      deployVersion: 'v42',
      kind: null,
      body: 'Too tight',
    })
    expect(String(input.userAgent).length).toBeLessThanOrEqual(512)
    expect(state.draft.value).toBeNull()
    expect(state.mode.value).toBe('idle')
    expect(state.openThreadId.value).toBe('t1')
    expect(state.openDetail.value?.id).toBe('t1')
    expect(state.threads.value.map((t) => t.id)).toEqual(['t1'])
    expect('markup' in state.threads.value[0].element).toBe(false)
  })

  it('leaves deployVersion out when there is none', async () => {
    const createThread = vi.fn(async () => detail())
    const state = createState()
    state.attach({ createThread } as unknown as ThreadApi, null)
    state.me.value = me
    const el = document.createElement('p')
    el.textContent = 'Some text'
    document.body.append(el)
    state.pick(el, 0, 0)
    await state.submitDraft('Body')
    expect(createThread.mock.calls[0][0 as never]).not.toHaveProperty('deployVersion')
  })

  it('keeps the draft and shows an error when saving fails', async () => {
    const createThread = vi.fn(async () => {
      throw new ApiError(500, 'internal_error')
    })
    const { state, el } = setup(createThread as never)
    state.pick(el, 25, 10)
    expect(await state.submitDraft('Too tight')).toBe(false)
    expect(state.draft.value?.el).toBe(el)
    expect(state.saveError.value).toBe("Couldn't save. Try again.")
    expect(state.saving.value).toBe(false)
    expect(state.threads.value).toEqual([])
    expect(state.openThreadId.value).toBeNull()
  })

  it('names the address when the project does not allow it', async () => {
    const createThread = vi.fn(async () => {
      throw new ApiError(403, 'origin_not_allowed')
    })
    const { state, el } = setup(createThread as never)
    state.pick(el, 25, 10)
    expect(await state.submitDraft('Body')).toBe(false)
    expect(state.saveError.value).toBe(
      `Comments can't be saved from this address. Ask the project owner to add ${location.origin} to the project.`,
    )
  })

  it('sends nothing for an empty or too long body', async () => {
    const { state, el, createThread } = setup()
    state.pick(el, 25, 10)
    expect(await state.submitDraft('   ')).toBe(false)
    expect(await state.submitDraft('x'.repeat(5001))).toBe(false)
    expect(createThread).not.toHaveBeenCalled()
    expect(await state.submitDraft('x'.repeat(5000))).toBe(true)
  })

  it('sends one request even when submitted twice quickly', async () => {
    const { state, el, createThread } = setup()
    state.pick(el, 25, 10)
    await Promise.all([state.submitDraft('One'), state.submitDraft('One')])
    expect(createThread).toHaveBeenCalledTimes(1)
  })
})

describe('draft capture and in-flight saves', () => {
  it('sends the page, viewport and theme from pick time', async () => {
    const { state, el, createThread } = setup()
    const before = location.href
    state.pick(el, 25, 10)
    const viewport = state.draft.value?.viewport
    history.pushState({}, '', '/somewhere-else')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    await state.submitDraft('Body')
    history.pushState({}, '', before)
    expect(createThread.mock.calls[0][0 as never]).toMatchObject({
      pageUrl: before,
      viewport,
      theme: 'light',
    })
  })

  it('ignores a new pick and Cancel while a save is in flight', async () => {
    let finish: (value: ThreadDetail) => void = () => {}
    const createThread = vi.fn(() => new Promise<ThreadDetail>((resolve) => (finish = resolve)))
    const { state, el, card } = setup(createThread as never)
    state.pick(el, 25, 10)
    const first = state.draft.value
    const saving = state.submitDraft('Body')
    expect(state.saving.value).toBe(true)
    const other = card.querySelector('input') as Element
    state.pick(other, 1, 1)
    state.cancelDraft()
    expect(state.draft.value).toBe(first)
    finish(detail())
    expect(await saving).toBe(true)
    expect(state.draft.value).toBeNull()
    expect(state.openThreadId.value).toBe('t1')
  })

  it('does not enter comment mode while a save is in flight', async () => {
    let finish: (value: ThreadDetail) => void = () => {}
    const createThread = vi.fn(() => new Promise<ThreadDetail>((resolve) => (finish = resolve)))
    const { state, el } = setup(createThread as never)
    state.pick(el, 25, 10)
    const saving = state.submitDraft('Body')
    state.toggleMode()
    expect(state.mode.value).toBe('idle')
    finish(detail())
    await saving
    state.toggleMode()
    expect(state.mode.value).toBe('comment')
  })

  it('counts the request size in bytes', async () => {
    const { state, el, createThread } = setup()
    state.pick(el, 25, 10)
    const body = 'é'.repeat(30000)
    expect(body.length).toBe(30000)
    const draft = state.draft.value
    if (!draft) throw new Error('no draft')
    state.draft.value = { ...draft, record: { ...draft.record, markup: body } }
    expect(await state.submitDraft('Body')).toBe(false)
    expect(createThread).not.toHaveBeenCalled()
    expect(state.saveError.value).toBe(
      'This element is too large to comment on. Try a smaller one inside it.',
    )
  })

  it('asks for focus on the launcher when a draft is cancelled', () => {
    const { state, el } = setup()
    state.pick(el, 25, 10)
    state.cancelDraft()
    expect(state.focusRequest.value).toEqual({ kind: 'launcher' })
  })

  it('refuses a request body of 60000 characters or more', async () => {
    const { state, el, createThread } = setup()
    state.pick(el, 25, 10)
    const draft = state.draft.value
    if (!draft) throw new Error('no draft')
    state.draft.value = { ...draft, record: { ...draft.record, markup: 'x'.repeat(60000) } }
    expect(await state.submitDraft('Body')).toBe(false)
    expect(createThread).not.toHaveBeenCalled()
    expect(state.saveError.value).toBe(
      'This element is too large to comment on. Try a smaller one inside it.',
    )
    state.draft.value = { ...draft, record: { ...draft.record, markup: 'x'.repeat(50000) } }
    expect(await state.submitDraft('Body')).toBe(true)
    expect(createThread).toHaveBeenCalledTimes(1)
  })
})

describe('pageUrlFor', () => {
  it('keeps a normal url and drops a review parameter', () => {
    expect(pageUrlFor('https://a.test/p?x=1')).toBe('https://a.test/p?x=1')
    expect(pageUrlFor('https://a.test/p?review=abc&x=1#/h')).toBe('https://a.test/p?x=1#/h')
  })

  it('keeps a hash only when it is used for routing', () => {
    expect(pageUrlFor('https://a.test/p?x=1#access_token=abc')).toBe('https://a.test/p?x=1')
    expect(pageUrlFor('https://a.test/app#/settings')).toBe('https://a.test/app#/settings')
    expect(pageUrlFor('https://a.test/p#section')).toBe('https://a.test/p')
    expect(pageUrlFor('https://a.test/p?review=abc#section')).toBe('https://a.test/p')
  })

  it('cuts a long url to 2000 characters', () => {
    const url = `https://a.test/p?q=${'a'.repeat(3000)}`
    const out = pageUrlFor(url)
    expect(out).toHaveLength(2000)
    expect(url.startsWith(out)).toBe(true)
  })

  it('falls back to origin and path when the cut is not a valid url', () => {
    const long = `https://a.test/path?q=1#/${'b'.repeat(100)}`
    const original = URL
    vi.stubGlobal(
      'URL',
      class extends original {
        constructor(input: string | URL, base?: string | URL) {
          if (String(input).length === 2000) throw new TypeError('Invalid URL')
          super(input, base)
        }
      },
    )
    try {
      expect(pageUrlFor(long + 'c'.repeat(2000))).toBe('https://a.test/path')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

declare global {
  interface Window {
    happyDOM: { setURL(url: string): void }
  }
}

describe('saveErrorText', () => {
  afterEach(() => window.happyDOM.setURL('http://localhost:3000/'))

  it('names the current origin when it is not allowed', () => {
    window.happyDOM.setURL('https://proto-7.example.dev/pricing')
    expect(saveErrorText(new ApiError(403, 'origin_not_allowed'))).toBe(
      "Comments can't be saved from this address. Ask the project owner to add https://proto-7.example.dev to the project.",
    )
  })

  it('explains a page opened as a file when its null origin is refused', () => {
    window.happyDOM.setURL('file:///Users/me/proto/index.html')
    expect(saveErrorText(new ApiError(403, 'origin_not_allowed'))).toBe(
      "Comments can't be saved from a page opened as a file.",
    )
  })

  it('explains a page opened as a file when its input is refused', () => {
    window.happyDOM.setURL('file:///Users/me/proto/index.html')
    expect(saveErrorText(new ApiError(400, 'invalid_input'))).toBe(
      "Comments can't be saved from a page opened as a file.",
    )
  })

  it('does not ask to add a null origin from a sandboxed page', () => {
    window.happyDOM.setURL('https://proto.example.dev/')
    vi.spyOn(location, 'origin', 'get').mockReturnValue('null')
    expect(saveErrorText(new ApiError(403, 'origin_not_allowed'))).toBe(
      "Comments can't be saved from this page.",
    )
  })

  it('keeps the plain message for invalid input over http', () => {
    window.happyDOM.setURL('https://proto.example.dev/')
    expect(saveErrorText(new ApiError(400, 'invalid_input'))).toBe("Couldn't save. Try again.")
  })

  it('asks to wait when rate limited', () => {
    expect(saveErrorText(new ApiError(429, 'rate_limited'))).toBe(
      'Too many changes at once. Try again in a minute.',
    )
  })

  it('falls back to the plain message', () => {
    expect(saveErrorText(new ApiError(403, 'forbidden'))).toBe("Couldn't save. Try again.")
    expect(saveErrorText(new ApiError(0, 'network'))).toBe("Couldn't save. Try again.")
    expect(saveErrorText(new Error('boom'))).toBe("Couldn't save. Try again.")
    expect(saveErrorText(undefined)).toBe("Couldn't save. Try again.")
  })
})
