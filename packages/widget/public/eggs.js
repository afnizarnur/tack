// Small surprises on the landing page. Nothing here is needed to use it, and nothing points at them
// but the note in the console.
{
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const COLOURS = ['red', 'black', 'blue', 'green', 'yellow', 'white']
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const between = (low, high) => low + Math.random() * (high - low)
  const pick = (list) => list[Math.floor(Math.random() * list.length)]

  payTheBill()
  pullThePinOut()
  swingTheNotes()
  listenForWords({ pin: rainPins, meow: walkTheCat })
  console.log(
    '%cYou look under things too.%c\nType "pin" or "meow" on the page. Try to pay for the coffee. Press the big pin five times, fast.',
    'font: 700 16px system-ui',
    'font: 13px system-ui',
  )

  // The sample order cannot be paid, however often someone tries.
  function payTheBill() {
    const button = document.querySelector('.pay')
    const total = document.querySelector('.total')
    const price = total.lastElementChild
    const usual = [button.textContent, price.textContent]
    const answers = [
      ['It is only a sample', '€23'],
      ['There is no coffee', '€23'],
      ['Fine, it is free', '€0'],
      ['Now you owe us', '€4,012'],
    ]
    let tries = 0
    let timer
    button.addEventListener('click', () => {
      const [says, costs] = answers[tries++ % answers.length]
      button.textContent = says
      price.textContent = costs
      if (!calm.matches) {
        button.animate({ scale: [1, 0.97, 1] }, 180)
        // Elon Tusk was right about the total.
        total.animate({ translate: ['0', '0 -7px', '0 3px', '0'] }, 320)
      }
      clearTimeout(timer)
      timer = setTimeout(() => {
        ;[button.textContent, price.textContent] = usual
        tries = 0
      }, 2600)
    })
  }

  // Five quick presses and the big pin comes loose. The prototype hangs from its other corner until
  // the pin is back.
  function pullThePinOut() {
    const holder = document.querySelector('.big-pin')
    const button = holder.querySelector('.pin-button')
    const [shadow, pin] = ['.pin-shadow', '.pin-large'].map((part) => holder.querySelector(part))
    const sheet = document.querySelector('.proto')
    let presses = []
    let loose = false
    button.addEventListener('click', async () => {
      presses = [...presses, performance.now()].slice(-5)
      if (loose || calm.matches || presses.length < 5 || presses[4] - presses[0] > 2000) return
      loose = true
      presses = []
      // Closes the ring of colours, once this press is over.
      setTimeout(() => holder.classList.contains('open') && button.click())
      const stay = { fill: 'forwards' }
      // It falls past the end of the coloured part, to the bottom of the window.
      const box = stage()
      const at = pin.parentElement.getBoundingClientRect()
      const loosePin = pin.cloneNode()
      Object.assign(loosePin.style, {
        position: 'absolute',
        left: `${at.left}px`,
        top: `${at.top}px`,
        width: `${at.width}px`,
        height: `${at.height}px`,
        transformOrigin: '18.6% 62.2%',
      })
      box.append(loosePin)
      const down = Math.max(1.2, (innerHeight - at.top) / at.height + 0.5) * 100
      const gone = pin.animate({ opacity: [0, 0] }, { duration: 1, ...stay })
      loosePin.animate(
        [
          { translate: '0 0', rotate: '0deg', easing: 'cubic-bezier(0.3, 0, 0.7, 0.4)' },
          {
            translate: '4% -9%',
            rotate: '9deg',
            offset: 0.22,
            easing: 'cubic-bezier(0.5, 0, 1, 0.6)',
          },
          { translate: `26% ${down}%`, rotate: '210deg' },
        ],
        { duration: 1000, ...stay },
      )
      const fades = shadow.animate({ opacity: [1, 0] }, { duration: 260, ...stay })
      sheet.style.transformOrigin = '0 0'
      const hangs = sheet.animate(
        [0, 3.4, 1.5, 2.8, 2, 2.4].map((angle) => ({ rotate: `${angle}deg` })),
        { duration: 1500, delay: 220, easing: 'ease-in-out', ...stay },
      )
      await wait(2600)
      box.remove()
      const straight = { duration: 420, easing: 'cubic-bezier(0.2, 1.2, 0.4, 1)' }
      sheet.animate({ rotate: ['2.4deg', '0deg'] }, straight)
      hangs.cancel()
      await wait(260)
      gone.cancel()
      fades.cancel()
      pin.animate(
        [
          {
            opacity: 0,
            translate: '18% -22%',
            scale: 1.4,
            easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)',
          },
          { opacity: 1, translate: '-0.8% 1%', scale: 0.965, offset: 0.4 },
          { rotate: '-3.6deg', offset: 0.55 },
          { rotate: '2.2deg', offset: 0.75 },
          {},
        ],
        620,
      )
      shadow.animate({ opacity: [0, 0, 1, 1] }, 620)
      await wait(620)
      // The comments on the prototype find their places again.
      dispatchEvent(new Event('resize'))
      loose = false
    })
  }

  // A push against a pin makes its note swing, away from the side that was pressed. More pushes add
  // to the swing it already has, so it never jumps.
  function swingTheNotes() {
    const PULL = 95
    const DRAG = 3.6
    const PUSH = 105
    const FASTEST = 230
    for (const note of document.querySelectorAll('.paper')) {
      const pin = note.querySelector('.pin-logo')
      let angle = 0
      let speed = 0
      let last = 0
      const swing = (now) => {
        let left = Math.min((now - last) / 1000, 0.05)
        last = now
        // Small steps of time, so it swings the same on a slow screen.
        while (left > 0) {
          const step = Math.min(left, 1 / 240)
          speed -= (PULL * angle + DRAG * speed) * step
          angle += speed * step
          left -= step
        }
        if (Math.abs(angle) < 0.04 && Math.abs(speed) < 0.6) {
          angle = speed = last = 0
          note.style.removeProperty('--swing')
          return
        }
        note.style.setProperty('--swing', `${angle.toFixed(3)}deg`)
        requestAnimationFrame(swing)
      }
      pin.addEventListener('click', (event) => {
        if (calm.matches) return
        // Its tip is where it turns, so a smaller pin is one that is pushed in.
        pin.animate(
          [
            { scale: 0.9, easing: 'ease-out' },
            { scale: 0.8, offset: 0.2, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
            { scale: 1.07, offset: 0.55, easing: 'ease-in-out' },
            { scale: 0.98, offset: 0.8, easing: 'ease-in-out' },
            { scale: 1 },
          ],
          380,
        )
        const { left, width } = pin.getBoundingClientRect()
        const side = event.clientX < left + width / 2 ? -1 : 1
        const way = Math.abs(speed) > 8 ? Math.sign(speed) : side
        speed = Math.max(-FASTEST, Math.min(FASTEST, speed + way * PUSH))
        if (last) return
        last = performance.now()
        requestAnimationFrame(swing)
      })
    }
  }

  // Words typed on the page itself, not in a field or in the comments.
  function listenForWords(words) {
    let typed = ''
    addEventListener('keydown', (event) => {
      const { target, key } = event
      if (event.metaKey || event.ctrlKey || event.altKey || key.length !== 1) return
      if (target.localName === 'tack-root' || target.closest?.('input, textarea')) return
      typed = (typed + key.toLowerCase()).slice(-8)
      const word = Object.keys(words).find((one) => typed.endsWith(one))
      if (!word) return
      typed = ''
      words[word]()
    })
  }

  function stage() {
    const el = document.createElement('div')
    el.className = 'egg-stage'
    el.setAttribute('aria-hidden', 'true')
    document.body.append(el)
    return el
  }

  // It rains pins. They stick for a moment, and then they let go.
  async function rainPins() {
    if (document.querySelector('.egg-pins')) return
    const box = stage()
    box.classList.add('egg-pins')
    const count = Math.min(34, Math.round(innerWidth / 34))
    for (let i = 0; i < count; i++) {
      const pin = document.createElement('span')
      pin.className = 'egg-pin'
      const size = between(54, 118)
      const x = ((i + between(0.1, 0.9)) / count) * 100
      const y = between(0.16, 0.96) * innerHeight
      Object.assign(pin.style, {
        backgroundImage: `url("/pins/${pick(COLOURS)}-standing.webp")`,
        width: `${size}px`,
        height: `${size}px`,
        left: `calc(${x}% - ${size / 2}px)`,
        top: `${y - size}px`,
      })
      box.append(pin)
      const delay = between(0, 700)
      const lean = between(-14, 14)
      const still = calm.matches
      pin.animate(
        still
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              {
                translate: `0 ${-y - size}px`,
                rotate: `${lean}deg`,
                easing: 'cubic-bezier(0.55, 0, 0.9, 0.6)',
              },
              { translate: '0 0', rotate: `${lean}deg`, scale: '1.04 0.92', offset: 0.55 },
              { rotate: `${lean - 7}deg`, offset: 0.7 },
              { rotate: `${lean + 4}deg`, offset: 0.85 },
              { rotate: `${lean}deg` },
            ],
        { duration: still ? 200 : 760, delay, fill: 'both' },
      )
      pin.animate(
        still
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { translate: '0 0', rotate: `${lean}deg`, easing: 'cubic-bezier(0.5, 0, 1, 0.7)' },
              { translate: `0 ${innerHeight - y + 2 * size}px`, rotate: `${lean * 9}deg` },
            ],
        { duration: still ? 200 : 700, delay: 2900 + delay * 0.6, fill: 'forwards' },
      )
    }
    await wait(4200)
    box.remove()
  }

  // Katy Purry crosses the screen, stops halfway and leaves a comment.
  async function walkTheCat() {
    if (document.querySelector('.egg-cat')) return
    const box = stage()
    const cat = document.createElement('div')
    cat.className = 'egg-cat'
    const face = document.createElement('img')
    face.src = '/people/katy-purry.webp'
    face.alt = ''
    const says = document.createElement('p')
    says.textContent = pick([
      'Meow. Please resolve.',
      'I sat on the keyboard. It is live now.',
      'Moved everything 3px. For no reason.',
      'I knocked the button off the table.',
    ])
    cat.append(face, says)
    box.append(cat)
    const speak = (on) => says.classList.toggle('on', on)
    if (calm.matches) {
      cat.style.left = '24px'
      speak(true)
      await wait(3200)
      return box.remove()
    }
    const walk = (from, to, duration) => {
      const steps = Math.round(duration / 260) * 2
      face.animate(
        Array.from({ length: steps + 1 }, (_, i) => ({
          rotate: `${i % 2 ? (i % 4 === 1 ? 7 : -7) : 0}deg`,
          translate: `0 ${i % 2 ? -9 : 0}px`,
        })),
        duration,
      )
      return cat.animate(
        { transform: [`translateX(${from}px)`, `translateX(${to}px)`] },
        { duration, fill: 'forwards' },
      ).finished
    }
    const middle = innerWidth * 0.16
    await walk(-90, middle, 1800)
    speak(true)
    await wait(2400)
    speak(false)
    await wait(200)
    await walk(middle, innerWidth + 90, 2600)
    box.remove()
  }
}
