import { useEffect } from 'preact/hooks'
import { Avatar } from '../people'
import type { State } from '../state'
import { report } from '../sync'

export function BlockedPeople({ state }: { state: State }) {
  const owner = !!state.me.value?.isOwner
  useEffect(() => {
    if (owner) state.loadBlocked().catch(report)
  }, [owner])

  const people = state.blockedPeople.value
  if (!owner || people.length === 0) return null
  return (
    <section class="blocked" aria-label="Blocked people">
      <h3 class="blocked-title">Blocked people</h3>
      <ul class="blocked-list" data-tack-scroll>
        {people.map((person) => (
          <li class="blocked-row" key={person.userId}>
            <Avatar person={{ id: person.userId, name: person.name, picture: person.picture }} />
            <span class="blocked-who">
              <span class="blocked-name" dir="auto">
                {person.name}
              </span>
              <span class="meta">{person.email}</span>
            </span>
            <button
              type="button"
              class="text small"
              aria-label={`Unblock ${person.name}`}
              onClick={() => void state.unblock(person.userId)}
            >
              Unblock
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
