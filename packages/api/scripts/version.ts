/** What Git says to this: the newest release that this folder has. */
export const DESCRIBE = ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*']

/** Tells the Worker its version, so the admin page can say when there is a newer one. */
export function versionArgs(described: string): string[] {
  const version = described.trim()
  return /^v\d+\.\d+\.\d+$/.test(version) ? ['--var', `TACK_VERSION:${version}`] : []
}
