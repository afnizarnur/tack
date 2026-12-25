import type { Comment, Me, ThreadDetail } from '@tack/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api'
import { validName } from '../src/name'
import { createState, type ThreadApi, toSummary } from '../src/state'
import { savedName, saveName, sessionKey, setSessionKey } from '../src/storage'

const maya: Me = {
  id: 'g1',
  name: 'Maya',
  picture: null,
  isOwner: false,
  isBlocked: false,
  guest: true,
}
const author = {
  id: 'g1',
  name: 'Maya',
  isAgent: false,
  picture: null,
  signedIn: false,
  guest: true,
}

function comment(body: string): Comment {
  return {
    id: 'c1',
    threadId: 't1',
    author,
    body,
    createdAt: 10,
    editedAt: null,
    mine: true,
    reactions: [],
  }
}

function detail(body = 'Too tight'): ThreadDetail {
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
    createdBy: author,
    createdAt: 10,
    resolvedBy: null,
    resolvedAt: null,
    resolvedVersion: null,
    resolvedChanges: null,
    commentCount: 1,
    lastActivityAt: 10,
    comments: [comment(body)],
    events: [],
  }
}

const project = { id: 'p', name: 'P' }
const offline = () => new ApiError(0, 'network')

afterEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

function setup(overrides: Record<string, unknown> = {}, signIn = 'guest') {
  const calls: string[] = []
  const did = <T>(name: string, value: T) =>
    vi.fn(async (..._args: unknown[]) => {
      calls.push(name)
      return value
    })
  const api = {
    boot: vi.fn(async () => ({ project, me: null, signIn })),
    listThreads: vi.fn(async () => [toSummary(detail())]),
    getThread: vi.fn(async () => detail()),
    startGuest: did('startGuest', { sessionKey: 'ts_g', me: maya }),
    renameGuest: did('renameGuest', { ...maya, name: 'Maya L' }),
    createThread: did('createThread', detail()),
    reply: did('reply', { ...comment('Yes'), id: 'c2' }),
    ...overrides,
  }
  const state = createState()
  state.attach(api as unknown as ThreadApi, null, 'pk_1', 'https://tack.test')
  state.applyBoot({ project, me: null, signIn } as never, null)
  const write = () => {
    const el = document.createElement('h1')
    document.body.append(el)
    state.pick(el, 1, 1)
    state.setComposerText({ body: 'Too tight' })
  }
  return { state, api, calls, write }
}

describe('a name', () => {
  it.each(['Maya', ' Maya ', '🌱', 'x'.repeat(60)])('can be %j', (name) => {
    expect(validName(name)).toBe(true)
  })
  it.each(['', '  ', 'x'.repeat(61), 'a\nb', '\u200b'])('cannot be %j', (name) => {
    expect(validName(name)).toBe(false)
  })
  it('is kept for the next prototype on this address', () => {
    expect(savedName()).toBe('')
    saveName('Maya')
    expect(savedName()).toBe('Maya')
    expect(createState().guestName.value).toBe('Maya')
  })
})

describe('the first comment', () => {
  it('sends the name, then the comment', async () => {
    const { state, api, calls, write } = setup()
    expect(state.needsName.value).toBe(true)
    write()
    state.guestName.value = ' Maya '
    expect(await state.submitDraft('Too tight')).toBe(true)
    expect(calls).toEqual(['startGuest', 'createThread'])
    expect(api.startGuest).toHaveBeenCalledWith('Maya')
    expect(sessionKey('pk_1')).toBe('ts_g')
    expect(savedName()).toBe('Maya')
    expect(state.me.value).toEqual(maya)
    expect(state.needsName.value).toBe(false)
    expect(state.saving.value).toBe(false)
    expect(state.openThreadId.value).toBe('t1')
  })

  it('sends nothing without a name', async () => {
    const { state, calls, write } = setup()
    write()
    state.guestName.value = '  '
    expect(await state.submitDraft('Too tight')).toBe(false)
    expect(calls).toEqual([])
    expect(state.saving.value).toBe(false)
  })

  it('keeps the text and says so when the name cannot be saved', async () => {
    const { state, calls, write } = setup({ startGuest: vi.fn().mockRejectedValue(offline()) })
    write()
    state.guestName.value = 'Maya'
    expect(await state.submitDraft('Too tight')).toBe(false)
    expect(calls).toEqual([])
    expect(state.signInError.value).toBe("Couldn't save your name. Try again.")
    expect(state.composerText.value.body).toBe('Too tight')
    expect(state.saving.value).toBe(false)
    expect(sessionKey('pk_1')).toBeNull()
  })

  it('does not send the name again when only the comment failed', async () => {
    const createThread = vi.fn().mockRejectedValueOnce(offline()).mockResolvedValue(detail())
    const { state, api, write } = setup({ createThread })
    write()
    state.guestName.value = 'Maya'
    expect(await state.submitDraft('Too tight')).toBe(false)
    expect(state.composerText.value.body).toBe('Too tight')
    expect(await state.submitDraft('Too tight')).toBe(true)
    expect(api.startGuest).toHaveBeenCalledTimes(1)
    expect(createThread).toHaveBeenCalledTimes(2)
  })

  it('posts nothing when the draft was closed while the name was on its way', async () => {
    const { state, calls, write } = setup()
    write()
    state.guestName.value = 'Maya'
    const sent = state.submitDraft('Too tight')
    state.draft.value = null
    expect(await sent).toBe(false)
    expect(calls).toEqual(['startGuest'])
  })
})

