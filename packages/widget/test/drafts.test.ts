import { describe, expect, it } from 'vitest'
import {
  afterEditSaved,
  afterReplySent,
  draftFor,
  pruneEditing,
  withEditing,
  withoutThread,
  withReply,
} from '../src/drafts'

describe('drafts', () => {
  it('keeps a reply and an edit per thread', () => {
    let d = withReply({}, 't1', 'Hello')
    d = withEditing(d, 't2', { commentId: 'c1', text: 'Fixed' })
    expect(draftFor(d, 't1')).toEqual({ reply: 'Hello', editing: null })
    expect(draftFor(d, 't2')).toEqual({ reply: '', editing: { commentId: 'c1', text: 'Fixed' } })
    expect(draftFor(d, 't3')).toEqual({ reply: '', editing: null })
  })

  it('drops a thread entry once it is empty', () => {
    const d = withReply(withReply({}, 't1', 'Hi'), 't1', '')
    expect(d).toEqual({})
  })

  it('clears a sent reply only when the field still holds that text', () => {
    const d = withReply({}, 't1', 'First')
    expect(afterReplySent(d, 't1', 'First')).toEqual({})
    const typedMore = withReply(d, 't1', 'First and more')
    expect(afterReplySent(typedMore, 't1', 'First')).toEqual(typedMore)
  })

  it('clears a saved edit only when it still matches', () => {
    const d = withEditing({}, 't1', { commentId: 'c1', text: 'New' })
    expect(afterEditSaved(d, 't1', 'c1', 'New')).toEqual({})
    expect(afterEditSaved(d, 't1', 'c1', 'Old')).toEqual(d)
    expect(afterEditSaved(d, 't1', 'c2', 'New')).toEqual(d)
  })

  it('forgets a deleted thread and an edit whose comment is gone', () => {
    let d = withReply({}, 't1', 'Hi')
    d = withEditing(d, 't1', { commentId: 'c9', text: 'x' })
    expect(pruneEditing(d, 't1', ['c1'])).toEqual({ t1: { reply: 'Hi', editing: null } })
    expect(pruneEditing(d, 't1', ['c9'])).toEqual(d)
    expect(withoutThread(d, 't1')).toEqual({})
  })
})
