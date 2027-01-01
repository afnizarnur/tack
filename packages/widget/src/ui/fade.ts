const FADE = 24

const size = (hidden: number) => `${Math.max(0, Math.min(hidden, FADE))}px`

/** What scrolls away under a header fades out. Grows with the first bit of scrolling, so nothing is
    faded at the top. The mask itself is in styles.css. */
export function fadeTop({ currentTarget: el }: { currentTarget: HTMLElement }) {
  el.style.setProperty('--tack-scroll-fade', size(el.scrollTop))
}

/** The same at the reply box, until the last comment is in view. */
export function fadeEnds(el: HTMLElement) {
  fadeTop({ currentTarget: el })
  const below = el.scrollHeight - el.clientHeight - el.scrollTop
  el.style.setProperty('--tack-scroll-fade-end', size(below))
}
