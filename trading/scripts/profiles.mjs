import { createHash, randomBytes } from 'node:crypto'

// The random sync code belongs to the player. Neither a wallet nor a room
// invitation grants profile access. Only the digest is persisted here.
const digest = (key) =>
  typeof key === 'string' && /^MBP_[A-Za-z0-9_-]{32}$/.test(key)
    ? createHash('sha256').update(key).digest('hex')
    : null

function fail(message, status = 400) {
  throw Object.assign(Error(message), { status })
}

function displayName(input) {
  const name = typeof input === 'string' ? input.trim().replace(/ +/g, ' ') : ''
  if (!/^[A-Za-z0-9 _-]{1,18}$/.test(name)) fail('Use 1–18 letters, numbers, spaces, underscores or hyphens.')
  return name
}

function schema(prefix) {
  return `
    CREATE TABLE IF NOT EXISTS ${prefix}profiles (
      owner TEXT PRIMARY KEY, name TEXT NOT NULL, stats TEXT NOT NULL DEFAULT '{}',
      revision INTEGER NOT NULL DEFAULT 0, epoch INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS ${prefix}profile_activity (
      owner TEXT NOT NULL REFERENCES ${prefix}profiles(owner), id TEXT NOT NULL,
      day INTEGER NOT NULL, daily INTEGER NOT NULL, PRIMARY KEY(owner, id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ${prefix}profile_daily ON ${prefix}profile_activity(owner, day) WHERE daily = 1;
  `
}

export const profileSchemaPg = schema('mb_')

export function initProfiles(db) {
  db.exec(schema(''))
}

export function profileName(db, key) {
  const owner = digest(key)
  return owner ? (db.prepare('SELECT name FROM profiles WHERE owner = ?').get(owner)?.name ?? null) : null
}

function checkEvent(item, today) {
  if (
    typeof item?.id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(item.id) ||
    !['pre', 'post', 'daily', 'practice'].includes(item.event) ||
    (item.event !== 'practice' && typeof item.correct !== 'boolean') ||
    !Number.isSafeInteger(item.day) ||
    item.day < 0 ||
    item.day > today + 1
  )
    fail('Check your device date and Academy activity.')
}

function newProfile(input) {
  const name = displayName(input.name)
  const key = 'MBP_' + randomBytes(24).toString('base64url')
  return { key, name, owner: digest(key) }
}

function decode(row) {
  if (!row) fail('Check the private sync code and use the same Mirage Bay server.', 404)
  return { ...row, stats: JSON.parse(row.stats) }
}

function edit(input, profile, now) {
  if (input.action === 'profileRename') return { name: displayName(input.name) }
  if (input.action === 'profileReset') {
    if (input.epoch !== profile.epoch) fail('Sync your profile and try again.', 409)
    return { reset: true }
  }
  if (input.action !== 'profileSync') fail('Unknown profile action.')
  const events = input.events ?? []
  if (!Array.isArray(events) || events.length > 32) fail('Send at most 32 Academy activities per sync.')
  // A stale device must never undo a reset by replaying cached events.
  if (!events.length || input.epoch !== profile.epoch) return { events: [] }
  for (const item of events) checkEvent(item, Math.floor(now / 86_400_000))
  return { events }
}

// Only accepted events affect scores. Offline activity may arrive out of
// order. A UTC day only counts once across devices.
function aggregate(previous, accepted, days) {
  const stats = { ...previous }
  for (const { event, day, correct } of accepted) {
    if (event === 'pre') stats.pre ??= correct
    if (event === 'post') {
      stats.post ??= correct
      stats.lessons = (stats.lessons || 0) + 1
    }
    if (event === 'practice') stats.practice = (stats.practice || 0) + 1
    if (event === 'daily') {
      stats.daily = (stats.daily || 0) + 1
      stats.correct = (stats.correct || 0) + Number(correct)
      if (day > (stats.dailyDay ?? -1)) {
        stats.dailyDay = day
        stats.dailyResult = correct
      }
    }
  }
  stats.days = days.length
  stats.firstDay = days[0].day
  stats.lastDay = days.at(-1).day
  stats.dayOne = days[1]?.day === stats.firstDay + 1
  return JSON.stringify(stats)
}

function read(db, owner) {
  return decode(
    owner && db.prepare('SELECT name, stats, revision, epoch FROM profiles WHERE owner = ?').get(owner),
  )
}

