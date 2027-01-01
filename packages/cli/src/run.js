const REPO = 'https://github.com/afnizarnur/tack.git'
const FOLDER = 'tack'

const HELP = `Sets up your own Tack on Cloudflare.

Usage: bunx @afnizarnur/tack [--dry-run]

It downloads Tack into ./${FOLDER}, installs it and starts the setup, which asks before it
changes anything on Cloudflare. With --dry-run it still downloads Tack, and setup only
shows the steps.

To add Tack to a prototype, use the script tag: https://tack.afnizarnur.com/docs/setup`

const TOOLS = [
  { command: 'git', name: 'Git', from: 'https://git-scm.com' },
  { command: 'bun', name: 'Bun', from: 'https://bun.sh' },
]

/**
 * @typedef {object} Deps
 * @property {boolean} isTerminal
 * @property {(name: string) => boolean} exists
 * @property {(command: string, args: string[], options?: { cwd?: string, quiet?: boolean }) => number | null} exec
 *   Returns the exit code, or null when the command is missing or was cut off.
 * @property {(text: string) => void} say
 */

/**
 * Downloads Tack and starts its setup. Returns the exit code.
 *
 * @param {string[]} args
 * @param {Deps} deps
 * @returns {number}
 */
export function run(args, { isTerminal, exists, exec, say }) {
  /** @param {string} text */
  const stop = (text, code = 1) => {
    say(text)
    return code
  }

  if (args.includes('--help')) return stop(HELP, 0)
  const unknown = args.find((arg) => arg !== '--dry-run')
  if (unknown !== undefined) return stop(`It does not know "${unknown}".\n\n${HELP}`)
  if (!isTerminal) return stop('Setup asks questions, so run this in a terminal.')
  for (const { command, name, from } of TOOLS) {
    if (exec(command, ['--version'], { quiet: true }) !== 0) {
      return stop(`Tack needs ${name}. Get it from ${from}, then run this again.`)
    }
  }
  if (exists(FOLDER)) {
    return stop(`There is already something called "${FOLDER}" here, so nothing was changed.
If it is your Tack, go on with: cd ${FOLDER} && bun install && bun run setup
For a new Tack, run this again from another folder.`)
  }

  say(`Downloading Tack into ./${FOLDER}`)
  const cloned = exec('git', ['clone', '--branch', 'main', REPO, FOLDER])
  if (cloned !== 0) return stop('\nCould not download Tack. The reason is above.', cloned ?? 1)

  say('\nInstalling')
  const installed = exec('bun', ['install', '--frozen-lockfile'], { cwd: FOLDER })
  if (installed !== 0) {
    return stop(
      `\nThe install did not finish. To go on: cd ${FOLDER} && bun install && bun run setup`,
      installed ?? 1,
    )
  }

  say('')
  const setup = ['run', 'setup', ...(args.includes('--dry-run') ? ['--dry-run'] : [])]
  const done = exec('bun', setup, { cwd: FOLDER })
  if (done !== 0) {
    return stop(`\nSetup did not finish. To go on: cd ${FOLDER} && bun run setup`, done ?? 1)
  }
  return stop(
    `\nTack is in ./${FOLDER}. Keep that folder: it holds your settings, and you update Tack from it.`,
    0,
  )
}
