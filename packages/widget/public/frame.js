// Links to a part of the same page glide there. Only on a click, so that nothing else that scrolls the
// page slows down, and not for the keyboard's skip link or with reduced motion.
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href*="#"]:not(.skip)')
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  if (link.pathname !== location.pathname || link.host !== location.host) return
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { style } = document.documentElement
  style.scrollBehavior = 'smooth'
  const stop = () => {
    style.scrollBehavior = ''
  }
  addEventListener('scrollend', stop, { once: true })
  setTimeout(stop, 1500)
})

countTheStars()

// The number comes from this server, which asks GitHub now and then. Browsers never do. The last one
// is kept, so that the menu does not move on the next page.
async function countTheStars() {
  const KEY = 'tack-site-stars'
  const button = document.querySelector('.star-us')
  if (!button) return
  const show = (stars) => {
    if (!(stars > 0)) return
    const unit = document.createElement('span')
    unit.className = 'unseen'
    unit.textContent = stars === 1 ? ' star' : ' stars'
    const short = stars < 1000 ? stars : `${Math.floor(stars / 100) / 10}k`
    button.querySelector('.count').replaceChildren(String(short), unit)
    button.classList.add('counted')
  }
  try {
    show(Number(localStorage.getItem(KEY)))
  } catch {}
  try {
    const { stars } = await (await fetch('/stars')).json()
    show(stars)
    if (stars) localStorage.setItem(KEY, stars)
  } catch {}
}
