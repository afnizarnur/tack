export type ThreadDraft = { reply: string; editing: { commentId: string; text: string } | null }
export type Drafts = Record<string, ThreadDraft>

const EMPTY: ThreadDraft = { reply: '', editing: null }

export function draftFor(drafts: Drafts, threadId: string): ThreadDraft {
  return drafts[threadId] ?? EMPTY
}

function store(drafts: Drafts, threadId: string, draft: ThreadDraft): Drafts {
  const { [threadId]: _old, ...rest } = drafts
  return draft.reply === '' && draft.editing === null ? rest : { ...rest, [threadId]: draft }
}

export function withReply(drafts: Drafts, threadId: string, reply: string): Drafts {
  return store(drafts, threadId, { ...draftFor(drafts, threadId), reply })
}

export function withEditing(
  drafts: Drafts,
  threadId: string,
  editing: ThreadDraft['editing'],
): Drafts {
  return store(drafts, threadId, { ...draftFor(drafts, threadId), editing })
}

export function afterReplySent(drafts: Drafts, threadId: string, sent: string): Drafts {
  return draftFor(drafts, threadId).reply === sent ? withReply(drafts, threadId, '') : drafts
}

export function afterEditSaved(
  drafts: Drafts,
  threadId: string,
  commentId: string,
  sent: string,
): Drafts {
  const editing = draftFor(drafts, threadId).editing
  return editing?.commentId === commentId && editing.text === sent
    ? withEditing(drafts, threadId, null)
    : drafts
}

export function withoutThread(drafts: Drafts, threadId: string): Drafts {
  return store(drafts, threadId, EMPTY)
}

export function pruneEditing(drafts: Drafts, threadId: string, commentIds: string[]): Drafts {
  const editing = draftFor(drafts, threadId).editing
  return editing && !commentIds.includes(editing.commentId)
    ? withEditing(drafts, threadId, null)
    : drafts
}
