import { cleanAddress, isLocalAddress, pagePath } from '@tack/shared'
import { type ProjectRow, reviewLinkFor } from './projects'

export const SHOWN = 10
const BODY_MAX = 300
const PAGE_MAX = 80
const LINK_MAX = 3000

export type NewComment = {
  threadId: string
  pageUrl: string
  author: string
  body: string
  isReply: boolean
}

type Part =
  | { type: 'text'; text: string; style?: { bold: true } }
  | { type: 'link'; url: string; text: string }

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function clip(text: string, max: number): string {
  const points = [...text]
  return points.length > max ? `${points.slice(0, max).join('').trimEnd()}…` : text
}

function threadLink(
  project: Pick<ProjectRow, 'reviewCode' | 'allowedOrigins'>,
  { pageUrl, threadId }: NewComment,
): string | null {
  // On the writer's own computer. The link would open nothing for anyone else.
  if (isLocalAddress(pageUrl)) return null
  const link = reviewLinkFor(project, cleanAddress(pageUrl))
  if (!link) return null
  const url = new URL(link)
  const full = `${url.origin}${url.pathname}${url.search}&tack=${encodeURIComponent(threadId)}${url.hash}`
  return full.length <= LINK_MAX ? full : null
}

/**
 * Everything people wrote goes in as rich text, which Slack shows as it is. In its usual markup a
 * comment with <!channel> would notify everyone.
 */
export function slackMessage(
  project: Pick<ProjectRow, 'name' | 'reviewCode' | 'allowedOrigins'>,
  found: NewComment[],
) {
  const title = `${project.name}: ${found.length} new ${found.length === 1 ? 'comment' : 'comments'}`
  const section = (elements: Part[]) => ({ type: 'rich_text_section', elements })
  const rows = found.slice(0, SHOWN).map((comment) => {
    const link = threadLink(project, comment)
    const page = clip(pagePath(comment.pageUrl), PAGE_MAX)
    return section([
      { type: 'text', text: '\n' },
      { type: 'text', text: comment.author || 'Someone', style: { bold: true } },
      { type: 'text', text: ` ${comment.isReply ? 'replied ' : ''}on ${page}\n` },
      { type: 'text', text: clip(comment.body, BODY_MAX) },
      ...(link
        ? ([
            { type: 'text', text: '\n' },
            { type: 'link', url: link, text: 'Open' },
          ] as Part[])
        : []),
    ])
  })
  const more = found.length - SHOWN
  return {
    // For the notification.
    text: escaped(title),
    unfurl_links: false,
    unfurl_media: false,
    blocks: [
      {
        type: 'rich_text',
        elements: [
          section([{ type: 'text', text: title, style: { bold: true } }]),
          ...rows,
          ...(more > 0 ? [section([{ type: 'text', text: `\nand ${more} more` }])] : []),
        ],
      },
    ],
  }
}

export const testMessage = (name: string) => ({
  text: `New Tack comments on ${escaped(name)} will show up here.`,
})
