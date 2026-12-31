const FAMILY = 'Tack Inter'

// Fonts named inside a shadow root are ignored, so the page's own list has to know this one.
// A page that blocks it, or a slow network, leaves the system font in place.
export function loadFont(apiBase: string): () => void {
  if (typeof FontFace !== 'function' || !document.fonts?.add) return () => {}
  try {
    const face = new FontFace(FAMILY, `url("${apiBase}/fonts/inter.woff2")`, {
      weight: '100 900',
      display: 'swap',
    })
    document.fonts.add(face)
    face.load().catch(() => {})
    return () => void document.fonts.delete(face)
  } catch {
    return () => {}
  }
}
