import { beforeEach, describe, expect, test } from 'vitest'
import { buildRecord } from '../src/record'

function mount(html: string): HTMLElement {
  document.body.innerHTML = `<div id="root">${html}</div>`
  return document.querySelector('#root') as HTMLElement
}

describe('buildRecord', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  test('removes private content and leaves the live page untouched', () => {
    document.body.innerHTML = `
      <form id="f">
        <label>Email <input name="email" value="a@b.co"></label>
        <input type="password" value="hunter2">
        <textarea>secret note</textarea>
        <div data-stet-ignore><span>0xABCDEF wallet</span></div>
        <button onclick="x()">Send</button>
        <script>var t = 1</script>
      </form>`
    const form = document.querySelector('#f') as HTMLElement
    ;(form.querySelector('[name=email]') as HTMLInputElement).value = 'typed@later.com'
    const before = form.outerHTML
    const r = buildRecord(form)
    expect(r.markup).not.toContain('a@b.co')
    expect(r.markup).not.toContain('typed@later.com')
    expect(r.markup).not.toContain('hunter2')
    expect(r.markup).not.toContain('type="password"')
    expect(r.markup).not.toContain('secret note')
    expect(r.markup).not.toContain('0xABCDEF')
    expect(r.markup).not.toContain('onclick')
    expect(r.markup).not.toContain('var t')
    expect(r.text).not.toContain('0xABCDEF')
    expect(r.text).not.toContain('secret note')
    expect(r.text).not.toContain('var t')
    expect(r.text).toContain('Email')
    expect(r.values).toEqual({})
    expect(form.outerHTML).toBe(before)
    expect((form.querySelector('[name=email]') as HTMLInputElement).value).toBe('typed@later.com')
    expect((form.querySelector('textarea') as HTMLTextAreaElement).value).toBe('secret note')
  })

  test('cuts text to 500 and markup to 4096', () => {
    const big = document.createElement('div')
    big.innerHTML = `<p>${'y'.repeat(9000)}</p>`
    expect(buildRecord(big).markup.length).toBe(4096)
    expect(buildRecord(big).text.length).toBe(500)
  })

  test('does not split an emoji at the text boundary', () => {
    const el = mount(`<p>${'a'.repeat(499)}😀tail</p>`)
    const r = buildRecord(el)
    expect(Array.from(r.text).length).toBe(500)
    expect(r.text.endsWith('😀')).toBe(true)
  })

  test('does not split an emoji at the markup boundary', () => {
    const head = '<p>'
    const el = document.createElement('div')
    el.innerHTML = `${head}${'a'.repeat(4096 - '<div>'.length - head.length - 1)}😀tail</p>`
    const markup = buildRecord(el).markup
    expect(markup.length).toBe(4095)
    expect(/[\ud800-\udbff]$/.test(markup)).toBe(false)
  })

  test('an input being commented has no typed value', () => {
    const el = mount('<input id="i" name="n" value="orig" placeholder="Your name">')
    const input = el.querySelector('#i') as HTMLInputElement
    input.value = 'typed secret'
    const r = buildRecord(input)
    expect(r.markup).not.toContain('typed secret')
    expect(r.markup).not.toContain('orig')
    expect(r.markup).toContain('placeholder="Your name"')
    expect(r.markup.startsWith('<input')).toBe(true)
  })

  test('removes a password input that is itself commented', () => {
    const el = mount('<input id="p" type="password" value="hunter2">')
    const r = buildRecord(el.querySelector('#p') as Element)
    expect(r).toEqual({ text: '', values: {}, markup: '<input></input>' })
  })

  test('an element inside a data-stet-ignore ancestor gives an empty record', () => {
    const el = mount('<section data-stet-ignore><p id="x">0xABCDEF</p></section>')
    expect(buildRecord(el.querySelector('#x') as Element)).toEqual({
      text: '',
      values: {},
      markup: '<p></p>',
    })
  })

  test('the commented element itself marked data-stet-ignore gives an empty record', () => {
    const el = mount('<section id="x" data-stet-ignore class="a">0xABCDEF</section>')
    expect(buildRecord(el.querySelector('#x') as Element)).toEqual({
      text: '',
      values: {},
      markup: '<section></section>',
    })
  })

  test('a nested data-stet-ignore keeps its tag and loses content and attributes', () => {
    const el = mount('<div data-stet-ignore class="wallet" id="w"><b>0xABCDEF</b></div><p>ok</p>')
    const r = buildRecord(el)
    expect(r.markup).toContain('<div></div>')
    expect(r.markup).not.toContain('wallet')
    expect(r.markup).not.toContain('0xABCDEF')
    expect(r.text).toBe('ok')
  })

  test('removes hidden, card and one-time-code inputs and password autocomplete', () => {
    const el = mount(`
      <input type="hidden" name="csrf" value="tok123">
      <input name="card" autocomplete="cc-number" placeholder="4111">
      <input name="otp" autocomplete="one-time-code">
      <input name="pw" autocomplete="new-password">
      <input name="pw2" autocomplete="current-password">
      <input name="plain" autocomplete="email">`)
    const m = buildRecord(el).markup
    expect(m).not.toContain('tok123')
    expect(m).not.toContain('csrf')
    expect(m).not.toContain('cc-number')
    expect(m).not.toContain('one-time-code')
    expect(m).not.toContain('new-password')
    expect(m).not.toContain('current-password')
    expect(m).toContain('name="plain"')
  })

  test('drops script-like and oversized url attributes, keeps short normal ones', () => {
    const el = mount(`
      <a id="a" href="javascript:alert(1)">x</a>
      <a id="b" href=" JaVaScRiPt:alert(1)">x</a>
      <img id="c" src="data:image/png;base64,${'A'.repeat(300)}">
      <img id="d" src="/logo.png">
      <a id="e" href="https://example.com/page">y</a>`)
    const r = buildRecord(el)
    expect(r.markup).not.toContain('javascript')
    expect(r.markup).not.toContain('data:image')
    expect(r.markup).toContain('src="/logo.png"')
    expect(r.markup).toContain('href="https://example.com/page"')
  })

  test('drops long data, style, srcset and srcdoc attributes', () => {
    const el = mount(
      `<div data-big="${'z'.repeat(101)}" data-small="ok" style="${'a:b;'.repeat(60)}" srcset="x 1x" srcdoc="<p>hi</p>">t</div>`,
    )
    const m = buildRecord(el).markup
    expect(m).not.toContain('data-big')
    expect(m).toContain('data-small="ok"')
    expect(m).not.toContain('style=')
    expect(m).not.toContain('srcset')
    expect(m).not.toContain('srcdoc')
  })

  test('removes an on* attribute from the root element', () => {
    const el = mount('')
    el.setAttribute('onclick', 'steal()')
    el.setAttribute('onmouseover', 'steal()')
    const m = buildRecord(el).markup
    expect(m).not.toContain('onclick')
    expect(m).not.toContain('onmouseover')
    expect(m).toContain('id="root"')
  })

  test('keeps an svg tag and removes its children', () => {
    const el = mount('<svg id="s" viewBox="0 0 1 1"><text>secret</text><path d="M0 0"/></svg>')
    const r = buildRecord(el)
    expect(r.markup).toContain('<svg')
    expect(r.markup).toContain('viewBox="0 0 1 1"')
    expect(r.markup).not.toContain('path')
    expect(r.markup).not.toContain('secret')
    expect(r.text).toBe('')
  })

  test('empties contenteditable content but keeps contenteditable=false content', () => {
    const el = mount(`
      <div contenteditable>draft one</div>
      <div contenteditable="true">draft two</div>
      <div contenteditable="false">static</div>`)
    const r = buildRecord(el)
    expect(r.markup).not.toContain('draft')
    expect(r.text).not.toContain('draft')
    expect(r.text).toContain('static')
  })

  test('select loses selected but keeps option labels', () => {
    const el = mount(
      '<select><option value="1">One</option><option value="2" selected>Two</option></select>',
    )
    const r = buildRecord(el)
    expect(r.markup).not.toContain('selected')
    expect(r.markup).not.toContain('value=')
    expect(r.text).toBe('One Two')
  })

  test('keeps words in separate blocks apart but inline words together', () => {
    const el = mount('<p>Hel<b>lo</b></p><p>there</p>')
    expect(buildRecord(el).text).toBe('Hello there')
  })

  test('empties output and textarea, removes checked', () => {
    const el = mount('<output>42</output><textarea>note</textarea><input type="checkbox" checked>')
    const m = buildRecord(el).markup
    expect(m).toContain('<output></output>')
    expect(m).toContain('<textarea></textarea>')
    expect(m).not.toContain('checked')
  })

  test('removes style, noscript, template, iframe, object, embed and comments', () => {
    const el = document.createElement('div')
    el.appendChild(document.createElement('iframe'))
    el.insertAdjacentHTML(
      'beforeend',
      `
      <style>.a{color:red}</style><noscript>nojs</noscript>
      <template><i>tpl</i></template>
      <object data="/o"></object><embed src="/e">
      <!-- private comment --><p>kept</p>`,
    )
    const r = buildRecord(el)
    for (const word of [
      'color:red',
      'nojs',
      'tpl',
      'iframe',
      '<object',
      '<embed',
      'private comment',
    ]) {
      expect(r.markup).not.toContain(word)
    }
    expect(r.text).toBe('kept')
  })

  test('leaves the live element and every input value unchanged', () => {
    const el = mount(`
      <input id="a" value="one"><input id="b" type="password" value="two">
      <textarea id="c">three</textarea><svg><path/></svg><!-- c -->`)
    ;(el.querySelector('#a') as HTMLInputElement).value = 'typed'
    const before = el.outerHTML
    buildRecord(el)
    expect(el.outerHTML).toBe(before)
    expect((el.querySelector('#a') as HTMLInputElement).value).toBe('typed')
    expect((el.querySelector('#b') as HTMLInputElement).value).toBe('two')
    expect((el.querySelector('#c') as HTMLTextAreaElement).value).toBe('three')
    expect(document.querySelectorAll('input').length).toBe(2)
  })

  test('works on a detached element', () => {
    const el = document.createElement('section')
    el.innerHTML = '<h2>Title</h2><input value="x">'
    const r = buildRecord(el)
    expect(r.text).toBe('Title')
    expect(r.markup).toBe('<section><h2>Title</h2><input></section>')
  })

  test('returns the empty record when anything throws', () => {
    const el = document.createElement('div')
    el.innerHTML = '<p>hi</p>'
    const realClone = el.cloneNode.bind(el)
    el.cloneNode = ((deep?: boolean) => {
      const clone = realClone(deep) as Element
      Object.defineProperty(clone, 'outerHTML', {
        get() {
          throw new Error('boom')
        },
      })
      return clone
    }) as typeof el.cloneNode
    expect(buildRecord(el)).toEqual({ text: '', values: {}, markup: '' })
  })
})
