import pg from 'pg'
import { attachDatabasePool } from '@vercel/functions'
import { profileCommandPg, profileNamePg, profileSchemaPg } from './profiles.mjs'
import { roomPg, roomSchemaPg } from './rooms.mjs'
import { playerId, visibleFor } from './social-session.mjs'

export const socialSchemaPg =
  profileSchemaPg +
  '\n' +
  roomSchemaPg +
  `
  CREATE TABLE IF NOT EXISTS mb_visitors (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, space TEXT NOT NULL,
    x double precision NOT NULL, z double precision NOT NULL,
    seen bigint NOT NULL, wave bigint NOT NULL
  );
  CREATE INDEX IF NOT EXISTS mb_visitors_space ON mb_visitors(space,seen DESC);
  CREATE INDEX IF NOT EXISTS mb_visitors_seen ON mb_visitors(seen);
`

// Use a direct connection only for initial schema creation. An advisory lock
// protects simultaneous cold starts. All regular requests use the pooled URL.
async function initialize(pool) {
  const { rows } = await pool.query("SELECT to_regclass('public.mb_visitors') AS ready")
  if (rows[0].ready) return
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
    connectionTimeoutMillis: 7000,
  })
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(80203427)')
    await client.query(socialSchemaPg)
    await client.query('COMMIT')
  } finally {
    await client.end()
  }
}

// The caller provides one transaction for the lobby change and avatar move.
// This ensures a session never appears in two plazas during a room switch.
export async function socialActionPg(client, input, now) {
  const id = playerId(input)
  if (!id) return profileCommandPg(client, input, now)
  const name = (await profileNamePg(client, input.key)) || 'Guest ' + id.slice(0, 5).toUpperCase()
  const room = await roomPg(client, { id, name }, input, now)
  const space = room?.code || ''
  const { rows } = await client.query(
    `
    WITH moved AS (
      INSERT INTO mb_visitors(id,name,space,x,z,seen,wave) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (id) DO UPDATE SET
        name=excluded.name, space=excluded.space, x=excluded.x, z=excluded.z, seen=excluded.seen,
        wave=CASE WHEN mb_visitors.space<>excluded.space OR excluded.wave>0
             THEN excluded.wave ELSE mb_visitors.wave END
    )
    SELECT id,name,x,z,(wave>0 AND wave>$8) AS wave, count(*) OVER()::int AS others
    FROM mb_visitors WHERE space=$3 AND id<>$1 AND seen>=$9
    ORDER BY seen DESC LIMIT 59`,
    [id, name, space, input.x, input.z, now, input.wave === true ? now : 0, now - 3000, now - visibleFor],
  )
  const peers = rows.map(({ id, name, x, z, wave }) => ({ id, name, x, z, wave }))
  return { now, id, name, room, peers, total: 1 + (rows[0]?.others || 0) }
}

let pool,
  ready,
  nextCleanup = 0
export async function hostedSocial(input) {
  if (!process.env.DATABASE_URL) throw Error('Set up a database or coordinator.')
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 8,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 7000,
    })
    pool.on('error', (error) => console.error('Multiplayer pool', error.code))
    attachDatabasePool(pool)
  }
  ready ??= initialize(pool).catch((error) => {
    ready = undefined
    console.error('Multiplayer database setup', error.code)
    throw error
  })
  await ready
  const client = await pool.connect()
  let failed = false
  try {
    await client.query('BEGIN')
    const now = Date.now()
    const result = await socialActionPg(client, input, now)
    // Stale rows are excluded from reads immediately. Amortize physical deletion.
    if (now >= nextCleanup) {
      nextCleanup = now + 30000
      await client.query('DELETE FROM mb_visitors WHERE seen<$1', [now - visibleFor])
    }
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch {
      failed = true
    }
    if (!error.status) console.error('Multiplayer request', error.code)
    throw error
  } finally {
    client.release(failed)
  }
}
