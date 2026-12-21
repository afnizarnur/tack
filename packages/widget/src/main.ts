declare const __STET_VERSION__: string

declare global {
  interface Window {
    __stet?: { version: string }
  }
}

window.__stet = { version: __STET_VERSION__ }

export {}
