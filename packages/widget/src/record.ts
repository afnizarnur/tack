import type { ElementRecord } from '@stet/shared'
import { anchorTarget } from './anchor/build'
import { clipText } from './anchor/text'

const MAX_MARKUP = 4096
const IGNORE = '[data-stet-ignore]'
const REMOVED = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed'])
const FORM_FIELDS = new Set(['input', 'textarea', 'select', 'option', 'output'])
const FORM_ATTRS = new Set(['value', 'checked', 'selected'])
const URL_ATTRS = new Set(['src', 'href', 'action', 'poster', 'xlink:href'])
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

function clipMarkup(markup: string): string {
  if (markup.length <= MAX_MARKUP) return markup
  const cut = markup.slice(0, MAX_MARKUP)
  const last = cut.charCodeAt(cut.length - 1)
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut
}

function isRemoved(el: Element, tag: string): boolean {
  if (REMOVED.has(tag)) return true
  if (tag !== 'input') return false
  const type = (el.getAttribute('type') ?? '').trim().toLowerCase()
  if (type === 'password' || type === 'hidden') return true
  const autocomplete = (el.getAttribute('autocomplete') ?? '').toLowerCase()
  return SENSITIVE_AUTOCOMPLETE.some((token) => autocomplete.includes(token))
}

function cleanAttributes(el: Element, tag: string): void {
  const isField = FORM_FIELDS.has(tag)
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase()
    const value = attr.value
    let drop =
      name.startsWith('on') ||
      name === 'srcdoc' ||
      name === 'srcset' ||
      (name === 'style' && value.length > 200) ||
      (name.startsWith('data-') && value.length > 100) ||
      (isField && FORM_ATTRS.has(name))
    if (!drop && URL_ATTRS.has(name)) {
      const scheme = Array.from(value)
        .filter((ch) => ch.charCodeAt(0) > 0x20)
        .join('')
        .toLowerCase()
      drop = value.length > 200 || scheme.startsWith('javascript:') || scheme.startsWith('data:')
    }
    if (drop) el.removeAttributeNode(attr)
  }
}

function emptyChildren(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild)
}

function sanitizeChildren(el: Element): void {
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3) {
      const text = child as Text
      text.data = text.data.replace(/\s+/g, ' ')
    } else if (child.nodeType === 1) {
      if (!sanitize(child as Element)) el.removeChild(child)
    } else {
      el.removeChild(child)
    }
  }
}

function sanitize(el: Element): boolean {
  const tag = el.localName.toLowerCase()
  if (isRemoved(el, tag)) return false
  if (el.hasAttribute('data-stet-ignore')) {
    for (const attr of Array.from(el.attributes)) el.removeAttributeNode(attr)
    emptyChildren(el)
    return true
  }
  cleanAttributes(el, tag)
  const editable = el.getAttribute('contenteditable')
  if (tag === 'svg' || tag === 'textarea' || tag === 'output') {
    emptyChildren(el)
  } else if (editable !== null && editable.trim().toLowerCase() !== 'false') {
    emptyChildren(el)
  } else {
    sanitizeChildren(el)
  }
  return true
}

function textOf(node: Node): string {
  if (node.nodeType === 3) return (node as Text).data
  let out = ''
  for (const child of Array.from(node.childNodes)) out += textOf(child)
  const inline = node.nodeType === 1 && INLINE.has((node as Element).localName.toLowerCase())
  return inline ? out : ` ${out} `
}

export function buildRecord(el: Element): ElementRecord {
  try {
    const target = anchorTarget(el)
    const tag = target.localName.toLowerCase()
    if (target.closest(IGNORE)) return { text: '', values: {}, markup: `<${tag}></${tag}>` }
    const clone = target.cloneNode(true) as Element
    if (!sanitize(clone)) return { text: '', values: {}, markup: `<${tag}></${tag}>` }
    const text = textOf(clone).replace(/\s+/g, ' ').trim()
    return { text: clipText(text), values: {}, markup: clipMarkup(clone.outerHTML) }
  } catch {
    return { text: '', values: {}, markup: '' }
  }
}
