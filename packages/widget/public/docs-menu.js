// The docs menu on a phone: a bar that stays at the top and says where you are, and a sheet with all
// pages. Without scripts docs.css shows plain lists instead.
const FADE = 24
const LEAVE = 220
const phone = matchMedia('(max-width: 899px)')
const calm = matchMedia('(prefers-reduced-motion: reduce)')

const bar = document.querySelector('.bar')
const side = document.querySelector('.side')
const title = side.querySelector('[aria-current="page"]').textContent
const sheet = makeTheSheet()
const list = sheet.querySelector('nav')
const row = list.querySelector('[aria-current="page"]')
const parts = [...list.querySelectorAll('li ul a')].map((link) => ({
  link,
  name: link.textContent,
  heading: document.getElementById(decodeURIComponent(link.hash.slice(1))),
}))
let current = null
let before = scrollY

bar.querySelector('button').addEventListener('click', open)
addEventListener('scroll', look, { passive: true })
phone.addEventListener('change', () => {
  // A wide window has its menu at the side.
  if (sheet.open) sheet.close()
  look()
})
// The browser may keep this page as it is for the back button.
addEventListener('pagehide', () => sheet.close())
look()

function makeTheSheet() {
  const sheet = document.createElement('dialog')
  sheet.className = 'pages'
  sheet.setAttribute('aria-labelledby', 'pages-title')
  sheet.innerHTML = `<div class="pages-head">
<p id="pages-title">Docs</p>
<button class="shut" type="button" aria-label="Close"></button>
</div>
<nav aria-label="Docs">${side.innerHTML}</nav>`
  document.body.append(sheet)

  sheet.querySelector('.shut').addEventListener('click', () => close())
  sheet.querySelector('nav').addEventListener('scroll', fade, { passive: true })
  sheet.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) return close()
    const link = event.target.closest('a')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (link === row) {
      event.preventDefault()
      close()
      scrollTo({ top: 0, behavior: calm.matches ? 'instant' : 'smooth' })
      return
    }
    const part = parts.find((part) => part.link === link)
    if (part) close(part.heading)
  })
  closeWithASwipe(sheet)
  return sheet
}

function open() {
  letGoOfTheSheet()
  sheet.showModal()
  for (const part of parts) {
    if (part === current) part.link.setAttribute('aria-current', 'true')
    else part.link.removeAttribute('aria-current')
  }
  const down = row.offsetTop - list.offsetTop
  list.scrollTop = down > 200 ? down - 60 : 0
  fade()
}

// `heading` is where someone went, so the keyboard and screen readers go on from there.
function close(heading) {
  if (!sheet.open || sheet.classList.contains('leaving')) return
  letGoOfTheSheet()
  sheet.classList.add('leaving')
  setTimeout(() => {
    sheet.classList.remove('leaving')
    sheet.close()
    if (!heading) return
    heading.tabIndex = -1
    heading.focus({ preventScroll: true })
  }, LEAVE)
}

function letGoOfTheSheet() {
  sheet.style.translate = ''
  sheet.style.removeProperty('--dim')
}

// What scrolls away in the list fades out, like in a thread.
function fade() {
  const size = (hidden) => `${Math.max(0, Math.min(hidden, FADE))}px`
  list.style.setProperty('--fade-top', size(list.scrollTop))
  list.style.setProperty('--fade-end', size(list.scrollHeight - list.clientHeight - list.scrollTop))
}

// From the top of the sheet, or from the list when it is at its start.
function closeWithASwipe(sheet) {
  let from = null
  let pulled = 0
  sheet.addEventListener(
    'touchstart',
    (event) => {
      const onHead = !!event.target.closest('.pages-head')
      pulled = 0
      from =
        event.touches.length === 1 && (onHead || list.scrollTop <= 0)
          ? { y: event.touches[0].clientY, time: event.timeStamp, onHead }
          : null
    },
    { passive: true },
  )
  sheet.addEventListener(
    'touchmove',
    (event) => {
      if (!from || sheet.classList.contains('leaving')) return
      const by = event.touches[0].clientY - from.y
      if (by <= 0 && !pulled) {
        // The list scrolls instead.
        if (!from.onHead) from = null
        return
      }
      pulled = Math.max(0, by)
      if (event.cancelable) event.preventDefault()
      sheet.classList.add('dragging')
      sheet.style.translate = `0 ${pulled}px`
      sheet.style.setProperty('--dim', String(Math.max(0, 1 - pulled / sheet.offsetHeight)))
    },
    { passive: false },
  )
  const end = (event) => {
    sheet.classList.remove('dragging')
    if (!from) return
    const speed = pulled / Math.max(1, event.timeStamp - from.time)
    from = null
    const away = event.type === 'touchend' && (pulled > 110 || (pulled > 24 && speed > 0.5))
    if (away) close()
    else letGoOfTheSheet()
  }
  sheet.addEventListener('touchend', end)
  sheet.addEventListener('touchcancel', end)
}

function look() {
  if (!phone.matches) return
  const down = scrollY >= before
  before = scrollY
  current = parts.findLast(({ heading }) => heading.getBoundingClientRect().top < 120) ?? null
  const stuck = scrollY > 0 && bar.getBoundingClientRect().top <= 0
  const part = stuck && current ? current.name : ''
  bar.classList.toggle('stuck', stuck)
  bar.classList.toggle('two', part !== '')
  say(bar.querySelector('.page'), stuck ? title : 'All docs', down)
  say(bar.querySelector('.part'), part, down)
}

// New words come from the side the page scrolls to, and the old ones leave the other way.
function say(slot, text, down) {
  const old = slot.lastElementChild
  if (old.textContent === text) return
  for (const earlier of [...slot.children].slice(0, -1)) earlier.remove()
  const next = document.createElement('span')
  next.textContent = text
  slot.append(next)
  old.setAttribute('aria-hidden', 'true')
  const way = calm.matches ? 0 : down ? 8 : -8
  const easing = 'cubic-bezier(0.32, 0.72, 0, 1)'
  next.animate(
    [
      { opacity: 0, translate: `0 ${way}px` },
      { opacity: 1, translate: '0 0' },
    ],
    { duration: 200, easing },
  )
  old.animate(
    [
      { opacity: 1, translate: '0 0' },
      { opacity: 0, translate: `0 ${-way}px` },
    ],
    { duration: 140, easing, fill: 'forwards' },
  ).onfinish = () => old.remove()
}
