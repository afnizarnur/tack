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
  if (demo) {
    leaveAComment()
    followTheReader(demo)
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

  // On a wide window the thread for the part being read opens beside it. The widget refuses once
  // the visitor has closed a thread or used one, and a click on an empty part of the page counts
  // as closing it here.
  function followTheReader({ openThread }) {
    const SETTLED_MS = 150
    const wide = matchMedia('(min-width: 1100px)')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const parts = ['headline', 'connect', 'tag-file', 'link-bar', 'ask', 'setup', 'limits'].map(
      (id) => document.getElementById(id),
    )
    const names = ['hello', 'connect', 'tag', 'link', 'resolve', 'run', 'limits']
    let following = true
    let last = -1
    let timer

    const partBeingRead = () => {
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 40
      if (atEnd) return parts.length - 1
      return parts.findLastIndex((el) => el.getBoundingClientRect().top < innerHeight * 0.6)
    }

    const follow = () => {
      if (!following || !wide.matches || reduced.matches) return
      const now = partBeingRead()
      if (now < 0 || now === last) return
      last = now
      openThread(names[now])
    }

    addEventListener(
      'scroll',
      () => {
        clearTimeout(timer)
        timer = setTimeout(follow, SETTLED_MS)
      },
      { passive: true },
    )
    addEventListener('click', ({ target }) => {
      const onControl = target instanceof Element && target.closest('a, button')
      if (!onControl && getSelection().isCollapsed) following = false
    })
    // Safari can run this before the styles are there, with every part still far down the page.
    if (document.readyState === 'complete') follow()
    else addEventListener('load', follow, { once: true })
  }
}
