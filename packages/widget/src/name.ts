export const NAME_MAX = 60

/** The same rule as GuestInput in @tack/shared, which would bring zod into the widget. */
export function validName(name: string): boolean {
  const value = name.trim()
  return value.length <= NAME_MAX && !/\p{Cc}/u.test(value) && /[^\p{C}\p{Z}]/u.test(value)
}
