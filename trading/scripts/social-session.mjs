import { createHash } from 'node:crypto'

export const visibleFor = 15_000
const invalid = () => Object.assign(Error('Invalid player update.'), { status: 400 })

// Profile commands use an independent credential. Peer lists only receive
// the derived display ID, never the tab's session or a profile sync code.
export function playerId(input) {
  if (typeof input?.action !== 'string') throw invalid()
  if (input.action.startsWith('profile')) return null
  const { session, x, z } = input
  if (
    typeof session !== 'string' ||
    !/^[0-9a-f]{32}$/.test(session) ||
    ![x, z].every((n) => Number.isFinite(n) && Math.abs(n) < 55)
  )
    throw invalid()
  return createHash('sha256')
    .update('player:' + session)
    .digest('hex')
    .slice(0, 24)
}
