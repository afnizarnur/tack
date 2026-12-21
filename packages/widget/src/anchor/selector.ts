export const STABLE_ATTRIBUTES = ['data-stet-id', 'data-testid', 'data-id'] as const

const GENERATED_ID = /^(:r|radix-|headlessui-|react-aria)|\d{4,}/
const MAX_SELECTOR = 2000
const MAX_STABLE_ID = 200
const MAX_ANCESTOR_STEPS = 6
const MAX_STABLE_ANCESTORS = 3

export function isInsideStetRoot(el: Element): boolean {
  let node: Element | null = el
  while (node) {
    if (node.localName === 'stet-root') return true
    const root = node.getRootNode()
    node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
  }
  return false
}

export function queryAll(root: ParentNode, selector: string): Element[] {
  try {
    if (!selector.trim()) return []
    return Array.from(root.querySelectorAll(selector)).filter((el) => !isInsideStetRoot(el))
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
  if (isInsideStetRoot(el)) return ''
  if (!el.isConnected || el.getRootNode() !== el.ownerDocument) return ''
  if (el.localName === 'html' || el.localName === 'body') return el.localName

  const own = ownAnchor(el)
  if (own) return own

  const steps: string[] = []
  let node: Element | null = el
  for (let i = 0; i < MAX_ANCESTOR_STEPS && node; i++) {
    steps.unshift(step(node))
    node = node.parentElement
    if (!node || node.localName === 'body' || node.localName === 'html') break
    const anchor = ownAnchor(node)
    if (anchor) {
      const candidate = `${anchor} > ${steps.join(' > ')}`
      if (candidate.length <= MAX_SELECTOR && isUnique(el, candidate)) return candidate
    }
  }

  return pathFromTop(el)
}

const HEX = /[0-9a-fA-F]/

function skipEscaped(s: string, i: number): number {
  if (s[i] !== '\\') return i + 1
  let j = i + 1
  if (j >= s.length) return j
  if (HEX.test(s[j])) {
    let digits = 0
    while (j < s.length && digits < 6 && HEX.test(s[j])) {
      j++
      digits++
    }
    if (s[j] === ' ') j++
    return j
  }
  return j + 1
}

function skipIdent(s: string, i: number, stops: string): number {
  let j = i
  while (j < s.length && !stops.includes(s[j])) j = skipEscaped(s, j)
  return j
}

function skipFirst(s: string): number {
  for (const tag of ['html', 'body']) {
    if (s.startsWith(tag) && (s.length === tag.length || s[tag.length] === ' ')) return tag.length
  }
  if (s[0] === '#') {
    const end = skipIdent(s, 1, ' ')
    return end > 1 ? end : -1
  }
  for (const attr of STABLE_ATTRIBUTES) {
    const open = `[${attr}="`
    if (!s.startsWith(open)) continue
    const end = skipIdent(s, open.length, '"')
    return s.startsWith('"]', end) ? end + 2 : -1
  }
  return -1
}

function skipStep(s: string, i: number): number {
  const nameEnd = skipIdent(s, i, ':')
  if (nameEnd === i || !s.startsWith(':nth-of-type(', nameEnd)) return -1
  let j = nameEnd + ':nth-of-type('.length
  const digitsStart = j
  while (j < s.length && s[j] >= '0' && s[j] <= '9') j++
  return j > digitsStart && s[j] === ')' ? j + 1 : -1
}

export function isOwnSelector(selector: string): boolean {
  if (typeof selector !== 'string' || selector.length === 0 || selector.length > MAX_SELECTOR) {
    return false
  }
  let i = skipFirst(selector)
  if (i < 0) return false
  while (i < selector.length) {
    if (selector.startsWith(' > ', i)) i += 3
    else if (selector[i] === ' ') i += 1
    else return false
    i = skipStep(selector, i)
    if (i < 0) return false
  }
  return true
}
