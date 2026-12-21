export function pagePath(url: string): string {
  const { pathname, hash } = new URL(url)
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname
  return hash.startsWith('#/') ? `${path}${hash}` : path
}
