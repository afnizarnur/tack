import { describe, expect, test } from 'vitest'
import { buildDocs, type Extra, slugger } from '../scripts/docs-lib'

const PAGES = [
  { slug: 'start', summary: 'The first page.' },
  { slug: 'setup', summary: 'How to "add" it.' },
  { slug: 'limits', summary: 'What does not work.' },
]
const FILES = ['README.md', 'docs/development.md', 'packages/api/src/mcp.ts']

function build(changes: Record<string, string> = {}, extras: Record<string, Extra> = {}) {
  const sources: Record<string, string> = {
    start: '# Start here\n\nHello.\n',
    setup: '# Add Tack\n\n## Allow the addresses\n\nText.\n',
    limits: '# Known limits\n\nText.\n',
    ...changes,
  }
  return buildDocs({
    pages: PAGES,
    read: (slug) => sources[slug],
    exists: (path) => FILES.includes(path),
    extras: Object.fromEntries(Object.entries(extras).map(([slug, extra]) => [slug, () => extra])),
  })
}

const parsed = (html: string) => new DOMParser().parseFromString(html, 'text/html')

describe('docs files', () => {
  test('the first page is /docs, and every page has a page and a copy', () => {
    expect(Object.keys(build()).sort()).toEqual([
      'docs.html',
      'docs/limits.html',
      'docs/limits.md',
      'docs/setup.html',
      'docs/setup.md',
      'docs/start.md',
      'llms.txt',
    ])
  })

  test('llms.txt lists each copy with one line', () => {
    const lines = build()
      ['llms.txt'].split('\n')
      .filter((line) => line.startsWith('- '))
    expect(lines).toEqual([
      '- [Start here](/docs/start.md): The first page.',
      '- [Add Tack](/docs/setup.md): How to "add" it.',
      '- [Known limits](/docs/limits.md): What does not work.',
    ])
  })
})

describe('docs links', () => {
  const links = (source: string) =>
    [...parsed(build({ setup: source })['docs/setup.html']).querySelectorAll('main p a')].map((a) =>
      a.getAttribute('href'),
    )

  test('links between pages become site links', () => {
    const source =
      '# Add Tack\n\n[a](start.md) [b](limits.md) [c](#here) [d](setup.md#here)\n\n## Here\n'
    expect(links(source)).toEqual(['/docs', '/docs/limits', '#here', '/docs/setup#here'])
  })

  test('links to files that are not published go to GitHub, in the copy too', () => {
    const source =
      '# Add Tack\n\n[a](development.md#docs) [b](../packages/api/src/mcp.ts) [c](limits.md)\n'
    const base = 'https://github.com/afnizarnur/tack/blob/main'
    expect(links(source)).toEqual([
      `${base}/docs/development.md#docs`,
      `${base}/packages/api/src/mcp.ts`,
      '/docs/limits',
    ])
    const copy = build({ setup: source })['docs/setup.md']
    expect(copy).toContain(`[a](${base}/docs/development.md#docs)`)
    expect(copy).toContain('[c](limits.md)')
  })

  test('links to other sites stay as they are', () => {
    expect(links('# Add Tack\n\n[a](https://bun.sh/x?a=1&b=2)\n')).toEqual([
      'https://bun.sh/x?a=1&b=2',
    ])
  })

  test.each([
    ['a missing file', '[a](nope.md)', 'no such file'],
    ['a missing heading', '[a](limits.md#nope)', 'no heading'],
    ['a missing heading on the same page', '[a](#nope)', 'no heading'],
    ['a file outside the repository', '[a](../../x.md)', 'outside'],
    ['a site path', '[a](/docs/setup)', 'relative'],
    ['a script', '[a](javascript:alert(1))', 'relative'],
  ])('%s stops the build', (_, link, why) => {
    expect(() => build({ setup: `# Add Tack\n\n${link}\n` })).toThrow(why)
  })
})

describe('extras', () => {
  const withExtra = (setup: string) =>
    buildDocs({
      pages: PAGES,
      read: (slug) => (slug === 'setup' ? setup : `# ${slug}\n\n\`\`\`sh\nls\n\`\`\`\n`),
      exists: () => true,
      extras: {
        setup: (markdown) => ({
          head: '<meta name="extra">\n',
          underFirstCode: `<aside>${markdown.length}</aside>\n`,
        }),
      },
    })

  test('go under the first code block of their own page only', () => {
    const source = '# T\n\n```sh\none\n```\n\n```sh\ntwo\n```\n'
    const files = withExtra(source)
    const page = parsed(files['docs/setup.html'])
    expect(page.querySelectorAll('aside')).toHaveLength(1)
    expect(page.querySelector('.code + aside')?.textContent).toBe(String(source.length))
    expect(page.querySelector('aside + .code')?.textContent).toContain('two')
    expect(page.head.querySelector('[name="extra"]')).not.toBeNull()
    expect(files['docs/setup.md']).toBe(source)
    expect(files['docs/limits.html']).not.toContain('extra')
    expect(files['docs/limits.html']).not.toContain('<aside>')
  })

  test('a page without a code block stops the build', () => {
    expect(() => withExtra('# T\n\nText.\n')).toThrow('needs a code block')
  })
})

