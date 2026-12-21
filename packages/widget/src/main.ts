import { Component, type ComponentChildren, h, render } from 'preact'
import { ApiError, createApi } from './api'
import { hostRule, mountHost, unmountHost } from './host'
import { installShortcut } from './keys'
import { readConfig } from './loader-lib'
import { state } from './state'
import { clearReviewCode, deviceId, name } from './storage'
import { createRefresher, createTeardown, report, startSync, UNREACHABLE, watchRoute } from './sync'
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

class Guard extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  componentDidCatch(error: unknown) {
    report(error)
    this.setState({ failed: true })
  }

  render() {
    return this.state.failed ? null : this.props.children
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
      await state.refresh()
    } catch {
      state.error.value = BOOT_ERROR
    }
  }
  if (document.querySelector('stet-root')) return
  const teardown = createTeardown()
  const { root } = mountHost()
  teardown.add(unmountHost)
  adoptStyles(root)
  const container = document.createElement('div')
  root.append(container)
  render(h(Guard, null, h(App, { state, config })), container)
  teardown.add(() => render(null, container))
  if (!state.booted.value) return
  teardown.add(installShortcut(state, config.shortcut))
  const refresh = createRefresher(() => state.refresh(), {
    end(forget) {
      if (forget) clearReviewCode(config.projectKey)
      teardown.run()
    },
    status(text) {
      if (text) state.error.value = text
      else if (state.error.value === UNREACHABLE || state.error.value === BOOT_ERROR)
        state.error.value = null
    },
  })
  teardown.add(startSync(refresh))
  teardown.add(watchRoute(() => state.routeChanged()))
}

try {
  boot().catch(report)
} catch (e) {
  report(e)
}
