// Small things every option needs: copy buttons, and buttons that start a comment.
{
  for (const button of document.querySelectorAll('[data-copy]')) {
    const label = button.textContent
    button.addEventListener('click', async () => {
      const text = document.getElementById(button.dataset.copy).textContent.trim()
      let done = true
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        const range = document.createRange()
        range.selectNodeContents(document.getElementById(button.dataset.copy))
        getSelection().removeAllRanges()
        getSelection().addRange(range)
        done = false
      }
      button.textContent = done ? 'Copied' : 'Selected'
      setTimeout(() => {
        button.textContent = label
      }, 1600)
    })
  }

  // The widget listens for C, so the page does not need to know which widget it is.
  const pressC = (target) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', bubbles: true }))
  for (const button of document.querySelectorAll('[data-comment]')) {
    button.hidden = false
    button.addEventListener('click', () => {
      const frame = document.getElementById(button.dataset.comment)
      if (!frame) return pressC(document.body)
      frame.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
      frame.focus({ preventScroll: true })
      frame.contentWindow.postMessage({ press: 'c' }, '*')
    })
  }
}
