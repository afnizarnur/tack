const picker = document.querySelector('.picker')
const frame = picker.querySelector('iframe')
const chosen = () => picker.querySelector('input:checked').value

// The first script tag on the page shows the theme you pick.
const code = document.querySelector('main pre code')
const [, before, , after] = /^(.*data-tack-theme=")([^"]*)(.*)$/s.exec(code.textContent)
const value = document.createElement('mark')
code.replaceChildren(before, value, after)
// Without this, the value sits past the edge of the box.
code.parentElement.classList.add('wrap')

let started = false

function show() {
  value.textContent = chosen()
  if (started) frame.contentWindow.showTheme?.(chosen())
}

function start() {
  if (started) return
  started = true
  frame.src = `/theme-sample?theme=${chosen()}`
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
