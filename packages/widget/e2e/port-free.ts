import { createServer } from 'node:net'

const port = Number(process.argv[2])
const server = createServer()
server.once('error', () => {
  console.error(
    `port ${port} is already in use. The e2e run starts its own servers and wipes the e2e database, so stop whatever is listening on ${port} first.`,
  )
  process.exit(1)
})
server.listen(port, 'localhost', () => server.close())
