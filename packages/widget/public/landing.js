{
  const status = document.getElementById('status')

  for (const button of document.querySelectorAll('[data-copy]')) {
    const source = document.getElementById(button.dataset.copy)
    const label = button.textContent
    let timer
    button.hidden = false
    button.addEventListener('click', async () => {
      let said = 'Copied'
      try {
        await navigator.clipboard.writeText(source.textContent.trim())
      } catch {
        getSelection().selectAllChildren(source)
        said = 'Selected'
      }
      button.textContent = said
      status.textContent = said
      clearTimeout(timer)
      timer = setTimeout(() => {
        button.textContent = label
        status.textContent = ''
      }, 1600)
    })
  }

  const demo = window.tackDemo
  pickAPin()
  if (demo) {
    leaveAComment()
    openTheFirstThread(demo)
  }

  function pickAPin() {
    const picker = document.querySelector('.pins')
    const name = document.querySelector('[data-accent-name]')
    const show = () => {
      name.textContent = sitePin.accent()
    }
    // The widget goes on the page again with its new colour, so an open thread closes.
    const paintComments = () => demo?.setTheme({ accent: sitePin.accent() })

    picker.querySelector(`[value="${sitePin.get()}"]`).checked = true
    picker.hidden = false
    show()
    if (sitePin.accent() !== 'red') paintComments()

    let timer
    picker.addEventListener('change', ({ target }) => {
      sitePin.set(target.value)
      show()
      document.body.classList.remove('dropped')
      // Reading a size restarts the animation when pins are picked quickly.
      void document.body.offsetWidth
      document.body.classList.add('dropped')
      clearTimeout(timer)
      timer = setTimeout(paintComments, 300)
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
        if (wide.matches && !reduced.matches) openThread('total')
      },
      { rootMargin: '0px 0px -20px' },
    )
    const start = () => watch.observe(document.getElementById('shipping'))
    // Safari can run this before the styles are there, with everything in the wrong place.
    if (document.readyState === 'complete') start()
    else addEventListener('load', start, { once: true })
  }
}
