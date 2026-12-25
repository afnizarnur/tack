import { Marked, type Token, type Tokens } from 'marked'

export type DocPage = { slug: string; summary: string }

// In reading order. A page's title is its first heading. The first page is served at /docs.
export const PAGES: DocPage[] = [
  { slug: 'start', summary: 'What Tack is, who it is for and the way to a first comment.' },
  {
    slug: 'setup',
    summary: 'A message for your assistant, the script tag, allowed addresses and the review link.',
  },
  { slug: 'reviewers', summary: 'How to read, write and move comments on a prototype.' },
  {
    slug: 'assistant',
    summary: 'Connect Claude Code, what each tool does, and how a host invites people.',
  },
  { slug: 'themes', summary: 'Pick a look for the widget, or change its colours and shapes.' },
  {
    slug: 'self-hosting',
    summary: 'Set up, update and manage your own Tack on Cloudflare.',
  },
  {
    slug: 'privacy-and-security',
    summary: 'What Tack stores, who can see it and what a leaked link or token can do.',
  },
  {
    slug: 'known-limits',
    summary: 'What does not work, or works differently than you may expect.',
  },
  { slug: 'troubleshooting', summary: 'Causes and fixes, sorted by what you see.' },
]

const FIRST = PAGES[0].slug
const GITHUB = 'https://github.com/afnizarnur/tack'
const LONG_PAGE = 4

export type DocsInput = {
  pages: DocPage[]
  // The markdown of a published page.
  read: (slug: string) => string
  // Whether a path from the repository root exists.
  exists: (path: string) => boolean
  // Parts the site adds to a page, by its slug. They get the page's markdown.
  extras?: Record<string, (markdown: string) => Extra>
}

// HTML for the head, and HTML that goes under the first code block.
export type Extra = { head: string; underFirstCode: string }

type Heading = { id: string; text: string; depth: number }
type Parsed = DocPage & { source: string; title: string; tokens: Token[]; headings: Heading[] }

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] as string,
  )

const urlOf = (slug: string) => (slug === FIRST ? '/docs' : `/docs/${slug}`)

const fileOf = (slug: string) => (slug === FIRST ? 'docs.html' : `docs/${slug}.html`)

function plainText(tokens: Token[]): string {
  return tokens
    .map((token) => {
      if ('tokens' in token && token.tokens) return plainText(token.tokens)
      return 'text' in token ? token.text : ''
    })
    .join('')
}

// The same ids that GitHub makes, so a link to a heading works in both places.
export function slugger(): (text: string) => string {
  const used = new Map<string, number>()
  return (text) => {
    const base = text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-')
    const count = used.get(base) ?? 0
    used.set(base, count + 1)
    return count === 0 ? base : `${base}-${count}`
  }
}

function parse(page: DocPage, source: string): Parsed {
  const tokens = new Marked().lexer(source)
  const slug = slugger()
  const headings: Heading[] = []
  for (const token of tokens) {
    if (token.type !== 'heading') continue
    const text = plainText(token.tokens ?? [])
    headings.push({ id: slug(text), text, depth: token.depth })
  }
  const [first] = tokens
  if (first?.type !== 'heading' || first.depth !== 1) {
    throw new Error(`docs/${page.slug}.md must start with a "# Title"`)
  }
  if (headings.filter((heading) => heading.depth === 1).length > 1) {
    throw new Error(`docs/${page.slug}.md has more than one "# Title"`)
  }
  return { ...page, source, title: headings[0].text, tokens, headings }
}

type Target = { kind: 'as-is' } | { kind: 'page'; url: string } | { kind: 'github'; url: string }

function linkFinder(pages: Parsed[], exists: DocsInput['exists']) {
  const bySlug = new Map(pages.map((page) => [page.slug, page]))

  return (from: Parsed, href: string): Target => {
    if (/^(https?|mailto):/i.test(href)) return { kind: 'as-is' }
    const fail = (why: string): never => {
      throw new Error(`docs/${from.slug}.md links to "${href}": ${why}`)
    }
    if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(href)) {
      return fail('use https, or a path relative to the file')
    }
    const [file, anchor] = href.split('#')
    const { pathname } = new URL(file || `${from.slug}.md`, 'file:///repo/docs/')
    const path = decodeURIComponent(pathname)
    if (!path.startsWith('/repo/')) return fail('it is outside the repository')
    const fromRoot = path.slice('/repo/'.length)
    const page = bySlug.get(/^docs\/([^/]+)\.md$/.exec(fromRoot)?.[1] ?? '')
    if (!page) {
      if (!exists(fromRoot)) return fail('there is no such file')
      return { kind: 'github', url: `${GITHUB}/blob/main/${fromRoot}${anchor ? `#${anchor}` : ''}` }
    }
    if (anchor && !page.headings.some((heading) => heading.id === anchor)) {
      return fail(`${page.slug}.md has no heading with that id`)
    }
    const hash = anchor ? `#${anchor}` : ''
    return { kind: 'page', url: file ? `${urlOf(page.slug)}${hash}` : hash }
  }
}

type FindLink = ReturnType<typeof linkFinder>