describe('a reply', () => {
  const ready = async (overrides = {}) => {
    const s = setup(overrides)
    s.state.threads.value = [toSummary(detail())]
    s.state.open('t1')
    await vi.waitFor(() => expect(s.state.openDetail.value).not.toBeNull())
    s.state.setReply('t1', 'Yes')
    return s
  }

  it('sends the name first', async () => {
    const { state, calls } = await ready()
    state.guestName.value = 'Maya'
    expect(await state.reply('Yes')).toBe(true)
    expect(calls).toEqual(['startGuest', 'reply'])
  })

  it('goes out once when sent twice', async () => {
    const { state, calls } = await ready()
    state.guestName.value = 'Maya'
    await Promise.all([state.reply('Yes'), state.reply('Yes')])
    expect(calls).toEqual(['startGuest', 'reply'])
  })

  it('stays when the name fails or is missing', async () => {
    const { state, calls } = await ready({ startGuest: vi.fn().mockRejectedValue(offline()) })
    expect(await state.reply('Yes')).toBe(false)
    state.guestName.value = 'Maya'
    expect(await state.reply('Yes')).toBe(false)
    expect(calls).toEqual([])
    expect(state.drafts.value.t1.reply).toBe('Yes')
  })
})

describe('joining', () => {
  it('asks once for two presses', async () => {
    const { state, api } = setup()
    state.guestName.value = 'Maya'
    expect(await Promise.all([state.join(), state.join()])).toEqual([true, true])
    expect(api.startGuest).toHaveBeenCalledTimes(1)
  })

  it('becomes the guest another tab made', async () => {
    const boot = vi.fn(async () => ({ project, me: maya, signIn: 'guest' }))
    const { state, api } = setup({ boot })
    setSessionKey('pk_1', 'ts_other')
    state.guestName.value = 'Someone else'
    expect(await state.join()).toBe(true)
    expect(state.me.value).toEqual(maya)
    expect(api.startGuest).not.toHaveBeenCalled()
  })

  it('makes a new guest when the kept one ran out', async () => {
    const { state, api } = setup()
    setSessionKey('pk_1', 'ts_old')
    state.guestName.value = 'Maya'
    expect(await state.join()).toBe(true)
    expect(api.startGuest).toHaveBeenCalledTimes(1)
    expect(sessionKey('pk_1')).toBe('ts_g')
  })

  it('does nothing on a Tack that uses Google', async () => {
    const { state, api } = setup({}, 'ready')
    state.guestName.value = 'Maya'
    expect(state.needsName.value).toBe(false)
    expect(await state.join()).toBe(false)
    expect(api.startGuest).not.toHaveBeenCalled()
  })
})

describe('when a name cannot be saved', () => {
  const failing = (code: string) =>
    setup({ startGuest: vi.fn().mockRejectedValue(new ApiError(403, code)) })

  it('says so when the address is not on the list', async () => {
    const { state } = failing('origin_not_allowed')
    state.guestName.value = 'Maya'
    expect(await state.join()).toBe(false)
    expect(state.signInError.value).toBe(
      `Comments can't be saved from this address. Ask the project owner to add ${location.origin} to the project.`,
    )
  })

  it('notices that the Tack uses Google now', async () => {
    const { state, api } = failing('sign_in_required')
    api.boot.mockResolvedValue({ project, me: null, signIn: 'ready' })
    state.guestName.value = 'Maya'
    expect(await state.join()).toBe(false)
    await vi.waitFor(() => expect(state.signIn.value).toBe('ready'))
    expect(state.needsName.value).toBe(false)
  })
})

describe('later', () => {
  it('does not wait for the comments after changing the name', async () => {
    const { state, api } = setup()
    state.guestName.value = 'Maya'
    await state.join()
    api.listThreads.mockReturnValue(new Promise(() => {}))
    expect(await state.rename('Maya L')).toBe(true)
  })

  it('changes the name and loads the comments again', async () => {
    const { state, api } = setup()
    state.guestName.value = 'Maya'
    await state.join()
    api.listThreads.mockClear()
    expect(await state.rename('Maya L')).toBe(true)
    expect(api.renameGuest).toHaveBeenCalledWith('Maya L')
    expect(state.me.value?.name).toBe('Maya L')
    expect(savedName()).toBe('Maya L')
    expect(api.listThreads).toHaveBeenCalled()
  })

  it('keeps the old name when changing it fails', async () => {
    const { state } = setup({ renameGuest: vi.fn().mockRejectedValue(offline()) })
    state.guestName.value = 'Maya'
    await state.join()
    expect(await state.rename('Maya L')).toBe(false)
    expect(state.me.value?.name).toBe('Maya')
    expect(state.signInError.value).toBe("Couldn't save your name. Try again.")
  })

  it('asks for the name again when the guest was forgotten', async () => {
    const refused = vi.fn().mockRejectedValue(new ApiError(403, 'sign_in_required'))
    const { state, write } = setup({ createThread: refused })
    state.guestName.value = 'Maya'
    await state.join()
    write()
    expect(await state.submitDraft('Too tight')).toBe(false)
    expect(state.saveError.value).toBe('Type your name to post.')
    await vi.waitFor(() => expect(state.needsName.value).toBe(true))
    expect(state.composerText.value.body).toBe('Too tight')
  })
})
