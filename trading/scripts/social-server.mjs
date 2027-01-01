import { createServer } from 'node:http'
import { openSocial } from './social-store.mjs'
import { socialHandler } from './presence.mjs'

// The service is private to app servers. Use a private HTTPS reverse proxy
// when those servers run on other machines.
export function coordinator({ token, file } = {}) {
  if (!token || token.length < 24) throw Error('Set MIRAGE_SOCIAL_TOKEN (at least 24 characters).')
  const store = openSocial(file)
  const handler = socialHandler(store.dispatch)
  const server = createServer((req, res) => {
    if (req.url !== '/social' || req.headers.authorization !== 'Bearer ' + token) {
      res.writeHead(403, { 'Content-Type': 'application/json' }).end('{"error":"Coordinator access denied."}')
      return
    }
    return handler(req, res)
  })
  server.on('close', () => store.close())
  return server
}
if (import.meta.main) {
  const port = Number(process.env.MIRAGE_SOCIAL_PORT || 5210)
  coordinator({ token: process.env.MIRAGE_SOCIAL_TOKEN }).listen(port, '127.0.0.1', () => {
    console.log('Multiplayer coordinator on http://127.0.0.1:' + port)
  })
}