function renderBody(page: Parsed, findLink: FindLink, extra?: Extra): string {
  let under = extra?.underFirstCode ?? ''
  const ids = page.headings.slice(1).map((heading) => heading.id)
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        return `<h${depth} id="${ids.shift()}">${this.parser.parseInline(tokens)}</h${depth}>\n`
      },
      link({ href, tokens }) {
        const target = findLink(page, href)
        const url = target.kind === 'as-is' ? href : target.url
        return `<a href="${escapeHtml(url)}">${this.parser.parseInline(tokens)}</a>`
      },
      code({ text, lang }) {
        const wraps = lang === 'sh' || lang === 'text'
        const attributes = wraps ? ' class="wrap"' : ' tabindex="0" role="group" aria-label="Code"'
        const added = under
        under = ''
        return `<div class="code"><pre${attributes}><code>${escapeHtml(text)}</code></pre></div>\n${added}`
      },
      image({ href }): string {
        throw new Error(
          `docs/${page.slug}.md has an image (${href}), which the site can't show yet`,
        )
      },
      html({ text }: Tokens.HTML | Tokens.Tag): string {
        throw new Error(
          `docs/${page.slug}.md has HTML outside a code span: ${text.trim().slice(0, 60)}`,
        )
      },
    },
  })
  const body = marked.parser(page.tokens.slice(1))
  if (under) throw new Error(`docs/${page.slug}.md needs a code block`)
  return body
}

// In the copies, links between pages already work. Only links to other files need the full address.
function markdownCopy(page: Parsed, findLink: FindLink): string {
  let copy = page.source
  new Marked().walkTokens(page.tokens, (token) => {
    if (token.type !== 'link') return
    const target = findLink(page, token.href)
    if (target.kind === 'github') copy = copy.replaceAll(`](${token.href})`, `](${target.url})`)
  })
  return copy
}

function pageList(pages: Parsed[], current: Parsed): string {
  const items = pages.map((page) => {
    const here = page === current ? ' aria-current="page"' : ''
    return `<li><a href="${urlOf(page.slug)}"${here}>${escapeHtml(page.title)}</a></li>`
  })
  return `<ul>\n${items.join('\n')}\n</ul>`
}

function headingList(sections: Heading[]): string {
  const items = sections.map(({ id, text }) => `<li><a href="#${id}">${escapeHtml(text)}</a></li>`)
  return `<ul>\n${items.join('\n')}\n</ul>`
}

function pager(pages: Parsed[], current: Parsed): string {
  const at = pages.indexOf(current)
  const link = (page: Parsed | undefined, rel: 'prev' | 'next', label: string) =>
    page
      ? `<a class="${rel}" rel="${rel}" href="${urlOf(page.slug)}"><span>${label}</span> ${escapeHtml(page.title)}</a>`
      : ''
  return `<nav class="pager" aria-label="Previous and next">
${link(pages[at - 1], 'prev', 'Previous')}
${link(pages[at + 1], 'next', 'Next')}
</nav>`
}

function renderPage(pages: Parsed[], page: Parsed, findLink: FindLink, extra?: Extra): string {
  const sections = page.headings.filter((heading) => heading.depth === 2)
  const long = sections.length >= LONG_PAGE
  const list = pageList(pages, page)
  const title = escapeHtml(page.title)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Tack docs</title>
<meta name="description" content="${escapeHtml(page.summary)}">
<link rel="alternate" type="text/markdown" href="/docs/${page.slug}.md">
<link rel="stylesheet" href="/docs.css">
${extra?.head ?? ''}<script src="/docs.js" defer></script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header>
<a class="home" href="/"><span class="pin" aria-hidden="true"></span>Tack</a>
<a href="/docs">Docs</a>
</header>
<details class="menu">
<summary>All docs</summary>
<nav aria-label="Docs">${list}</nav>
</details>
<div class="frame">
<nav class="side" aria-label="Docs">${list}</nav>
<main id="content" tabindex="-1">
<h1>${title}</h1>
${long ? `<details class="contents">\n<summary>On this page</summary>\n<nav aria-label="On this page">${headingList(sections)}</nav>\n</details>` : ''}
${renderBody(page, findLink, extra)}
${pager(pages, page)}
<footer>
<a href="/docs/${page.slug}.md">This page as Markdown</a>
<a href="${GITHUB}">GitHub</a>
<a href="/privacy">Privacy</a>
</footer>
</main>
${long ? `<nav class="aside" aria-labelledby="on-this-page">\n<p id="on-this-page">On this page</p>\n${headingList(sections)}\n</nav>` : ''}
</div>
</body>
</html>
`
}

function llmsText(pages: Parsed[]): string {
  const lines = pages.map(
    ({ slug, title, summary }) => `- [${title}](/docs/${slug}.md): ${summary}`,
  )
  return `# Tack

> Comments pinned to a live prototype through one script tag. An AI assistant reads and resolves them through an MCP server.

## Docs

${lines.join('\n')}
`
}

// Returns the files to write, by their path in the site.
export function buildDocs({ pages, read, exists, extras }: DocsInput): Record<string, string> {
  const parsed = pages.map((page) => parse(page, read(page.slug)))
  const findLink = linkFinder(parsed, exists)
  const files: Record<string, string> = { 'llms.txt': llmsText(parsed) }
  for (const page of parsed) {
    files[fileOf(page.slug)] = renderPage(
      parsed,
      page,
      findLink,
      extras?.[page.slug]?.(page.source),
    )
    files[`docs/${page.slug}.md`] = markdownCopy(page, findLink)
  }
  return files
}
