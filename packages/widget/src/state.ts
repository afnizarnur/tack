import { batch, computed, signal } from '@preact/signals'
import type {
  Anchor,
  Comment,
  CommentPreview,
  ElementRecord,
  Me,
  MoveThreadInput,
  NewThreadInput,
  ReactionEmoji,
  Spot,
  ThreadDetail,
  ThreadSummary,
} from '@tack/shared'
import { anchorTarget, buildAnchor } from './anchor/build'
import { ApiError, type BootResponse, type createApi, LIST_LIMIT, type SignInSetup } from './api'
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
import { isSheet } from './layout'
import { takeReviewCode } from './loader-lib'
import { validName } from './name'
import { buildRecord } from './record'
import { cancelSignIn, openSignIn, type SignInFailure } from './sign-in'
import { spotAt } from './spot'
import { stateKey } from './state-key'
import {
  markSeen,
  pruneSeen,
  seen as readSeen,
  savedName,
  saveName,
  sessionKey,
  setSessionKey,
} from './storage'
import { mergeThreads, pathOf, report, safe } from './sync'
import { readTheme } from './theme'
import { mergeReaction, toggleReaction } from './thread'
import { MARKED_UNREAD } from './unread'

export type Mode = 'idle' | 'comment'

export type Draft = {
  /** Null for a comment on empty space, which keeps its spot on the page. */
  el: Element | null
  x: number
  y: number
  anchor: Anchor
  record: ElementRecord
  pageUrl: string
  viewport: NewThreadInput['viewport']
  theme: NewThreadInput['theme']
}

type ComposerText = { body: string }

const EMPTY_COMPOSER: ComposerText = { body: '' }

function anchorAt(target: Element | null, x: number, y: number): Anchor {
  if (target) return buildAnchor(target, x, y)
  return { selector: '', text: '', offsetX: 0, offsetY: 0, spot: spotAt(x, y) }
}

function recordOf(target: Element | null): ElementRecord {
  return target ? buildRecord(target) : { text: '', values: {}, markup: '' }
}

export type FocusRequest =
  | { kind: 'launcher' }
  | { kind: 'comments' }
  | { kind: 'toolbar' }
  | { kind: 'pin'; id: string }
  | null

export type ListStatus = 'open' | 'resolved'
export type ListView = { query: string; onlyMine: boolean; scroll: number }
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
  | 'boot'
  | 'startSession'
  | 'endSession'
  | 'startGuest'
  | 'renameGuest'
  | 'move'
  | 'refreshSpot'
>

const SAVE_ERROR = "Couldn't save. Try again."
export const BLOCKED = "You can't comment on this project."
const SIGN_IN_ENDED = 'Your sign-in ended. Sign in again to post.'
const NAME_NEEDED = 'Type your name to post.'
const NAME_ERROR = "Couldn't save your name. Try again."
const SIGN_IN_ERROR = "Couldn't sign in. Try again."
const SIGN_IN_FAILURES: Record<SignInFailure, string | null> = {
  blocked: 'Your browser blocked the sign-in window. Allow pop-ups for this page and try again.',
  insecure: 'Sign-in needs a secure (https) address.',
  failed: SIGN_IN_ERROR,
  cancelled: null,
  replaced: null,
}
const TOO_MANY = 'Too many changes at once. Try again in a minute.'
const LOAD_ERROR = "Couldn't load this thread. Try again."
const TOO_LARGE = 'This element is too large to comment on. Try a smaller one inside it.'
export const DELETED_NOTICE = 'That comment was deleted.'
export const NOTICE_MS = 6000
const MAX_REQUEST = 60000
const MAX_BODY = 5000
const MAX_URL = 2000
const MAX_USER_AGENT = 512

export function saveErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return SAVE_ERROR
  if (error.code === 'sign_in_required') return SIGN_IN_ENDED
  if (error.code === 'blocked') return BLOCKED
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
  if (error.status === 429) return TOO_MANY
  return SAVE_ERROR
}

export function currentPath(): string {
  return pathOf(location.href)
}

