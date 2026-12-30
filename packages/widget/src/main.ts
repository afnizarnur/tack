import { Component, type ComponentChildren, h, render } from 'preact'
import { accentCss } from './accent'
import { ApiError, createApi } from './api'
import { DEMO_KEY, installPeek } from './demo/peek'
import { loadFont } from './font'
import { hostRule, mountHost, unmountHost } from './host'
import { installShortcut } from './keys'
import { readConfig } from './loader-lib'
import { installOutside } from './outside'
import { state } from './state'
import { clearReviewCode, deviceId, onSessionChange, sessionKey } from './storage'
import {
  createRefresher,
  createTeardown,
  isPaused,
  report,
  safe,
  startSync,
  UNREACHABLE,
  watchRoute,
} from './sync'
import { applyTheme, readTheme } from './theme'
import { App } from './ui/App'
import { css as styles } from './ui/css'
import { guardHandlers } from './ui/handlers'
import { installInput } from './ui/motion'

declare const __TACK_VERSION__: string

declare global {
  interface Window {
    __tack?: { version: string }
  }
}

const BOOT_ERROR = "Comments couldn't load. Try reloading."

const script = document.currentScript as HTMLScriptElement | null

function adoptStyles(root: ShadowRoot, accent: string | null) {
  const css = `${hostRule}\n${styles}\n${accentCss(accent)}`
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

type GuardProps = { children?: ComponentChildren; onCrash: () => void }

class Guard extends Component<GuardProps, { failed: boolean }> {
  componentDidCatch(error: unknown) {
    report(error)
    this.setState({ failed: true })
    this.props.onCrash()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

async function boot() {
  if (document.querySelector('tack-root')) return
  const config = script && readConfig(script)
  const code = script?.dataset.tackReview
  if (!config || !code) return
  window.__tack = { version: __TACK_VERSION__ }
  const session = () => sessionKey(config.projectKey)
  const api = createApi(config, code, deviceId(), session)
  state.reviewCode.value = code
  state.attach(api, config.deployVersion, config.projectKey, config.apiBase)
  try {
    const askedWith = session()
    const res = await api.boot()
    state.project.value = res.project
    state.applyBoot(res, askedWith)
    state.booted.value = true
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      clearReviewCode(config.projectKey)
      return
    }
    if (isPaused(e)) return
    state.error.value = BOOT_ERROR
  }
  if (state.booted.value) {
    try {
      await state.refresh()
    } catch (e) {
      if (!(e instanceof ApiError)) report(e)
      state.error.value = BOOT_ERROR
    }
  }
  if (document.querySelector('tack-root')) return
  const teardown = createTeardown()
  teardown.add(() => state.stop())
  const { host, root } = mountHost()
  state.theme = readTheme(script.dataset)
  applyTheme(host, state.theme)
  teardown.add(unmountHost)
  teardown.add(installInput())
  adoptStyles(root, state.theme.accent)
  if (state.theme.id === 'tack') teardown.add(loadFont(config.apiBase))
  const container = document.createElement('div')
  root.append(container)
  const onCrash = () => queueMicrotask(safe(() => teardown.run()))
  guardHandlers()
  render(h(Guard, { onCrash }, h(App, { state, config })), container)
  teardown.add(() => render(null, container))
  if (!state.booted.value) return
  teardown.add(installShortcut(state, config.shortcut))
  teardown.add(installOutside(state))
  if (config.projectKey === DEMO_KEY) teardown.add(installPeek(state, host, root))
  teardown.add(
    onSessionChange(
      config.projectKey,
      safe(() => {
        state
          .reloadMe()
          .then(() => state.refresh())
          .catch(report)
      }),
    ),
  )
  const onPageShow = safe((event: PageTransitionEvent) => {
    if (event.persisted) state.refresh().catch(report)
  })
  window.addEventListener('pageshow', onPageShow)
  teardown.add(() => window.removeEventListener('pageshow', onPageShow))
  const threadId = script.dataset.tackThread
  if (threadId) state.openLink(threadId).catch(report)
  const refresh = createRefresher(() => state.refresh(), {
    end() {
      clearReviewCode(config.projectKey)
      teardown.run()
    },
    paused: () => teardown.run(),
    status(text) {
      if (text) state.error.value = text
      else if (state.error.value === UNREACHABLE || state.error.value === BOOT_ERROR)
        state.error.value = null
    },
  })
  teardown.add(startSync(refresh))
  state.routeChanged()
  teardown.add(watchRoute(() => state.routeChanged()))
}

try {
  boot().catch(report)
} catch (e) {
  report(e)
}
