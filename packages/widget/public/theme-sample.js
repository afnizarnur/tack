// The sample on the Themes page of the docs. That page calls showTheme when someone picks a theme.
const demo = document.querySelector('script[src="/demo.js"]')

// Below this the widget opens a comment as a sheet, which would cover most of the sample.
const roomy = innerWidth >= 672

// An opening comment takes focus. In a frame that would pull it out of the page around it.
const { focus } = HTMLElement.prototype
HTMLElement.prototype.focus = function (options) {
  if (document.hasFocus()) focus.call(this, options)
}

let shown = null

async function openFirstComment(stillShown) {
  for (let frames = 0; frames < 60 && stillShown(); frames++) {
    const pin = document.querySelector('tack-root')?.shadowRoot.querySelector('.pin')
    if (pin) return pin.click()
    await new Promise(requestAnimationFrame)
  }
}

window.showTheme = async (theme, accent = 'red') => {
  if (theme === shown?.theme && accent === shown.accent) return
  const turn = { theme, accent }
  shown = turn
  document.documentElement.dataset.tackTheme = theme
  document.documentElement.dataset.accent = accent
  demo.dataset.tackTheme = theme
  demo.dataset.tackAccent = accent
  if (!window.tackDemo) return
  await window.tackDemo.setTheme({ theme, accent })
  if (roomy) openFirstComment(() => shown === turn)
}

const asked = new URLSearchParams(location.search)
window.showTheme(asked.get('theme') ?? 'tack', asked.get('accent') ?? 'red')
// The demo opens the comment named in a copied link.
if (roomy) history.replaceState(null, '', '?review=demo&tack=sample-1')
