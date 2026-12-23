import { takeReviewCode, takeThreadId } from './loader-lib'
import { safeHref } from './thread'

export function commentLink(
  pageUrl: string,
  threadId: string,
  reviewCode: string | null,
): string | null {
  const href = safeHref(pageUrl)
  if (!href) return null
  const clean = takeThreadId(takeReviewCode(href).cleanHref).cleanHref
  const hashAt = clean.indexOf('#')
  const base = hashAt < 0 ? clean : clean.slice(0, hashAt)
  const hash = hashAt < 0 ? '' : clean.slice(hashAt)
  const added = [
    ...(reviewCode ? [`review=${encodeURIComponent(reviewCode)}`] : []),
    `tack=${encodeURIComponent(threadId)}`,
  ].join('&')
  return `${base}${base.includes('?') ? '&' : '?'}${added}${hash}`
}

export function stateHref(pageUrl: string, currentHref: string): string | null {
  const href = safeHref(pageUrl)
  if (!href) return null
  const { pathname, search, hash } = new URL(href)
  return `${new URL(currentHref).origin}${pathname}${search}${hash}`
}
