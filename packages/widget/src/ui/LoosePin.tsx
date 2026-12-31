import { Avatar, personIndex } from '../people'
import type { Pin } from '../theme'
import { PinShape } from './PinShape'

type Face = Parameters<typeof Avatar>[0]['person'] & { isAgent?: boolean }

/** What is on a pin that has no thread yet, or is on its way to a new place. */
export function LooseBubble({ person, pin }: { person: Face | null; pin: Pin }) {
  return (
    <span class="bubble">
      <PinShape pin={pin} />
      {person ? (
        <Avatar person={person} size={28} />
      ) : (
        <span class="avatar" data-size="28">
          <svg class="plus" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3.75v8.5M3.75 8h8.5" />
          </svg>
        </span>
      )}
    </span>
  )
}

export function pinColor(person: Face | null): number | undefined {
  return person && !person.isAgent ? personIndex(person.id) : undefined
}
