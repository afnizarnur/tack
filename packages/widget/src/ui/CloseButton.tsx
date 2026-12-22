import { Tip } from './Tooltip'

export function CloseButton({ onClose, disabled }: { onClose: () => void; disabled?: boolean }) {
  return (
    <Tip label="Close" side="bottom">
      <button
        type="button"
        class="icon close"
        aria-label="Close"
        disabled={disabled}
        onClick={onClose}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
        </svg>
      </button>
    </Tip>
  )
}
