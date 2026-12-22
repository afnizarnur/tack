const MAX_TEXT = 500
const MAX_ATTRIBUTE = 200
const MAX_ELEMENTS = 2000
const MAX_DEPTH = 200

const REMOVED = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'head',
  'title',
  'meta',
  'link',
  'base',
  'frame',
  'frameset',
  'datalist',
  'canvas',
  'audio',
  'video',
  'math',
  'tack-root',
])
const ALLOWED_ATTRIBUTES = new Set([
  'id',
  'class',
  'role',
  'type',
  'name',
  'for',
  'placeholder',
  'alt',
  'title',
  'aria-label',
  'href',
  'src',
  'disabled',
  'open',
  'lang',
  'dir',
  'data-testid',
  'data-test',
  'data-cy',
  'data-qa',
  'data-id',
  'data-tack-id',
])
const INLINE = new Set([
  'a',
  'abbr',
  'b',
  'bdi',
  'cite',
  'code',
  'em',
  'i',
  'mark',
  'q',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
])
const SENSITIVE_AUTOCOMPLETE = ['cc-', 'one-time-code', 'current-password', 'new-password']
const SCHEME = /^[a-z][a-z0-9+.-]*:/i

export function clipCodePoints(text: string, max: number): string {
  return text.length <= max ? text : Array.from(text).slice(0, max).join('')
}

export function clipText(text: string): string {
  return clipCodePoints(text, MAX_TEXT)
}

function attributeMap(el: Element): Map<string, Attr> {
  const map = new Map<string, Attr>()
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase()
    if (!map.has(name)) map.set(name, attr)
  }
  return map
}

function safeUrl(value: string, base: string): string | null {
  const trimmed = value.trim()
  try {
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('?')) return null
    const url = new URL(trimmed, base)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    const absolute = SCHEME.test(trimmed) || trimmed.startsWith('//')
    const path = url.pathname
      .split('/')
      .map((segment) => segment.split(';')[0])
      .join('/')
    return absolute ? url.origin + path : path
  } catch {
    return null
  }
}

function isHiddenByStyle(live: Element): boolean {
  if (!live.isConnected) return false
  try {
    const view = live.ownerDocument.defaultView
    if (!view) return false
    const style = view.getComputedStyle(live)
    return (
      style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
    )
  } catch {
    return true
  }
}

function isPrivateInput(tag: string, attrs: Map<string, Attr>): boolean {
  if (tag !== 'input') return false
  const type = (attrs.get('type')?.value ?? '').trim().toLowerCase()
  if (type === 'password' || type === 'hidden') return true
  const autocomplete = (attrs.get('autocomplete')?.value ?? '').toLowerCase()
  return SENSITIVE_AUTOCOMPLETE.some((token) => autocomplete.includes(token))
}

interface Made {
  clone: Element
  descend: boolean
}

function make(live: Element, doc: Document, parent: Element | null): Made | null {
  const tag = live.localName.toLowerCase()
  if (REMOVED.has(tag)) return null
  if (tag === 'source' && parent?.localName.toLowerCase() === 'picture') return null
  const attrs = attributeMap(live)
  if (isPrivateInput(tag, attrs)) return null
  if (attrs.has('hidden')) return null
  if (tag === 'dialog' && !attrs.has('open')) return null
  if (isHiddenByStyle(live)) return null

  const clone = doc.createElementNS(live.namespaceURI, live.localName)
  if (attrs.has('data-tack-ignore')) return { clone, descend: false }

  const base = live.ownerDocument.baseURI
  for (const [name, attr] of attrs) {
    if (!ALLOWED_ATTRIBUTES.has(name) || attr.namespaceURI) continue
    let value = attr.value
    if (name === 'href' || name === 'src') {
      const safe = safeUrl(value, base)
      if (safe === null) continue
      value = safe
    }
    clone.setAttribute(attr.name, clipCodePoints(value, MAX_ATTRIBUTE))
  }

  const editable = attrs.get('contenteditable')?.value.trim().toLowerCase()
  const emptied =
    tag === 'svg' ||
    tag === 'textarea' ||
    tag === 'output' ||
    (editable !== undefined && editable !== 'false')
  return { clone, descend: !emptied }
}

interface Frame {
  live: Element
  clone: Element
  index: number
  depth: number
  summarySeen: boolean
}

function frame(live: Element, clone: Element, depth: number): Frame {
  return { live, clone, index: 0, depth, summarySeen: false }
}

function inspectAncestors(el: Element): 'ignored' | 'editable' | 'plain' {
  let editable = false
  for (let node: Element | null = el; node; node = node.parentElement) {
    const attrs = attributeMap(node)
    if (attrs.has('data-tack-ignore')) return 'ignored'
    if (node === el) continue
    const tag = node.localName.toLowerCase()
    const value = attrs.get('contenteditable')?.value.trim().toLowerCase()
    if (tag === 'output' || tag === 'textarea' || (value !== undefined && value !== 'false')) {
      editable = true
    }
  }
  return editable ? 'editable' : 'plain'
}

export function isIgnored(el: Element): boolean {
  return inspectAncestors(el) === 'ignored'
}

export function sanitizedClone(el: Element): Element | null {
  const context = inspectAncestors(el)
  if (context === 'ignored') return null
  const doc = el.ownerDocument.implementation.createHTMLDocument('')
  const root = make(el, doc, null)
  if (!root) return null
  if (context === 'editable') root.descend = false
  let count = 1
  const stack: Frame[] = root.descend ? [frame(el, root.clone, 0)] : []
  while (stack.length > 0 && count < MAX_ELEMENTS) {
    const top = stack[stack.length - 1]
    const node = top.live.childNodes[top.index++]
    if (!node) {
      stack.pop()
      continue
    }
    if (node.nodeType === 3) {
      if (top.live.localName.toLowerCase() === 'details' && !top.live.hasAttribute('open')) continue
      top.clone.appendChild(doc.createTextNode((node as Text).data.replace(/\s+/g, ' ')))
      continue
    }
    if (node.nodeType !== 1) continue
    const child = node as Element
    if (top.live.localName.toLowerCase() === 'details' && !top.live.hasAttribute('open')) {
      if (top.summarySeen || child.localName.toLowerCase() !== 'summary') continue
      top.summarySeen = true
    }
    const made = make(child, doc, top.live)
    if (!made) continue
    count++
    top.clone.appendChild(made.clone)
    if (made.descend && top.depth + 1 < MAX_DEPTH)
      stack.push(frame(child, made.clone, top.depth + 1))
  }
  return root.clone
}

export function textOf(clone: Element): string {
  const parts: string[] = []
  const stack: Array<{ node: Node; index: number; after: string }> = [
    { node: clone, index: 0, after: INLINE.has(clone.localName.toLowerCase()) ? '' : ' ' },
  ]
  if (!INLINE.has(clone.localName.toLowerCase())) parts.push(' ')
  while (stack.length > 0) {
    const top = stack[stack.length - 1]
    const child = top.node.childNodes[top.index++]
    if (!child) {
      parts.push(top.after)
      stack.pop()
    } else if (child.nodeType === 3) {
      parts.push((child as Text).data)
    } else if (child.nodeType === 1) {
      const inline = INLINE.has((child as Element).localName.toLowerCase())
      if (!inline) parts.push(' ')
      stack.push({ node: child, index: 0, after: inline ? '' : ' ' })
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

export function safeText(el: Element): string {
  try {
    const clone = sanitizedClone(el)
    return clone ? clipText(textOf(clone)) : ''
  } catch {
    return ''
  }
}
