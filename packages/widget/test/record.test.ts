import { beforeEach, describe, expect, test, vi } from 'vitest'
import { buildAnchor } from '../src/anchor/build'
import { buildRecord } from '../src/record'
import { safeText, sanitizedClone } from '../src/sanitize'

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
      `<div data-big="${'z'.repeat(101)}" data-id="ok" style="${'a:b;'.repeat(60)}" srcset="x 1x" srcdoc="<p>hi</p>">t</div>`,
    )
    const m = buildRecord(el).markup
    expect(m).not.toContain('data-big')
    expect(m).toContain('data-id="ok"')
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
    expect(r.markup).toContain('id="s"')
    expect(r.markup).not.toContain('viewBox')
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
    Object.defineProperty(el, 'localName', {
      get() {
        throw new Error('boom')
      },
    })
    expect(buildRecord(el)).toEqual({ text: '', values: {}, markup: '' })
  })
})

describe('buildRecord allowlist', () => {
  test('drops value-like attributes on any element', () => {
    const el = mount(`
      <sl-input value="typed via lit"></sl-input>
      <button value="btnval">b</button><data value="dataval">d</data><li value="5">l</li>
      <progress value="70" max="100"></progress><meter value="3"></meter>
      <div aria-valuetext="vtext" aria-valuenow="42"></div>
      <div class="grow-wrap" data-replicated-value="my typed draft"></div>`)
    const m = buildRecord(el).markup
    for (const word of [
      'typed via lit',
      'btnval',
      'dataval',
      'value=',
      'aria-value',
      'my typed draft',
    ]) {
      expect(m).not.toContain(word)
    }
    expect(m).toContain('class="grow-wrap"')
  })

  test('keeps allowlisted attributes', () => {
    const el = mount(
      '<input id="a" class="c" role="textbox" data-testid="t" aria-label="Name" placeholder="Your name" type="text" name="n" data-other="x">',
    )
    const m = buildRecord(el).markup
    for (const attr of [
      'id="a"',
      'class="c"',
      'role="textbox"',
      'data-testid="t"',
      'aria-label="Name"',
      'placeholder="Your name"',
      'type="text"',
      'name="n"',
    ]) {
      expect(m).toContain(attr)
    }
    expect(m).not.toContain('data-other')
  })

  test('removes head content when the record is taken on html', () => {
    document.head.innerHTML =
      '<title>Secret title</title><meta name="csrf-token" content="CSRF123"><link rel="preload" href="/api/me?session=SESS"><base href="/b">'
    document.body.innerHTML = '<p>body text</p>'
    const r = buildRecord(document.documentElement)
    expect(r.markup).not.toContain('CSRF123')
    expect(r.markup).not.toContain('SESS')
    expect(r.markup).not.toContain('csrf')
    expect(r.markup).not.toContain('<head')
    expect(r.text).toBe('body text')
    document.head.innerHTML = ''
  })

  test('reduces urls to path or origin plus path and drops other schemes', () => {
    const el = mount(`
      <a id="a" href="/reset?token=abc#frag">r</a>
      <a id="b" href="https://bucket.s3.amazonaws.com/f.png?X-Amz-Signature=SIG&X-Amz-Credential=C">s</a>
      <a id="c" href="vbscript:msgbox(1)">v</a>
      <a id="d" href="blob:https://x.dev/uuid">bl</a>
      <a id="e" href="javascript:alert(1)">j</a>
      <img id="f" src="data:image/png;base64,AAAA">
      <img id="g" src="/logo.png?v=3">
      <form id="h" action="/x?sid=SID"><button formaction="/y?t=TOK" ping="/p?t=PING">go</button></form>
      <a id="i" href="mailto:a@b.co">m</a>
      <a data-href="/d?t=DT" cite="/c?t=CT" longdesc="/l?t=LD" background="/b?t=BG">z</a>
      <div style="background:url(/x?t=TOKEN)">st</div>
      <svg><use xlink:href="/sprite.svg#a"></use></svg>`)
    const m = buildRecord(el).markup
    expect(m).toContain('href="/reset"')
    expect(m).toContain('href="https://bucket.s3.amazonaws.com/f.png"')
    expect(m).toContain('src="/logo.png"')
    for (const word of [
      'token=',
      'SIG',
      'vbscript',
      'blob:',
      'javascript',
      'data:',
      'SID',
      'TOK',
      'PING',
      'DT',
      'CT',
      'LD',
      'BG',
      'TOKEN',
      'url(',
      'mailto',
      'xlink',
      'action',
      'formaction',
      'ping',
    ]) {
      expect(m).not.toContain(word)
    }
  })

  test('cuts a kept attribute value to 200 characters', () => {
    const el = mount(`<div id="${'i'.repeat(300)}">x</div>`)
    expect(buildRecord(el).markup).toContain(`id="${'i'.repeat(200)}"`)
    expect(buildRecord(el).markup).not.toContain('i'.repeat(201))
  })

  test('removes an input whose type was set with an odd-cased namespaced attribute', () => {
    const el = mount('<input id="p" name="x">')
    const input = el.querySelector('#p') as Element
    input.setAttributeNS(null, 'TYPE', 'password')
    expect(buildRecord(input).markup).toBe('<input></input>')
    expect(buildRecord(el).markup).not.toContain('name="x"')
    const card = mount('<input id="c" name="y">')
    ;(card.querySelector('#c') as Element).setAttributeNS(null, 'AutoComplete', 'cc-number')
    expect(buildRecord(card).markup).not.toContain('name="y"')
  })

  test('removes media, canvas, datalist, math and picture sources but keeps picture and img', () => {
    const el = mount(`
      <video src="/v.mp4">fallback v</video><audio>fallback a</audio><canvas>fallback c</canvas>
      <datalist id="dl"><option value="opt1"></option></datalist><math><mi>x</mi></math>
      <picture><source srcset="/a.webp"><img src="/a.png" alt="pic"></picture>`)
    const r = buildRecord(el)
    for (const word of [
      'video',
      'audio',
      'canvas',
      'datalist',
      'math',
      'source',
      'fallback',
      'opt1',
    ]) {
      expect(r.markup).not.toContain(word)
    }
    expect(r.markup).toContain('<picture>')
    expect(r.markup).toContain('<img')
  })
})

