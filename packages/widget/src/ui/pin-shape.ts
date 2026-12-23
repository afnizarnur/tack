import type { Pin } from '../theme'

export const PIN_PATHS: Record<Pin, string> = {
  teardrop: 'M3 28H14A14 14 0 1 0 0 14V25A3 3 0 0 0 3 28Z',
  speech:
    'M10 0H18A10 10 0 0 1 28 10V18A10 10 0 0 1 18 28H8.5L1.6 33.3A1 1 0 0 1 0 32.5V10A10 10 0 0 1 10 0Z',
  tag: 'M2 0H26A2 2 0 0 1 28 2V26A2 2 0 0 1 26 28H8L1.6 33.3A1 1 0 0 1 0 32.5V2A2 2 0 0 1 2 0Z',
  tile: 'M8 0H20A8 8 0 0 1 28 8V20A8 8 0 0 1 20 28H2A2 2 0 0 1 0 26V8A8 8 0 0 1 8 0Z',
}

export const PIN_TAIL: Record<Pin, number> = { teardrop: 0, speech: 5, tag: 5, tile: 0 }
