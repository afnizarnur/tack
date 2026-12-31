const picker = document.querySelector('.picker')
const frame = picker.querySelector('iframe')
const picked = (name) => picker.querySelector(`input[name="${name}"]:checked`).value
const chosen = () => picked('theme')
// Only the tack theme has a button colour, and red is what it has anyway.
const accent = () => (chosen() === 'tack' ? picked('accent') : 'red')

// The first script tag on the page shows the theme you pick.
const code = document.querySelector('main pre code')
const [, before, , after] = /^(.*data-tack-theme=")([^"]*)(.*)$/s.exec(code.textContent)
const value = document.createElement('mark')
const extra = document.createElement('mark')
const rest = document.createTextNode(after)
code.replaceChildren(before, value, rest)
// Without this, the value sits past the edge of the box.
code.parentElement.classList.add('wrap')

let started = false

function show() {
  value.textContent = chosen()
  extra.remove()
  rest.data = after
  if (accent() !== 'red') {
    extra.textContent = `data-tack-accent="${accent()}"`
    rest.data = '" '
    rest.after(extra, after.slice(1))
  } else code.replaceChildren(before, value, rest)
  if (started) frame.contentWindow.showTheme?.(chosen(), accent())
}

function start() {
  if (started) return
  started = true
  frame.src = `/theme-sample?theme=${chosen()}&accent=${accent()}`
}

picker.addEventListener('change', () => {
  show()
  start()
})
frame.addEventListener('load', show)

// The widget is a large file, so it waits until the sample is on screen or a theme is picked.
const watch = new IntersectionObserver((entries) => {
  if (!entries.some((entry) => entry.isIntersecting)) return
  watch.disconnect()
  start()
})
watch.observe(frame)

show()
picker.hidden = false