describe('buildRecord hidden content', () => {
  test('drops hidden attribute, closed details body and dialog without open', () => {
    const el = mount(`
      <span hidden>full 4111 1111</span><span>masked ****</span>
      <details><summary>Show more</summary><p>details body</p>trailing</details>
      <details open><summary>Open one</summary><p>open body</p></details>
      <dialog>closed dialog</dialog><dialog open>open dialog</dialog>`)
    const r = buildRecord(el)
    expect(r.markup).not.toContain('4111')
    expect(r.text).not.toContain('4111')
    expect(r.text).toContain('masked ****')
    expect(r.text).toContain('Show more')
    expect(r.text).not.toContain('details body')
    expect(r.text).not.toContain('trailing')
    expect(r.text).toContain('open body')
    expect(r.text).not.toContain('closed dialog')
    expect(r.text).toContain('open dialog')
  })

  test('keeps only the first summary of a closed details', () => {
    const el = mount('<details><summary>one</summary><summary>two</summary></details>')
    expect(buildRecord(el).text).toBe('one')
  })

  test('drops elements hidden by inline style', () => {
    const el = mount(`
      <span style="display:none">gone1</span><span style="visibility:hidden">gone2</span>
      <span style="visibility:collapse">gone3</span><span>kept</span>`)
    const r = buildRecord(el)
    expect(r.text).toBe('kept')
    expect(r.markup).not.toContain('gone')
  })

  test('drops elements hidden by a stylesheet rule', () => {
    const style = document.createElement('style')
    style.textContent = '.sr-hide{display:none}.inv{visibility:hidden}'
    document.head.append(style)
    const el = mount('<span class="sr-hide">gone1</span><span class="inv">gone2</span><i>kept</i>')
    expect(buildRecord(el).text).toBe('kept')
    style.remove()
  })

  test('keeps screen-reader-only and aria-hidden content', () => {
    const el = mount(
      '<span class="sr-only">for readers</span> <span aria-hidden="true">decor</span>',
    )
    expect(buildRecord(el).text).toBe('for readers decor')
  })

  test('skips the computed style check for a detached element', () => {
    const el = document.createElement('div')
    el.innerHTML = '<span style="display:none">x</span> <span>y</span>'
    expect(buildRecord(el).text).toBe('x y')
  })
})

