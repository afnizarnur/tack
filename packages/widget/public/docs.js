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
if (pin) playWithThePin(pin)

// The pin of the first page. A press pushes it in. It can also be pulled out and put somewhere else:
// the card it held then hangs from its other corner, until the pin is back in it.
// Springs move everything, so another push adds to the movement there already is.
function playWithThePin(pin) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const choices = pin.parentElement
  const field = pin.closest('.field')
  const header = field.querySelector('header')
  const head = pin.querySelector('.pin-head')
  const cards = [...choices.querySelectorAll('li')]
  const own = cards.at(-1)
  // `to` is where a spring comes to rest.
  const lean = { at: 0, speed: 0, to: 0, pull: 620, drag: 10 }
  const depth = { at: 0, speed: 0, to: 0, pull: 520, drag: 17 }
  const hang = { at: 0, speed: 0, to: 0, pull: 90, drag: 3.2 }
  const springs = [lean, depth, hang]
  const place = { x: 0, y: 0 }
  let pinned = own
  let held = null
  let moved = false
  let last = 0

  const move = (spring, time) => {
    const force = spring.pull * (spring.at - spring.to) + spring.drag * spring.speed
    spring.speed -= force * time
    spring.at += spring.speed * time
  }
  const draw = () => {
    pin.style.setProperty('--lean', `${lean.at.toFixed(3)}deg`)
    pin.style.setProperty('--push', (1 + depth.at).toFixed(4))
    for (const card of cards) {
      const pushed = card === pinned ? lean.at * -0.16 : 0
      card.style.rotate = `${((card === own ? hang.at : 0) + pushed).toFixed(3)}deg`
    }
  }
  const frame = (now) => {
    let left = Math.min((now - last) / 1000, 0.05)
    last = now
    while (left > 0) {
      const time = Math.min(left, 1 / 240)
      for (const spring of springs) move(spring, time)
      left -= time
    }
    const off = ({ at, to }) => Math.abs(at - to)
    const still =
      off(lean) + Math.abs(lean.speed) / 25 + 60 * off(depth) < 0.06 &&
      Math.abs(depth.speed) < 0.02 &&
      off(hang) + Math.abs(hang.speed) / 10 < 0.03
    if (still) {
      for (const spring of springs) Object.assign(spring, { at: spring.to, speed: 0 })
      last = 0
      draw()
      return
    }
    draw()
    requestAnimationFrame(frame)
  }
  const wake = () => {
    if (last) return
    last = performance.now()
    requestAnimationFrame(frame)
  }

  // Where the needle goes in, from the top left of the cards.
  const tip = () => ({
    left: pin.offsetLeft + pin.offsetWidth * 0.186 + place.x,
    top: pin.offsetTop + pin.offsetHeight * 0.622 + place.y,
  })
  const turnAroundTheTip = (card) => {
    const { left, top } = tip()
    card.style.transformOrigin = `${left - card.offsetLeft}px ${top - card.offsetTop}px`
  }
  const put = (x, y) => {
    // The needle stays in the coloured part, and the head stays off the menu above.
    const area = field.getBoundingClientRect()
    const from = choices.getBoundingClientRect()
    const home = { left: tip().left - place.x, top: tip().top - place.y }
    const within = (value, low, high) => Math.max(low, Math.min(value, high))
    const left = area.left - from.left - home.left
    const top = area.top - from.top - home.top
    place.x = within(x, left + 16, left + area.width - pin.offsetWidth * 0.5)
    place.y = within(y, top + header.offsetHeight + pin.offsetHeight * 0.55, top + area.height - 14)
    pin.style.translate = `${place.x}px ${place.y}px`
  }
  const leaveAHole = () => {
    const { left, top } = tip()
    const on = pinned ?? choices
    const hole = document.createElement('i')
    hole.className = 'hole'
    hole.style.left = `${left - (pinned?.offsetLeft ?? 0)}px`
    hole.style.top = `${top - (pinned?.offsetTop ?? 0)}px`
    on.append(hole)
    const holes = choices.querySelectorAll('.hole')
    if (holes.length > 9) holes[0].remove()
  }
  const push = (side) => {
    lean.speed = Math.max(-260, Math.min(260, lean.speed - side * 170))
    depth.speed = Math.max(-5, depth.speed - 3.4)
    wake()
  }

  const pullOut = () => {
    leaveAHole()
    pin.classList.add('held')
    if (pinned === own) {
      own.style.transformOrigin = '20px 20px'
      hang.to = 3.4
    }
    pinned = null
    wake()
  }
  const pushIn = () => {
    pin.classList.remove('held')
    const { left, top } = tip()
    const from = choices.getBoundingClientRect()
    pinned =
      cards.find((card) => {
        const box = card.getBoundingClientRect()
        const [x, y] = [from.left + left, from.top + top]
        return x > box.left && x < box.right && y > box.top && y < box.bottom
      }) ?? null
    if (pinned === own) hang.to = 0
    // A card that still hangs crooked turns around its corner until it is straight.
    else if (pinned) turnAroundTheTip(pinned)
    push(lean.at > 0 ? -0.7 : 0.7)
  }

  head.addEventListener('pointerdown', (event) => {
    if (calm.matches || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    moved = false
    held = { x: event.clientX - place.x, y: event.clientY - place.y, at: event.clientX }
    head.setPointerCapture(event.pointerId)
  })
  head.addEventListener('pointermove', (event) => {
    if (!held) return
    const x = event.clientX - held.x
    const y = event.clientY - held.y
    if (!moved) {
      if (Math.hypot(x - place.x, y - place.y) < 5) return
      moved = true
      pullOut()
    }
    // It swings behind the hand.
    lean.speed = Math.max(-420, Math.min(420, lean.speed + (event.clientX - held.at) * 7))
    held.at = event.clientX
    put(x, y)
    wake()
  })
  const letGo = () => {
    if (!held) return
    held = null
    if (moved) pushIn()
  }
  head.addEventListener('pointerup', letGo)
  head.addEventListener('pointercancel', letGo)
  head.addEventListener('click', (event) => {
    if (calm.matches || moved) return
    if (pinned && hang.at === 0) turnAroundTheTip(pinned)
    const box = head.getBoundingClientRect()
    push(event.clientX < box.left + box.width / 2 ? 1 : -1)
  })
  // The cards move when the window changes, so the pin may have to come back in.
  addEventListener('resize', () => {
    if (place.x || place.y) put(place.x, place.y)
  })
}
