import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { type State, validName } from '../state'
import { canFocus } from './focus'
import { composing } from './ThreadCard'

export function NameRow({ state, name }: { state: State; name: string }) {
  const [text, setText] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const editRef = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const editing = text !== null

  useLayoutEffect(() => {
    if (editing) inputRef.current?.select()
    else if (wasEditing.current && canFocus(editRef.current))
      editRef.current?.focus({ preventScroll: true })
    wasEditing.current = editing
  }, [editing])

  function close() {
    setText(null)
    setError(null)
  }

  async function save() {
    if (text === null || saving || !validName(text)) return
    if (text.trim() === name) {
      close()
      return
    }
    setSaving(true)
    const failed = await state.rename(text)
    setSaving(false)
    if (failed) setError(failed)
    else close()
  }

  if (!editing) {
    return (
      <div class="name-row">
        <span class="name-now">Commenting as {name}</span>
        <button
          ref={editRef}
          type="button"
          class="text small"
          aria-label="Edit your name"
          onClick={() => setText(name)}
        >
          Edit
        </button>
      </div>
    )
  }

  return (
    <form
      class="name-row"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
      onKeyDown={(event) => {
        if (composing(event)) return
        if (event.key === 'Escape') {
          event.preventDefault()
          close()
        } else if (event.key === 'Enter' && event.target === inputRef.current) {
          event.preventDefault()
          save()
        }
      }}
    >
      <input
        ref={inputRef}
        class="field"
        type="text"
        dir="auto"
        aria-label="Your name"
        autocomplete="name"
        value={text}
        onInput={(event) => setText(event.currentTarget.value)}
      />
      <button type="button" class="text" disabled={saving} onClick={close}>
        Cancel
      </button>
      <button
        type="submit"
        class="primary"
        disabled={saving || !validName(text)}
        aria-busy={saving}
      >
        Save
      </button>
      {error && (
        <p class="card-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
