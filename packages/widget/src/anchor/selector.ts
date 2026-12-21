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
  if (!selector.trim()) return []
  try {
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
    if (!value) continue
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
  if (node) steps.unshift(node.localName)
  let joined = steps.join(' > ')
  while (joined.length > MAX_SELECTOR && steps.length > 1) {
    steps.shift()
    joined = steps.join(' > ')
  }
  return joined
}

export function selectorFor(el: Element): string {
  if (isInsideStetRoot(el)) return ''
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
