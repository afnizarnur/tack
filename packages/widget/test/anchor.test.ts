import type { Anchor } from '@tack/shared'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { anchorTarget, buildAnchor } from '../src/anchor/build'
import { identifies, resolveAnchor } from '../src/anchor/resolve'
import { isOwnSelector, selectorFor, stableIdFor } from '../src/anchor/selector'
import { isIgnored, safeText } from '../src/sanitize'

const page = `
  <main data-testid="page">
    <h1 id="title">Profile</h1>
    <ul><li class="card">Alpha</li><li class="card">Beta</li><li class="card">Gamma</li></ul>
    <button id=":r3:">Save</button>
  </main>`

beforeEach(() => {
  document.body.innerHTML = page
})

function stubRect(el: Element, rect: Partial<DOMRect>) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ...rect,
  } as DOMRect)
}

function mountTackRoot() {
  const host = document.createElement('tack-root')
  document.body.append(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const inner = document.createElement('button')
  inner.textContent = 'Beta'
  shadow.append(inner)
  const light = document.createElement('button')
  light.id = 'tack-light'
  light.textContent = 'Beta'
  host.append(light)
  return { host, inner, light }
}

describe('safeText', () => {
  test('collapses whitespace and trims', () => {
    const p = document.createElement('p')
    p.textContent = '  a \n\n  b\t c  '
    expect(safeText(p)).toBe('a b c')
  })

  test('is empty inside data-tack-ignore and for contenteditable content', () => {
    document.body.innerHTML =
      '<div data-tack-ignore><p id="a">secret</p></div><div id="b" contenteditable>typed</div>'
    expect(safeText(document.querySelector('#a') as Element)).toBe('')
    expect(safeText(document.querySelector('#b') as Element)).toBe('')
  })

  test('leaves out hidden text', () => {
    document.body.innerHTML =
      '<div id="a">shown <span hidden>0001 2222</span><span style="display:none">x</span></div>'
    expect(safeText(document.querySelector('#a') as Element)).toBe('shown')
  })
})

describe('anchor text is sanitised', () => {
  test('buildAnchor leaves out ignored content and resolveAnchor still matches among siblings', () => {
    document.body.innerHTML = `
      <ul id="l">
        <li class="card">Alpha <span data-tack-ignore>0xAAA</span></li>
        <li class="card">Beta <span data-tack-ignore>0xBBB</span></li>
        <li class="card">Gamma <span data-tack-ignore>0xCCC</span></li>
      </ul>`
    const cards = Array.from(document.querySelectorAll('.card'))
    for (const card of cards) stubRect(card, { width: 10, height: 10 })
    const anchor = buildAnchor(cards[1], 1, 1)
    expect(anchor.text).toBe('Beta')
    expect(anchor.text).not.toContain('0xBBB')
    expect(resolveAnchor({ ...anchor, index: 0 }, document)).toBe(cards[1])
  })
})

describe('selectorFor', () => {
  test('uses a unique non-generated id', () => {
    expect(selectorFor(document.querySelector('h1') as Element)).toBe('#title')
  })

  test('does not use a generated id', () => {
    const button = document.querySelector('button') as Element
    const selector = selectorFor(button)
    expect(selector).not.toContain(':r3:')
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(button)
  })

  test.each([
    'radix-:r1:',
    'input-12345',
    'headlessui-menu-1',
    'react-aria123',
    ':R1a:',
    '«r1»',
    '_r_1_',
    '_R_1_',
    'mui-123',
    'headlessui-menu-button-5',
  ])('ignores the generated id %s', (id) => {
    document.body.innerHTML = `<div><span>x</span><section id="${id}"><b>y</b></section></div>`
    const el = document.querySelector('section') as Element
    const selector = selectorFor(el)
    expect(selector).not.toContain(id)
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(el)
  })

  test.each(['pricing', 'card-2', 'nav_main'])('uses the ordinary id %s', (id) => {
    document.body.innerHTML = `<div><span>x</span><section id="${id}"><b>y</b></section></div>`
    expect(selectorFor(document.querySelector('section') as Element)).toBe(`#${id}`)
  })

  test('does not use a duplicated id', () => {
    document.body.innerHTML = '<div id="dup">a</div><div id="dup">b</div>'
    const second = document.querySelectorAll('div')[1]
    const selector = selectorFor(second)
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(second)
  })

  test('uses a data attribute on the element', () => {
    document.body.innerHTML = '<div><p data-testid="intro">a</p></div>'
    expect(selectorFor(document.querySelector('p') as Element)).toBe('[data-testid="intro"]')
  })

  test('prefers data-tack-id over data-testid over data-id', () => {
    document.body.innerHTML = '<p data-id="c" data-testid="b" data-tack-id="a">x</p>'
    expect(selectorFor(document.querySelector('p') as Element)).toBe('[data-tack-id="a"]')
  })

  test('paths from the nearest ancestor that has a stable attribute', () => {
    const beta = document.querySelectorAll('li')[1]
    const selector = selectorFor(beta)
    expect(selector.startsWith('[data-testid="page"] > ')).toBe(true)
    expect(selector.split(' > ').length - 1).toBeLessThanOrEqual(6)
    expect(document.querySelector(selector)).toBe(beta)
  })

  test('falls back to a unique path from body when the attribute is duplicated', () => {
    document.body.innerHTML = `
      <div data-testid="row"><p>a</p></div>
      <div data-testid="row"><p>b</p></div>`
    const p = document.querySelectorAll('p')[1]
    const selector = selectorFor(p)
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(p)
  })

  test('uses the full path from body when no ancestor is stable, however long', () => {
    let html = '<span id="leaf">leaf</span>'
    for (let i = 0; i < 10; i++) html = `<div>${html}<i></i></div>`
    document.body.innerHTML = html.replace('id="leaf"', '')
    const leaf = document.querySelector('span') as Element
    const selector = selectorFor(leaf)
    expect(selector.startsWith('body > ')).toBe(true)
    expect(selector.split(' > ')).toHaveLength(12)
    expect(document.querySelector(selector)).toBe(leaf)
  })

  test('never uses class names for utility-class-only elements', () => {
    document.body.innerHTML = `
      <div class="flex gap-2 p-4"><p class="text-sm font-bold mt-2">one</p></div>
      <div class="flex gap-2 p-4"><p class="text-sm font-bold mt-2">two</p></div>`
    const second = document.querySelectorAll('p')[1]
    const selector = selectorFor(second)
    expect(selector).not.toContain('.')
    expect(selector).not.toMatch(/flex|gap-2|text-sm|font-bold|mt-2/)
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(second)
  })

  test('returns html and body for themselves', () => {
    expect(selectorFor(document.documentElement)).toBe('html')
    expect(selectorFor(document.body)).toBe('body')
  })

  test('returns an empty string inside tack-root', () => {
    const { host, inner, light } = mountTackRoot()
    expect(selectorFor(host)).toBe('')
    expect(selectorFor(inner)).toBe('')
    expect(selectorFor(light)).toBe('')
  })

  test('caps the selector at 2000 characters and keeps it valid and matching', () => {
    let html = '<span>deep</span>'
    for (let i = 0; i < 300; i++) html = `<div>${html}</div>`
    document.body.innerHTML = html
    const deep = document.querySelector('span') as Element
    const selector = selectorFor(deep)
    expect(selector.length).toBeLessThanOrEqual(2000)
    expect(selector.length).toBeGreaterThan(1500)
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(deep)
  })

  test('keeps working for characters that need escaping in attributes', () => {
    document.body.innerHTML = '<p data-testid="a b:c">x</p>'
    const p = document.querySelector('p') as Element
    expect(document.querySelector(selectorFor(p))).toBe(p)
  })
})

describe('stableIdFor', () => {
  test('prefers data-tack-id, then data-testid, then data-id, then a clean id', () => {
    document.body.innerHTML =
      '<a id="x1" data-id="c" data-testid="b" data-tack-id="a"></a><b id="plain" data-id="c"></b><i id="plain2"></i>'
    const [a, b, i] = Array.from(document.body.children)
    expect(stableIdFor(a)).toBe('a')
    expect(stableIdFor(b)).toBe('c')
    expect(stableIdFor(i)).toBe('plain2')
  })

  test('ignores a generated id', () => {
    document.body.innerHTML = '<p id="input-12345">x</p>'
    expect(stableIdFor(document.querySelector('p') as Element)).toBeUndefined()
  })

  test('looks up to 3 ancestors, nearest first', () => {
    document.body.innerHTML =
      '<div data-testid="far"><div data-testid="near"><i><b><u id="leaf">x</u></b></i></div></div>'
    const leaf = document.querySelector('#leaf') as Element
    expect(stableIdFor(leaf)).toBe('leaf')
    document.body.innerHTML =
      '<div data-testid="far"><div data-testid="near"><i><b><u>x</u></b></i></div></div>'
    expect(stableIdFor(document.querySelector('u') as Element)).toBe('near')
    document.body.innerHTML = '<div data-testid="far"><div><i><b><u>x</u></b></i></div></div>'
    expect(stableIdFor(document.querySelector('u') as Element)).toBeUndefined()
  })

  test('ignores a value over 200 characters and tries the next attribute', () => {
    const long = 'a'.repeat(201)
    document.body.innerHTML = `<p data-tack-id="${long}" data-testid="ok">x</p>`
    expect(stableIdFor(document.querySelector('p') as Element)).toBe('ok')
    document.body.innerHTML = `<p data-tack-id="${'a'.repeat(200)}">x</p>`
    expect(stableIdFor(document.querySelector('p') as Element)).toHaveLength(200)
  })
})

describe('buildAnchor', () => {
  test('records selector, text, index and stable id', () => {
    const beta = document.querySelectorAll('li')[1]
    stubRect(beta, { left: 10, top: 20, width: 100, height: 50 })
    const a = buildAnchor(beta, 35, 30)
    expect(a.text).toBe('Beta')
    expect(a.selector).toBe(selectorFor(beta))
    expect(a.stableId).toBeUndefined()
    expect(a.index).toBe(Array.from(document.querySelectorAll(a.selector)).indexOf(beta))
    expect(a.offsetX).toBe(25)
    expect(a.offsetY).toBe(20)
  })

  test('records the stable id of the element itself, never an ancestor', () => {
    document.body.innerHTML = '<div data-testid="outer"><p data-tack-id="inner">x</p><b>y</b></div>'
    expect(buildAnchor(document.querySelector('p') as Element, 0, 0).stableId).toBe('inner')
    expect(buildAnchor(document.querySelector('b') as Element, 0, 0).stableId).toBeUndefined()
  })

  test('truncates text to 500 characters', () => {
    const p = document.createElement('p')
    p.textContent = 'x'.repeat(900)
    document.body.append(p)
    expect(buildAnchor(p, 0, 0).text).toHaveLength(500)
  })

  test('rounds offsets to two decimals', () => {
    const h1 = document.querySelector('h1') as Element
    stubRect(h1, { left: 0, top: 0, width: 3, height: 3 })
    const a = buildAnchor(h1, 1, 2)
    expect(a.offsetX).toBe(33.33)
    expect(a.offsetY).toBe(66.67)
  })

  test('clamps clicks outside the box to 0 or 100', () => {
    const h1 = document.querySelector('h1') as Element
    stubRect(h1, { left: 100, top: 100, width: 50, height: 20 })
    expect(buildAnchor(h1, 0, 500)).toMatchObject({ offsetX: 0, offsetY: 100 })
    expect(buildAnchor(h1, 999, -5)).toMatchObject({ offsetX: 100, offsetY: 0 })
  })

  test('uses 50 and 50 for a zero-size element', () => {
    const h1 = document.querySelector('h1') as Element
    stubRect(h1, {})
    expect(buildAnchor(h1, 40, 40)).toMatchObject({ offsetX: 50, offsetY: 50 })
  })

  test('index ignores matching elements inside tack-root', () => {
    document.body.innerHTML = '<p data-testid="dup">one</p>'
    const host = document.createElement('tack-root')
    const ghost = document.createElement('p')
    ghost.setAttribute('data-testid', 'dup')
    ghost.textContent = 'ghost'
    host.append(ghost)
    document.body.prepend(host)
    const p = document.querySelector('body > p') as Element
    const a = buildAnchor(p, 0, 0)
    expect(a.selector).toBe('[data-testid="dup"]')
    expect(a.index).toBe(0)
  })

  test('produces a valid Anchor shape', () => {
    const a = buildAnchor(document.querySelector('h1') as Element, 0, 0)
    expect(a.selector.length).toBeLessThanOrEqual(2000)
    expect(Number.isInteger(a.index)).toBe(true)
    expect(a.index).toBeGreaterThanOrEqual(0)
  })
})

describe('anchors inside data-tack-ignore', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <main id="account">
        <section data-tack-ignore id="wallet-0xabc">
          <p data-testid="balance-0xabc">Balance</p>
          <span id="secret-1" data-id="row-9" data-tack-id="keep-9">0xABCDEF</span>
        </section>
      </main>`
  })

  test('isIgnored covers the marked element and everything inside it', () => {
    document.body.insertAdjacentHTML('beforeend', '<div DATA-TACK-IGNORE><b>x</b></div><i>y</i>')
    expect(isIgnored(document.querySelector('[data-tack-ignore]') as Element)).toBe(true)
    expect(isIgnored(document.querySelector('#secret-1') as Element)).toBe(true)
    expect(isIgnored(document.querySelector('b') as Element)).toBe(true)
    expect(isIgnored(document.querySelector('i') as Element)).toBe(false)
    expect(isIgnored(document.querySelector('main') as Element)).toBe(false)
  })

  test('uses no id from inside the ignored part and omits the stable id', () => {
    for (const el of [
      document.querySelector('#secret-1') as Element,
      document.querySelector('[data-testid]') as Element,
      document.querySelector('section') as Element,
    ]) {
      const anchor = buildAnchor(el, 0, 0)
      expect(anchor.stableId).toBeUndefined()
      expect(anchor.selector).not.toMatch(/secret|row-9|keep-9|balance|wallet/)
      expect(anchor.text).toBe('')
      expect(resolveAnchor(anchor, document)).toBe(el)
    }
  })

  test('starts the path from the nearest anchor outside the ignored part', () => {
    const el = document.querySelector('#secret-1') as Element
    expect(buildAnchor(el, 0, 0).selector).toBe(
      '#account > section:nth-of-type(1) > span:nth-of-type(1)',
    )
  })

  test('falls back to a path from body when no outer anchor exists', () => {
    document.body.innerHTML = '<div><div data-tack-ignore id="x1"><b id="x2">0x1</b></div></div>'
    const el = document.querySelector('b') as Element
    const anchor = buildAnchor(el, 0, 0)
    expect(anchor.selector).toBe(
      'body > div:nth-of-type(1) > div:nth-of-type(1) > b:nth-of-type(1)',
    )
    expect(resolveAnchor(anchor, document)).toBe(el)
  })
})

describe('resolveAnchor', () => {
  test('round trip, reorder, text change, removal and invalid selector', () => {
    const title = document.querySelector('h1') as Element
    expect(selectorFor(title)).toBe('#title')
    const beta = document.querySelectorAll('li')[1]
    expect(document.querySelector(selectorFor(beta))).toBe(beta)
    expect(selectorFor(document.querySelector('button') as Element)).not.toContain(':r3:')

    const a = buildAnchor(beta, 0, 0)
    expect(a.text).toBe('Beta')
    expect(resolveAnchor(a, document)).toBe(beta)

    const ul = document.querySelector('ul') as Element
    ul.prepend(ul.lastElementChild as Element)
    expect(resolveAnchor(a, document)?.textContent).toBe('Beta')

    beta.textContent = 'Beta 2'
    expect(resolveAnchor(a, document)).not.toBeNull()

    ul.remove()
    expect(resolveAnchor(a, document)).toBeNull()

    expect(resolveAnchor({ ...a, selector: '::::' }, document)).toBeNull()
  })

  test('with several matches and no text match, uses the index', () => {
    document.body.innerHTML =
      '<p data-testid="row">a</p><p data-testid="row">b</p><p data-testid="row">c</p>'
    const anchor = {
      selector: '[data-testid="row"]',
      text: 'zzz',
      index: 2,
      offsetX: 0,
      offsetY: 0,
    }
    expect(resolveAnchor(anchor, document)?.textContent).toBe('c')
  })

  test('with several matches, no text match and index out of range, returns the first', () => {
    document.body.innerHTML = '<p data-testid="row">a</p><p data-testid="row">b</p>'
    const anchor = {
      selector: '[data-testid="row"]',
      text: 'zzz',
      index: 9,
      offsetX: 0,
      offsetY: 0,
    }
    expect(resolveAnchor(anchor, document)?.textContent).toBe('a')
  })

  test('with several matches and no index, returns the first', () => {
    document.body.innerHTML = '<p data-testid="row">a</p><p data-testid="row">b</p>'
    const anchor = { selector: '[data-testid="row"]', text: 'zzz', offsetX: 0, offsetY: 0 }
    expect(resolveAnchor(anchor, document)?.textContent).toBe('a')
  })

  test('a single positional match with other text yields to the element that still has the saved text', () => {
    document.body.innerHTML = '<ul><li>Alpha</li><li>Beta</li></ul>'
    const anchor = {
      selector: 'body > ul:nth-of-type(1) > li:nth-of-type(2)',
      text: 'Alpha',
      index: 0,
      offsetX: 0,
      offsetY: 0,
    }
    expect(resolveAnchor(anchor, document)?.textContent).toBe('Alpha')
  })

  test.each([
    ['10', '20', '30', '20', '25', '30'],
    ['$1,204.50', '$2,000.00', '$3,100.25', '$2,000.00', '$2,050.75', '$3,100.25'],
  ])('a changed number keeps its pin: %s', (a1, a2, a3, b1, b2, b3) => {
    document.body.innerHTML = `<div><span>${a1}</span><span>${a2}</span><span>${a3}</span></div>`
    const second = document.querySelectorAll('span')[1]
    const anchor = buildAnchor(second, 0, 0)
    const cells = document.querySelectorAll('span')
    cells[0].textContent = b1
    cells[1].textContent = b2
    cells[2].textContent = b3
    expect(resolveAnchor(anchor, document)).toBe(second)
    expect(second.textContent).toBe(b2)
  })

  test('three reordered cards: the anchor for Beta still finds Beta', () => {
    document.body.innerHTML = '<div><p>Alpha</p><p>Beta</p><p>Gamma</p></div>'
    const anchor = buildAnchor(document.querySelectorAll('p')[1], 0, 0)
    const div = document.querySelector('div') as Element
    div.prepend(div.lastElementChild as Element)
    expect(resolveAnchor(anchor, document)?.textContent).toBe('Beta')
  })

  test('a single match whose text changed, with no sibling carrying the old text, is returned', () => {
    document.body.innerHTML = '<div><p>Alpha</p><p>Beta</p><p>Gamma</p></div>'
    const second = document.querySelectorAll('p')[1]
    const anchor = buildAnchor(second, 0, 0)
    second.textContent = 'Delta'
    expect(resolveAnchor(anchor, document)).toBe(second)
  })

  test('identifies needs three letters', () => {
    expect(identifies('ab1')).toBe(false)
    expect(identifies('abc')).toBe(true)
    expect(identifies('€12')).toBe(false)
    expect(identifies('Añadir')).toBe(true)
    expect(identifies('')).toBe(false)
  })

  test('a single match is returned even when its text is completely different', () => {
    document.body.innerHTML = '<p id="price">Total: 41</p>'
    const anchor = { selector: '#price', text: 'Total: 9000', index: 0, offsetX: 0, offsetY: 0 }
    expect(resolveAnchor(anchor, document)).toBe(document.querySelector('#price'))
  })

  test('an empty or invalid selector never throws and ends in null without a stable id', () => {
    for (const selector of ['', '   ', '::::', '[', '#', 'p >']) {
      const anchor = { selector, text: '', offsetX: 0, offsetY: 0 }
      expect(() => resolveAnchor(anchor, document)).not.toThrow()
      expect(resolveAnchor(anchor, document)).toBeNull()
    }
  })

  test('an invalid selector still falls back to the stable id', () => {
    document.body.innerHTML = '<p data-testid="hero">x</p>'
    const anchor = { selector: '::::', stableId: 'hero', text: '', offsetX: 0, offsetY: 0 }
    expect(resolveAnchor(anchor, document)).toBe(document.querySelector('p'))
  })

  test('the stable id fallback finds the element after its path changed', () => {
    document.body.innerHTML = '<section><p data-tack-id="hero">x</p></section>'
    const p = document.querySelector('p') as Element
    stubRect(p, { width: 10, height: 10 })
    const a = buildAnchor(p, 1, 1)
    expect(a.stableId).toBe('hero')
    const wrapper = document.createElement('div')
    const section = document.querySelector('section') as Element
    section.replaceWith(wrapper)
    wrapper.append(p)
    expect(document.querySelector(a.selector)).toBe(p)
    wrapper.remove()
    const moved = document.createElement('div')
    moved.innerHTML = '<article><main><p data-tack-id="hero">x</p></main></article>'
    document.body.append(moved)
    const newP = moved.querySelector('p')
    expect(resolveAnchor({ ...a, selector: 'section > p' }, document)).toBe(newP)
  })

  test('the stable id fallback tries attributes in order and needs a single match', () => {
    document.body.innerHTML = `
      <p data-testid="k" id="first">1</p>
      <p data-testid="k">2</p>
      <p data-id="k" id="second">3</p>`
    const anchor = { selector: 'nope', stableId: 'k', text: '', offsetX: 0, offsetY: 0 }
    expect(resolveAnchor(anchor, document)?.id).toBe('second')
    document.body.innerHTML = '<p data-tack-id="k">1</p><p id="k">2</p>'
    expect(resolveAnchor(anchor, document)?.textContent).toBe('1')
    document.body.innerHTML = '<p id="k">2</p>'
    expect(resolveAnchor(anchor, document)?.textContent).toBe('2')
    document.body.innerHTML = '<p data-id="k">1</p><p data-id="k">2</p>'
    expect(resolveAnchor(anchor, document)).toBeNull()
  })

  test('escapes the stable id', () => {
    document.body.innerHTML = '<p data-testid="a b:c">x</p>'
    const anchor = { selector: 'nope', stableId: 'a b:c', text: '', offsetX: 0, offsetY: 0 }
    expect(resolveAnchor(anchor, document)).toBe(document.querySelector('p'))
  })

  test('a selector over the length limit still resolves', () => {
    let html = '<span>deep</span>'
    for (let i = 0; i < 300; i++) html = `<div>${html}</div>`
    document.body.innerHTML = html
    const deep = document.querySelector('span') as Element
    const a = buildAnchor(deep, 0, 0)
    expect(a.selector.length).toBeLessThanOrEqual(2000)
    expect(resolveAnchor(a, document)).toBe(deep)
  })

  test('never returns elements inside tack-root', () => {
    document.body.innerHTML = '<button data-testid="b">Beta</button>'
    const { host, inner, light } = mountTackRoot()
    light.setAttribute('data-testid', 'b')
    inner.setAttribute('data-testid', 'b')
    const real = document.querySelector('body > button') as Element
    expect(
      resolveAnchor({ selector: '#tack-light', text: 'Beta', offsetX: 0, offsetY: 0 }, document),
    ).toBeNull()
    expect(
      resolveAnchor(
        { selector: '[data-testid="b"]', text: 'Beta', index: 1, offsetX: 0, offsetY: 0 },
        document,
      ),
    ).toBe(real)
    expect(
      resolveAnchor(
        { selector: 'nope', stableId: 'tack-light', text: '', offsetX: 0, offsetY: 0 },
        document,
      ),
    ).toBeNull()
    const loose = resolveAnchor(
      { selector: '[data-testid="b"]', text: 'Beta', offsetX: 0, offsetY: 0 },
      document,
    )
    expect(loose).toBe(real)
    expect(host.contains(loose)).toBe(false)
  })

  test('searches inside the given root', () => {
    document.body.innerHTML =
      '<ul data-testid="u"><li data-testid="row">Gamma</li></ul><p data-testid="row">Gamma</p>'
    const ul = document.querySelector('ul') as Element
    const anchor = {
      selector: '[data-testid="row"]',
      text: 'Gamma',
      index: 0,
      offsetX: 0,
      offsetY: 0,
    }
    expect(resolveAnchor(anchor, ul)?.tagName).toBe('LI')
  })
})

describe('hardening', () => {
  function shadowPage() {
    document.body.innerHTML = '<div><my-card id="card"></my-card></div><div>Other</div>'
    const host = document.querySelector('my-card') as Element
    const shadow = host.attachShadow({ mode: 'open' })
    const button = document.createElement('button')
    button.textContent = 'Inside'
    shadow.append(button)
    return { host, shadow, button }
  }

  test('anchorTarget returns the page shadow host and selectorFor is empty inside', () => {
    const { host, button } = shadowPage()
    expect(anchorTarget(button)).toBe(host)
    expect(selectorFor(button)).toBe('')
    const a = buildAnchor(button, 0, 0)
    expect(a.selector).toBe('#card')
    expect(resolveAnchor(a, document)).toBe(host)
  })

  test('nested shadow roots resolve to the outermost host', () => {
    const { host, shadow } = shadowPage()
    const inner = document.createElement('div')
    shadow.append(inner)
    const innerShadow = inner.attachShadow({ mode: 'open' })
    const deep = document.createElement('span')
    innerShadow.append(deep)
    expect(anchorTarget(deep)).toBe(host)
    expect(resolveAnchor(buildAnchor(deep, 0, 0), document)).toBe(host)
  })

  test('anchorTarget leaves normal and tack-root elements alone', () => {
    const li = document.querySelector('li') as Element
    expect(anchorTarget(li)).toBe(li)
    const { inner, host } = mountTackRoot()
    expect(anchorTarget(inner)).toBe(inner)
    expect(anchorTarget(host)).toBe(host)
  })

  test('selectorFor is empty for detached elements', () => {
    expect(selectorFor(document.createElement('div'))).toBe('')
  })

  test('selectorFor results start with html, body, # or [', () => {
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      expect(selectorFor(el)).toMatch(/^(html|body|#|\[)/)
    }
  })

  test('a 5000 character data-testid never yields a selector over 2000', () => {
    document.body.innerHTML = `<div><p data-testid="${'x'.repeat(5000)}">a</p><p>b</p></div>`
    const p = document.querySelector('p') as Element
    const selector = selectorFor(p)
    expect(selector.length).toBeLessThanOrEqual(2000)
    expect(selector).not.toBe('')
    expect(document.querySelectorAll(selector)).toHaveLength(1)
    expect(document.querySelector(selector)).toBe(p)
  })

  test('over-length paths still start with body and stay valid', () => {
    let html = '<span>deep</span>'
    for (let i = 0; i < 300; i++) html = `<div>${html}</div>`
    document.body.innerHTML = html
    const selector = selectorFor(document.querySelector('span') as Element)
    expect(selector.startsWith('body ')).toBe(true)
    expect(isOwnSelector(selector)).toBe(true)
  })

  test('malformed anchors never throw', () => {
    expect(resolveAnchor({} as Anchor, document)).toBeNull()
    expect(resolveAnchor(null as unknown as Anchor, document)).toBeNull()
    expect(resolveAnchor({ selector: 123 } as unknown as Anchor, document)).toBeNull()
    const odd = { selector: '#title', text: 5, index: 'x', stableId: 7 } as unknown as Anchor
    expect(resolveAnchor(odd, document)).toBe(document.querySelector('#title'))
    expect(resolveAnchor({ stableId: 7 } as unknown as Anchor, document)).toBeNull()
  })

  test('text over 500 characters still matches after a reorder', () => {
    const long = `${'word '.repeat(200)}end`
    document.body.innerHTML = `<div><p>Alpha</p><p>${long}</p><p>Gamma</p></div>`
    const target = document.querySelectorAll('p')[1]
    const anchor = buildAnchor(target, 0, 0)
    expect(anchor.text.length).toBe(500)
    const div = document.querySelector('div') as Element
    div.prepend(div.lastElementChild as Element)
    expect(resolveAnchor(anchor, document)).toBe(target)
  })

  test('an emoji straddling the 500 boundary does not break the match', () => {
    const text = `${'a'.repeat(499)}😀tail`
    document.body.innerHTML = `<div><p>Alpha</p><p>${text}</p><p>Gamma</p></div>`
    const target = document.querySelectorAll('p')[1]
    const anchor = buildAnchor(target, 0, 0)
    expect(Array.from(anchor.text)).toHaveLength(500)
    expect(anchor.text.endsWith('😀')).toBe(true)
    expect(anchor.text.charCodeAt(anchor.text.length - 1)).toBeGreaterThanOrEqual(0xdc00)
    const div = document.querySelector('div') as Element
    div.prepend(div.lastElementChild as Element)
    expect(resolveAnchor(anchor, document)).toBe(target)
  })

  test('isOwnSelector accepts what selectorFor produces', () => {
    document.body.innerHTML = `
      <main data-testid="page"><h1 id="title">T</h1><ul><li>a</li><li>b</li></ul>
      <button id=":r3:">S</button><p data-testid="a b:c">x</p><i id="1abc">y</i></main>
      <div class="x"><div><span>z</span></div></div>`
    const els = Array.from(document.querySelectorAll('*'))
    expect(els.length).toBeGreaterThan(8)
    for (const el of [...els, document.documentElement]) {
      const selector = selectorFor(el)
      expect(isOwnSelector(selector), selector).toBe(true)
    }
  })

  test('isOwnSelector rejects anything else', () => {
    for (const bad of [
      'div:has(a)',
      'a, b',
      '*',
      'body > div',
      '',
      'x'.repeat(2001),
      '#',
      '[data-foo="x"]',
      'body > p:nth-of-type(1) > ',
      'body > p:nth-of-type(x)',
      'body > p:nth-of-type(1):has(a)',
      '#a,*',
      '#a>b',
      '#x:has(*)',
      'body > a,*:nth-of-type(1)',
      'body > p[x]:nth-of-type(1)',
      'body  p:nth-of-type(1)',
      'body > p:nth-of-type(1) p:nth-of-type(1)',
      'body > p:nth-of-type(0)',
      'body > p:nth-of-type(12345678)',
      '#a > ',
      '[data-testid="a"]x',
      '[data-foo="a"]',
      'body > p:nth-child(1)',
      'body > *:nth-of-type(1)',
      'html, body',
      'body >\np:nth-of-type(1)',
      'body > p:nth-of-type(1)\n',
      'bodyx > p:nth-of-type(1)',
    ]) {
      expect(isOwnSelector(bad), bad).toBe(false)
    }
  })

  test('a foreign selector falls through to the stable id', () => {
    document.body.innerHTML = '<div><p data-testid="t">x</p></div>'
    const anchor = { selector: 'div:has(*)', stableId: 't', text: '', offsetX: 0, offsetY: 0 }
    expect(resolveAnchor(anchor, document)).toBe(document.querySelector('p'))
    expect(resolveAnchor({ ...anchor, stableId: undefined }, document)).toBeNull()
  })

  test('the text rescue stays inside the given root', () => {
    document.body.innerHTML = `
      <section data-testid="w"><ul>Alpha one</ul></section>
      <section data-testid="w"><ul>Beta two</ul></section>`
    const [first, second] = Array.from(document.querySelectorAll('section'))
    const anchor = {
      selector: '[data-testid="w"] > ul:nth-of-type(1)',
      text: 'Alpha one',
      index: 0,
      offsetX: 0,
      offsetY: 0,
    }
    const inSecond = resolveAnchor(anchor, second)
    expect(inSecond).toBe(second.querySelector('ul'))
    expect(first.contains(inSecond)).toBe(false)
    expect(resolveAnchor(anchor, first)).toBe(first.querySelector('ul'))
  })

  test('NaN and infinite coordinates give 50', () => {
    const h1 = document.querySelector('h1') as Element
    stubRect(h1, { left: 0, top: 0, width: 10, height: 10 })
    expect(buildAnchor(h1, Number.NaN, Number.POSITIVE_INFINITY)).toMatchObject({
      offsetX: 50,
      offsetY: 50,
    })
  })

  test('isOwnSelector accepts valid shapes', () => {
    for (const ok of [
      'html',
      'body',
      '#a',
      'body > p:nth-of-type(1)',
      'body p:nth-of-type(1) > b:nth-of-type(1234567)',
      '#a > b:nth-of-type(2)',
      '[data-id="x"] > b:nth-of-type(2)',
      '#\\31 a > b:nth-of-type(2)',
    ]) {
      expect(isOwnSelector(ok), ok).toBe(true)
    }
  })

  test('generator output is accepted by the checker for awkward values', () => {
    const base = [
      'a"b',
      "a'b",
      'a\\b',
      'a b',
      'a:b',
      'a[b]',
      'a,b',
      'a>b',
      '1abc',
      '-1abc',
      '--x',
      'é日本語',
      'smile😀',
      '\u0001ctl',
      'a\tb',
      'x.y',
      '#hash',
      'a+b~c',
      'a(b)',
      '*',
    ]
    const values = new Set<string>()
    for (const b of base) {
      for (const [pre, post] of [
        ['', ''],
        ['x', ''],
        ['', 'x'],
        ['q-', '-z'],
        ['9', ''],
        ['-', '5'],
        ['a', ''],
        ['', '1'],
        ['z', ' '],
        ['é', 'é'],
      ]) {
        values.add(pre + b + post)
      }
      values.add(`${b}${b}`)
    }
    expect(values.size).toBeGreaterThanOrEqual(200)
    let n = 0
    for (const value of values) {
      expect(isOwnSelector(`#${CSS.escape(value)}`), value).toBe(true)
      expect(isOwnSelector(`[data-testid="${CSS.escape(value)}"] > b:nth-of-type(1)`), value).toBe(
        true,
      )
      for (const mode of ['id', 'testid']) {
        document.body.innerHTML = '<div><b>c</b></div>'
        const parent = document.querySelector('div') as Element
        if (mode === 'id') parent.id = value
        else parent.setAttribute('data-testid', value)
        const child = document.querySelector('b') as Element
        for (const el of [parent, child]) {
          const selector = selectorFor(el)
          expect(isOwnSelector(selector), `${mode} ${value} -> ${selector}`).toBe(true)
          n++
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(800)
  })

  test('a foreign comma selector with no stable id resolves to null', () => {
    expect(
      resolveAnchor({ selector: '#a,*', text: '', offsetX: 0, offsetY: 0 }, document),
    ).toBeNull()
  })

  test('a tag name over 2000 characters gives an empty selector', () => {
    const el = document.createElement(`x-${'a'.repeat(2100)}`)
    document.body.append(el)
    expect(selectorFor(el)).toBe('')
  })
})
