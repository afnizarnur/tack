export const COMMENT_KEY = 'C'
export const SHIFT_KEY = '⇧'
export const ESCAPE_KEY = 'Esc'
export const ENTER_KEY = '↵'

export function isApple(nav: Pick<Navigator, 'platform' | 'userAgent'> = navigator): boolean {
  const data = (nav as Navigator & { userAgentData?: { platform?: string } }).userAgentData
  return /mac|iphone|ipad|ipod/i.test(data?.platform || nav.platform || nav.userAgent || '')
}

export function sendKeys(apple = isApple()): string[] {
  return [apple ? '⌘' : 'Ctrl', ENTER_KEY]
}

export function Keys({ keys, class: className }: { keys: string[]; class?: string }) {
  return (
    <span class={className}>
      {keys.map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  )
}

export function KeyHint({ keys, text }: { keys: string[]; text: string }) {
  return (
    <span class="keys" aria-hidden="true">
      <Keys keys={keys} />
      {text}
    </span>
  )
}
