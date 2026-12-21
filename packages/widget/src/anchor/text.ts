export function elementText(el: Element): string {
  // biome-ignore lint/performance/useDomNodeTextContent: rendered text is what the reader sees; textContent is the fallback
  const inner = (el as HTMLElement).innerText
  const raw = typeof inner === 'string' && inner !== '' ? inner : (el.textContent ?? '')
  return raw.replace(/\s+/g, ' ').trim()
}

const MAX_TEXT = 500

export function clipCodePoints(text: string, max: number): string {
  return text.length <= max ? text : Array.from(text).slice(0, max).join('')
}

export function clipText(text: string): string {
  return clipCodePoints(text, MAX_TEXT)
}

export function anchorText(el: Element): string {
  return clipText(elementText(el))
}
