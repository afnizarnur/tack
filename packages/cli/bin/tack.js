#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { run } from '../src/run.js'

process.exitCode = run(process.argv.slice(2), {
  isTerminal: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  exists: (name) => existsSync(name),
  exec: (command, args, { cwd, quiet = false } = {}) =>
    spawnSync(command, args, { cwd, stdio: quiet ? 'ignore' : 'inherit' }).status,
  say: (text) => console.log(text),
})
