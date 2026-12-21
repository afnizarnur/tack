import { h, render } from 'preact'
import { ApiError, createApi } from './api'
import { hostRule, mountHost } from './host'
import { installShortcut } from './keys'
import { readConfig } from './loader-lib'
import { state } from './state'
import { clearReviewCode, deviceId, name } from './storage'
import { App } from './ui/App'
import styles from './ui/styles.css?inline'

declare const __STET_VERSION__: string

declare global {
  interface Window {
    __stet?: { version: string }
  }
}

const BOOT_ERROR = "Comments couldn't load. Try reloading."

const script = document.currentScript as HTMLScriptElement | null

function adoptStyles(root: ShadowRoot) {
  const css = `${hostRule}\n${styles}`
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [sheet]
  } catch {
    const style = document.createElement('style')
    style.textContent = css
    root.append(style)
  }
}

async function boot() {
  if (document.querySelector('stet-root')) return
  const config = script && readConfig(script)
  const code = script?.dataset.stetReview
  if (!config || !code) return
  window.__stet = { version: __STET_VERSION__ }
  const api = createApi(config, code, deviceId())
  state.name.value = name()
  state.attach(api, config.deployVersion, config.projectKey)
  try {
    const res = await api.boot()
    state.project.value = res.project
    state.me.value = res.author
    state.booted.value = true
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      clearReviewCode(config.projectKey)
      return
    }
    state.error.value = BOOT_ERROR
  }
  if (state.booted.value) {
    try {
      state.threads.value = await api.listThreads('all')
      state.pruneSeen()
    } catch {
      state.error.value = BOOT_ERROR
    }
  }
  if (document.querySelector('stet-root')) return
  const { root } = mountHost()
  adoptStyles(root)
  const container = document.createElement('div')
  root.append(container)
  render(h(App, { state, config }), container)
  if (state.booted.value) installShortcut(state, config.shortcut)
}

try {
  boot().catch(() => {})
} catch {}
