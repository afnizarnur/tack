// Draws the paper and the pin holes behind the coloured parts of the landing page, into
// public/textures. Run "bun scripts/textures/render.ts" after a change. It needs cwebp.
// The pictures are masks: "shade" is where the paper falls away, "light" is where it catches light.
// public/texture.css gives them their colours. The paper repeats without a seam.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

const OUT = join(import.meta.dirname, '../../public/textures')
const LEVELS = 15

// The same numbers on every run.
let seed = 7
function random() {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function chunk(name: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(name), data])
  const length = Buffer.alloc(4)
  const check = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

function save(name: string, width: number, alpha: Float32Array) {
  const height = alpha.length / width
  const row = width * 4 + 1
  const raw = Buffer.alloc(row * height)
  alpha.forEach((value, i) => {
    const level = Math.round(Math.min(1, Math.max(0, value)) * LEVELS)
    raw[Math.floor(i / width) * row + 1 + (i % width) * 4 + 3] = level * (255 / LEVELS)
  })
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head[8] = 8
  head[9] = 6
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  const folder = mkdtempSync(join(tmpdir(), 'tack-textures-'))
  const file = join(folder, 'texture.png')
  writeFileSync(file, png)
  const to = join(OUT, `${name}.webp`)
  execFileSync('cwebp', ['-quiet', '-q', '10', '-alpha_q', '60', '-m', '6', file, '-o', to])
  rmSync(folder, { recursive: true })
}

const PAPER = 512
const wrap = (n: number) => ((Math.round(n) % PAPER) + PAPER) % PAPER

function even(values: Float32Array) {
  const mean = values.reduce((sum, x) => sum + x, 0) / values.length
  const spread = Math.sqrt(values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / values.length)
  return values.map((x) => (x - mean) / spread)
}

function blur(values: Float32Array, reach: number) {
  let from = values
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 0],
    [0, 1],
  ]) {
    const source = from
    from = source.map((_, i) => {
      let sum = 0
      for (let k = -reach; k <= reach; k++)
        sum += source[wrap(Math.floor(i / PAPER) + k * dy) * PAPER + wrap((i % PAPER) + k * dx)]
      return sum / (2 * reach + 1)
    })
  }
  return from
}

function noise(reach: number) {
  const values = new Float32Array(PAPER * PAPER).map(random)
  return even(reach ? blur(values, reach) : values)
}

// Light comes from the top left.
function lit(heights: Float32Array) {
  return even(
    heights.map((_, i) => {
      const x = i % PAPER
      const y = Math.floor(i / PAPER)
      return heights[wrap(y + 1) * PAPER + wrap(x + 1)] - heights[wrap(y - 1) * PAPER + wrap(x - 1)]
    }),
  )
}

function fibres(count: number) {
  const values = new Float32Array(PAPER * PAPER)
  for (let i = 0; i < count; i++) {
    let x = random() * PAPER
    let y = random() * PAPER
    let way = random() * 2 * Math.PI
    const bend = (random() - 0.5) * 0.12
    const tone = random() > 0.45 ? 1 : -1
    const length = 14 + random() * 34
    for (let step = 0; step < length; step++) {
      values[wrap(y) * PAPER + wrap(x)] = tone
      x += Math.cos(way)
      y += Math.sin(way)
      way += bend
    }
  }
  return values
}

function paper() {
  const hairs = fibres(210)
  const [grain, relief, clouds] = [noise(0), lit(noise(1)), noise(5)]
  const tone = hairs.map(
    (hair, i) => hair * 1.5 + grain[i] * 0.45 + relief[i] * 0.6 + clouds[i] * 0.22,
  )
  save(
    'paper-shade',
    PAPER,
    tone.map((x) => -x * 0.11),
  )
  save(
    'paper-light',
    PAPER,
    tone.map((x) => x * 0.11),
  )
}

// Where pins were before, in pixels of a picture that is shown at half its size.
const HOLES = [
  [62, 150, 4.2],
  [96, 196, 3.7],
  [70, 214, 4.6],
  [258, 44, 4],
  [330, 92, 4.7],
  [364, 70, 3.8],
  [420, 176, 4.3],
]

function holes() {
  const [width, height] = [480, 260]
  const shade = new Float32Array(width * height)
  const light = new Float32Array(width * height)
  for (const [cx, cy, size] of HOLES) {
    for (let i = 0; i < shade.length; i++) {
      const x = (i % width) - cx
      const y = Math.floor(i / width) - cy
      const far = Math.hypot(x, y)
      const dent = Math.max(0, 1 - far / (size * 2.6)) * 0.22
      shade[i] = Math.max(shade[i], Math.min(1, size + 0.5 - far) * 0.85, dent)
      // The far edge of the hole catches the light.
      const rim = Math.min(1, size + 1.6 - Math.hypot(x - 1.6, y - 1.8)) * 0.95
      if (far > size) light[i] = Math.max(light[i], rim)
    }
  }
  save('holes-shade', width, shade)
  save('holes-light', width, light)
}

paper()
holes()
