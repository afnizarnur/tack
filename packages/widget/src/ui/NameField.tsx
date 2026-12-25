import type { Ref } from 'preact'
import { NAME_MAX } from '../name'
import type { State } from '../state'

type Props = {
  value: string
  onInput: (value: string) => void
  onEscape?: () => void
  inputRef?: Ref<HTMLInputElement>
}

export function NameField({ value, onInput, onEscape, inputRef }: Props) {
  return (
    <input
      ref={inputRef}
      type="text"
      class="field name-field"
      dir="auto"
      aria-label="Your name"
      placeholder="Your name"
      autocomplete="name"
      maxlength={NAME_MAX}
      value={value}
      onInput={(event) => onInput(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.isComposing || !onEscape) return
        event.preventDefault()
        event.stopPropagation()
        onEscape()
      }}
    />
  )
}

/** For someone who has not given a name yet. It goes along with their first comment. */
export function GuestName({ state }: { state: State }) {
  return (
    <NameField
      value={state.guestName.value}
      onInput={(value) => {
        state.guestName.value = value
      }}
    />
  )
}
