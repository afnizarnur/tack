import { moveStetStorage, readConfig, shouldLoad, takeReviewCode, takeThreadId } from './loader-lib'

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
  const { code: urlCode, cleanHref: withoutCode } = takeReviewCode(location.href)
  if (urlCode) writeStored(storageKey, urlCode)
  const code = shouldLoad(readStored(storageKey), urlCode)
  if (!code) return
  const { id: threadId, cleanHref } = takeThreadId(withoutCode)
  if (urlCode || threadId) {
    try {
      history.replaceState(history.state, '', cleanHref)
    } catch {}
  }
  const el = document.createElement('script')
  el.src = `${config.apiBase}/widget.js`
  // A page without an encoding would read the signs in the widget wrong.
  el.charset = 'utf-8'
  el.defer = true
  for (const [name, value] of Object.entries(script.dataset)) {
    if (name.startsWith('tack') && value !== undefined) el.dataset[name] = value
  }
  el.dataset.tackReview = code
  if (threadId) el.dataset.tackThread = threadId
  document.head.appendChild(el)
}

try {
  run()
} catch {}
