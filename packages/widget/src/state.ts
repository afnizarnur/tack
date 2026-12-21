import { signal } from '@preact/signals'
import type {
  Anchor,
  ElementRecord,
  NewThreadInput,
  ThreadDetail,
  ThreadSummary,
} from '@stet/shared'
import { anchorTarget, buildAnchor } from './anchor/build'
import type { BootResponse } from './api'
import { takeReviewCode } from './loader-lib'
import { buildRecord } from './record'
import { setName } from './storage'

export type Mode = 'idle' | 'comment'

export type Draft = {
  el: Element
  x: number
  y: number
  anchor: Anchor
  record: ElementRecord
  pageUrl: string
  viewport: NewThreadInput['viewport']
  theme: NewThreadInput['theme']
}

export type FocusRequest = { kind: 'launcher' } | { kind: 'pin'; id: string } | null

export type ThreadApi = { createThread: (input: NewThreadInput) => Promise<ThreadDetail> }

export const SAVE_ERROR = "Couldn't save. Try again."
export const TOO_LARGE = 'This element is too large to comment on. Try a smaller one inside it.'
export const MAX_REQUEST = 60000
const MAX_BODY = 5000
const MAX_NAME = 60
const MAX_URL = 2000
const MAX_USER_AGENT = 512

export function validBody(body: string): boolean {
  const length = body.trim().length
  return length >= 1 && length <= MAX_BODY
}

export function validName(name: string): boolean {
  const length = name.trim().length
  return length >= 1 && length <= MAX_NAME
}

export function pageUrlFor(href: string): string {
  const clean = takeReviewCode(href).cleanHref
  if (clean.length <= MAX_URL) return clean
  const cut = clean.slice(0, MAX_URL)
  try {
    new URL(cut)
    return cut
  } catch {
    const url = new URL(clean)
    return `${url.origin}${url.pathname}`.slice(0, MAX_URL)
  }
}

function toSummary({ comments: _c, events: _e, element, ...thread }: ThreadDetail): ThreadSummary {
  return { ...thread, element: { text: element.text, values: element.values } }
}

function prefersDark(): boolean {
  try {
    return matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

export function createState() {
  const mode = signal<Mode>('idle')
  const listOpen = signal(false)
  const draft = signal<Draft | null>(null)
  const threads = signal<ThreadSummary[]>([])
  const openThreadId = signal<string | null>(null)
  const name = signal<string | null>(null)
  const me = signal<BootResponse['author']>(null)
  const saving = signal(false)
  const saveError = signal<string | null>(null)
  const focusRequest = signal<FocusRequest>(null)
  let api: ThreadApi | null = null
  let deployVersion: string | null = null

  return {
    mode,
    listOpen,
    draft,
    threads,
    openThreadId,
    name,
    me,
    saving,
    saveError,
    focusRequest,
    booted: signal(false),
    error: signal<string | null>(null),
    project: signal<BootResponse['project'] | null>(null),
    attach(client: ThreadApi, version: string | null) {
      api = client
      deployVersion = version
    },
    toggleMode() {
      if (saving.value && mode.value !== 'comment') return
      mode.value = mode.value === 'comment' ? 'idle' : 'comment'
    },
    leaveMode() {
      mode.value = 'idle'
    },
    toggleList() {
      listOpen.value = !listOpen.value
    },
    pick(el: Element, x: number, y: number) {
      if (saving.value) return
      mode.value = 'idle'
      const target = anchorTarget(el)
      saveError.value = null
      draft.value = {
        el: target,
        x,
        y,
        anchor: buildAnchor(target, x, y),
        record: buildRecord(target),
        pageUrl: pageUrlFor(location.href),
        viewport: { width: innerWidth, height: innerHeight },
        theme: prefersDark() ? 'dark' : 'light',
      }
    },
    cancelDraft() {
      if (saving.value || !draft.value) return
      draft.value = null
      saveError.value = null
      focusRequest.value = { kind: 'launcher' }
    },
    openThread(id: string) {
      openThreadId.value = id
    },
    async submitDraft(body: string, authorName: string): Promise<boolean> {
      const current = draft.value
      if (!current || !api || saving.value || !validBody(body) || !validName(authorName)) {
        return false
      }
      const input: NewThreadInput = {
        pageUrl: current.pageUrl,
        anchor: current.anchor,
        element: current.record,
        viewport: current.viewport,
        theme: current.theme,
        userAgent: navigator.userAgent.slice(0, MAX_USER_AGENT),
        ...(deployVersion ? { deployVersion } : {}),
        kind: null,
        body: body.trim(),
        authorName: authorName.trim(),
      }
      if (new TextEncoder().encode(JSON.stringify(input)).length >= MAX_REQUEST) {
        saveError.value = TOO_LARGE
        return false
      }
      saving.value = true
      saveError.value = null
      try {
        const thread = await api.createThread(input)
        setName(input.authorName)
        name.value = input.authorName
        me.value = { id: thread.createdBy.id, name: thread.createdBy.name }
        threads.value = [toSummary(thread), ...threads.value.filter((t) => t.id !== thread.id)]
        if (draft.value !== current) return true
        draft.value = null
        mode.value = 'idle'
        openThreadId.value = thread.id
        focusRequest.value = { kind: 'pin', id: thread.id }
        return true
      } catch {
        if (draft.value === current) saveError.value = SAVE_ERROR
        return false
      } finally {
        saving.value = false
      }
    },
  }
}

export type State = ReturnType<typeof createState>

export const state = createState()
