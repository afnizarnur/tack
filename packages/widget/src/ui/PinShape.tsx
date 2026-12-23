import { useId } from 'preact/hooks'
import type { Pin } from '../theme'
import { PIN_PATHS } from './pin-shape'

export function PinShape({ pin }: { pin: Pin }) {
  const id = useId()
  const d = PIN_PATHS[pin]
  return (
    <svg class="pin-shape" viewBox="0 0 28 28" aria-hidden="true">
      <clipPath id={`${id}clip`}>
        <path d={d} />
      </clipPath>
      <linearGradient id={`${id}shine`} x2="0" y2="1">
        <stop class="pin-shine-top" />
        <stop class="pin-shine-end" offset="0.6" />
      </linearGradient>
      <path class="pin-line" d={d} />
      <path class="pin-ring" d={d} />
      <path class="pin-gap" d={d} />
      <path class="pin-fill" d={d} />
      <g clip-path={`url(#${id}clip)`}>
        <path class="pin-face" d={d} />
        <path class="pin-shine" fill={`url(#${id}shine)`} d={d} />
        <path class="pin-rim-inner" d={d} />
        <path class="pin-rim" d={d} />
      </g>
    </svg>
  )
}
