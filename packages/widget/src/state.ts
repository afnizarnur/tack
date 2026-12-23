import { batch, signal } from '@preact/signals'
import type {
  Anchor,
  Comment,
  CommentPreview,
  ElementRecord,
  MoveThreadInput,
  NewThreadInput,
  ReactionEmoji,
  Spot,
  ThreadDetail,
  ThreadSummary,
} from '@tack/shared'
import { anchorTarget, buildAnchor } from './anchor/build'
import { ApiError, type BootResponse, type createApi, LIST_LIMIT } from './api'
import {
  afterEditSaved,
  afterReplySent,
  type Drafts,
  pruneEditing,
  type ThreadDraft,
  withEditing,
  withoutThread,
  withReply,
} from './drafts'
import { takeReviewCode } from './loader-lib'
import { buildRecord } from './record'
import { spotAt } from './spot'
import { stateKey } from './state-key'
import { markSeen, pruneSeen, seen as readSeen, setName } from './storage'
import { mergeThreads, pathOf, report, safe } from './sync'
import { mergeReaction, toggleReaction } from './thread'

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

type ComposerText = { body: string; name: string }

const EMPTY_COMPOSER: ComposerText = { body: '', name: '' }

export type FocusRequest =
  | { kind: 'launcher' }
  | { kind: 'comments' }
  | { kind: 'toolbar' }
  | { kind: 'pin'; id: string }
  | null

export type ListStatus = 'open' | 'resolved'
export type Docked = 'hidden' | 'missing' | 'sheet' | null

export type ThreadApi = Pick<
  ReturnType<typeof createApi>,
  | 'listThreads'
  | 'createThread'
  | 'getThread'
  | 'reply'
  | 'editComment'
  | 'deleteComment'
  | 'deleteThread'
  | 'resolve'
  | 'reopen'
  | 'react'
  | 'rename'
  | 'move'
  | 'refreshSpot'
>

const SAVE_ERROR = "Couldn't save. Try again."
const LOAD_ERROR = "Couldn't load this thread. Try again."
const TOO_LARGE = 'This element is too large to comment on. Try a smaller one inside it.'
export const DELETED_NOTICE = 'That comment was deleted.'
export const NOTICE_MS = 6000
const MAX_REQUEST = 60000
const MAX_BODY = 5000
const MAX_NAME = 60
const MAX_URL = 2000
const MAX_USER_AGENT = 512

export function saveErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return SAVE_ERROR
  const refusedOrigin = error.status === 403 && error.code === 'origin_not_allowed'
  const badInput = error.status === 400 && error.code === 'invalid_input'
  const web = location.protocol === 'http:' || location.protocol === 'https:'
  if (!web && (refusedOrigin || badInput)) {
    return "Comments can't be saved from a page opened as a file."
  }
  if (refusedOrigin && location.origin === 'null') return "Comments can't be saved from this page."
  if (refusedOrigin) {
    return `Comments can't be saved from this address. Ask the project owner to add ${location.origin} to the project.`
  }
  if (error.status === 429) return 'Too many changes at once. Try again in a minute.'
  return SAVE_ERROR
}

export function currentPath(): string {
  return pathOf(location.href)
}

export function validBody(body: string): boolean {
  const length = body.trim().length
  return length >= 1 && length <= MAX_BODY
}

export function validName(name: string): boolean {
  const length = name.trim().length
  return length >= 1 && length <= MAX_NAME
}

function withoutPlainHash(href: string): string {
  const at = href.indexOf('#')
  return at < 0 || href.startsWith('#/', at) ? href : href.slice(0, at)
}

export function pageUrlFor(href: string): string {
  const clean = withoutPlainHash(takeReviewCode(href).cleanHref)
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

function previewOf(comment: Comment | undefined): CommentPreview | null {
  return comment
    ? { author: comment.author, body: comment.body, createdAt: comment.createdAt }
    : null
}

export function toSummary({
  comments,
  events: _events,
  element,
  ...thread
}: ThreadDetail): ThreadSummary {
  return {
    ...thread,
    element: { text: element.text, values: element.values },
    firstComment: previewOf(comments[0]),
    latestComment: previewOf(comments[comments.length - 1]),
  }
}

function withPersonName<T>(value: T, id: string, name: string): T {
  if (Array.isArray(value)) return value.map((v) => withPersonName(v, id, name)) as T
  if (value === null || typeof value !== 'object') return value
  const next = Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, withPersonName(v, id, name)]),
  )
  if (next.id === id && 'name' in next) next.name = name
  return next as T
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id))
}

