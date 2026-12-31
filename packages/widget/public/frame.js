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
