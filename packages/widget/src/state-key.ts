const IGNORED = /^(review|tack|tack-.*|utm_.*)$/

export function stateKey(href: string): string {
  let params: URLSearchParams
  try {
    params = new URL(href).searchParams
  } catch {
    return ''
  }
  const kept = [...params].filter(([name]) => !IGNORED.test(name))
  kept.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return new URLSearchParams(kept).toString()
}
