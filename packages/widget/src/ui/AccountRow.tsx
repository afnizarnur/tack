import { Avatar } from '../people'
import type { State } from '../state'
import { SignInButton, SignInError, SignInHint } from './SignIn'

export function AccountRow({ state }: { state: State }) {
  const me = state.me.value
  if (!me) {
    return (
      <div class="account-row">
        <SignInButton state={state} />
        <SignInHint state={state} />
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
