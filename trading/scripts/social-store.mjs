import { playerId, visibleFor } from './social-session.mjs'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { initRooms, roomCommand, roomView, touchRoom } from './rooms.mjs'
import { initProfiles, profileCommand, profileName } from './profiles.mjs'

export { visibleFor }

// One file on local disk can serve multiple worker processes. Across machines,
// only the coordinator owns the file. No network filesystem is involved.
export function openSocial(file = process.env.MIRAGE_SOCIAL_DB || resolve('.local', 'social.sqlite')) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS visitors (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, space TEXT NOT NULL,
      x REAL NOT NULL, z REAL NOT NULL, seen INTEGER NOT NULL, wave INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS by_space ON visitors(space, seen);
    CREATE INDEX IF NOT EXISTS by_seen ON visitors(seen);`)
  initRooms(db)
  initProfiles(db)
  const upsert = db.prepare(`INSERT INTO visitors VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, space=excluded.space,
      x=excluded.x, z=excluded.z, seen=excluded.seen,
      wave=CASE WHEN visitors.space<>excluded.space OR excluded.wave>0 THEN excluded.wave ELSE visitors.wave END`)
  const others = db.prepare(`SELECT id,name,x,z,wave FROM visitors
    WHERE space=? AND id<>? ORDER BY seen DESC LIMIT 59`)
  const count = db.prepare('SELECT count(*) AS n FROM visitors WHERE space=?')
  const expire = db.prepare('DELETE FROM visitors WHERE seen < ?')

  function handle(input, now) {
    const id = playerId(input)
    if (!id) return profileCommand(db, input, now)
    const { x, z, wave } = input
    const name = (input.key && profileName(db, input.key)) || 'Guest ' + id.slice(0, 5).toUpperCase()
    const person = { id, name }
    let room
    if (input.action === 'pulse') {
      const code = touchRoom(db, person, now)
      room = code ? roomView(db, id, now) : null
    } else room = roomCommand(db, person, input, now)
    const space = room?.code || ''
    expire.run(now - visibleFor)
    upsert.run(id, name, space, x, z, now, wave === true ? now : 0)
    const peers = others.all(space, id).map((p) => ({ ...p, wave: p.wave > 0 && now - p.wave < 3000 }))
    return { now, id, name, room, peers, total: count.get(space).n }
  }

  return {
    close: () => db.close(),
    dispatch(input, timestamp) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const response = handle(input, timestamp ?? Date.now())
        db.exec('COMMIT')
        return response
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}
