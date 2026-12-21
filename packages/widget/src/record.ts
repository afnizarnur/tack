import type { ElementRecord } from '@stet/shared'
import { anchorTarget } from './anchor/build'
import { clipText, sanitizedClone, textOf } from './sanitize'

const MAX_MARKUP = 4096

function clipMarkup(markup: string): string {
  if (markup.length <= MAX_MARKUP) return markup
  const cut = markup.slice(0, MAX_MARKUP)
  const last = cut.charCodeAt(cut.length - 1)
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut
}

export function buildRecord(el: Element): ElementRecord {
  try {
    const target = anchorTarget(el)
    const clone = sanitizedClone(target)
    if (!clone) {
      const tag = target.localName.toLowerCase()
      return { text: '', values: {}, markup: `<${tag}></${tag}>` }
    }
    return { text: clipText(textOf(clone)), values: {}, markup: clipMarkup(clone.outerHTML) }
  } catch {
    return { text: '', values: {}, markup: '' }
  }
}
