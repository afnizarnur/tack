const status = document.createElement('p')
status.className = 'status'
status.setAttribute('role', 'status')
document.body.append(status)

for (const block of document.querySelectorAll('.code')) {
  const code = block.querySelector('code')
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'copy-btn'
  const say = (word) => {
    button.dataset.said = word
    button.replaceChildren(
      Object.assign(document.createElement('span'), { className: 'said', textContent: word }),
    )
  }
  say('Copy')
  button.setAttribute('aria-label', 'Copy code')
  let timer
  button.addEventListener('click', async () => {
    let result = 'Copied'
    try {
      await navigator.clipboard.writeText(code.textContent)
    } catch {
      getSelection().selectAllChildren(code)
      result = 'Selected'
    }
    say(result)
    status.textContent = result === 'Copied' ? 'Copied' : 'Selected, now copy it'
    clearTimeout(timer)
    timer = setTimeout(() => {
      say('Copy')
      status.textContent = ''
    }, 2500)
  })
  block.append(button)
}
