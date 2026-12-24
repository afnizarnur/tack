// An imitation of the Tack widget for the landing mockups. The styles are the widget's own (see
// ../build.mjs); the behaviour is rebuilt here in small. Nothing is sent or saved.
//
// It is added the way the real one is, with one script tag and the same data-tack-* attributes,
// so swapping it means changing the src. Sample threads come from
// <script type="application/json" id="tack-demo-threads">.
//
// Only in the imitation: window.tackDemo, and the "tack-demo:dismiss" event.
;(() => {
  const script = document.currentScript
  const PIN = 28
  const GAP = 12
  const MARGIN = 8
  const CARD_WIDTH = 300
  const SHEET_BELOW = 672

  // pin, avatar, sidebar, rows, motion: the same table as packages/widget/src/theme.ts
  const THEMES = {
    ink: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    paper: ['teardrop', 'round', 'floating', 'ruled', 'calm'],
    linen: ['speech', 'round', 'floating', 'cards', 'calm'],
    oracle: ['tag', 'round', 'docked', 'ruled', 'crisp'],
    office: ['speech', 'round', 'docked', 'ruled', 'crisp'],
    iris: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    clover: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    console: ['tag', 'square', 'docked', 'plain', 'crisp'],
    midnight: ['tile', 'square', 'floating', 'plain', 'calm'],
    darkroom: ['teardrop', 'round', 'floating', 'plain', 'crisp'],
    nebula: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    lantern: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    ember: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    aubergine: ['tile', 'square', 'docked', 'plain', 'calm'],
    tomato: ['speech', 'round', 'floating', 'plain', 'springy'],
    frost: ['teardrop', 'round', 'floating', 'plain', 'calm'],
    tide: ['tile', 'round', 'floating', 'cards', 'calm'],
    sunset: ['teardrop', 'round', 'floating', 'cards', 'calm'],
    bubblegum: ['teardrop', 'round', 'floating', 'cards', 'springy'],
    taxi: ['tag', 'round', 'floating', 'plain', 'springy'],
    arcade: ['tile', 'square', 'floating', 'cards', 'springy'],
  }

  const PIN_PATHS = {
    teardrop: 'M3 28H14A14 14 0 1 0 0 14V25A3 3 0 0 0 3 28Z',
    speech:
      'M10 0H18A10 10 0 0 1 28 10V18A10 10 0 0 1 18 28H8.5L1.6 33.3A1 1 0 0 1 0 32.5V10A10 10 0 0 1 10 0Z',
    tag: 'M2 0H26A2 2 0 0 1 28 2V26A2 2 0 0 1 26 28H8L1.6 33.3A1 1 0 0 1 0 32.5V2A2 2 0 0 1 2 0Z',
    tile: 'M8 0H20A8 8 0 0 1 28 8V20A8 8 0 0 1 20 28H2A2 2 0 0 1 0 26V8A8 8 0 0 1 8 0Z',
  }

  const REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅', '🤔', '🔥']
  const SPARK =
    'M8 1.75C8.45 5.6 10.4 7.55 14.25 8 10.4 8.45 8.45 10.4 8 14.25 7.55 10.4 5.6 8.45 1.75 8 5.6 7.55 7.55 5.6 8 1.75Z'
  const dot = (x) => `<circle cx="${x}" cy="8" r="1" fill="currentColor" stroke="none"/>`
  const ICONS = {
    brand: '<path d="M8 2.5a5.5 5.5 0 1 1 0 11H3.5a1 1 0 0 1-1-1V8A5.5 5.5 0 0 1 8 2.5Z"/>',
    comment:
      '<path d="M3.5 2.75h9a1.25 1.25 0 0 1 1.25 1.25v6a1.25 1.25 0 0 1-1.25 1.25H8.25L5 13.25v-2H3.5A1.25 1.25 0 0 1 2.25 10V4A1.25 1.25 0 0 1 3.5 2.75Z"/><path d="M8 5.25v3.5M6.25 7h3.5"/>',
    list: '<path d="M2.75 4.25h10.5M2.75 8h10.5M2.75 11.75h6.5"/>',
    eye: '<path d="M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8Z"/><circle cx="8" cy="8" r="1.75"/>',
    eyeOff:
      '<path d="M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8Z"/><circle cx="8" cy="8" r="1.75"/><path d="m3 13 10-10"/>',
    check: '<circle cx="8" cy="8" r="5.75"/><path d="M5.75 8.1 7.3 9.65l2.95-3.15"/>',
    reopen: '<path d="M3.25 8a4.75 4.75 0 1 0 1.4-3.36M3.25 2.75v2.5h2.5"/>',
    more: dot(3.75) + dot(8) + dot(12.25),
    up: '<path d="M3.5 10 8 5.5l4.5 4.5"/>',
    down: '<path d="M3.5 6 8 10.5 12.5 6"/>',
    send: '<path d="M8 12.75v-9.5M4.25 7 8 3.25 11.75 7"/>',
    close: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>',
    smile:
      '<path d="M13.7 7.25A5.75 5.75 0 1 1 8.75 2.3"/><path d="M5.9 9.6c.5.65 1.25 1.05 2.1 1.05s1.6-.4 2.1-1.05M6 6.6v.05M9.9 6.6v.05M12.25 1.5v4M10.25 3.5h4"/>',
    trash:
      '<path d="M2.75 4.5h10.5M6.25 4.5V3h3.5v1.5M4 4.5l.55 8.1a1 1 0 0 0 1 .9h4.9a1 1 0 0 0 1-.9L12 4.5"/>',
    search: '<path d="M11.75 7.25a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM10.5 10.5l3 3"/>',
    phone:
      '<path d="M6.25 2h3.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-3.5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 6.25 2ZM7.25 11.75h1.5"/>',
    tablet:
      '<path d="M4.5 2h7A1.5 1.5 0 0 1 13 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5v-9A1.5 1.5 0 0 1 4.5 2ZM7.25 11.75h1.5"/>',
    desktop:
      '<path d="M3.25 3h9.5A1.25 1.25 0 0 1 14 4.25v5.5A1.25 1.25 0 0 1 12.75 11h-9.5A1.25 1.25 0 0 1 2 9.75v-5.5A1.25 1.25 0 0 1 3.25 3ZM6 13.5h4M8 11v2.5"/>',
    count:
      '<path d="M3.5 2.75h9a1.25 1.25 0 0 1 1.25 1.25v6a1.25 1.25 0 0 1-1.25 1.25H8.25L5 13.25v-2H3.5A1.25 1.25 0 0 1 2.25 10V4A1.25 1.25 0 0 1 3.5 2.75Z"/>',
  }

  // --- small helpers -------------------------------------------------------------------------

  function h(tag, props, ...children) {
    const el = document.createElement(tag)
    for (const [key, value] of Object.entries(props ?? {})) {
      if (value === undefined || value === null || value === false) continue
      if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
      else if (key === 'html') el.innerHTML = value
      else el.setAttribute(key, value === true ? '' : value)
    }
    el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false))
    return el
  }
  const icon = (name, cls = '') => {
    const holder = document.createElement('template')
    holder.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${ICONS[name]}</svg>`
    return holder.content.firstChild
  }
  const isAgent = (name) => name.startsWith('Claude, for ')

  // The widget picks a colour from the person's id in the same way.
  function personIndex(id) {
    let hash = 0x811c9dc5
    for (const byte of new TextEncoder().encode(id)) {
      hash ^= byte
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
    return hash % 8
  }
  const initials = (name) =>
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join('')

  function avatar(name, size = 20) {
    if (isAgent(name))
      return h('span', {
        class: 'avatar agent',
        'data-size': size,
        'aria-hidden': 'true',
        html: `<svg class="spark" viewBox="0 0 16 16"><path d="${SPARK}"/></svg>`,
      })
    return h(
      'span',
      { class: 'avatar', 'data-size': size, 'data-color': personIndex(name), 'aria-hidden': 'true' },
      initials(name),
    )
  }
  function personName(name) {
    const at = isAgent(name) ? name.indexOf(', for ') : -1
    if (at < 0) return h('span', { class: 'name', dir: 'auto' }, name)
    return h(
      'span',
      { class: 'name', dir: 'auto' },
      name.slice(0, at),
      h('span', { class: 'name-sub' }, name.slice(at)),
    )
  }
  const ago = (mins) =>
    mins < 1
      ? 'now'
      : mins < 60
        ? `${mins}m ago`
        : mins < 1440
          ? `${Math.floor(mins / 60)}h ago`
          : `${Math.floor(mins / 1440)}d ago`
  const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)))
  const isSheet = () => innerWidth < SHEET_BELOW
  const isApple = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
  const composing = (event) => event.isComposing || event.keyCode === 229
  const touch = matchMedia('(pointer: coarse)')

  let pinIds = 0
  function pinShape(kind) {
    const id = `p${++pinIds}`
    const d = PIN_PATHS[kind]
    const holder = document.createElement('template')
    holder.innerHTML = `<svg class="pin-shape" viewBox="0 0 28 28" aria-hidden="true"><clipPath id="${id}c"><path d="${d}"/></clipPath><linearGradient id="${id}s" x2="0" y2="1"><stop class="pin-shine-top"/><stop class="pin-shine-end" offset="0.6"/></linearGradient><path class="pin-line" d="${d}"/><path class="pin-ring" d="${d}"/><path class="pin-gap" d="${d}"/><path class="pin-fill" d="${d}"/><g clip-path="url(#${id}c)"><path class="pin-face" d="${d}"/><path class="pin-shine" fill="url(#${id}s)" d="${d}"/><path class="pin-rim-inner" d="${d}"/><path class="pin-rim" d="${d}"/></g></svg>`
    return holder.content.firstChild
  }

  // --- host ----------------------------------------------------------------------------------

  const host = document.createElement('tack-root')
  const root = host.attachShadow({ mode: 'open' })
  const css = h('link', { rel: 'stylesheet', href: new URL('widget.css', script.src).href })
  const hostRule = h('style', {
    html: ':host{all:initial;display:block;position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:clip}',
  })
  const app = h('div', { class: 'app', 'data-me': personIndex('You') })
  const pinsLayer = h('div', { class: 'pins' })
  const cardLayer = h('div')
  const listLayer = h('div')
  const composerLayer = h('div')
  const barLayer = h('div')
  const tipLayer = h('div', { 'aria-hidden': 'true' })
  const live = h('div', {
    role: 'status',
    style: 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)',
  })
  app.append(pinsLayer, composerLayer, listLayer, cardLayer, barLayer, tipLayer, live)
  root.append(hostRule, css)

  // --- state ---------------------------------------------------------------------------------

  const ME = 'You'
  let theme = 'ink'
  let threads = []
  let nextId = 1
  let openId = null
  let listOpen = false
  let status = 'open'
  let query = ''
  let onlyMine = false
  let mode = 'browse'
  let placing = null
  let draft = null
  let pinsHidden = false
  let menuOpen = false
  let confirming = false
  let pickerFor = null
  let landed = null
  const replies = new Map()

  const find = (id) => threads.find((t) => t.id === id)
  const resolveEl = (t) => {
    if (t.el?.isConnected) return t.el
    if (!t.on) return null
    t.el = [...document.querySelectorAll(t.on)].find((el) => el.getClientRects().length > 0) ?? null
    return t.el
  }
  function pointOf(t) {
    const el = resolveEl(t)
    if (!el || el.getClientRects().length === 0) return null
    const box = el.getBoundingClientRect()
    return { x: box.left + box.width * t.at[0], y: box.top + box.height * t.at[1] }
  }

  function setTheme(id, mode) {
    theme = THEMES[id] ? id : 'ink'
    const own = THEMES[theme]
    const names = ['Pin', 'Avatar', 'Sidebar', 'Rows', 'Motion']
    host.dataset.tackTheme = theme
    names.forEach((name, i) => {
      host.dataset[`tack${name}`] = own[i]
    })
    if (theme === 'ink' && mode) host.dataset.tackMode = mode
    else delete host.dataset.tackMode
  }

  function load(list) {
    threads = list.map((t) => ({
      size: 'desktop',
      status: 'open',
      ...t,
      id: `t${nextId++}`,
      key: t.key,
      comments: t.comments.map((c) => ({
        reactions: [],
        ...c,
        id: `c${nextId++}`,
        mine: c.by === ME,
      })),
    }))
    openId = null
    draft = null
    placing = null
    mode = 'browse'
    menuOpen = false
    confirming = false
    pickerFor = null
  }

  // --- tooltip -------------------------------------------------------------------------------

  function tipFor(el, text, keys = [], side = 'top') {
    const show = () => {
      if (touch.matches) return
      const tip = h('span', { class: 'tooltip' }, text)
      if (keys.length) tip.append(h('span', { class: 'tip-keys' }, keys.map((k) => h('kbd', null, k))))
      tipLayer.replaceChildren(tip)
      const at = el.getBoundingClientRect()
      const x = clamp(at.left + at.width / 2 - tip.offsetWidth / 2, 8, innerWidth - tip.offsetWidth - 8)
      const y = side === 'top' ? at.top - tip.offsetHeight - 10 : at.bottom + 6
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    }
    const hide = () => tipLayer.replaceChildren()
    el.addEventListener('pointerenter', show)
    el.addEventListener('focus', () => el.matches(':focus-visible') && show())
    el.addEventListener('pointerleave', hide)
    el.addEventListener('blur', hide)
    el.addEventListener('click', hide)
    return el
  }

  // --- toolbar -------------------------------------------------------------------------------

  function renderBar() {
    const open = threads.filter((t) => t.status === 'open')
    const unread = open.filter((t) => t.unread).length
    const commenting = mode === 'comment'
    const comment = h(
      'button',
      {
        type: 'button',
        'aria-label': 'Comment',
        'aria-keyshortcuts': 'C',
        'aria-pressed': String(commenting),
        'data-launcher': 'comment',
        onclick: toggleMode,
      },
      icon('comment'),
    )
    const label = ['Comments', open.length && `${open.length} open`, unread && `${unread} unread`]
    const list = h(
      'button',
      {
        type: 'button',
        class: open.length ? 'with-count' : undefined,
        'aria-label': label.filter(Boolean).join(', '),
        'aria-expanded': String(listOpen),
        'data-launcher': 'comments',
        onclick: () => (listOpen ? closeList(true) : openList()),
      },
      icon('list'),
      open.length > 0 && h('span', { class: 'count', 'aria-hidden': 'true' }, String(open.length)),
      unread > 0 && h('span', { class: 'dot', 'aria-hidden': 'true' }),
    )
    const eyeLabel = pinsHidden ? 'Show pins' : 'Hide pins'
    const eye = h(
      'button',
      {
        type: 'button',
        'aria-label': eyeLabel,
        'aria-keyshortcuts': 'Shift+C',
        'data-launcher': 'pins',
        onclick: togglePins,
      },
      icon(pinsHidden ? 'eyeOff' : 'eye'),
    )
    tipFor(comment, 'Comment', ['C'])
    tipFor(list, 'Comments')
    tipFor(eye, eyeLabel, ['⇧', 'C'])
    const verb = touch.matches ? 'Tap' : 'Click'
    const hint = h(
      'span',
      { class: 'bar-hint' },
      placing ? `${verb} where this comment belongs` : `${verb} anything to comment`,
      !touch.matches && h('span', null, h('kbd', null, 'Esc')),
    )
    const focused = root.activeElement?.dataset?.launcher
    const bar = h(
      'div',
      { class: 'bar', role: 'toolbar', 'aria-label': 'Tack' },
      h('span', { class: 'brand', 'aria-hidden': 'true' }, icon('brand')),
      h('span', { class: 'tip-wrap' }, comment),
      h('span', { class: 'tip-wrap' }, list),
      commenting ? hint : h('span', { class: 'tip-wrap' }, eye),
    )
    if (barLayer.firstChild) bar.style.animation = 'none'
    barLayer.replaceChildren(bar)
    if (focused) bar.querySelector(`[data-launcher="${focused}"]`)?.focus({ preventScroll: true })
  }

  // --- pins ----------------------------------------------------------------------------------

  const shownPins = () => threads.filter((t) => t.status === 'open' || t.id === openId)

  function renderPins() {
    pinsLayer.className = mode === 'comment' ? 'pins passive' : 'pins'
    const before = new Set([...pinsLayer.children].map((el) => el.dataset.id))
    const focused = root.activeElement?.closest?.('.pin')?.dataset.id
    pinsLayer.replaceChildren(
      ...(pinsHidden && !openId ? [] : pinsHidden ? [find(openId)] : shownPins()).map((t) => {
        const by = t.comments[0].by
        const active = t.id === openId
        const enter = landed === t.id ? 'landed' : before.has(t.id) ? '' : 'pop'
        return h(
          'button',
          {
            type: 'button',
            class: [
              'pin',
              isAgent(by) && 'agent',
              active && 'active',
              t.unread && 'unread',
              t.status === 'resolved' && 'resolved',
            ]
              .filter(Boolean)
              .join(' '),
            'data-id': t.id,
            'data-color': isAgent(by) ? undefined : personIndex(by),
            'aria-expanded': String(active),
            'aria-label': `Comment by ${by}${t.unread ? ', unread' : ''}`,
            onclick: () => (openId === t.id ? closeThread(true) : openThread(t.id)),
          },
          h('span', { class: `bubble ${enter}` }, pinShape(THEMES[theme][0]), avatar(by, 28)),
        )
      }),
    )
    landed = null
    if (focused) pinsLayer.querySelector(`[data-id="${focused}"]`)?.focus({ preventScroll: true })
    place()
  }

  // --- thread card ---------------------------------------------------------------------------

  const iconButton = (label, name, onclick, props = {}) =>
    tipFor(
      h('button', { type: 'button', class: 'icon', 'aria-label': label, onclick, ...props }, icon(name)),
      label,
      [],
      'bottom',
    )

  function commentRow(t, comment) {
    const own = comment.mine
    const picking = pickerFor === comment.id
    const add = tipFor(
      h(
        'button',
        {
          type: 'button',
          class: 'tool-btn add-reaction',
          'aria-label': 'Add reaction',
          'aria-expanded': String(picking),
          onclick: () => {
            pickerFor = picking ? null : comment.id
            renderCard()
          },
        },
        icon('smile'),
      ),
      'Add reaction',
    )
    const chips = comment.reactions.map((r) => {
      const mine = r.by.includes(ME)
      return tipFor(
        h(
          'button',
          {
            type: 'button',
            class: mine ? 'chip mine' : 'chip',
            'aria-label': `${r.emoji} ${r.by.length}${mine ? ', you reacted' : ''}`,
            onclick: () => react(comment, r.emoji),
          },
          h('span', { class: 'glyph', 'aria-hidden': 'true' }, r.emoji),
          h('span', { 'aria-hidden': 'true' }, String(r.by.length)),
        ),
        r.by.join(', '),
      )
    })
    return h(
      'article',
      {
        class: `comment${own ? ' own' : ''}${picking ? ' picking' : ''}${comment.fresh ? ' arrived' : ''}`,
        'data-comment': comment.id,
      },
      avatar(comment.by),
      h(
        'div',
        { class: 'comment-main' },
        h(
          'div',
          { class: 'comment-head' },
          personName(comment.by),
          h('span', { class: 'meta' }, ago(comment.mins)),
        ),
        h('p', { class: 'comment-body', dir: 'auto' }, comment.text),
        chips.length > 0 && h('div', { class: 'reactions' }, chips),
      ),
      h(
        'div',
        { class: 'comment-tools' },
        add,
        own &&
          tipFor(
            h(
              'button',
              {
                type: 'button',
                class: 'tool-btn',
                'aria-label': 'Delete',
                onclick: () => {
                  t.comments = t.comments.filter((c) => c !== comment)
                  if (t.comments.length === 0) return removeThread(t)
                  renderAll()
                  cardLayer.querySelector('.reply-field')?.focus({ preventScroll: true })
                },
              },
              icon('trash'),
            ),
            'Delete',
          ),
      ),
      picking &&
        h(
          'span',
          { class: 'picker', role: 'toolbar', 'aria-label': 'Reactions' },
          REACTIONS.map((emoji) =>
            h(
              'button',
              { type: 'button', class: 'emoji', 'aria-label': emoji, onclick: () => react(comment, emoji) },
              emoji,
            ),
          ),
        ),
    )
  }

  function react(comment, emoji) {
    const found = comment.reactions.find((r) => r.emoji === emoji)
    if (!found) comment.reactions.push({ emoji, by: [ME] })
    else if (found.by.includes(ME)) found.by = found.by.filter((name) => name !== ME)
    else found.by.push(ME)
    comment.reactions = comment.reactions.filter((r) => r.by.length > 0)
    pickerFor = null
    renderCard()
    const row = cardLayer.querySelector(`[data-comment="${comment.id}"]`)
    const chip = [...(row?.querySelectorAll('.chip') ?? [])].find((c) => c.textContent.startsWith(emoji))
    chip?.querySelector('.glyph').classList.add('popped')
    ;(chip ?? row?.querySelector('.add-reaction'))?.focus({ preventScroll: true })
  }

  function renderCard(entering = false) {
    const t = find(openId)
    if (!t) return cardLayer.replaceChildren()
    const old = cardLayer.querySelector('.thread-scroll')
    const oldTop = old?.scrollTop
    const resolved = t.status === 'resolved'
    const ordered = readingOrder()
    const text = replies.get(t.id) ?? ''
    const send = h('button', { type: 'submit', class: 'send', 'aria-label': 'Send' }, icon('send'))
    send.hidden = text.trim() === ''
    send.style.display = send.hidden ? 'none' : ''
    const field = h('textarea', {
      class: 'field reply-field',
      dir: 'auto',
      'aria-label': 'Reply',
      placeholder: 'Reply',
      rows: 1,
      oninput: () => {
        replies.set(t.id, field.value)
        send.hidden = field.value.trim() === ''
        send.style.display = send.hidden ? 'none' : ''
        place()
      },
      onkeydown: (event) => {
        if (event.key !== 'Enter' || event.shiftKey || composing(event)) return
        event.preventDefault()
        reply(t, field.value)
      },
    })
    field.value = text
    const menu =
      menuOpen &&
      h(
        'div',
        { class: 'menu' },
        h(
          'button',
          {
            type: 'button',
            class: 'menu-item',
            onclick: () => {
              placing = t.id
              closeThread(false)
              setMode('comment')
            },
          },
          'Place on page',
        ),
        t.comments[0].mine &&
          h(
            'button',
            {
              type: 'button',
              class: 'menu-item danger',
              onclick: () => {
                menuOpen = false
                confirming = true
                renderCard()
                cardLayer.querySelector('.confirm .text').focus({ preventScroll: true })
              },
            },
            'Delete thread',
          ),
      )
    const card = h(
      'div',
      {
        class: isSheet() ? 'card thread sheet' : 'card thread',
        role: 'dialog',
        'aria-label': `Comment by ${t.comments[0].by}`,
        tabindex: '-1',
      },
      h(
        'div',
        { class: 'thread-view' },
        h(
          'div',
          { class: 'card-head' },
          ordered.length > 1 &&
            h(
              'span',
              { class: 'head-steps' },
              iconButton('Previous comment', 'up', () => step(-1)),
              iconButton('Next comment', 'down', () => step(1)),
            ),
          h(
            'span',
            { class: 'head-actions' },
            iconButton(resolved ? 'Reopen' : 'Resolve', resolved ? 'reopen' : 'check', () =>
              setStatus(t, resolved ? 'open' : 'resolved'),
            ),
            h(
              'span',
              { class: 'menu-wrap' },
              iconButton(
                'More',
                'more',
                () => {
                  menuOpen = !menuOpen
                  renderCard()
                  cardLayer.querySelector('[aria-label="More"]').focus({ preventScroll: true })
                },
                { 'aria-expanded': String(menuOpen) },
              ),
              menu,
            ),
            iconButton('Close', 'close', () => {
              closeThread(true)
              dismissed()
            }),
          ),
        ),
        confirming &&
          h(
            'div',
            { class: 'confirm' },
            h('span', null, 'Delete this thread?'),
            h(
              'span',
              { class: 'actions' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'text',
                  onclick: () => {
                    confirming = false
                    renderCard()
                    cardLayer.querySelector('[aria-label="More"]').focus({ preventScroll: true })
                  },
                },
                'Cancel',
              ),
              h('button', { type: 'button', class: 'primary', onclick: () => removeThread(t) }, 'Delete'),
            ),
          ),
        h(
          'div',
          { class: 'thread-scroll' },
          t.comments.map((comment) => commentRow(t, comment)),
          resolved &&
            t.resolvedBy &&
            h('p', { class: 'resolved-line meta' }, `Resolved by ${t.resolvedBy}, ${ago(t.resolvedMins ?? 0)}`),
        ),
        h(
          'form',
          {
            class: 'reply',
            onsubmit: (event) => {
              event.preventDefault()
              reply(t, field.value)
            },
          },
          h(
            'div',
            {
              class: 'reply-box',
              onclick: (event) => !event.target.closest('button, textarea') && field.focus(),
            },
            field,
            h(
              'div',
              { class: 'reply-row' },
              !touch.matches &&
                h(
                  'span',
                  { class: 'keys', 'aria-hidden': 'true' },
                  h('span', null, h('kbd', null, '↵')),
                  'to send',
                ),
              h('span', { class: 'tip-wrap' }, send),
            ),
          ),
        ),
      ),
    )
    if (!entering) card.dataset.still = ''
    cardLayer.replaceChildren(card)
    for (const comment of t.comments) comment.fresh = false
    const scroller = card.querySelector('.thread-scroll')
    scroller.scrollTop = oldTop ?? 0
    place(entering)
  }

  function readingOrder() {
    return threads
      .filter((t) => t.status === 'open' || t.id === openId)
      .map((t) => ({ t, p: pointOf(t) }))
      .filter(({ p }) => p)
      .sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x)
      .map(({ t }) => t)
  }

  function step(by) {
    const order = readingOrder()
    const at = order.findIndex((t) => t.id === openId)
    const next = order[(at + by + order.length) % order.length]
    const label = by > 0 ? 'Next comment' : 'Previous comment'
    reveal(next)
    openThread(next.id, { focus: false })
    cardLayer.querySelector(`[aria-label="${label}"]`)?.focus({ preventScroll: true })
  }

  function reveal(t) {
    const point = pointOf(t)
    if (!point) return
    const low = isSheet() ? innerHeight * 0.3 : innerHeight - 200
    if (point.y > 90 && point.y < low) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const to = isSheet() ? innerHeight * 0.2 : innerHeight * 0.3
    window.scrollTo({ top: scrollY + point.y - to, behavior: calm ? 'instant' : 'smooth' })
  }

  function openThread(id, { focus = true } = {}) {
    const t = find(id)
    if (!t) return
    if (mode === 'comment') setMode('browse')
    if (isSheet() && listOpen) closeList(false)
    cancelDraft(false)
    openId = id
    t.unread = false
    menuOpen = false
    confirming = false
    pickerFor = null
    renderPins()
    renderBar()
    if (listOpen) renderList()
    renderCard(true)
    if (focus) cardLayer.querySelector('.card')?.focus({ preventScroll: true })
    if (isSheet()) reveal(t)
  }

  function closeThread(refocus) {
    if (!openId) return
    const id = openId
    openId = null
    menuOpen = false
    confirming = false
    pickerFor = null
    cardLayer.replaceChildren()
    renderPins()
    if (listOpen) renderList()
    if (refocus) {
      const pin = pinsLayer.querySelector(`[data-id="${id}"]`)
      ;(pin ?? barLayer.querySelector('[data-launcher="comments"]'))?.focus({ preventScroll: true })
    }
  }

  const dismissed = () => window.dispatchEvent(new Event('tack-demo:dismiss'))

  function setStatus(t, next) {
    t.status = next
    t.resolvedBy = next === 'resolved' ? ME : null
    t.resolvedMins = 0
    live.textContent = next === 'resolved' ? 'Resolved' : 'Reopened'
    if (next === 'resolved') closeThread(true)
    renderAll()
  }

  function reply(t, text) {
    if (!text.trim()) return
    t.comments.push({
      id: `c${nextId++}`,
      by: ME,
      mine: true,
      mins: 0,
      text: text.trim(),
      reactions: [],
      fresh: true,
    })
    replies.delete(t.id)
    live.textContent = 'Reply added'
    renderAll()
    const scroller = cardLayer.querySelector('.thread-scroll')
    scroller.scrollTop = scroller.scrollHeight
    cardLayer.querySelector('.reply-field').focus({ preventScroll: true })
  }

  function removeThread(t) {
    threads = threads.filter((other) => other !== t)
    openId = null
    confirming = false
    live.textContent = 'Thread deleted'
    renderAll()
    barLayer.querySelector('[data-launcher="comments"]').focus({ preventScroll: true })
  }

  // --- comments list -------------------------------------------------------------------------

  function renderList(entering = false) {
    if (!listOpen) return listLayer.replaceChildren()
    const old = listLayer.querySelector('.list-scroll')
    const oldTop = old?.scrollTop ?? 0
    const base = threads.filter((t) => {
      if (onlyMine && !t.comments.some((c) => c.mine)) return false
      const words = query.trim().toLowerCase()
      return !words || t.comments.some((c) => `${c.by} ${c.text}`.toLowerCase().includes(words))
    })
    const count = (value) => base.filter((t) => t.status === value).length
    const rows = base
      .filter((t) => t.status === status)
      .sort((a, b) => a.comments.at(-1).mins - b.comments.at(-1).mins)
    const row = (t) => {
      const [first] = t.comments
      const last = t.comments.length > 1 ? t.comments.at(-1) : null
      return h(
        'li',
        null,
        h(
          'button',
          {
            type: 'button',
            class: 'list-row',
            'aria-current': t.id === openId ? 'true' : undefined,
            'data-row': t.id,
            onclick: () => {
              reveal(t)
              openThread(t.id)
            },
          },
          t.unread && h('span', { class: 'dot', 'aria-hidden': 'true' }),
          avatar(first.by),
          h(
            'span',
            { class: 'row-body' },
            h(
              'span',
              { class: 'row-top' },
              personName(first.by),
              h('span', { class: 'meta' }, ago(t.comments.at(-1).mins)),
            ),
            h('span', { class: 'row-comment', dir: 'auto' }, first.text),
            last &&
              h(
                'span',
                { class: 'row-reply', dir: 'auto' },
                h('span', { class: 'row-reply-name' }, last.by),
                `: ${last.text}`,
              ),
            h(
              'span',
              { class: 'row-side meta' },
              t.comments.length > 1 &&
                h('span', { class: 'row-count' }, icon('count'), String(t.comments.length)),
              h('span', { class: 'row-size' }, icon(t.size), t.size),
            ),
          ),
        ),
      )
    }
    const empty = query.trim() || onlyMine ? 'Nothing matches' : status === 'open' ? 'No comments yet' : 'No resolved comments'
    const body = h(
      'div',
      { class: 'list-scroll' },
      rows.length ? h('ul', { class: 'list-rows' }, rows.map(row)) : h('p', { class: 'empty' }, empty),
    )
    const existing = listLayer.querySelector('.list')
    if (existing && !entering) {
      // Keep the head in place, so typing in the search field is not interrupted.
      existing.querySelector('.list-scroll').replaceWith(body)
      body.scrollTop = oldTop
      for (const value of ['open', 'resolved']) {
        existing.querySelector(`[data-n="${value}"]`).textContent = count(value)
      }
      existing.querySelector('.switch').setAttribute('aria-checked', String(onlyMine))
      return
    }
    const segment = (value, label) => {
      const input = h('input', {
        type: 'radio',
        name: 'tack-list-status',
        value,
        onchange: () => {
          status = value
          renderList()
        },
      })
      input.checked = status === value
      return h(
        'label',
        { class: 'segment' },
        input,
        label,
        h('span', { class: 'n', 'aria-hidden': 'true', 'data-n': value }, String(count(value))),
      )
    }
    const search = h('input', {
      class: 'field search',
      type: 'text',
      'aria-label': 'Search comments',
      placeholder: 'Search comments',
      autocomplete: 'off',
      oninput: () => {
        query = search.value
        renderList()
      },
    })
    search.value = query
    listLayer.replaceChildren(
      h(
        'div',
        {
          class: isSheet() ? 'list sheet' : 'list',
          role: 'dialog',
          'aria-label': 'Comments',
          tabindex: '-1',
        },
        h(
          'div',
          { class: 'list-head' },
          h('div', { class: 'list-title-row' }, h('span', { class: 'list-title' }, 'Comments')),
          h('div', { class: 'search-wrap' }, icon('search'), search),
          h(
            'div',
            { class: 'list-controls' },
            h(
              'div',
              { class: 'segmented', role: 'radiogroup', 'aria-label': 'Status' },
              segment('open', 'Open'),
              segment('resolved', 'Resolved'),
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'switch',
                role: 'switch',
                'aria-checked': String(onlyMine),
                onclick: () => {
                  onlyMine = !onlyMine
                  renderList()
                },
              },
              'Only mine',
              h('span', { class: 'track', 'aria-hidden': 'true' }, h('span', { class: 'thumb' })),
            ),
          ),
          h('span', { class: 'list-close' }, iconButton('Close', 'close', () => closeList(true))),
        ),
        body,
        h('div', { class: 'account-row' }, avatar(ME), h('span', { class: 'account-name' }, ME)),
      ),
    )
  }

  function openList() {
    if (mode === 'comment') setMode('browse')
    cancelDraft(false)
    if (isSheet()) closeThread(false)
    listOpen = true
    renderList(true)
    renderBar()
    place()
    listLayer.querySelector('.list').focus({ preventScroll: true })
  }
  function closeList(refocus) {
    if (!listOpen) return
    listOpen = false
    renderList()
    renderBar()
    place()
    if (refocus) barLayer.querySelector('[data-launcher="comments"]').focus({ preventScroll: true })
  }

  // --- comment mode --------------------------------------------------------------------------

  const layer = h('div', { class: 'layer' })
  const outline = h('div', { class: 'outline' })
  const onlyOutline = (el) => {
    if (!el) return outline.remove()
    const box = el.getBoundingClientRect()
    Object.assign(outline.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    })
    const text = (el.getAttribute('aria-label') ?? el.textContent).replace(/\s+/g, ' ').trim()
    outline.replaceChildren(
      h(
        'div',
        { class: box.top < 28 ? 'label inside' : 'label' },
        h('span', { class: 'tag' }, el.localName),
        text && '  ',
        text && h('span', { class: 'text' }, text.slice(0, 60)),
      ),
    )
    if (!outline.isConnected) composerLayer.append(outline)
  }
  function targetAt(x, y) {
    layer.style.pointerEvents = 'none'
    const el = document.elementsFromPoint(x, y).find((node) => node !== host)
    layer.style.pointerEvents = ''
    return el && el !== document.documentElement && el !== document.body ? el : null
  }
  layer.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch') onlyOutline(targetAt(event.clientX, event.clientY))
  })
  layer.addEventListener('pointerleave', () => onlyOutline(null))
  layer.addEventListener('click', (event) => {
    const el = targetAt(event.clientX, event.clientY)
    if (!el) return
    const box = el.getBoundingClientRect()
    const at = [
      box.width ? (event.clientX - box.left) / box.width : 0,
      box.height ? (event.clientY - box.top) / box.height : 0,
    ]
    if (placing) {
      const t = find(placing)
      Object.assign(t, { el, at })
      landed = t.id
      setMode('browse')
      return renderPins()
    }
    setMode('browse')
    draft = { el, at, text: '' }
    renderComposer()
  })

  function setMode(next) {
    mode = next
    if (next === 'comment') {
      cancelDraft(false)
      composerLayer.append(layer)
    } else {
      placing = null
      layer.remove()
      outline.remove()
    }
    renderBar()
    renderPins()
  }
  function toggleMode() {
    if (mode === 'comment') return setMode('browse')
    closeThread(false)
    if (isSheet()) closeList(false)
    pinsHidden = false
    setMode('comment')
  }
  function togglePins() {
    pinsHidden = !pinsHidden
    if (pinsHidden) closeThread(false)
    renderBar()
    renderPins()
  }

  function renderComposer() {
    if (!draft) return composerLayer.replaceChildren()
    const post = h('button', { type: 'submit', class: 'primary', disabled: true }, 'Post')
    const field = h('textarea', {
      class: 'field body',
      dir: 'auto',
      'aria-label': 'Comment',
      placeholder: 'Add a comment',
      rows: 3,
      oninput: () => {
        draft.text = field.value
        post.disabled = field.value.trim() === ''
        place()
      },
    })
    const submit = () => {
      if (!draft?.text.trim()) return
      const t = {
        id: `t${nextId++}`,
        el: draft.el,
        at: draft.at,
        size: innerWidth < 640 ? 'phone' : innerWidth < 1024 ? 'tablet' : 'desktop',
        status: 'open',
        comments: [{ id: `c${nextId++}`, by: ME, mine: true, mins: 0, text: draft.text.trim(), reactions: [] }],
      }
      threads.push(t)
      landed = t.id
      draft = null
      live.textContent = 'Comment added'
      renderAll()
      pinsLayer.querySelector(`[data-id="${t.id}"]`)?.focus({ preventScroll: true })
    }
    composerLayer.replaceChildren(
      h('div', { class: 'target' }),
      h(
        'span',
        { class: 'pin draft', 'data-color': personIndex(ME), 'aria-hidden': 'true' },
        h('span', { class: 'bubble' }, pinShape(THEMES[theme][0]), avatar(ME, 28)),
      ),
      h(
        'div',
        {
          class: isSheet() ? 'card composer sheet' : 'card composer',
          role: 'dialog',
          'aria-label': 'New comment',
          onkeydown: (event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !composing(event)) {
              event.preventDefault()
              submit()
            }
          },
        },
        h(
          'form',
          {
            onsubmit: (event) => {
              event.preventDefault()
              submit()
            },
          },
          field,
          h(
            'div',
            { class: 'actions' },
            !touch.matches &&
              h(
                'span',
                { class: 'keys', 'aria-hidden': 'true' },
                h('span', null, h('kbd', null, isApple ? '⌘' : 'Ctrl'), h('kbd', null, '↵')),
                'to post',
              ),
            h('button', { type: 'button', class: 'text', onclick: () => cancelDraft(true) }, 'Cancel'),
            post,
          ),
        ),
      ),
    )
    place(true)
    field.focus({ preventScroll: true })
  }
  function cancelDraft(refocus) {
    if (!draft) return
    draft = null
    renderComposer()
    if (refocus) barLayer.querySelector('[data-launcher="comment"]').focus({ preventScroll: true })
  }

  // --- placement (the numbers come from packages/widget/src/place.ts) --------------------------

  function beside(pin, card, width) {
    const maxX = width - MARGIN - card.offsetWidth
    const maxY = innerHeight - MARGIN - card.offsetHeight
    const pinTop = pin.y - PIN
    const level = clamp(pinTop, MARGIN, maxY)
    const right = pin.x + PIN + GAP
    if (right >= MARGIN && right <= maxX) return { x: right, y: level, side: 'right' }
    const left = pin.x - GAP - card.offsetWidth
    if (left >= MARGIN && left <= maxX) return { x: left, y: level, side: 'left' }
    const x = clamp(pin.x, MARGIN, maxX)
    const above = pinTop - GAP - card.offsetHeight
    if (pin.y + GAP > maxY && above >= MARGIN) return { x, y: above, side: 'above' }
    return { x, y: clamp(pin.y + GAP, MARGIN, maxY), side: 'below' }
  }
  function putCard(card, point, entering) {
    if (!card || card.classList.contains('sheet')) return
    const list = listLayer.querySelector('.list')
    const spot = beside(point, card, list ? list.getBoundingClientRect().left : innerWidth)
    card.style.left = `${spot.x}px`
    card.style.top = `${spot.y}px`
    if (entering) card.dataset.enter = spot.side
    const x = point.x - spot.x
    card.style.transformOrigin = { left: '100% 0', above: `${x}px 100%`, below: `${x}px 0` }[spot.side] ?? '0 0'
  }

  function place(entering = false) {
    for (const el of pinsLayer.children) {
      const point = pointOf(find(el.dataset.id))
      const seen = point && point.y > -PIN && point.y < innerHeight + PIN * 2 && point.x < innerWidth + PIN
      el.style.visibility = seen ? '' : 'hidden'
      if (point) el.style.transform = `translate(${point.x}px, ${point.y - PIN}px)`
    }
    const open = find(openId)
    if (open) {
      const point = pointOf(open)
      if (point) putCard(cardLayer.querySelector('.card'), point, entering === true)
    }
    if (draft) {
      const box = draft.el.getBoundingClientRect()
      const point = { x: box.left + box.width * draft.at[0], y: box.top + box.height * draft.at[1] }
      const [target, pin, card] = composerLayer.children
      Object.assign(target.style, {
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      })
      pin.style.transform = `translate(${point.x}px, ${point.y - PIN}px)`
      putCard(card, point, entering === true)
    }
  }

  function renderAll() {
    renderBar()
    renderPins()
    renderCard()
    renderList()
    renderComposer()
  }

  // --- page events ---------------------------------------------------------------------------

  const typing = (target) =>
    target instanceof Element && (target.matches('input:not([type="radio"], [type="checkbox"]), textarea, select') || target.isContentEditable)

  window.addEventListener('keydown', (event) => {
    if (event.repeat || composing(event) || event.metaKey || event.ctrlKey || event.altKey) return
    const inner = event.composedPath()[0]
    if (event.key === 'Escape') {
      if (tipLayer.firstChild) tipLayer.replaceChildren()
      if (mode === 'comment') setMode('browse')
      else if (draft) cancelDraft(true)
      else if (menuOpen || confirming || pickerFor) {
        menuOpen = false
        confirming = false
        pickerFor = null
        renderCard()
        cardLayer.querySelector('.card').focus({ preventScroll: true })
      } else if (openId) {
        closeThread(true)
        dismissed()
      } else if (listOpen) closeList(true)
      return
    }
    if (typing(inner) || event.key.toLowerCase() !== 'c') return
    event.preventDefault()
    if (event.shiftKey) togglePins()
    else toggleMode()
  })

  document.addEventListener('pointerdown', (event) => {
    if (event.composedPath().includes(host)) return
    if (draft && !draft.text.trim()) cancelDraft(false)
    if (openId && !(replies.get(openId) ?? '').trim()) closeThread(false)
  })

  let frame = 0
  const soon = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      place()
    })
  }
  window.addEventListener('scroll', soon, { passive: true, capture: true })
  let wasSheet = isSheet()
  window.addEventListener('resize', () => {
    if (wasSheet !== isSheet()) {
      wasSheet = isSheet()
      renderCard()
      if (listOpen) renderList(true)
      renderComposer()
    }
    soon()
  })
  new ResizeObserver(soon).observe(document.documentElement)

  // --- start ---------------------------------------------------------------------------------

  setTheme(script.dataset.tackTheme ?? 'ink', script.dataset.tackMode)
  const start = () => {
    const data = document.getElementById('tack-demo-threads')
    if (data) load(JSON.parse(data.textContent))
    css.addEventListener('load', () => {
      root.append(app)
      renderAll()
      window.dispatchEvent(new Event('tack-demo:ready'))
    })
    document.documentElement.append(host)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()

  window.tackDemo = {
    open: (key, options) => {
      const t = threads.find((other) => other.key === key && other.status === 'open')
      if (t && t.id !== openId) openThread(t.id, options)
    },
    close: () => closeThread(false),
    current: () => find(openId)?.key ?? null,
    busy: () => mode === 'comment' || !!draft || listOpen || !!(replies.get(openId) ?? '').trim() || cardLayer.contains(root.activeElement),
    show: (id, list, mode) => {
      setTheme(id, mode)
      load(list)
      if (root.contains(app)) renderAll()
    },
  }
})()
