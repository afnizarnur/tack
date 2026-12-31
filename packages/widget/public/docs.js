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
  }
  for (const name of ['copy', 'tick']) {
    const icon = document.createElement('span')
    icon.className = `icon ${name}`
    button.append(icon)
  }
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
      say('')
      status.textContent = ''
    }, 2500)
  })
  block.append(button)
}
