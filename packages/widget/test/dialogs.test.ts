import { afterEach, describe, expect, it } from 'vitest'
import { isInert, isModal, openModals, topmost, trackOpened, trapDialog } from '../src/dialogs'
import { inClosedDialog } from '../src/track'

type Fake = { id: string; modal: boolean; matches(selector: string): boolean }

function fake(id: string, modal: boolean): Fake {
  return {
    id,
    modal,
    matches: (selector: string) => {
      if (selector !== ':modal') throw new Error(`unexpected ${selector}`)
      return modal
    },
  }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('openModals', () => {
  it('keeps only the open dialogs that are modal', () => {
    const dialogs = [fake('a', true), fake('b', false), fake('c', true)]
    let asked = ''
    const doc = {
      querySelectorAll(selector: string) {
        asked = selector
        return dialogs
      },
    } as unknown as ParentNode
    expect(openModals(doc).map((d) => (d as unknown as Fake).id)).toEqual(['a', 'c'])
    expect(asked).toBe('dialog[open]')
  })

  it('treats a browser without :modal as having no modal dialogs', () => {
    const broken = {
      matches() {
        throw new SyntaxError('unknown pseudo-class')
      },
    } as unknown as Element
    expect(isModal(broken)).toBe(false)
  })
})

describe('topmost', () => {
  it('picks the dialog opened last', () => {
    const order = new Map([
      ['outer', 1],
      ['inner', 3],
      ['side', 2],
    ])
    expect(topmost(['outer', 'inner', 'side'], (d) => order.get(d) ?? 0)).toBe('inner')
  })

  it('breaks ties by document order, later wins', () => {
    expect(topmost(['first', 'second'], () => 0)).toBe('second')
  })

  it('is null with nothing open', () => {
    expect(topmost([], () => 0)).toBeNull()
  })
})

describe('inert and closed dialogs', () => {
  it('sees inert on the element or any ancestor', () => {
    document.body.innerHTML =
      '<div id="outer" inert><span id="inner"></span></div><p id="free"></p>'
    expect(isInert(document.getElementById('inner') as Element)).toBe(true)
    expect(isInert(document.getElementById('outer') as Element)).toBe(true)
    expect(isInert(document.getElementById('free') as Element)).toBe(false)
  })

  it('finds no trap dialog when none is shown', () => {
    document.body.innerHTML = '<div role="dialog" hidden><button>Ok</button></div>'
    expect(trapDialog(document)).toBeNull()
  })

  it('knows an element inside a closed dialog', () => {
    document.body.innerHTML = [
      '<dialog id="shut"><button id="in-shut">Ok</button></dialog>',
      '<dialog id="open" open><button id="in-open">Ok</button></dialog>',
      '<div role="dialog" hidden><button id="in-hidden">Ok</button></div>',
      '<button id="outside">Ok</button>',
    ].join('')
    const el = (id: string) => document.getElementById(id) as Element
    expect(inClosedDialog(el('in-shut'))).toBe(true)
    expect(inClosedDialog(el('in-hidden'))).toBe(true)
    expect(inClosedDialog(el('in-open'))).toBe(false)
    expect(inClosedDialog(el('outside'))).toBe(false)
  })
})

describe('trackOpened', () => {
  it('forgets a closed dialog so reopening it makes it topmost again', () => {
    const a = document.createElement('dialog')
    const b = document.createElement('dialog')
    const opened = new Map<Element, number>()
    let n = 0
    const next = () => ++n
    trackOpened(opened, [a], next)
    trackOpened(opened, [a, b], next)
    expect(topmost([a, b], (el) => opened.get(el) ?? 0)).toBe(b)
    trackOpened(opened, [b], next)
    expect(opened.has(a)).toBe(false)
    trackOpened(opened, [a, b], next)
    expect(topmost([a, b], (el) => opened.get(el) ?? 0)).toBe(a)
  })
})
