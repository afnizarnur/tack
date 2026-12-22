import { isIgnored } from '../sanitize'

export const STABLE_ATTRIBUTES = ['data-tack-id', 'data-testid', 'data-id'] as const

const GENERATED_ID = /^(:r|«r|_r_|radix-|headlessui-|react-aria|mui-)|\d{4,}/i
const MAX_SELECTOR = 2000
const MAX_STABLE_ID = 200
const MAX_ANCESTOR_STEPS = 6
const MAX_STABLE_ANCESTORS = 3

export function isInsideTackRoot(el: Element): boolean {
  let node: Element | null = el
  while (node) {
    if (node.localName === 'tack-root') return true
    const root = node.getRootNode()
    node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
  }
  return false
}

export function queryAll(root: ParentNode, selector: string): Element[] {
  try {
    if (!selector.trim()) return []
    return Array.from(root.querySelectorAll(selector)).filter((el) => !isInsideTackRoot(el))
  } catch {
    return []
  }
}

function cleanId(el: Element): string | undefined {
  const id = el.id
  return id && id.length <= MAX_STABLE_ID && !GENERATED_ID.test(id) ? id : undefined
}

export function stableIdFor(el: Element, maxAncestors = MAX_STABLE_ANCESTORS): string | undefined {
  let node: Element | null = el
  for (let level = 0; node && level <= maxAncestors; level++) {
    for (const attr of STABLE_ATTRIBUTES) {
      const value = node.getAttribute(attr)
      if (value && value.length <= MAX_STABLE_ID) return value
    }
    const id = cleanId(node)
    if (id) return id
    node = node.parentElement
  }
  return undefined
}

function isUnique(el: Element, selector: string): boolean {
  const matches = queryAll(el.ownerDocument, selector)
  return matches.length === 1 && matches[0] === el
}

function ownAnchor(el: Element): string | undefined {
  const id = cleanId(el)
  if (id) {
    const selector = `#${CSS.escape(id)}`
    if (isUnique(el, selector)) return selector
  }
  for (const attr of STABLE_ATTRIBUTES) {
    const value = el.getAttribute(attr)
    if (!value || value.length > MAX_STABLE_ID) continue
    const selector = `[${attr}="${CSS.escape(value)}"]`
    if (isUnique(el, selector)) return selector
  }
  return undefined
}

function step(el: Element): string {
  const type = el.localName
  let n = 1
  for (let sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) {
    if (sib.localName === type) n++
  }
  return `${CSS.escape(type)}:nth-of-type(${n})`
}

function pathFromTop(el: Element): string {
  const steps: string[] = []
  let node: Element | null = el
  while (node && node.localName !== 'body' && node.localName !== 'html') {
    steps.unshift(step(node))
    node = node.parentElement
  }
  const top = node?.localName ?? 'body'
  const full = [top, ...steps].join(' > ')
  if (full.length <= MAX_SELECTOR) return full
  while (steps.length > 1 && `${top} ${steps.join(' > ')}`.length > MAX_SELECTOR) steps.shift()
  return `${top} ${steps.join(' > ')}`
}

export function selectorFor(el: Element): string {
  if (isInsideTackRoot(el)) return ''
  if (!el.isConnected || el.getRootNode() !== el.ownerDocument) return ''
  if (el.localName === 'html' || el.localName === 'body') return el.localName

  const ignored = isIgnored(el)
  const own = ignored ? undefined : ownAnchor(el)
  if (own) return own

  const steps: string[] = []
  let node: Element | null = el
  for (let i = 0; i < MAX_ANCESTOR_STEPS && node; i++) {
    steps.unshift(step(node))
    node = node.parentElement
    if (!node || node.localName === 'body' || node.localName === 'html') break
    const anchor = ignored && isIgnored(node) ? undefined : ownAnchor(node)
    if (anchor) {
      const candidate = `${anchor} > ${steps.join(' > ')}`
      if (candidate.length <= MAX_SELECTOR && isUnique(el, candidate)) return candidate
    }
  }

  const path = pathFromTop(el)
  return path.length <= MAX_SELECTOR ? path : ''
}

const MAX_TAG_DIGITS = 7

function isHex(c: number): boolean {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102)
}

function isIdentChar(c: number): boolean {
  return (
    (c >= 48 && c <= 57) ||
    (c >= 65 && c <= 90) ||
    (c >= 97 && c <= 122) ||
    c === 45 ||
    c === 95 ||
    c >= 0x80
  )
}

function scanIdent(s: string, start: number): number {
  let i = start
  while (i < s.length) {
    const c = s.codePointAt(i) as number
    if (c === 92) {
      const next = s.codePointAt(i + 1)
      if (next === undefined || next === 10 || next === 13 || next === 12) return -1
      if (isHex(next)) {
        i += 1
        let digits = 0
        while (i < s.length && digits < 6 && isHex(s.charCodeAt(i))) {
          i++
          digits++
        }
        if (s[i] === ' ') i++
      } else {
        i += 1 + (next > 0xffff ? 2 : 1)
      }
    } else if (isIdentChar(c)) {
      i += c > 0xffff ? 2 : 1
    } else {
      break
    }
  }
  return i
}

function scanFirst(s: string): number {
  for (const tag of ['html', 'body']) {
    if (s.startsWith(tag)) return tag.length
  }
  if (s[0] === '#') {
    const end = scanIdent(s, 1)
    return end > 1 ? end : -1
  }
  for (const attr of STABLE_ATTRIBUTES) {
    const open = `[${attr}="`
    if (!s.startsWith(open)) continue
    const end = scanIdent(s, open.length)
    return end >= 0 && s.startsWith('"]', end) ? end + 2 : -1
  }
  return -1
}

function scanStep(s: string, start: number): number {
  const nameEnd = scanIdent(s, start)
  if (nameEnd <= start || !s.startsWith(':nth-of-type(', nameEnd)) return -1
  let i = nameEnd + ':nth-of-type('.length
  const digitsStart = i
  if (s[i] < '1' || s[i] > '9') return -1
  while (i < s.length && i - digitsStart < MAX_TAG_DIGITS && s[i] >= '0' && s[i] <= '9') i++
  return s[i] === ')' ? i + 1 : -1
}

export function isOwnSelector(selector: string): boolean {
  if (typeof selector !== 'string' || selector.length === 0 || selector.length > MAX_SELECTOR) {
    return false
  }
  let i = scanFirst(selector)
  if (i < 0) return false
  let first = true
  while (i < selector.length) {
    if (selector.startsWith(' > ', i)) i += 3
    else if (first && selector[i] === ' ') i += 1
    else return false
    first = false
    i = scanStep(selector, i)
    if (i < 0) return false
  }
  return true
}