// The social handler wraps each command in a single write transaction.
export function profileCommand(db, input, now) {
  if (input.action === 'profileCreate') {
    const { key, owner, name } = newProfile(input)
    db.prepare('INSERT INTO profiles(owner, name) VALUES (?,?)').run(owner, name)
    return { ...read(db, owner), key }
  }
  const owner = digest(input.key)
  const profile = read(db, owner)
  const { name, reset, events } = edit(input, profile, now)
  if (name) {
    db.prepare('UPDATE profiles SET name = ?, revision = revision + 1 WHERE owner = ?').run(name, owner)
  } else if (reset) {
    db.prepare('DELETE FROM profile_activity WHERE owner = ?').run(owner)
    db.prepare(
      "UPDATE profiles SET stats = '{}', revision = revision + 1, epoch = epoch + 1 WHERE owner = ?",
    ).run(owner)
  } else {
    if (!events.length) return profile
    const insert = db.prepare(
      'INSERT OR IGNORE INTO profile_activity(owner, id, day, daily) VALUES (?,?,?,?)',
    )
    const accepted = events.filter(
      ({ id, day, event }) => insert.run(owner, id, day, Number(event === 'daily')).changes,
    )
    if (!accepted.length) return profile
    const days = db
      .prepare('SELECT DISTINCT day FROM profile_activity WHERE owner = ? ORDER BY day')
      .all(owner)
    db.prepare('UPDATE profiles SET stats = ?, revision = revision + 1 WHERE owner = ?').run(
      aggregate(profile.stats, accepted, days),
      owner,
    )
  }
  return read(db, owner)
}

export async function profileNamePg(client, key) {
  const owner = digest(key)
  if (!owner) return null
  const { rows } = await client.query('SELECT name FROM mb_profiles WHERE owner = $1', [owner])
  return rows[0]?.name ?? null
}

async function insertBatchPg(client, owner, events) {
  // Bind only receipt fields. Scores are aggregated in memory and never
  // attached to individual receipt rows.
  const values = [owner]
  const tuples = events.map(({ id, day, event }) => {
    const n = values.push(id, day, Number(event === 'daily'))
    return `($1, $${n - 2}, $${n - 1}, $${n})`
  })
  const { rows } = await client.query(
    `INSERT INTO mb_profile_activity(owner, id, day, daily) VALUES ${tuples.join(', ')}
       ON CONFLICT DO NOTHING RETURNING id, day, daily`,
    values,
  )
  // RETURNING order is unspecified. Replay in client order, once per receipt,
  // so retries or duplicate IDs in the same batch cannot inflate totals.
  const inserted = new Map(rows.map((r) => [r.id, r]))
  return events.filter(({ id, day, event }) => {
    const row = inserted.get(id)
    return row?.day === day && row.daily === Number(event === 'daily') && inserted.delete(id)
  })
}

// The caller owns BEGIN/COMMIT. Serialize edits on the profile row, including
// resets and retries from linked devices. Read-only refreshes need no lock.
export async function profileCommandPg(client, input, now) {
  const fields = 'name, stats, revision, epoch'
  const write = async (sql, params) =>
    decode((await client.query(sql + ' RETURNING ' + fields, params)).rows[0])
  if (input.action === 'profileCreate') {
    const { key, owner, name } = newProfile(input)
    const created = await write('INSERT INTO mb_profiles(owner, name) VALUES ($1, $2)', [owner, name])
    return { ...created, key }
  }
  const owner = digest(input.key)
  const lock = input.action === 'profileSync' && !input.events?.length ? '' : ' FOR UPDATE'
  const profile = decode(
    owner &&
      (await client.query(`SELECT ${fields} FROM mb_profiles WHERE owner = $1${lock}`, [owner])).rows[0],
  )
  const { name, reset, events } = edit(input, profile, now)
  if (name)
    return write('UPDATE mb_profiles SET name = $2, revision = revision + 1 WHERE owner = $1', [owner, name])
  if (reset) {
    await client.query('DELETE FROM mb_profile_activity WHERE owner = $1', [owner])
    return write(
      "UPDATE mb_profiles SET stats = '{}', revision = revision + 1, epoch = epoch + 1 WHERE owner = $1",
      [owner],
    )
  }
  if (!events.length) return profile
  const accepted = await insertBatchPg(client, owner, events)
  if (!accepted.length) return profile
  const { rows: days } = await client.query(
    'SELECT DISTINCT day FROM mb_profile_activity WHERE owner = $1 ORDER BY day',
    [owner],
  )
  return write('UPDATE mb_profiles SET stats = $2, revision = revision + 1 WHERE owner = $1', [
    owner,
    aggregate(profile.stats, accepted, days),
  ])
}
