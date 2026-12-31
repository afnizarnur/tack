export type PageTags = {
  title: string
  /** One or two sentences. Search results and shared links show it. */
  summary?: string
  /** Where this Tack runs, such as https://tack.example.com. Chat apps need it to find the picture. */
  site?: string
  /** The address of the page, from the first slash. Left out for a page with a private address. */
  path?: string
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const escaped = (text: string) => text.replace(/[&<>"]/g, (char) => ESCAPES[char])

/** The name in the browser's tab: "Themes · Tack". A title that names Tack already stays as it is. */
export const pageTitle = (title: string) => (/\bTack\b/.test(title) ? title : `${title} · Tack`)

/** The title, the icons and what a shared link shows, the same way on every page of the site. */
export function pageTags({ title, summary, site = '', path }: PageTags): string {
  const tags = [
    `<title>${escaped(pageTitle(title))}</title>`,
    '<link rel="icon" href="/favicon.png" type="image/png" sizes="96x96">',
    '<link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">',
    '<link rel="apple-touch-icon" href="/touch-icon.png">',
  ]
  if (!summary) return tags.join('\n')
  const property = (name: string, content: string) =>
    `<meta property="og:${name}" content="${escaped(content)}">`
  tags.push(
    `<meta name="description" content="${escaped(summary)}">`,
    property('type', 'website'),
    property('site_name', 'Tack'),
    property('title', title),
    property('description', summary),
    property('image', `${site}/share.png`),
    property('image:width', '1200'),
    property('image:height', '630'),
    property(
      'image:alt',
      'A red push pin holding a page with a comment on it, under the words Comment on the prototype itself',
    ),
    '<meta name="twitter:card" content="summary_large_image">',
  )
  if (site && path) tags.push(property('url', site + path))
  return tags.join('\n')
}