function isMissing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404 && error.code !== 'unknown_project'
}

function isRace(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    (error.code === 'already_resolved' || error.code === 'not_resolved')
  )
}

export function summaryKey(t: ThreadSummary): string {
  return JSON.stringify([
    t.status,
    t.commentCount,
    t.lastActivityAt,
    t.resolvedAt,
    t.resolvedBy?.id ?? null,
    t.resolvedVersion,
    t.createdBy?.name ?? null,
  ])
}

function hasDraft(draft: ThreadDraft | undefined): boolean {
  return !!draft && (draft.reply.trim() !== '' || draft.editing !== null)
}

function focusInCard(): boolean {
  const active = document.querySelector('tack-root')?.shadowRoot?.activeElement
  return !!active?.closest('.card')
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
  const listStatus = signal<ListStatus>('open')
  const docked = signal<Docked>(null)
  const seenMap = signal<Record<string, number>>({})
  const draft = signal<Draft | null>(null)
  const composerText = signal<ComposerText>(EMPTY_COMPOSER)
  const threads = signal<ThreadSummary[]>([])
  const openThreadId = signal<string | null>(null)
  const openCluster = signal<string[] | null>(null)
  const openDetail = signal<ThreadDetail | null>(null)
  const listDetails = signal<Record<string, ThreadDetail>>({})
  const listFailed = signal<string[]>([])
  const staleIds = new Set<string>()
  const fetching = new Set<string>()
  const drafts = signal<Drafts>({})
  const threadBusy = signal(false)
  const threadError = signal<string | null>(null)
  const name = signal<string | null>(null)
  const me = signal<BootResponse['author']>(null)
  const saving = signal(false)
  const saveError = signal<string | null>(null)
  const focusRequest = signal<FocusRequest>(null)
  const path = signal(currentPath())
  const currentState = signal(stateKey(location.href))
  const error = signal<string | null>(null)
  const noticeText = signal<string | null>(null)
  const cardFocus = signal(0)
  const placing = signal<string | null>(null)
  const linked = signal<string | null>(null)
  const pinsHidden = signal(false)
  const moves = new Map<string, number>()
  const placedAt = new Map<string, number>()
  const dragCancel: { current: (() => boolean) | null } = { current: null }
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let api: ThreadApi | null = null
  let deployVersion: string | null = null
  let projectKey = ''
  let generation = 0
  const reacting = new Set<string>()
  let clock = 0
  const writes = new Map<string, number>()
  const inFlight = new Map<string, number>()

  function touch(id: string) {
    writes.set(id, ++clock)
  }

  function begin(id: string) {
    inFlight.set(id, (inFlight.get(id) ?? 0) + 1)
    touch(id)
  }

  function end(id: string) {
    const left = (inFlight.get(id) ?? 1) - 1
    if (left > 0) inFlight.set(id, left)
    else inFlight.delete(id)
    touch(id)
  }

  function newerThan(started: number) {
    return (id: string) => inFlight.has(id) || (writes.get(id) ?? 0) > started
  }

  function upsertSummary(thread: ThreadDetail) {
    const summary = toSummary(thread)
    const found = threads.value.some((t) => t.id === thread.id)
    threads.value = found
      ? threads.value.map((t) => (t.id === thread.id ? summary : t))
      : [summary, ...threads.value]
  }

  function patchSummary(id: string, patch: (t: ThreadSummary) => Partial<ThreadSummary>) {
    threads.value = threads.value.map((t) => (t.id === id ? { ...t, ...patch(t) } : t))
  }

  function removeThread(id: string) {
    staleIds.delete(id)
    threads.value = threads.value.filter((t) => t.id !== id)
    drafts.value = withoutThread(drafts.value, id)
    if (listDetails.value[id]) {
      const { [id]: _gone, ...rest } = listDetails.value
      listDetails.value = rest
    }
    if (openCluster.value?.includes(id)) {
      const left = openCluster.value.filter((other) => other !== id)
      openCluster.value = left.length > 0 ? left : null
    }
  }

  async function fetchThread(client: ThreadApi, id: string): Promise<ThreadDetail> {
    const started = ++clock
    const thread = await client.getThread(id)
    const local = threads.value.find((t) => t.id === id)
    if (!local || (placedAt.get(id) ?? 0) <= started) return thread
    const { anchor, pageUrl, pagePath, viewport, size, element } = local
    return {
      ...thread,
      anchor,
      pageUrl,
      pagePath,
      viewport,
      size,
      element: { ...thread.element, ...element },
    }
  }

  function keepSeen(ids: Set<string>) {
    if (projectKey && !stopped) seenMap.value = pruneSeen(projectKey, ids)
  }

  function seen(id: string, lastActivityAt: number) {
    if (stopped) return
    if (projectKey) markSeen(projectKey, id, lastActivityAt)
    seenMap.value = { ...seenMap.value, [id]: lastActivityAt }
  }

  function show(thread: ThreadDetail) {
    openDetail.value = thread
    staleIds.delete(thread.id)
    if (listDetails.value[thread.id]) {
      listDetails.value = { ...listDetails.value, [thread.id]: thread }
    }
    drafts.value = pruneEditing(
      drafts.value,
      thread.id,
      thread.comments.map((c) => c.id),
    )
    upsertSummary(thread)
    seen(thread.id, thread.lastActivityAt)
  }

  function setIdentity(person: { id: string; name: string }) {
    setName(person.name)
    name.value = person.name
    me.value = { id: person.id, name: person.name }
  }

  function rememberName(authorName: string | null | undefined) {
    if (stopped || !authorName || name.value !== null) return
    setName(authorName)
    name.value = authorName.trim()
  }

  function reset(focusId: string | null) {
    generation++
    openThreadId.value = null
    openCluster.value = null
    openDetail.value = null
    docked.value = null
    threadBusy.value = false
    threadError.value = null
    if (focusId) focusRequest.value = { kind: 'pin', id: focusId }
  }

  function notice(text: string) {
    clearTimeout(noticeTimer)
    noticeText.value = text
    noticeTimer = setTimeout(
      safe(() => {
        noticeTimer = undefined
        noticeText.value = null
      }),
      NOTICE_MS,
    )
  }

  function closeInBackground() {
    const hadFocus = focusInCard()
    reset(null)
    if (hadFocus) focusRequest.value = { kind: 'toolbar' }
  }

  function closeGone(lostDraft: boolean) {
    closeInBackground()
    if (lostDraft) notice(DELETED_NOTICE)
  }

  function dropResolvedCard(): boolean {
    if (docked.value) return false
    const ids = openThreadId.value ? [openThreadId.value] : (openCluster.value ?? [])
    if (ids.length === 0) return false
    const resolved = ids.every(
      (id) => threads.value.find((t) => t.id === id)?.status === 'resolved',
    )
    if (!resolved) return false
    reset(null)
    return true
  }

  function closeList(returnFocus: boolean) {
    if (!listOpen.value) return
    listOpen.value = false
    listStatus.value = 'open'
    if (docked.value) reset(null)
    else dropResolvedCard()
    if (returnFocus) focusRequest.value = { kind: 'comments' }
  }

  function backToList() {
    const id = openThreadId.value ?? openCluster.value?.[0] ?? null
    if (!id || !docked.value) return
    reset(id)
  }

  function close() {
    const focusId = openThreadId.value ?? openCluster.value?.[0] ?? null
    if (!focusId) return
    reset(focusId)
  }

  async function load(id: string, gen: number) {
    if (!api) return
    try {
      const thread = await fetchThread(api, id)
      if (stopped) return
      if (gen !== generation) {
        upsertSummary(thread)
        return
      }
      show(thread)
    } catch (e) {
      if (stopped) return
      if (isMissing(e)) {
        removeThread(id)
        if (gen === generation && openThreadId.value === id) reset(null)
        return
      }
      if (gen === generation) threadError.value = LOAD_ERROR
    }
  }

  function open(id: string, preloaded?: ThreadDetail, dock: Docked = null) {
    generation++
    cardFocus.value++
    if (openCluster.value && !openCluster.value.includes(id)) openCluster.value = null
    openThreadId.value = id
    docked.value = dock
    openDetail.value = preloaded ?? listDetails.value[id] ?? null
    threadBusy.value = false
    threadError.value = null
    if (preloaded) {
      show(preloaded)
      return
    }
    load(id, generation).catch(report)
  }

  function openList(ids: string[]) {
    generation++
    cardFocus.value++
    openCluster.value = ids
    openThreadId.value = null
    openDetail.value = null
    docked.value = null
    threadBusy.value = false
    threadError.value = null
    listFailed.value = []
    for (const id of ids) fetchListItem(id)
  }

  function inOpenCluster(id: string): boolean {
    return !!openCluster.value?.includes(id)
  }

  function fetchListItem(id: string) {
    if (!api || fetching.has(id)) return
    fetching.add(id)
    listFailed.value = listFailed.value.filter((other) => other !== id)
    fetchThread(api, id)
      .then(
        (thread) => {
          if (stopped) return
          staleIds.delete(id)
          upsertSummary(thread)
          if (inOpenCluster(id) || listDetails.value[id]) {
            listDetails.value = { ...listDetails.value, [id]: thread }
          }
        },
        (e) => {
          if (stopped) return
          if (isMissing(e)) removeThread(id)
          else if (inOpenCluster(id) && !listFailed.value.includes(id)) {
            listFailed.value = [...listFailed.value, id]
          }
        },
      )
      .catch(report)
      .finally(() => fetching.delete(id))
  }

  function refetchShown(missing: boolean) {
    if (openThreadId.value) return
    for (const id of openCluster.value ?? []) {
      if (staleIds.has(id) || (missing && !listDetails.value[id])) fetchListItem(id)
    }
  }

  async function recover(error: unknown, id: string, gen: number) {
    if (!api || (!isMissing(error) && !isRace(error))) {
      threadError.value = saveErrorText(error)
      return
    }
    try {
      const thread = await fetchThread(api, id)
      if (stopped) return
      if (gen === generation) show(thread)
      else upsertSummary(thread)
    } catch (e) {
      if (stopped) return
      if (isMissing(e)) {
        removeThread(id)
        if (gen === generation) reset(null)
      } else if (gen === generation) {
        threadError.value = saveErrorText(e)
      }
    }
  }

  async function act<T>(
    run: (client: ThreadApi, id: string) => Promise<T>,
    apply: (result: T, id: string, current: boolean) => void,
  ): Promise<boolean> {
    const id = openThreadId.value
    if (!id || !api || threadBusy.value) return false
    const gen = generation
    threadBusy.value = true
    threadError.value = null
    begin(id)
    try {
      const result = await run(api, id)
      if (stopped) return false
      apply(result, id, gen === generation && openThreadId.value === id)
      return true
    } catch (e) {
      if (stopped) return false
      if (gen === generation) await recover(e, id, gen).catch(report)
      else if (!isRace(e)) notice(isMissing(e) ? DELETED_NOTICE : saveErrorText(e))
      return false
    } finally {
      end(id)
      if (!stopped && gen === generation) threadBusy.value = false
    }
  }

  function updateDetail(id: string, change: (thread: ThreadDetail) => ThreadDetail) {
    const current = openDetail.value
    if (current?.id === id) openDetail.value = change(current)
  }

  async function movePin(id: string, el: Element | null, x: number, y: number): Promise<boolean> {
    const before = threads.value.find((t) => t.id === id)
    if (!before || !api || stopped) return false
    const target = el && anchorTarget(el)
    const anchor = target
      ? buildAnchor(target, x, y)
      : { selector: '', text: '', offsetX: 0, offsetY: 0, spot: spotAt(x, y) }
    const input: MoveThreadInput = {
      anchor: { ...anchor, spot: anchor.spot ?? spotAt(x, y) },
      element: target ? buildRecord(target) : { text: '', values: {}, markup: '' },
      pageUrl: pageUrlFor(location.href),
      viewport: { width: innerWidth, height: innerHeight },
    }
    const turn = (moves.get(id) ?? 0) + 1
    moves.set(id, turn)
    placedAt.set(id, Number.POSITIVE_INFINITY)
    const { text, values } = input.element
    patchSummary(id, () => ({
      anchor: input.anchor,
      element: { text, values },
      pageUrl: input.pageUrl,
      pagePath: pathOf(input.pageUrl),
    }))
    begin(id)
    try {
      const saved = await api.move(id, input)
      if (stopped || moves.get(id) !== turn) return true
      const { anchor: placed, element, pageUrl, pagePath, viewport, size } = saved
      const place = { anchor: placed, pageUrl, pagePath, viewport, size }
      patchSummary(id, () => ({
        ...place,
        element: { text: element.text, values: element.values },
      }))
      updateDetail(id, (thread) => ({ ...thread, ...place, element }))
      return true
    } catch (e) {
      if (stopped || moves.get(id) !== turn) return false
      if (isMissing(e)) {
        removeThread(id)
        if (openThreadId.value === id) reset(null)
        notice(DELETED_NOTICE)
        return false
      }
      const { anchor: old, element, pageUrl, pagePath } = before
      patchSummary(id, () => ({ anchor: old, element, pageUrl, pagePath }))
      notice(saveErrorText(e))
      return false
    } finally {
      end(id)
      if (moves.get(id) === turn) placedAt.set(id, clock)
    }
  }

  async function showMissed(id: string, sentId: string) {
    const known = openDetail.value?.id === id ? openDetail.value.comments.length : 0
    const gen = generation
    const client = api
    if (!client) return
    try {
      const thread = await fetchThread(client, id)
      if (stopped || gen !== generation) return
      const complete = thread.comments.some((c) => c.id === sentId)
      if (complete && thread.comments.length > known) show(thread)
    } catch (e) {
      if (!(e instanceof ApiError)) report(e)
    }
  }

  function setReactions(
    id: string,
    commentId: string,
    change: (list: Comment['reactions']) => Comment['reactions'],
  ) {
    updateDetail(id, (thread) => ({
      ...thread,
      comments: thread.comments.map((c) =>
        c.id === commentId ? { ...c, reactions: change(c.reactions) } : c,
      ),
    }))
  }

  return {
    mode,
    listOpen,
    listStatus,
    docked,
    seenMap,
    draft,
    composerText,
    setComposerText(patch: Partial<ComposerText>) {
      composerText.value = { ...composerText.value, ...patch }
    },
    threads,
    openThreadId,
    name,
    me,
    saving,
    saveError,
    focusRequest,
    path,
    stateKey: currentState,
    booted: signal(false),
    reviewCode: signal(''),
    error,
    notice: noticeText,
    cardFocus,
    project: signal<BootResponse['project'] | null>(null),
    openCluster,
    openDetail,
    listDetails,
    listFailed,
    drafts,
    retryListItem(id: string) {
      if (inOpenCluster(id)) fetchListItem(id)
    },
    setReply(threadId: string, text: string) {
      drafts.value = withReply(drafts.value, threadId, text)
    },
    setEditing(threadId: string, editing: ThreadDraft['editing']) {
      drafts.value = withEditing(drafts.value, threadId, editing)
    },
    threadBusy,
    threadError,
    attach(client: ThreadApi, version: string | null, key = '') {
      api = client
      deployVersion = version
      projectKey = key
      seenMap.value = key ? readSeen(key) : {}
    },
    linked,
    goTo(id: string) {
      reset(null)
      linked.value = id
    },
    async openLink(id: string): Promise<void> {
      if (!api) return
      if (!threads.value.some((t) => t.id === id)) {
        try {
          const thread = await fetchThread(api, id)
          if (stopped) return
          upsertSummary(thread)
        } catch (e) {
          if (!stopped) notice(isMissing(e) ? DELETED_NOTICE : LOAD_ERROR)
          return
        }
      }
      linked.value = id
    },
    placing,
    dragCancel,
    movePin,
    pinsHidden,
    togglePins() {
      dragCancel.current?.()
      pinsHidden.value = !pinsHidden.value || mode.value === 'comment'
      if (mode.value === 'comment') {
        mode.value = 'idle'
        placing.value = null
      }
      if (pinsHidden.value && !docked.value) reset(null)
    },
    startPlacing(id: string) {
      pinsHidden.value = false
      reset(null)
      closeList(false)
      placing.value = id
      mode.value = 'comment'
    },
    toggleMode() {
      placing.value = null
      if (saving.value && mode.value !== 'comment') return
      pinsHidden.value = false
      mode.value = mode.value === 'comment' ? 'idle' : 'comment'
      if (mode.value === 'comment') {
        reset(null)
        closeList(false)
      }
    },
    leaveMode() {
      placing.value = null
      mode.value = 'idle'
    },
    toggleList() {
      if (listOpen.value) closeList(true)
      else listOpen.value = true
    },
    closeList(returnFocus = true) {
      closeList(returnFocus)
    },
    setListStatus(status: ListStatus) {
      listStatus.value = status
      if (status === 'open' && dropResolvedCard()) focusRequest.value = { kind: 'comments' }
    },
    openFromList(id: string, where: 'page' | Exclude<Docked, null>) {
      if (mode.value === 'comment') return
      pinsHidden.value = false
      openCluster.value = null
      open(id, undefined, where === 'page' ? null : where)
    },
    openClusterDocked(ids: string[]) {
      if (mode.value === 'comment' || ids.length === 0) return
      openList(ids)
      docked.value = 'sheet'
    },
    backToList,
    escape(): boolean {
      if (mode.value === 'comment') return false
      if (docked.value) {
        backToList()
        return true
      }
      if (openThreadId.value || openCluster.value) {
        close()
        return true
      }
      if (!listOpen.value) return false
      closeList(true)
      return true
    },
    pageClicked() {
      if (mode.value === 'comment') return
      const { body, name: typedName } = composerText.value
      if (draft.value && !saving.value && body.trim() === '' && typedName.trim() === '') {
        draft.value = null
        saveError.value = null
      }
      if (!docked.value && (openThreadId.value || openCluster.value)) reset(null)
    },
    pruneSeen() {
      keepSeen(new Set(threads.value.map((t) => t.id)))
    },
    async refresh(): Promise<void> {
      const client = api
      if (!client || stopped) return
      const started = ++clock
      const newer = newerThan(started)
      const list = await client.listThreads('all')
      if (stopped) return
      const capped = list.length >= LIST_LIMIT
      const before = threads.value
      const next = mergeThreads(before, list, newer, capped)
      const live = new Set(next.map((t) => t.id))
      const previous = new Map(before.map((t) => [t.id, t]))
      const changed = next
        .filter((t) => {
          const old = previous.get(t.id)
          return !!old && summaryKey(old) !== summaryKey(t)
        })
        .map((t) => t.id)
      const gone = new Set(before.filter((t) => !live.has(t.id)).map((t) => t.id))
      let nextDrafts = drafts.value
      for (const id of Object.keys(nextDrafts)) {
        if (gone.has(id) || (!capped && !live.has(id))) nextDrafts = withoutThread(nextDrafts, id)
      }
      const cluster = openCluster.value?.filter((id) => live.has(id)) ?? null
      const nextDetails = Object.fromEntries(
        Object.entries(listDetails.value).filter(([id]) => live.has(id)),
      )
      const openId = openThreadId.value
      const openGone = !!openId && gone.has(openId)
      const lostDraft = openGone && hasDraft(drafts.value[openId])
      const detailsKept = Object.keys(nextDetails).length === Object.keys(listDetails.value).length
      batch(() => {
        threads.value = next
        drafts.value = nextDrafts
        if (!detailsKept) listDetails.value = nextDetails
        if (openCluster.value) openCluster.value = cluster?.length ? cluster : null
        if (!capped) keepSeen(live)
      })
      for (const id of gone) staleIds.delete(id)
      for (const id of changed) if (nextDetails[id]) staleIds.add(id)
      if (openGone) {
        closeGone(lostDraft)
        return
      }
      if (!openId) {
        refetchShown(false)
        return
      }
      if (newer(openId)) return
      const gen = generation
      const draftBefore = hasDraft(drafts.value[openId])
      let thread: ThreadDetail
      try {
        thread = await fetchThread(client, openId)
      } catch (e) {
        if (stopped) return
        if (!isMissing(e)) throw e
        const current = gen === generation && openThreadId.value === openId
        const lost = current && (draftBefore || hasDraft(drafts.value[openId]))
        removeThread(openId)
        if (current) closeGone(lost)
        return
      }
      if (stopped || gen !== generation || openThreadId.value !== openId || newer(openId)) return
      show(thread)
    },
    routeChanged() {
      path.value = currentPath()
      currentState.value = stateKey(location.href)
      if (openThreadId.value || openCluster.value) closeInBackground()
    },
    stop() {
      stopped = true
      api = null
      clearTimeout(noticeTimer)
      noticeTimer = undefined
      staleIds.clear()
      fetching.clear()
    },
    isStale(id: string): boolean {
      return staleIds.has(id)
    },
    pick(el: Element | null, x: number, y: number) {
      const moving = placing.value
      if (moving) {
        placing.value = null
        mode.value = 'idle'
        movePin(moving, el, x, y).catch(report)
        openCluster.value = null
        open(moving)
        return
      }
      if (saving.value || !el) return
      mode.value = 'idle'
      const target = anchorTarget(el)
      saveError.value = null
      if (!draft.value) composerText.value = EMPTY_COMPOSER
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
      composerText.value = EMPTY_COMPOSER
      saveError.value = null
      focusRequest.value = { kind: 'launcher' }
    },
    open(id: string) {
      open(id)
    },
    close,
    back() {
      if (!openCluster.value || !openThreadId.value) return
      const thread = openDetail.value
      if (thread) listDetails.value = { ...listDetails.value, [thread.id]: thread }
      generation++
      cardFocus.value++
      openThreadId.value = null
      openDetail.value = null
      threadBusy.value = false
      threadError.value = null
      refetchShown(true)
    },
    pinClick(ids: string[]) {
      if (mode.value === 'comment' || ids.length === 0) return
      if (ids.length === 1) {
        if (openThreadId.value === ids[0]) {
          close()
          return
        }
        openCluster.value = null
        open(ids[0])
        return
      }
      if (openCluster.value && sameIds(openCluster.value, ids)) close()
      else openList(ids)
    },
    reply(body: string, authorName: string) {
      if (!validBody(body) || !validName(authorName)) return Promise.resolve(false)
      return act(
        (client, id) => client.reply(id, body.trim(), authorName.trim()),
        (comment, id, current) => {
          rememberName(authorName)
          drafts.value = afterReplySent(drafts.value, id, body)
          if (comment.mine) me.value = { id: comment.author.id, name: comment.author.name }
          patchSummary(id, (t) => ({
            commentCount: t.commentCount + 1,
            lastActivityAt: comment.createdAt,
            latestComment: previewOf(comment),
          }))
          seen(id, comment.createdAt)
          if (!current) return
          updateDetail(id, (thread) => ({
            ...thread,
            commentCount: thread.commentCount + 1,
            lastActivityAt: comment.createdAt,
            comments: [...thread.comments, comment],
            events: [
              ...thread.events,
              {
                id: `local-${comment.id}`,
                type: 'replied',
                actor: comment.author,
                createdAt: comment.createdAt,
              },
            ],
          }))
          showMissed(id, comment.id).catch(report)
        },
      )
    },
    editComment(commentId: string, body: string) {
      if (!validBody(body)) return Promise.resolve(false)
      return act(
        (client) => client.editComment(commentId, body.trim()),
        (comment, id, current) => {
          const at = comment.editedAt ?? Date.now()
          drafts.value = afterEditSaved(drafts.value, id, commentId, body)
          patchSummary(id, () => ({ lastActivityAt: at }))
          seen(id, at)
          if (!current) return
          updateDetail(id, (thread) => ({
            ...thread,
            lastActivityAt: at,
            comments: thread.comments.map((c) => (c.id === commentId ? comment : c)),
            events: [
              ...thread.events,
              {
                id: `local-edit-${commentId}-${at}`,
                type: 'edited',
                actor: comment.author,
                createdAt: at,
              },
            ],
          }))
        },
      )
    },
    deleteComment(commentId: string) {
      return act(
        async (client, id) => {
          await client.deleteComment(commentId)
          if (stopped) return null
          return fetchThread(client, id).catch((e) => (isMissing(e) ? 'gone' : null))
        },
        (thread, id, current) => {
          if (thread === 'gone') {
            removeThread(id)
            if (!current) return
            reset(null)
            focusRequest.value = { kind: 'launcher' }
            return
          }
          if (thread) {
            if (current) show(thread)
            else upsertSummary(thread)
            return
          }
          const at = Date.now()
          patchSummary(id, (t) => ({
            commentCount: Math.max(0, t.commentCount - 1),
            lastActivityAt: at,
          }))
          seen(id, at)
          if (current) {
            updateDetail(id, (t) => ({
              ...t,
              commentCount: Math.max(0, t.commentCount - 1),
              lastActivityAt: at,
              comments: t.comments.filter((c) => c.id !== commentId),
            }))
          }
        },
      )
    },
    deleteThread() {
      return act(
        (client, id) => client.deleteThread(id),
        (_, id, current) => {
          removeThread(id)
          if (!current) return
          reset(null)
          focusRequest.value = { kind: 'launcher' }
        },
      )
    },
    resolve(authorName: string | null) {
      return act(
        (client, id) => client.resolve(id, authorName?.trim() || undefined),
        (thread, _id, current) => {
          rememberName(authorName)
          if (thread.resolvedBy)
            me.value ??= { id: thread.resolvedBy.id, name: thread.resolvedBy.name }
          upsertSummary(thread)
          seen(thread.id, thread.lastActivityAt)
          if (current) reset(thread.id)
        },
      )
    },
    reopen(authorName: string | null) {
      return act(
        (client, id) => client.reopen(id, authorName?.trim() || undefined),
        (thread, _id, current) => {
          rememberName(authorName)
          if (current) show(thread)
          else upsertSummary(thread)
        },
      )
    },
    async react(
      commentId: string,
      emoji: ReactionEmoji,
      authorName: string | null,
    ): Promise<boolean> {
      const id = openThreadId.value
      const comment = openDetail.value?.comments.find((c) => c.id === commentId)
      const key = `${commentId} ${emoji}`
      if (!api || !id || !comment || reacting.has(key)) return false
      const before = comment.reactions
      const on = !before.find((r) => r.emoji === emoji)?.mine
      const label = authorName?.trim() || name.value || me.value?.name || ''
      if (on && !label) return false
      const gen = generation
      reacting.add(key)
      begin(id)
      threadError.value = null
      setReactions(id, commentId, (list) => toggleReaction(list, emoji, on, label))
      try {
        const result = await api.react(commentId, emoji, on, on ? label : undefined)
        if (stopped) return false
        rememberName(authorName)
        if (gen === generation) {
          setReactions(id, commentId, (list) => mergeReaction(list, result.reactions, emoji))
          const thread = openDetail.value
          if (thread?.id === id) seen(id, thread.lastActivityAt)
        }
        return true
      } catch (e) {
        if (!stopped && gen === generation) {
          setReactions(id, commentId, (list) => mergeReaction(list, before, emoji))
          await recover(e, id, gen).catch(report)
        }
        return false
      } finally {
        reacting.delete(key)
        end(id)
      }
    },
    async refreshSpot(id: string, spot: Spot): Promise<void> {
      const anchor = threads.value.find((t) => t.id === id)?.anchor
      if (!api || !anchor || stopped) return
      const { selector, offsetX, offsetY } = anchor
      try {
        await api.refreshSpot(id, { spot, was: { selector, offsetX, offsetY } })
      } catch (e) {
        if (!(e instanceof ApiError)) report(e)
        return
      }
      if (stopped) return
      patchSummary(id, (t) => (t.anchor === anchor ? { anchor: { ...anchor, spot } } : {}))
    },
    async rename(newName: string): Promise<string | null> {
      if (!api || !validName(newName)) return SAVE_ERROR
      try {
        const person = await api.rename(newName.trim())
        if (stopped) return null
        batch(() => {
          setIdentity(person)
          for (const t of threads.value) touch(t.id)
          threads.value = withPersonName(threads.value, person.id, person.name)
          openDetail.value = withPersonName(openDetail.value, person.id, person.name)
          listDetails.value = withPersonName(listDetails.value, person.id, person.name)
        })
        return null
      } catch (e) {
        return saveErrorText(e)
      }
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
        if (stopped) return false
        setIdentity(thread.createdBy)
        touch(thread.id)
        threads.value = [toSummary(thread), ...threads.value.filter((t) => t.id !== thread.id)]
        if (draft.value !== current) return true
        draft.value = null
        composerText.value = EMPTY_COMPOSER
        mode.value = 'idle'
        openCluster.value = null
        open(thread.id, thread)
        return true
      } catch (e) {
        if (!stopped && draft.value === current) saveError.value = saveErrorText(e)
        return false
      } finally {
        if (!stopped) saving.value = false
      }
    },
  }
}

export type State = ReturnType<typeof createState>

export const state = createState()
