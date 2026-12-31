{
  const status = document.getElementById('status')

  for (const button of document.querySelectorAll('[data-copy]')) {
    const source = document.getElementById(button.dataset.copy)
    let timer
    const say = (word) => {
      button.dataset.said = word
    }
    button.append(...copyIcons())
    button.hidden = false
    button.addEventListener('click', async () => {
      let said = 'Copied'
      try {
        await navigator.clipboard.writeText(source.textContent.trim())
      } catch {
        getSelection().selectAllChildren(source)
        said = 'Selected'
      }
      say(said)
      status.textContent = said
      clearTimeout(timer)
      timer = setTimeout(() => {
        say('')
        status.textContent = ''
      }, 1600)
    })
  }

  scatterPins()
  playPictures()

  const demo = window.tackDemo
  pickAPin()
  pickALook()
  if (demo) {
    leaveAComment()
    openTheFirstThread(demo)
  }

  // The notes at the end are pinned up a little differently on every visit. No white pins, because
  // the notes are white too. The corner on the right is for the marker on the first note.
  function scatterPins() {
    const colours = ['red', 'black', 'blue', 'green', 'yellow']
    const between = (low, high) => Math.round(low + Math.random() * (high - low))
    for (const pin of document.querySelectorAll('.paper .pin-logo')) {
      const [colour] = colours.splice(between(0, colours.length - 1), 1)
      pin.style.backgroundImage = `url("/pins/${colour}-logo.webp")`
      pin.style.setProperty('--spot', between(12, 66))
      pin.style.setProperty('--tilt', between(-72, 18))
    }
  }

  // The pictures play while they are on screen, over and over. The notes at the end are text to read,
  // so they are put up once.
  async function playPictures() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    await document.fonts.ready
    const players = new Map()
    const watch = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting, intersectionRatio, intersectionRect } of entries) {
          const player = players.get(target)
          player.seen = isIntersecting
          // A picture can be taller than a small window, and then most of it is never on screen.
          if (intersectionRatio >= 0.55 || intersectionRect.height >= innerHeight * 0.4)
            player.play()
        }
      },
      { threshold: Array.from({ length: 21 }, (_, step) => step / 20) },
    )
    for (const picture of document.querySelectorAll('.vg:not(.v-look), .notes')) {
      picture.classList.add('plays')
      const typing = picture.querySelector('.typed')
      if (typing) type(typing, picture.matches('.v-click') ? 1000 : 350)
      players.set(picture, makePlayer(picture, picture.matches('.vg')))
      watch.observe(picture)
    }
  }

  const REST = 2600
  const BACK = 2.2

  // Every part of a picture gets the same start on the page's clock, also on the way back, so the
  // parts cannot drift apart.
  function makePlayer(picture, again) {
    const parts = picture
      .getAnimations({ subtree: true })
      .filter(({ effect }) => effect.getComputedTiming().iterations !== Infinity)
    const length = Math.max(...parts.map(({ effect }) => effect.getComputedTiming().endTime))
    let busy = false
    const run = (rate, from) => {
      const now = document.timeline.currentTime
      for (const part of parts) {
        part.playbackRate = rate
        part.startTime = now - from / rate
      }
      return new Promise((resolve) => setTimeout(resolve, length / Math.abs(rate)))
    }
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const player = {
      seen: false,
      async play() {
        if (busy) return
        busy = true
        picture.classList.add('go')
        await run(1, 0)
        while (again) {
          await wait(REST)
          // Off screen it rests as it is drawn, until it is seen again.
          if (!player.seen || document.hidden) break
          await run(-BACK, length)
          await wait(400)
          await run(1, 0)
        }
        busy = !again
      },
    }
    return player
  }

  // Shows the text up to the caret, and stops the caret only between letters.
  function type(typed, delay) {
    const text = typed.querySelector('.text')
    const em = Number.parseFloat(getComputedStyle(text).fontSize)
    const letters = text.firstChild
    const range = document.createRange()
    range.setStart(letters, 0)
    const stops = [0]
    for (let end = 1; end <= letters.length; end++) {
      range.setEnd(letters, end)
      stops.push(range.getBoundingClientRect().width / em)
    }
    const width = stops.at(-1)
    const timing = { duration: letters.length * 65, delay, fill: 'both' }
    const frames = (make) =>
      stops.map((stop) => ({ ...make((width - stop).toFixed(3)), easing: 'step-end' }))
    text.animate(
      frames((left) => ({ clipPath: `inset(-0.3em ${left}em -0.3em -0.1em)` })),
      timing,
    )
    typed.querySelector('.run').animate(
      frames((left) => ({ transform: `translateX(-${left}em)` })),
      timing,
    )
  }

  function copyIcons() {
    return ['copy', 'tick'].map((name) => {
      const icon = document.createElement('span')
      icon.className = `icon ${name}`
      return icon
    })
  }

  // Pressing the big pin opens a ring of colours around it.
  function pickAPin() {
    const pin = document.querySelector('.big-pin')
    const button = pin.querySelector('.pin-button')
    const picker = pin.querySelector('.pins')
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    // The widget goes on the page again with its new colour, so an open thread closes.
    const paintComments = () => demo?.setTheme({ accent: sitePin.accent() })

    picker.querySelector(`[value="${sitePin.get()}"]`).checked = true
    for (const part of [button, picker]) part.hidden = false
    if (sitePin.accent() !== 'red') paintComments()

    const open = (on) => {
      pin.classList.toggle('open', on)
      button.setAttribute('aria-expanded', String(on))
    }
    button.addEventListener('click', () => {
      open(!pin.classList.contains('open'))
      for (const { value } of picker.querySelectorAll('input'))
        new Image().src = `/pins/${value}.webp`
    })
    pin.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !pin.classList.contains('open')) return
      open(false)
      button.focus()
    })
    document.addEventListener('click', ({ target }) => {
      if (!pin.contains(target)) open(false)
    })
    // The arrow keys also press the radio they reach, with no pointer position. The ring stays then.
    picker.addEventListener('click', ({ target, detail }) => {
      if (target.matches('input') && detail > 0) open(false)
    })

    let timer
    picker.addEventListener('change', ({ target }) => {
      const paint = () => {
        sitePin.set(target.value)
        showLook('tack')
      }
      const drop = target.getBoundingClientRect()
      const root = document.documentElement.style
      root.setProperty('--flood-x', `${drop.x + drop.width / 2}px`)
      root.setProperty('--flood-y', `${drop.y + drop.height / 2}px`)
      if (document.startViewTransition && !calm.matches) document.startViewTransition(paint)
      else paint()
      clearTimeout(timer)
      timer = setTimeout(paintComments, 700)
    })
  }

  // The card about themes, with a menu that also changes the comments on this page.
  function showLook(theme) {
    const card = document.getElementById('look')
    card.querySelector('[data-look-name]').textContent = theme
    card.querySelector('.themed').dataset.tackTheme = theme
    for (const row of card.querySelectorAll('[data-look]')) {
      row.setAttribute('aria-pressed', String(row.dataset.look === theme))
    }
  }

  function pickALook() {
    const menu = document.querySelector('.v-look .menu')
    const list = menu.firstElementChild
    const card = document.querySelector('.themed')
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    menu.hidden = false
    showLook('tack')
    list.addEventListener('click', ({ target }) => {
      const row = target.closest('[data-look]')
      if (!row) return
      const theme = row.dataset.look
      showLook(theme)
      if (!calm.matches) card.animate({ scale: [0.98, 1] }, { duration: 220, easing: 'ease-out' })
      list.scrollTo({
        top: row.offsetTop - list.clientHeight * 0.32,
        behavior: calm.matches ? 'auto' : 'smooth',
      })
      demo?.setTheme(theme === 'tack' ? { theme, accent: sitePin.accent() } : { theme })
    })
  }

  function leaveAComment() {
    const button = document.querySelector('[data-comment]')
    // The widget listens for C on any page, so the button presses it.
    const pressC = () =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }))
    button.hidden = false
    button.addEventListener('click', () => {
      if (document.querySelector('tack-root')) return pressC()
      const arrival = new MutationObserver(() => {
        if (!document.querySelector('tack-root')) return
        arrival.disconnect()
        pressC()
      })
      arrival.observe(document.documentElement, { childList: true })
    })
  }

  // The thread on the sample prototype opens by itself, once, when it comes into view. Not on a
  // small window, where a thread covers the page.
  function openTheFirstThread({ openThread }) {
    const wide = matchMedia('(min-width: 1100px)')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        watch.disconnect()
        if (wide.matches && !reduced.matches) openThread('total').then(closeWhenGone)
      },
      { rootMargin: '0px 0px -20px' },
    )
    // An open thread stays in the window when its pin is gone, and would cover the rest of the page.
    // Once someone uses it, it is theirs to close.
    const closeWhenGone = () => {
      const leave = new IntersectionObserver(([{ isIntersecting }]) => {
        if (isIntersecting) return
        stop()
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      const used = ({ target }) => target.localName === 'tack-root' && stop()
      const stop = () => {
        leave.disconnect()
        for (const type of ['pointerdown', 'keydown']) removeEventListener(type, used, true)
      }
      for (const type of ['pointerdown', 'keydown']) addEventListener(type, used, true)
      leave.observe(document.querySelector('.proto'))
    }
    const start = () => watch.observe(document.getElementById('shipping'))
    // Safari can run this before the styles are there, with everything in the wrong place.
    if (document.readyState === 'complete') start()
    else addEventListener('load', start, { once: true })
  }
}
