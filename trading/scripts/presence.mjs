// Both /presence and /social use the same coordinator. The latter also
// accepts profile and room actions. No relay credentials enter the browser.
const maxBody = 16384
function reply(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}
async function read(req) {
  if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json') return null
  let body = req.body
  if (body === undefined) {
    body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > maxBody) return null
    }
  }
  if (typeof body !== 'string') body = JSON.stringify(body)
  if (Buffer.byteLength(body) > maxBody) return null
  try {
    return JSON.parse(body)
  } catch {
    return null
  }
}

export function socialHandler(dispatch) {
  return async (req, res) => {
    try {
      const input = await read(req)
      if (!input || typeof input.action !== 'string')
        return reply(res, 400, { error: 'Invalid multiplayer request.' })
      const result = await dispatch(input)
      reply(res, 200, result)
    } catch (e) {
      if ([400, 403, 404, 409, 413, 422, 429, 401].includes(e.status))
        return reply(res, e.status, { error: e.message })
      reply(res, 503, { error: 'Multiplayer unavailable. Please reconnect.' })
    }
  }
}

export function relayTo(url, token) {
  const target = new URL('/social', url)
  if (
    (target.protocol !== 'https:' &&
      !(target.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname))) ||
    !token
  )
    throw Error('Set the multiplayer coordinator URL and shared token. Use HTTPS outside loopback.')
  return async (input) => {
    const r = await fetch(target, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(6500),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(input),
    })
    const data = await r.json()
    if (!r.ok) throw Object.assign(Error(data.error), { status: r.status })
    return data
  }
}
export const presence = socialHandler((input) => {
  const { MIRAGE_SOCIAL_URL, MIRAGE_SOCIAL_TOKEN } = process.env
  if (!MIRAGE_SOCIAL_URL) throw Error('Configure a persistent multiplayer coordinator.')
  return relayTo(MIRAGE_SOCIAL_URL, MIRAGE_SOCIAL_TOKEN)(input)
})
