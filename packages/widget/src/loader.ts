import { moveStetStorage, readConfig, shouldLoad, takeReviewCode } from './loader-lib'

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {}
}

function run() {
  const script = document.currentScript as HTMLScriptElement | null
  const config = script && readConfig(script)
  if (!script || !config) return
  if (document.querySelector('script[data-tack-review]')) return
  try {
    moveStetStorage(localStorage)
  } catch {}
  const storageKey = `tack:review:${config.projectKey}`
  const { code: urlCode, cleanHref } = takeReviewCode(location.href)
  if (urlCode) {
    writeStored(storageKey, urlCode)
    try {
      history.replaceState(history.state, '', cleanHref)
    } catch {}
  }
  const code = shouldLoad(readStored(storageKey), urlCode)
  if (!code) return
  const el = document.createElement('script')
  el.src = `${config.apiBase}/widget.js`
  el.defer = true
  for (const [name, value] of Object.entries(script.dataset)) {
    if (name.startsWith('tack') && value !== undefined) el.dataset[name] = value
  }
  el.dataset.tackReview = code
  document.head.appendChild(el)
}

try {
  run()
} catch {}