describe('docs pages', () => {
  test('headings get the ids GitHub gives them', () => {
    const id = slugger()
    expect(id('"Comments couldn\'t load. Try reloading."')).toBe(
      'comments-couldnt-load-try-reloading',
    )
    expect(id('Next.js')).toBe('nextjs')
    expect(id('Next.js')).toBe('nextjs-1')
    const page = parsed(
      build({ setup: '# T\n\n## The `tag` & you\n\n### Vite\n' })['docs/setup.html'],
    )
    expect([...page.querySelectorAll('h2, h3')].map((h) => h.id)).toEqual(['the-tag--you', 'vite'])
  })

  test('placeholders in code stay, escaped', () => {
    const source =
      '# T\n\n```html\n<script src="https://<your-tack-address>/loader.js"></script>\n```\n'
    const html = build({ setup: source })['docs/setup.html']
    expect(html).toContain('&lt;your-tack-address&gt;')
    expect(parsed(html).querySelector('pre code')?.textContent).toBe(
      '<script src="https://<your-tack-address>/loader.js"></script>',
    )
  })

  test('HTML, images and a missing title stop the build', () => {
    expect(() => build({ setup: '# T\n\nUse <token> here.\n' })).toThrow('HTML')
    expect(() => build({ setup: '# T\n\n![a](a.png)\n' })).toThrow('image')
    expect(() => build({ setup: 'No title.\n' })).toThrow('must start with')
    expect(() => build({ setup: '# T\n\n# U\n' })).toThrow('more than one')
  })

  test('a page marks itself in the menu and links to its neighbours', () => {
    const page = parsed(build()['docs/setup.html'])
    expect(page.title).toBe('Add Tack')
    expect(page.querySelector('.side [aria-current="page"]')?.textContent).toBe('Add Tack')
    expect(page.querySelector('[rel="prev"]')?.getAttribute('href')).toBe('/docs')
    expect(page.querySelector('[rel="next"]')?.getAttribute('href')).toBe('/docs/limits')
    expect(page.querySelector('.skip')?.getAttribute('href')).toBe('#content')
    expect(page.querySelector('main')?.id).toBe('content')
  })

  test('only a long page lists what is on it', () => {
    const long = `# T\n\n${['One', 'Two', 'Three', 'Four'].map((t) => `## ${t}\n`).join('\n')}`
    const lists = (source: string) =>
      [...parsed(build({ setup: source })['docs/setup.html']).querySelectorAll('.aside a')].map(
        (a) => a.getAttribute('href'),
      )
    expect(lists(long)).toEqual(['#one', '#two', '#three', '#four'])
    expect(lists('# T\n\n## One\n')).toEqual([])
  })
})

describe('parts the site adds', () => {
  const thread = (under: string) => ({
    under,
    comments: [
      { by: 'Tomás Rey', ago: '2d', text: 'Why <not>?' },
      { by: 'Dimas', ago: '1d', text: 'Add it.' },
    ],
  })

  test('a thread goes under its heading, on the page only', () => {
    const files = build({}, { setup: { threads: [thread('allow-the-addresses')] } })
    const card = parsed(files['docs/setup.html']).querySelector('h2 + aside.thread')
    expect(card?.querySelector('.marker')?.textContent).toBe('TR')
    const said = [...(card?.querySelectorAll('.said p') ?? [])].map((p) => p.textContent)
    expect(said).toEqual(['Tomás Rey 2d ago', 'Why <not>?', 'Dimas 1d ago', 'Add it.'])
    expect(files['docs/setup.md']).not.toContain('Why')
  })

  test('a thread under a heading that is gone stops the build', () => {
    expect(() => build({}, { setup: { threads: [thread('old-name')] } })).toThrow(
      'docs/setup.md has no heading "old-name"',
    )
  })

  test('an opening takes the place of the title and links to pages', () => {
    const opening = {
      title: 'What brings you here?',
      links: [{ to: 'setup', name: 'I have a prototype', text: 'Add it.' }],
    }
    const page = parsed(build({}, { start: { opening } })['docs.html'])
    expect([...page.querySelectorAll('h1')].map((h1) => h1.textContent)).toEqual([opening.title])
    expect(page.querySelector('.opening a')?.getAttribute('href')).toBe('/docs/setup')
    expect(page.title).toBe('Start here · Tack')
  })

  test('an opening can link to a part of a page, and the build stops when that part is gone', () => {
    const opening = (to: string) => ({ title: 'Hi', links: [{ to, name: 'Go', text: 'There.' }] })
    const html = build({}, { start: { opening: opening('setup#allow-the-addresses') } })[
      'docs.html'
    ]
    expect(parsed(html).querySelector('.opening a')?.getAttribute('href')).toBe(
      '/docs/setup#allow-the-addresses',
    )
    expect(() => build({}, { start: { opening: opening('setup#gone') } })).toThrow(
      'setup.md has no heading with that id',
    )
  })
})
