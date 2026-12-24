const status = document.createElement('p')
status.className = 'status'
status.setAttribute('role', 'status')
document.body.append(status)

for (const block of document.querySelectorAll('.code')) {
  const code = block.querySelector('code')
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Copy'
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
    button.textContent = result
    status.textContent = result === 'Copied' ? 'Copied' : 'Selected, now copy it'
    clearTimeout(timer)
    timer = setTimeout(() => {
      button.textContent = 'Copy'
      status.textContent = ''
    }, 2500)
  })
  block.append(button)
}