export function validBody(body: string): boolean {
  const length = body.trim().length
  return length >= 1 && length <= MAX_BODY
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
  const me = signal<Me | null>(null)
  const canWrite = computed(() => me.value !== null && !me.value.isBlocked)
  const signIn = signal<SignInSetup>('ready')
  const signingIn = signal(false)
  const signInError = signal<string | null>(null)
  const guestName = signal(savedName())
  const needsName = computed(() => signIn.value === 'guest' && !me.value)
  const saving = signal(false)
  const saveError = signal<string | null>(null)
  const focusRequest = signal<FocusRequest>(null)
  const path = signal(currentPath())
  const currentState = signal(stateKey(location.href))
  const error = signal<string | null>(null)
  const noticeText = signal<string | null>(null)
  const cardFocus = signal(0)
  // What the list showed when a thread took its place on a phone, for the next time it opens.
  let listKept: ListView | null = null
  const linked = signal<string | null>(null)
  const pinsHidden = signal(false)
  const moves = new Map<string, number>()
  const placedAt = new Map<string, number>()
  const dragCancel: { current: (() => boolean) | null } = { current: null }
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  // For the demo: the thread its page opened by itself, until the visitor uses or closes it.
  let peeked: string | null = null
  let mayPeek = true
  const peeks = signal(0)
  let stopped = false
  let api: ThreadApi | null = null
  let deployVersion: string | null = null
  let projectKey = ''
  let apiBase = ''
  let signInTurn = 0
  let joining: Promise<boolean> | null = null
  let shownKey: string | null = null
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
    // A save that ends after the thread was marked as unread and closed must not undo the mark.
    if (seenMap.value[id] === MARKED_UNREAD && openThreadId.value !== id) return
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
    if (peeked !== thread.id) seen(thread.id, thread.lastActivityAt)
  }

  function applyBoot(res: BootResponse, askedWith: string | null) {
    signIn.value = res.signIn
    if (sessionKey(projectKey) !== askedWith) return
    me.value = res.me ?? null
    shownKey = me.value ? askedWith : null
    if (!me.value && askedWith) setSessionKey(projectKey, null)
  }

  function errorText(error: unknown): string {
    const forgotten = error instanceof ApiError && error.code === 'sign_in_required'
    return forgotten && signIn.value === 'guest' ? NAME_NEEDED : saveErrorText(error)
  }

  const samePerson = () => sessionKey(projectKey) === shownKey

  function mayWrite(): boolean {
    if (samePerson()) return canWrite.value
    reloadMe().catch(report)
    return false
  }

  async function reloadMe(): Promise<void> {
    if (!api || stopped) return
    const askedWith = sessionKey(projectKey)
    if (askedWith !== shownKey) me.value = null
    try {
      const res = await api.boot()
      if (!stopped) applyBoot(res, askedWith)
    } catch (e) {
      if (!(e instanceof ApiError)) report(e)
    }
  }

  function noteAccess(error: unknown) {
    if (!(error instanceof ApiError) || error.status !== 403) return
    if (error.code === 'sign_in_required') reloadMe().catch(report)
    else if (error.code === 'blocked' && me.value) me.value = { ...me.value, isBlocked: true }
  }

  async function showAsMe(): Promise<void> {
    listDetails.value = {}
    try {
      await refresh()
    } catch (e) {
      if (!(e instanceof ApiError)) report(e)
    }
    if (!stopped) refetchShown(true)
  }

  function enter(started: { sessionKey: string; me: Me }) {
    setSessionKey(projectKey, started.sessionKey)
    me.value = started.me
    shownKey = started.sessionKey
    threadError.value = null
    saveError.value = null
  }

  function nameFailed(error: unknown): false {
    if (!(error instanceof ApiError)) report(error)
    noteAccess(error)
    const known =
      error instanceof ApiError && (error.status === 429 || error.code === 'origin_not_allowed')
    if (!stopped) signInError.value = known ? errorText(error) : NAME_ERROR
    return false
  }

  async function becomeGuest(): Promise<boolean> {
    const client = api
    if (!client || stopped || !needsName.value) return false
    // Another tab can have done it first, and would lose its guest to a second one.
    if (sessionKey(projectKey)) {
      await reloadMe()
      if (stopped || me.value) return canWrite.value
      if (sessionKey(projectKey)) return nameFailed(new ApiError(0, 'network'))
    }
    const name = guestName.value.trim()
    if (!validName(name)) return false
    signInError.value = null
    try {
      const started = await client.startGuest(name)
      if (stopped) return false
      saveName(name)
      batch(() => enter(started))
    } catch (e) {
      return nameFailed(e)
    }
    // Not waited for, so the comment goes out at once.
    showAsMe().catch(report)
    return true
  }

  /** Saves the typed name, once however often it is asked. */
  function join(): Promise<boolean> {
    joining ??= becomeGuest().finally(() => {
      joining = null
    })
    return joining
  }

  async function rename(input: string): Promise<boolean> {
    const name = input.trim()
    if (!api || stopped || !validName(name) || !me.value?.guest || !mayWrite()) return false
    signInError.value = null
    try {
      const renamed = await api.renameGuest(name)
      if (stopped) return false
      saveName(name)
      me.value = renamed
      guestName.value = name
    } catch (e) {
      return nameFailed(e)
    }
    showAsMe().catch(report)
    return true
  }

  async function startSignIn(): Promise<boolean> {
    const client = api
    if (!client || stopped) return false
    const turn = ++signInTurn
    signInError.value = null
    signingIn.value = true
    const fail = (text: string | null) => {
      if (stopped || turn !== signInTurn) return false
      signingIn.value = false
      signInError.value = text
      return false
    }
    const result = await openSignIn({ apiBase, projectKey })
    if (!result.ok) return fail(SIGN_IN_FAILURES[result.reason])
    try {
      const { code, secret } = result
      const started = await client.startSession({ code, secret })
      if (stopped) return false
      batch(() => {
        enter(started)
        if (turn === signInTurn) signingIn.value = false
      })
    } catch (e) {
      if (!(e instanceof ApiError)) report(e)
      return fail(SIGN_IN_ERROR)
    }
    await showAsMe()
    return true
  }

  async function signOut(): Promise<void> {
    const ended = api?.endSession()
    setSessionKey(projectKey, null)
    shownKey = null
    me.value = null
    try {
      await ended
    } catch (e) {
      if (!(e instanceof ApiError)) report(e)
    }
    if (!stopped) await showAsMe()
  }

  function endPeek() {
    peeked = null
    mayPeek = false
  }

  function reset(focusId: string | null) {
    endPeek()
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
    reset(peeked && !focusInCard() ? null : focusId)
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
    endPeek()
    cardFocus.value++
    showThread(id, preloaded, dock)
  }

  function showThread(id: string, preloaded?: ThreadDetail, dock: Docked = null) {
    generation++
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
    endPeek()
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
    noteAccess(error)
    if (!api || (!isMissing(error) && !isRace(error))) {
      threadError.value = errorText(error)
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
        threadError.value = errorText(e)
      }
    }
  }

  async function act<T>(
    run: (client: ThreadApi, id: string) => Promise<T>,
    apply: (result: T, id: string, current: boolean) => void,
  ): Promise<boolean> {
    const id = openThreadId.value
    if (!id || !api || threadBusy.value || !mayWrite()) return false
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
      else if (!isRace(e)) {
        noteAccess(e)
        notice(isMissing(e) ? DELETED_NOTICE : errorText(e))
      }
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
    if (!before || !api || stopped || !mayWrite()) return false
    const target = el && anchorTarget(el)
    const anchor = anchorAt(target, x, y)
    const input: MoveThreadInput = {
      anchor: { ...anchor, spot: anchor.spot ?? spotAt(x, y) },
      element: recordOf(target),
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
      noteAccess(e)
      const { anchor: old, element, pageUrl, pagePath } = before
      patchSummary(id, () => ({ anchor: old, element, pageUrl, pagePath }))
      notice(errorText(e))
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

  async function refresh(): Promise<void> {
    const client = api
    if (!client || stopped) return
    if (!samePerson() || me.value?.isBlocked) await reloadMe()
    if (stopped) return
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
    me,
    canWrite,
    signIn,
    signingIn,
    signInError,
    startSignIn,
    signOut,
    guestName,
    needsName,
    join,
    rename,
    reloadMe,
    applyBoot,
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
    theme: readTheme({}),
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
    attach(client: ThreadApi, version: string | null, key = '', base = '') {
      api = client
      apiBase = base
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
    dragCancel,
    movePin,
    pinsHidden,
    togglePins() {
      dragCancel.current?.()
      pinsHidden.value = !pinsHidden.value || mode.value === 'comment'
      if (mode.value === 'comment') mode.value = 'idle'
      if (pinsHidden.value && !docked.value) reset(null)
    },
    toggleMode() {
      if (saving.value && mode.value !== 'comment') return
      pinsHidden.value = false
      mode.value = mode.value === 'comment' ? 'idle' : 'comment'
      if (mode.value === 'comment') {
        reset(null)
        closeList(false)
      }
    },
    leaveMode() {
      mode.value = 'idle'
    },
    toggleList() {
      if (listOpen.value) {
        closeList(true)
        return
      }
      // Only one sheet fits on a narrow screen, so the list takes the card's place.
      if (isSheet(innerWidth)) reset(null)
      listOpen.value = true
    },
    keepList(view: ListView) {
      listKept = view
    },
    takeList(): ListView | null {
      const kept = listKept
      listKept = null
      return kept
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
      if (draft.value && !saving.value && composerText.value.body.trim() === '') {
        draft.value = null
        saveError.value = null
      }
      if (docked.value || !(openThreadId.value || openCluster.value)) return
      const wasPeeked = peeked !== null
      reset(null)
      mayPeek = wasPeeked
    },
    pruneSeen() {
      keepSeen(new Set(threads.value.map((t) => t.id)))
    },
    refresh,
    routeChanged() {
      path.value = currentPath()
      currentState.value = stateKey(location.href)
      if (openThreadId.value || openCluster.value) closeInBackground()
    },
    stop() {
      stopped = true
      cancelSignIn()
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
      if (saving.value) return
      mode.value = 'idle'
      const target = el && anchorTarget(el)
      saveError.value = null
      if (!draft.value) composerText.value = EMPTY_COMPOSER
      draft.value = {
        el: target,
        x,
        y,
        anchor: anchorAt(target, x, y),
        record: recordOf(target),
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
    peeks,
    isPeeking: () => peeked !== null,
    peek(id: string): boolean {
      const found = threads.value.some((t) => t.id === id && t.status === 'open')
      if (!found || !mayPeek || listOpen.value) return false
      if (openThreadId.value === id) return true
      peeked = id
      peeks.value++
      showThread(id)
      return true
    },
    markUnread() {
      const id = openThreadId.value
      if (!id) return
      seen(id, MARKED_UNREAD)
      close()
    },
    usePeeked() {
      const id = peeked
      if (!id) return
      endPeek()
      const thread = openDetail.value
      if (thread?.id === id) seen(id, thread.lastActivityAt)
    },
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
    async reply(body: string): Promise<boolean> {
      if (!validBody(body)) return false
      const asked = openThreadId.value
      if (needsName.value && !(await join())) return false
      if (openThreadId.value !== asked) return false
      return act(
        (client, id) => client.reply(id, body.trim()),
        (comment, id, current) => {
          drafts.value = afterReplySent(drafts.value, id, body)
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
    resolve() {
      return act(
        (client, id) => client.resolve(id),
        (thread, _id, current) => {
          upsertSummary(thread)
          seen(thread.id, thread.lastActivityAt)
          if (current) reset(thread.id)
        },
      )
    },
    reopen() {
      return act(
        (client, id) => client.reopen(id),
        (thread, _id, current) => {
          if (current) show(thread)
          else upsertSummary(thread)
        },
      )
    },
    async react(commentId: string, emoji: ReactionEmoji): Promise<boolean> {
      const id = openThreadId.value
      const comment = openDetail.value?.comments.find((c) => c.id === commentId)
      const key = `${commentId} ${emoji}`
      const person = me.value
      if (!api || !id || !comment || !person || reacting.has(key) || !mayWrite()) return false
      const before = comment.reactions
      const on = !before.find((r) => r.emoji === emoji)?.mine
      const gen = generation
      reacting.add(key)
      begin(id)
      threadError.value = null
      setReactions(id, commentId, (list) => toggleReaction(list, emoji, on, person.name))
      try {
        const result = await api.react(commentId, emoji, on)
        if (stopped) return false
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
      if (!api || !anchor || stopped || !canWrite.value || !samePerson()) return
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
    async submitDraft(body: string): Promise<boolean> {
      const current = draft.value
      if (!current || !api || saving.value || !validBody(body)) return false
      if (needsName.value) {
        saving.value = true
        const joined = await join()
        if (stopped) return false
        saving.value = false
        if (!joined || draft.value !== current) return false
      }
      if (!mayWrite()) return false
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
        noteAccess(e)
        if (!stopped && draft.value === current) saveError.value = errorText(e)
        return false
      } finally {
        if (!stopped) saving.value = false
      }
    },
  }
}

export type State = ReturnType<typeof createState>

export const state = createState()
