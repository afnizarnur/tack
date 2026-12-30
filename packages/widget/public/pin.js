// Runs before the page is drawn, so the colours someone picked do not flash in later.
{
  const PINS = ['red', 'black', 'blue', 'green', 'yellow', 'white']
  const KEY = 'tack-site-pin'
  const root = document.documentElement
  const known = (name) => (PINS.includes(name) ? name : 'red')
  const stored = () => {
    try {
      return localStorage.getItem(KEY)
    } catch {
      return null
    }
  }

  root.dataset.pin = known(stored())

  window.sitePin = {
    get: () => root.dataset.pin,
    set(name) {
      root.dataset.pin = known(name)
      try {
        localStorage.setItem(KEY, root.dataset.pin)
      } catch {}
    },
    // There is no white button on a white card, so the white pin comes with red ones.
    accent: () => (root.dataset.pin === 'white' ? 'red' : root.dataset.pin),
  }
}
