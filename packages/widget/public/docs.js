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

const pin = document.querySelector('.top-pin')
if (pin) pushThePin(pin)

// Two springs: how far the pin leans, and how deep it is in. Another push adds to the movement it
// already has.
function pushThePin(pin) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const choices = pin.parentElement
  const card = choices.querySelector('li:last-child')
  const lean = { at: 0, speed: 0, pull: 620, drag: 10 }
  const depth = { at: 0, speed: 0, pull: 520, drag: 17 }
  const move = (spring, time) => {
    spring.speed -= (spring.pull * spring.at + spring.drag * spring.speed) * time
    spring.at += spring.speed * time
  }
  let last = 0
  const frame = (now) => {
    let left = Math.min((now - last) / 1000, 0.05)
    last = now
    while (left > 0) {
      const time = Math.min(left, 1 / 240)
      move(lean, time)
      move(depth, time)
      left -= time
    }
    const energy = Math.abs(lean.at) + Math.abs(lean.speed) / 25 + 60 * Math.abs(depth.at)
    if (energy < 0.06 && Math.abs(depth.speed) < 0.02) {
      last = lean.at = lean.speed = depth.at = depth.speed = 0
      choices.style.removeProperty('--lean')
      choices.style.removeProperty('--push')
      return
    }
    choices.style.setProperty('--lean', `${lean.at.toFixed(3)}deg`)
    choices.style.setProperty('--push', (1 + depth.at).toFixed(4))
    requestAnimationFrame(frame)
  }
  pin.querySelector('.pin-head').addEventListener('click', (event) => {
    if (calm.matches) return
    // The card turns around the tip of the needle.
    const tip = {
      left: pin.offsetLeft + pin.offsetWidth * 0.186,
      top: pin.offsetTop + pin.offsetHeight * 0.622,
    }
    card.style.transformOrigin = `${tip.left - card.offsetLeft}px ${tip.top - card.offsetTop}px`
    const head = event.currentTarget.getBoundingClientRect()
    const side = event.clientX < head.left + head.width / 2 ? 1 : -1
    lean.speed = Math.max(-260, Math.min(260, lean.speed - side * 170))
    depth.speed = Math.max(-5, depth.speed - 3.4)
    if (last) return
    last = performance.now()
    requestAnimationFrame(frame)
  })
}
