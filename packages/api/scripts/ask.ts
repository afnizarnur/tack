import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { SetupError } from './setup-lib'

const STOPPED = 'Stopped. You can run "bun run setup" again at any time.'

const muted = () => new Writable({ write: (_chunk, _encoding, done) => done() })

export function ask(question: string, { hidden = false } = {}): Promise<string> {
  const output = hidden ? muted() : process.stdout
  if (hidden) process.stdout.write(question)
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  return new Promise((resolve, reject) => {
    rl.once('close', () => reject(new SetupError(`\n${STOPPED}`)))
    rl.question(question, (answer) => {
      resolve(answer)
      rl.close()
      if (hidden) process.stdout.write('\n')
    })
  })
}
