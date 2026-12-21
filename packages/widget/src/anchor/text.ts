export function elementText(el: Element): string {
  // biome-ignore lint/performance/useDomNodeTextContent: rendered text is what the reader sees; textContent is the fallback
  const inner = (el as HTMLElement).innerText
  const raw = typeof inner === 'string' && inner !== '' ? inner : (el.textContent ?? '')
  return raw.replace(/\s+/g, ' ').trim()
}
