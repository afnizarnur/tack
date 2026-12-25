import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { validName } from '../name'
import { Avatar } from '../people'
import type { State } from '../state'
import { canFocus } from './focus'
import { GuestName, NameField } from './NameField'
import { SignInButton, SignInError } from './SignIn'

export function AccountRow({ state }: { state: State }) {
  const me = state.me.value
  if (state.needsName.value || me?.guest) return <GuestRow state={state} />
  if (!me) {
    return (
      <div class="account-row">
        <SignInButton state={state} />
        <SignInError state={state} />
      </div>
    )
  }
  return (
    <div class="account-row">
      <Avatar person={me} />
      <span class="account-name" dir="auto">
        {me.name}
      </span>
      <button type="button" class="text small" onClick={() => void state.signOut()}>
        Sign out
      </button>
    </div>
  )
}

function GuestRow({ state }: { state: State }) {
  const me = state.me.value
  const [changing, setChanging] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const changeRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const editing = changing !== null
  const open = !me || editing
  const name = changing ?? state.guestName.value

  useLayoutEffect(() => {
    if (editing) inputRef.current?.select()
    else if (wasOpen.current && !open && canFocus(changeRef.current)) {
      changeRef.current?.focus({ preventScroll: true })
    }
    wasOpen.current = false
  }, [editing, open])

  function cancel() {
    wasOpen.current = true
    state.signInError.value = null
    setChanging(null)
  }

  async function save() {
    if (saving || !validName(name)) return
    setSaving(true)
    wasOpen.current = true
    // Without a guest there is nobody to rename: this browser was forgotten in the meantime.
    if (!me) state.guestName.value = name
    const saved = await (me ? state.rename(name) : state.join())
    setSaving(false)
    if (saved) setChanging(null)
    else wasOpen.current = false
  }

  if (me && !open) {
    return (
      <div class="account-row">
        <Avatar person={me} />
        <span class="account-name" dir="auto">
          {me.name}
        </span>
        <button
          ref={changeRef}
          type="button"
          class="text small"
          onClick={() => setChanging(me.name)}
        >
          Change name
        </button>
      </div>
    )
  }
  return (
    <form
      class="account-row naming"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {editing ? (
        <NameField inputRef={inputRef} value={name} onInput={setChanging} onEscape={cancel} />
      ) : (
        <GuestName state={state} />
      )}
      {editing && (
        <button type="button" class="text" onClick={cancel}>
          Cancel
        </button>
      )}
      <button type="submit" class="primary" disabled={saving || !validName(name)}>
        Save
      </button>
      <SignInError state={state} />
    </form>
  )
}
