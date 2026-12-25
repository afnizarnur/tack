import type { Comment } from '@tack/shared'
import { type ComponentChild, h, render } from 'preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Avatar } from '../src/people'
import { CommentRow } from '../src/ui/ThreadCard'

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(node: ComponentChild) {
  const root = document.createElement('div')
  document.body.append(root)
  render(node, root)
  return root
}

const agent = {
  id: 'tok1',
  name: 'Claude, for Rodrigo',
  isAgent: true,
  picture: null,
  signedIn: false,
  guest: false,
}
const now = new Date(2026, 11, 21, 12).getTime()

function comment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 'c1',
    threadId: 't1',
    author: agent,
    body: 'Done: the padding is 16px now.',
    createdAt: now - 5 * 60_000,
    editedAt: null,
    mine: false,
    reactions: [],
    ...overrides,
  }
}

describe('agent authors', () => {
  it('draws the avatar on the strong colour with a spark, not initials', () => {
    const root = mount(h(Avatar, { person: agent }))
    const avatar = root.querySelector('.avatar') as HTMLElement
    expect(avatar.classList.contains('agent')).toBe(true)
    expect(avatar.getAttribute('style') ?? '').not.toContain('background')
    expect(avatar.querySelector('svg.spark')).not.toBeNull()
    expect(avatar.textContent).toBe('')
  })

  it("shows an agent's comment with its name as sent and no Edit or Delete", () => {
    const root = mount(h(CommentRow, { comment: comment(), now }))
    expect(root.querySelector('.name')?.textContent).toBe('Claude, for Rodrigo')
    expect(root.querySelector('.avatar.agent .spark')).not.toBeNull()
    expect(root.querySelector('.comment-body')?.textContent).toBe('Done: the padding is 16px now.')
    expect(root.textContent).toContain('5m ago')
    const labels = Array.from(root.querySelectorAll('button'), (b) => b.getAttribute('aria-label'))
    expect(labels).toContain('Add reaction')
    expect(labels).not.toContain('Edit')
    expect(labels).not.toContain('Delete')
  })
})

describe('comment row', () => {
  it('renders markup as text and links only http and https', () => {
    const body =
      '<b>bold</b><img src=x onerror=alert(1)> see https://a.test/x and javascript:alert(1)'
    const root = mount(
      h(CommentRow, {
        comment: comment({
          body,
          author: { ...agent, isAgent: false, picture: null, signedIn: false, guest: false },
        }),
        now,
      }),
    )
    const text = root.querySelector('.comment-body') as HTMLElement
    expect(text.querySelector('b, img')).toBeNull()
    expect(text.textContent).toBe(body)
    const links = Array.from(text.querySelectorAll('a'))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://a.test/x'])
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer')
    expect(links[0].getAttribute('target')).toBe('_blank')
  })

  it('marks an edited comment and offers Edit and Delete on your own', () => {
    const onEdit = vi.fn()
    const root = mount(
      h(CommentRow, {
        comment: comment({
          mine: true,
          editedAt: now,
          author: { ...agent, isAgent: false, picture: null, signedIn: false, guest: false },
        }),
        now,
        onEdit,
      }),
    )
    expect(Array.from(root.querySelectorAll('.meta'), (m) => m.textContent)).toContain('edited')
    const named = (name: string) =>
      Array.from(root.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === name)
    expect(named('Delete')).toBeDefined()
    named('Edit')?.click()
    expect(onEdit).toHaveBeenCalledTimes(1)
  })

  it('gives the owner Delete, but not Edit, on a comment by someone else', () => {
    const labels = (props: object) =>
      Array.from(
        mount(h(CommentRow, { now, comment: comment({}), ...props })).querySelectorAll('button'),
        (b) => b.getAttribute('aria-label'),
      )
    expect(labels({ canDelete: true })).toEqual(['Add reaction', 'Delete'])
    expect(labels({ canDelete: true, readOnly: true })).toEqual([])
  })

  it('shows reactions but lets nobody press them when read only', () => {
    const onReact = vi.fn()
    const reactions = [{ emoji: '👍' as const, count: 2, mine: false, names: ['Ann', 'Ben'] }]
    const root = mount(
      h(CommentRow, { comment: comment({ reactions }), now, readOnly: true, onReact }),
    )
    const chip = root.querySelector<HTMLElement>('.chip')
    expect(chip?.textContent).toBe('👍2')
    expect(chip?.getAttribute('aria-disabled')).toBe('true')
    chip?.click()
    expect(onReact).not.toHaveBeenCalled()
    expect(root.querySelector('[role=tooltip]')?.textContent).toBe('Ann, Ben')
    expect(root.querySelector('.comment-tools')).toBeNull()
  })

  it('names reaction chips with the count and whether you reacted', () => {
    const root = mount(
      h(CommentRow, {
        comment: comment({
          reactions: [
            { emoji: '👍', count: 2, mine: true, names: ['Ann', 'Ben'] },
            { emoji: '🔥', count: 1, mine: false, names: ['Ann'] },
          ],
        }),
        now,
      }),
    )
    const chips = Array.from(root.querySelectorAll('.chip'), (c) => c.getAttribute('aria-label'))
    expect(chips).toEqual(['👍 2, you reacted', '🔥 1'])
    const tip = root.querySelector('[role=tooltip]') as HTMLElement
    expect(tip.textContent).toBe('Ann, Ben')
    expect(tip.hidden).toBe(true)
  })
})

describe('text direction', () => {
  it('lets the body, the name and the edit field follow their own text', () => {
    const shown = mount(h(CommentRow, { comment: comment({ body: 'مرحبا' }), now }))
    expect(shown.querySelector('.comment-body')?.getAttribute('dir')).toBe('auto')
    expect(shown.querySelector('.name')?.getAttribute('dir')).toBe('auto')
    const editing = mount(h(CommentRow, { comment: comment({ mine: true }), now, editing: 'שלום' }))
    expect(editing.querySelector('textarea')?.getAttribute('dir')).toBe('auto')
  })
})