describe('buildRecord limits', () => {
  test('keeps at most 2000 elements', () => {
    const el = document.createElement('div')
    el.innerHTML = '<i></i>'.repeat(3000)
    const root = sanitizedClone(el) as Element
    expect(root.querySelectorAll('*').length + 1).toBeLessThanOrEqual(2000)
    expect(root.querySelectorAll('*').length).toBeGreaterThan(1000)
  })

  test('a 20000-deep tree does not throw and keeps the top levels', () => {
    const top = document.createElement('div')
    top.textContent = ''
    let node: Element = top
    for (let i = 0; i < 20000; i++) {
      const child = document.createElement('div')
      node.append(child)
      node = child
    }
    top.firstElementChild?.setAttribute('id', 'level1')
    const r = buildRecord(top)
    expect(r.markup.startsWith('<div><div id="level1">')).toBe(true)
  })
})

describe('buildRecord editable regions and urls', () => {
  const nested = (open: string, close: string) =>
    mount(`${open}<div><b id="t" class="k">TYPEDSECRET</b></div>${close}`).querySelector(
      '#t',
    ) as Element

  test.each([
    ['contenteditable', '<div contenteditable>', '</div>'],
    ['plaintext-only', '<div contenteditable="plaintext-only">', '</div>'],
    ['uppercase attribute', '<div CONTENTEDITABLE="true">', '</div>'],
    ['output', '<output>', '</output>'],
  ])('an element inside %s is empty', (_name, open, close) => {
    const t = nested(open, close)
    const r = buildRecord(t)
    expect(r).toEqual({ text: '', values: {}, markup: '<b id="t" class="k"></b>' })
    expect(safeText(t)).toBe('')
    for (const el of [t]) {
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 10,
        height: 10,
      } as DOMRect)
      expect(buildAnchor(el, 0, 0).text).toBe('')
    }
  })

  test('an editable ancestor wins over a contenteditable=false in between', () => {
    const el = mount(
      '<div contenteditable><div contenteditable="false"><p id="t">TYPEDSECRET</p></div></div>',
    )
    const t = el.querySelector('#t') as Element
    expect(buildRecord(t).text).toBe('')
    expect(buildRecord(t).markup).not.toContain('TYPEDSECRET')
  })

  test('an element beside an editable sibling is unaffected', () => {
    const el = mount('<div contenteditable>draft</div><p id="t">plain text</p>')
    expect(buildRecord(el.querySelector('#t') as Element).text).toBe('plain text')
  })

  test('an ancestor with an odd-cased data-stet-ignore gives the ignore record', () => {
    const el = mount('<section id="s"><p id="t">0xABCDEF</p></section>')
    el.querySelector('#s')?.setAttributeNS(null, 'DATA-STET-IGNORE', '')
    expect(buildRecord(el.querySelector('#t') as Element)).toEqual({
      text: '',
      values: {},
      markup: '<p></p>',
    })
  })

  test('drops empty, fragment-only and query-only hrefs, strips query and fragment otherwise', () => {
    const el = mount(
      '<a id="a" href="#x">a</a><a id="b" href="?q=1">b</a><a id="c" href="">c</a><a id="d" href="/a?b#c">d</a>',
    )
    const m = buildRecord(el).markup
    expect(m).toContain('<a id="d" href="/a">')
    for (const id of ['a', 'b', 'c']) expect(m).toContain(`<a id="${id}">`)
  })

  test('strips matrix parameters from url paths', () => {
    const el = mount('<a href="/app;jsessionid=ABC/page;x=1?y=2">m</a>')
    expect(buildRecord(el).markup).toContain('href="/app/page"')
    expect(buildRecord(el).markup).not.toContain('jsessionid')
  })
})
