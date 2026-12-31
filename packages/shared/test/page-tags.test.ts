import { describe, expect, it } from 'bun:test'
import { pageTags, pageTitle } from '../src/page-tags'

describe('page tags', () => {
  it('names Tack once in every title', () => {
    expect(pageTitle('Themes')).toBe('Themes · Tack')
    expect(pageTitle('Run your own Tack')).toBe('Run your own Tack')
  })

  it('gives shared links a full address for the picture', () => {
    const tags = pageTags({
      title: 'Themes',
      summary: 'Looks',
      site: 'https://t.example',
      path: '/docs/themes',
    })
    expect(tags).toContain('property="og:image" content="https://t.example/share.png"')
    expect(tags).toContain('property="og:url" content="https://t.example/docs/themes"')
    expect(tags).toContain('property="og:title" content="Themes"')
  })

  it('leaves the sharing tags out of a page without a summary', () => {
    expect(pageTags({ title: 'Your prototypes' })).not.toContain('og:')
  })

  it('escapes names people chose', () => {
    expect(pageTags({ title: 'Invite link for <b>"Sam"</b>' })).toContain(
      '<title>Invite link for &lt;b&gt;&quot;Sam&quot;&lt;/b&gt; · Tack</title>',
    )
  })
})
