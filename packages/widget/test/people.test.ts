import { h, render } from 'preact'
import { afterEach, describe, expect, it } from 'vitest'
import {
  Avatar,
  initials,
  MarkGuests,
  PERSON_COLORS,
  PersonName,
  personColor,
  personIndex,
} from '../src/people'

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(vnode: Parameters<typeof render>[0]) {
  const container = document.createElement('div')
  document.body.append(container)
  render(vnode, container)
  return container.querySelector('.avatar') as HTMLElement
}

describe('personColor', () => {
  it('gives the same id the same colour every time', () => {
    expect(personColor('author-123')).toBe(personColor('author-123'))
  })

  it('picks from the eight person colours by FNV-1a modulo 8', () => {
    expect(PERSON_COLORS).toEqual([
      '#2563EB',
      '#7C3AED',
      '#DB2777',
      '#DC2626',
      '#C2410C',
      '#B45309',
      '#0369A1',
      '#4F46E5',
    ])
    expect(personColor('')).toBe(PERSON_COLORS[0x811c9dc5 % 8])
    expect(personColor('a')).toBe(PERSON_COLORS[0xe40c292c % 8])
    expect(personColor('foobar')).toBe(PERSON_COLORS[0xbf9cf968 % 8])
  })

  it('spreads different ids over several colours', () => {
    const seen = new Set(Array.from({ length: 64 }, (_, i) => personColor(`person-${i}`)))
    expect(seen.size).toBeGreaterThanOrEqual(6)
    for (const colour of seen) expect(PERSON_COLORS).toContain(colour)
  })
})

describe('initials', () => {
  it('takes the first letter of the first two words, uppercased', () => {
    expect(initials('rodrigo n')).toBe('RN')
    expect(initials('Nico')).toBe('N')
    expect(initials('  ana  maria  lopez ')).toBe('AM')
    expect(initials('élodie')).toBe('É')
  })

  it('gives an emoji-only name its first character', () => {
    expect(initials('🎉')).toBe('🎉')
    expect(initials('🚀🎉')).toBe('🚀')
    expect(initials('👩‍💻 🎉')).toBe('👩‍💻')
  })

  it('is empty for an empty name', () => {
    expect(initials('   ')).toBe('')
  })
})

describe('Avatar', () => {
  it('shows a photo over the initials, and only initials when it fails', async () => {
    const picture = 'https://lh3.googleusercontent.com/a/x'
    const el = mount(h(Avatar, { person: { id: 'p1', name: 'Nico', picture } }))
    const photo = el.querySelector('img')
    expect(photo?.getAttribute('src')).toBe(picture)
    expect(photo?.getAttribute('alt')).toBe('')
    expect(photo?.getAttribute('referrerpolicy')).toBe('no-referrer')
    const order = photo?.getAttributeNames() ?? []
    expect(order.indexOf('referrerpolicy')).toBeLessThan(order.indexOf('src'))
    photo?.dispatchEvent(new Event('error'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(el.querySelector('img')).toBeNull()
    expect(el.textContent).toBe('N')
  })

  it('shows initials on the person colour', () => {
    const el = mount(h(Avatar, { person: { id: 'p1', name: 'rodrigo n', isAgent: false } }))
    expect(el.textContent).toBe('RN')
    expect(el.dataset.color).toBe(String(personIndex('p1')))
    expect(PERSON_COLORS[personIndex('p1')]).toBe(personColor('p1'))
    expect(el.getAttribute('style')).toBeNull()
  })

  it('shows a spark instead of initials for an agent', () => {
    const el = mount(h(Avatar, { person: { id: 'p2', name: 'Claude', isAgent: true } }))
    expect(el.classList.contains('agent')).toBe(true)
    expect(el.textContent).toBe('')
    expect(el.querySelector('svg')).not.toBeNull()
    expect(el.style.background).toBe('')
    expect(el.dataset.color).toBeUndefined()
  })
})

describe('PersonName', () => {
  const shown = (guest: boolean, marked: boolean) => {
    const person = { id: 'a1', name: 'Maya', guest }
    const container = document.createElement('div')
    document.body.append(container)
    render(h(MarkGuests.Provider, { value: marked }, h(PersonName, { person })), container)
    return [...container.children].map((el) => el.textContent)
  }

  it('marks a guest only where others have a checked name', () => {
    expect(shown(true, true)).toEqual(['Maya', 'Guest'])
    expect(shown(true, false)).toEqual(['Maya'])
    expect(shown(false, true)).toEqual(['Maya'])
  })
})
