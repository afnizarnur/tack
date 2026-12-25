import type { Me, ThreadDetail } from '@tack/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api'
import { cancelSignIn, openSignIn } from '../src/sign-in'
import { createState, type ThreadApi, toSummary } from '../src/state'
import { sessionKey, setSessionKey } from '../src/storage'

const API = 'https://tack.test'
const input = { apiBase: API, projectKey: 'pk_1' }
const nico: Me = {
  id: 'a1',
  name: 'Nico',
  picture: null,
  isOwner: false,
  isBlocked: false,
  guest: false,
}

type FakeWindow = Window & { location: { href: string } }
let windows: FakeWindow[] = []
const open = vi.fn()

beforeEach(() => {
  windows = []
  open.mockReset().mockImplementation(() => {
    const win = { location: { href: 'about:blank' } } as FakeWindow
    windows.push(win)
    return win
  })
  vi.stubGlobal('open', open)
})

afterEach(() => {
  cancelSignIn()
  localStorage.clear()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function send(data: unknown, source: unknown = windows.at(-1), origin = API) {
  const event = new MessageEvent('message', { data, origin })
  Object.defineProperty(event, 'source', { value: source })
  window.dispatchEvent(event)
}

const signedIn = (code = 'c1') => ({ type: 'tack:signed-in', code })
const flush = () => new Promise((resolve) => setTimeout(resolve, 5))

async function hash(secret: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return Buffer.from(digest).toString('base64url')
}

describe('openSignIn', () => {
  it('opens the window at once and hands back a code that matches the challenge', async () => {
    const result = openSignIn(input)
    expect(open).toHaveBeenCalledWith('about:blank', 'tack-sign-in', 'popup,width=480,height=640')
    await flush()
    const url = new URL(windows[0].location.href)
    expect(`${url.origin}${url.pathname}`).toBe(`${API}/auth/google/start`)
    expect(url.searchParams.get('key')).toBe('pk_1')
    expect(url.searchParams.get('origin')).toBe(location.origin)
    expect([...url.searchParams.keys()].sort()).toEqual(['challenge', 'key', 'origin'])
    send(signedIn())
    const done = await result
    if (!done.ok) throw new Error('not signed in')
    expect(done.code).toBe('c1')
    expect(await hash(done.secret)).toBe(url.searchParams.get('challenge'))
  })

  it('ignores messages from anyone else', async () => {
    let settled = false
    const result = openSignIn(input).then((r) => {
      settled = true
      return r
    })
    await flush()
    send(signedIn('evil'), windows[0], 'https://evil.test')
    send(signedIn('evil'), window)
    send('hello')
    send(null)
    send({ type: 'tack:signed-in' })
    await flush()
    expect(settled).toBe(false)
    send(signedIn('good'))
    expect(await result).toMatchObject({ ok: true, code: 'good' })
  })

  it('reports a blocked window, a cancel and a failure', async () => {
    open.mockReturnValueOnce(null)
    expect(await openSignIn(input)).toEqual({ ok: false, reason: 'blocked' })
    for (const reason of ['cancelled', 'failed']) {
      const result = openSignIn(input)
      send({ type: 'tack:sign-in-failed', reason })
      expect(await result).toEqual({ ok: false, reason })
    }
  })

  it('says so on an address without secure crypto', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    expect(await openSignIn(input)).toEqual({ ok: false, reason: 'insecure' })
    expect(open).not.toHaveBeenCalled()
  })

  it('starts over when pressed again after the window was closed', async () => {
    const first = openSignIn(input)
    const second = openSignIn(input)
    expect(await first).toEqual({ ok: false, reason: 'replaced' })
    await flush()
    send(signedIn('late'), windows[0])
    send(signedIn('new'), windows[1])
    expect(await second).toMatchObject({ ok: true, code: 'new' })
  })
})

function detail(): ThreadDetail {
  const person = {
    id: 'old',
    name: 'Nico',
    isAgent: false,
    picture: null,
    signedIn: false,
    guest: false,
  }
  return {
    id: 't1',
    pagePath: '/',
    pageUrl: 'http://localhost:3000/',
    anchor: { selector: 'h1', text: '', index: 0, offsetX: 50, offsetY: 50 },
    element: { text: '', values: {}, markup: '' },
    viewport: { width: 1024, height: 768 },
    size: 'desktop',
    theme: 'light',
    deployVersion: null,
    kind: null,
    status: 'open',
    createdBy: person,
    createdAt: 10,
    resolvedBy: null,
    resolvedAt: null,
    resolvedVersion: null,
    resolvedChanges: null,
    commentCount: 1,
    lastActivityAt: 10,
    comments: [
      {
        id: 'c1',
        threadId: 't1',
        author: person,
        body: 'First',
        createdAt: 10,
        editedAt: null,
        mine: false,
        reactions: [],
      },
    ],
    events: [],
  }
}

function setup(overrides: Record<string, unknown> = {}) {
  const refused = (code: string) => vi.fn().mockRejectedValue(new ApiError(403, code))
  const api = {
    getThread: vi.fn(async () => detail()),
    listThreads: vi.fn(async () => [toSummary(detail())]),
    startSession: vi.fn(async () => ({ sessionKey: 'ts_new', me: nico })),
    endSession: vi.fn(async () => undefined),
    boot: vi.fn(async () => ({ project: { id: 'p', name: 'P' }, me: null, signIn: 'ready' })),
    createThread: vi.fn(),
    reply: vi.fn(),
    react: vi.fn(),
    resolve: vi.fn(),
    refreshSpot: vi.fn(),
    move: vi.fn(),
    ...overrides,
  }
  const state = createState()
  state.attach(api as unknown as ThreadApi, null, 'pk_1', API)
  state.threads.value = [toSummary(detail())]
  return { state, api, refused }
}

type Setup = ReturnType<typeof setup>

function signedInAs({ state }: Pick<Setup, 'state'>, key: string, me = nico) {
  setSessionKey('pk_1', key)
  state.applyBoot({ project: { id: 'p', name: 'P' }, me, signIn: 'ready' }, key)
}

function typeEverywhere({ state }: Setup) {
  const el = document.createElement('h1')
  document.body.append(el)
  state.pick(el, 1, 1)
  state.setComposerText({ body: 'new comment' })
  state.setReply('t1', 'half a reply')
  state.setEditing('t1', { commentId: 'c1', text: 'half an edit' })
}

function expectTextKept({ state }: Setup) {
  expect(state.draft.value).not.toBeNull()
  expect(state.composerText.value.body).toBe('new comment')
  expect(state.drafts.value.t1).toEqual({
    reply: 'half a reply',
    editing: { commentId: 'c1', text: 'half an edit' },
  })
}

function expectNothingSent({ api }: Setup) {
  for (const write of [api.createThread, api.reply, api.react, api.resolve, api.move]) {
    expect(write).not.toHaveBeenCalled()
  }
}

describe('signing in and out', () => {
  it('saves the session, keeps typed text and sends nothing by itself', async () => {
    const s = setup()
    s.state.open('t1')
    await flush()
    typeEverywhere(s)
    const done = s.state.startSignIn()
    expect(s.state.signingIn.value).toBe(true)
    await flush()
    send(signedIn())
    expect(await done).toBe(true)
    expect(s.state.signingIn.value).toBe(false)
    expect(s.api.startSession).toHaveBeenCalledWith({ code: 'c1', secret: expect.any(String) })
    expect(sessionKey('pk_1')).toBe('ts_new')
    expect(s.state.me.value).toEqual(nico)
    expect(s.state.canWrite.value).toBe(true)
    expect(s.api.listThreads).toHaveBeenCalled()
    expectTextKept(s)
    expectNothingSent(s)
  })

  it('explains a blocked window and stays quiet after a cancel', async () => {
    const { state } = setup()
    open.mockReturnValueOnce(null)
    expect(await state.startSignIn()).toBe(false)
    expect(state.signInError.value).toBe(
      'Your browser blocked the sign-in window. Allow pop-ups for this page and try again.',
    )
    const again = state.startSignIn()
    expect(state.signInError.value).toBeNull()
    send({ type: 'tack:sign-in-failed', reason: 'cancelled' })
    expect(await again).toBe(false)
    expect(state.signInError.value).toBeNull()
    expect(state.signingIn.value).toBe(false)
  })

  it('stays waiting when pressed twice, then finishes', async () => {
    const { state } = setup()
    const first = state.startSignIn()
    const second = state.startSignIn()
    expect(await first).toBe(false)
    expect(state.signingIn.value).toBe(true)
    await flush()
    send(signedIn())
    expect(await second).toBe(true)
    expect(state.signingIn.value).toBe(false)
  })

  it('shows an error when the code is refused', async () => {
    const { state } = setup({
      startSession: vi.fn().mockRejectedValue(new ApiError(400, 'invalid_input')),
    })
    const done = state.startSignIn()
    send(signedIn())
    expect(await done).toBe(false)
    expect(state.signInError.value).toBe("Couldn't sign in. Try again.")
    expect(sessionKey('pk_1')).toBeNull()
  })

  it('signs out of this project only and keeps typed text', async () => {
    const s = setup()
    signedInAs(s, 'ts_1')
    setSessionKey('pk_2', 'ts_2')
    typeEverywhere(s)
    await s.state.signOut()
    expect(s.api.endSession).toHaveBeenCalled()
    expect(sessionKey('pk_1')).toBeNull()
    expect(sessionKey('pk_2')).toBe('ts_2')
    expect(s.state.me.value).toBeNull()
    expectTextKept(s)
    expectNothingSent(s)
  })

  it('signs out here even when the server cannot be reached', async () => {
    const { state } = setup({ endSession: vi.fn().mockRejectedValue(new ApiError(0, 'network')) })
    setSessionKey('pk_1', 'ts_1')
    state.me.value = nico
    await state.signOut()
    expect(sessionKey('pk_1')).toBeNull()
    expect(state.me.value).toBeNull()
  })
})

describe('reloadMe', () => {
  it('drops a key the server no longer knows', async () => {
    const { state } = setup()
    setSessionKey('pk_1', 'ts_old')
    state.me.value = nico
    await state.reloadMe()
    expect(sessionKey('pk_1')).toBeNull()
    expect(state.me.value).toBeNull()
  })

  it('keeps a newer key that arrived while it was asking', async () => {
    const { state } = setup({
      boot: vi.fn(async () => {
        setSessionKey('pk_1', 'ts_newer')
        return { project: { id: 'p', name: 'P' }, me: null, signIn: 'ready' }
      }),
    })
    setSessionKey('pk_1', 'ts_old')
    await state.reloadMe()
    expect(sessionKey('pk_1')).toBe('ts_newer')
  })
})

describe('another tab switched person', () => {
  const ann: Me = { ...nico, id: 'a2', name: 'Ann' }
  const bootAs = (me: Me | null) =>
    vi.fn(async () => ({ project: { id: 'p', name: 'P' }, me, signIn: 'ready' }))

  it('never shows the old person while asking, even when asking fails', async () => {
    const s = setup({ boot: vi.fn().mockRejectedValue(new ApiError(0, 'network')) })
    signedInAs(s, 'ts_nico')
    setSessionKey('pk_1', 'ts_ann')
    const asking = s.state.reloadMe()
    expect(s.state.me.value).toBeNull()
    await asking
    expect(s.state.me.value).toBeNull()
    expect(sessionKey('pk_1')).toBe('ts_ann')
  })

  it('refuses to post as someone other than the person shown, and keeps the text', async () => {
    const s = setup({ boot: bootAs(ann) })
    signedInAs(s, 'ts_nico')
    typeEverywhere(s)
    setSessionKey('pk_1', 'ts_ann')
    expect(await s.state.submitDraft('new comment')).toBe(false)
    expectNothingSent(s)
    await flush()
    expect(s.state.me.value).toEqual(ann)
    expectTextKept(s)
  })

  it('notices on the next refresh when no event arrived', async () => {
    const s = setup({ boot: bootAs(ann) })
    setSessionKey('pk_1', 'ts_ann')
    await s.state.refresh()
    expect(s.state.me.value).toEqual(ann)
    s.api.boot.mockClear()
    await s.state.refresh()
    expect(s.api.boot).not.toHaveBeenCalled()
  })

  it('notices being unblocked on the next refresh', async () => {
    const s = setup({ boot: bootAs(nico) })
    signedInAs(s, 'ts_1', { ...nico, isBlocked: true })
    await s.state.refresh()
    expect(s.state.canWrite.value).toBe(true)
  })
})

describe('writing without access', () => {
  it('sends nothing when signed out', async () => {
    const s = setup()
    s.state.open('t1')
    await flush()
    typeEverywhere(s)
    expect(await s.state.submitDraft('new comment')).toBe(false)
    expect(await s.state.reply('hi')).toBe(false)
    expect(await s.state.resolve()).toBe(false)
    expect(await s.state.react('c1', '👍')).toBe(false)
    expect(await s.state.movePin('t1', null, 1, 1)).toBe(false)
    await s.state.refreshSpot('t1', { x: 0, y: 0 })
    expectNothingSent(s)
    expect(s.api.refreshSpot).not.toHaveBeenCalled()
  })

  it('signs out and keeps the text when the session has ended', async () => {
    const s = setup({
      createThread: vi.fn().mockRejectedValue(new ApiError(403, 'sign_in_required')),
    })
    signedInAs(s, 'ts_old')
    typeEverywhere(s)
    expect(await s.state.submitDraft('new comment')).toBe(false)
    await flush()
    expect(s.state.me.value).toBeNull()
    expect(sessionKey('pk_1')).toBeNull()
    expect(s.state.saveError.value).toBe('Your sign-in ended. Sign in again to post.')
    expectTextKept(s)
  })

  it('marks you blocked and keeps the text', async () => {
    const s = setup({ reply: vi.fn().mockRejectedValue(new ApiError(403, 'blocked')) })
    s.state.me.value = nico
    s.state.open('t1')
    await flush()
    typeEverywhere(s)
    expect(await s.state.reply('half a reply')).toBe(false)
    expect(s.state.me.value?.isBlocked).toBe(true)
    expect(s.state.canWrite.value).toBe(false)
    expect(s.state.threadError.value).toBe("You can't comment on this project.")
    expectTextKept(s)
  })
})
