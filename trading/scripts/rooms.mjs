import { randomBytes, randomInt } from 'node:crypto'
import { symbols } from '../src/arena-markets.mjs'
import { leverage, practicePath, standings, unmatched } from '../src/arena-rules.mjs'
import { expected, runners } from '../src/tables.mjs'

const away = 90_000
const tick = 500
const derbyDuration = 8_000
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const invite = () => Array.from(randomBytes(16), (byte) => alphabet[byte % alphabet.length]).join('')

// The caller runs each request (including touch, mutation and view) in one
// BEGIN IMMEDIATE transaction. Concurrent instances cannot claim the last seat twice.
export function initRooms(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS friend_rooms (
      code TEXT PRIMARY KEY, game INTEGER NOT NULL, symbol TEXT NOT NULL,
      started INTEGER, seats TEXT, path TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS friend_members (
      id TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES friend_rooms(code),
      name TEXT NOT NULL, seen INTEGER NOT NULL, side INTEGER, leverage INTEGER
    ) STRICT;
    CREATE INDEX IF NOT EXISTS by_friend_room ON friend_members(code);
    CREATE INDEX IF NOT EXISTS by_last_seen ON friend_members(seen);
  `)
}

function clearEmpty(db) {
  db.exec(
    'DELETE FROM friend_rooms WHERE NOT EXISTS (SELECT 1 FROM friend_members WHERE code=friend_rooms.code)',
  )
}

export function touchRoom(db, { id, name }, now) {
  if (db.prepare('DELETE FROM friend_members WHERE seen < ?').run(now - away).changes) clearEmpty(db)
  return (
    db.prepare('UPDATE friend_members SET seen=?, name=? WHERE id=? RETURNING code').get(now, name, id)
      ?.code ?? null
  )
}

// Join order elects the next host if a participant leaves. Once play starts,
// scoring uses a separate immutable roster, even when the host leaves mid-round.
function members(db, code, now) {
  return db
    .prepare('SELECT id, name, side, leverage FROM friend_members WHERE code=? AND seen>=? ORDER BY rowid')
    .all(code, now - away)
}

// Mirror the contract's 6:5:3:2 draw and gross pool-share returns. A null
// roll keeps both the winner and the points hidden until the race ends.
export function derbyResult(seats, roll) {
  const winner = roll === null ? null : roll < 6 ? 0 : roll < 11 ? 1 : roll < 14 ? 2 : 3
  const bet = 100
  const draw = [winner, seats.filter((p) => p.side === winner).length * bet, seats.length * bet]
  const board = seats.map((p) => ({
    ...p,
    score: 0,
    out: false,
    paid: winner === null ? 0 : expected({ game: 0, bet, pick: p.side, draw }),
  }))
  return { winner, board }
}

export function roomView(db, id, now) {
  const room = db
    .prepare(
      `
    SELECT r.* FROM friend_rooms r JOIN friend_members m USING(code)
    WHERE m.id=? AND m.seen>=?
  `,
    )
    .get(id, now - away)
  return room ? publicView(room, members(db, room.code, now), now) : null
}

// Only these fields leave the server. In particular the private draw and
// future prices stay in storage for both backends.
function publicView(room, players, now) {
  const { code, game, symbol } = room
  const started = room.started === null ? null : Number(room.started)
  const view = {
    code,
    game,
    symbol: game === 0 ? null : symbol,
    host: players[0].id,
    players,
    started,
    ends: null,
    phase: 'lobby',
    bars: [],
    board: [],
    winner: null,
  }
  if (started !== null) {
    const path = JSON.parse(room.path)
    const seats = JSON.parse(room.seats)
    view.ends = started + (game === 0 ? derbyDuration : path.length * tick)
    view.phase = now >= view.ends ? 'finished' : 'playing'
    if (game === 0) {
      Object.assign(view, derbyResult(seats, view.phase === 'finished' ? path.roll : null))
    } else {
      view.bars = path.slice(0, Math.max(0, Math.floor((now - started) / tick)))
      view.board = standings(game, seats, view.bars)
    }
  }
  return view
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

function destination(current, { action, game, symbol, code }) {
  if (action !== 'create' && action !== 'join') return current
  const next = action === 'create' ? invite() : typeof code === 'string' ? code.trim().toUpperCase() : ''
  if (current && (action === 'create' || current !== next)) fail(409, 'Leave your current room first.')
  if (action === 'create' && game !== 0 && (![7, 8].includes(game) || !symbols.includes(symbol)))
    fail(400, 'Choose a game and market.')
  return next
}

function checkJoin(room, size) {
  if (!room || !size) fail(404, 'Room not found. Check your invite or ask for a new one.')
  if (room.started !== null) fail(409, 'Round locked. Join once the host reopens the lobby.')
  if (size >= 20) fail(409, 'Room full. All 20 seats are taken.')
}

function changes(room, id, input, now) {
  const { action, side } = input
  if (action === 'choose') {
    if (room.phase !== 'lobby') fail(409, 'Positions are locked for this round.')
    if (room.game === 0) {
      if (!Number.isInteger(side) || side < 0 || side >= runners.length) fail(400, 'Pick a runner.')
    } else if (![0, 1].includes(side)) fail(400, 'Pick a side.')
    const multiple = room.game === 7 ? input.leverage : 1
    if (room.game === 7 && !leverage.includes(multiple)) fail(400, 'Choose a valid leverage.')
    return { side, leverage: multiple }
  } else if (action === 'start') {
    if (id !== room.host) fail(403, 'Only the host can start a round.')
    if (room.phase !== 'lobby') fail(409, 'This round has already started.')
    if (room.players.length < 2) fail(409, 'Invite at least one other player.')
    if (room.players.some((p) => p.side === null))
      fail(409, room.game === 0 ? 'Wait for everyone to pick a runner.' : 'Wait for everyone to pick a side.')
    if (unmatched(room.game, room.players)) fail(409, 'Pick at least one bull and one bear.')
    const seats = room.players.map(({ id: who, name, side, leverage }) => ({ who, name, side, leverage }))
    const path = room.game === 0 ? { roll: randomInt(16) } : practicePath(room.game, Math.random, room.symbol)
    return { started: now, seats: JSON.stringify(seats), path: JSON.stringify(path) }
  } else if (action === 'reset') {
    if (id !== room.host) fail(403, 'Only the host can reopen the lobby.')
    if (room.phase !== 'finished') fail(409, 'Finish the current round first.')
    return { started: null, seats: null, path: null }
  } else fail(400, 'Unknown room action.')
}

export function roomCommand(db, player, input, now) {
  const { id, name } = player
  const { action, game, symbol } = input
  const current = touchRoom(db, player, now)
  const code = destination(current, input)
  if (action === 'leave') {
    db.prepare('DELETE FROM friend_members WHERE id=?').run(id)
    clearEmpty(db)
    return null
  }
  if (action === 'create' || action === 'join') {
    if (current) return roomView(db, id, now)
    if (action === 'create') {
      db.prepare('INSERT INTO friend_rooms(code, game, symbol) VALUES (?, ?, ?)').run(
        code,
        game,
        game === 0 ? '' : symbol,
      )
    } else {
      const room = db.prepare('SELECT started FROM friend_rooms WHERE code=?').get(code)
      checkJoin(room, members(db, code, now).length)
    }
    db.prepare('INSERT INTO friend_members(id, code, name, seen) VALUES (?, ?, ?, ?)').run(
      id,
      code,
      name,
      now,
    )
    return roomView(db, id, now)
  }
  if (!code) fail(404, 'Join a room first.')
  const update = changes(roomView(db, id, now), id, input, now)
  if (action === 'choose') {
    db.prepare('UPDATE friend_members SET side=?, leverage=? WHERE id=?').run(
      update.side,
      update.leverage,
      id,
    )
  } else {
    if (action === 'reset')
      db.prepare('UPDATE friend_members SET side=NULL, leverage=NULL WHERE code=?').run(code)
    db.prepare('UPDATE friend_rooms SET started=?, seats=?, path=? WHERE code=?').run(
      update.started,
      update.seats,
      update.path,
      code,
    )
  }
  return roomView(db, id, now)
}

export const roomSchemaPg = `
  CREATE TABLE IF NOT EXISTS mb_friend_rooms (
    code TEXT PRIMARY KEY, game INTEGER NOT NULL, symbol TEXT NOT NULL,
    started BIGINT, seats TEXT, path TEXT
  );
  CREATE TABLE IF NOT EXISTS mb_friend_members (
    id TEXT PRIMARY KEY, code TEXT NOT NULL REFERENCES mb_friend_rooms(code),
    name TEXT NOT NULL, seen BIGINT NOT NULL, side INTEGER, leverage INTEGER,
    ordinal BIGINT GENERATED ALWAYS AS IDENTITY
  );
  CREATE INDEX IF NOT EXISTS mb_by_friend_room ON mb_friend_members(code, ordinal);
  CREATE INDEX IF NOT EXISTS mb_by_last_seen ON mb_friend_members(seen);
`

// One database round trip for an ordinary heartbeat. Only the caller's row is
// written. The SELECT sees the pre-update snapshot, so project the new name.
// A target code is supplied only by the server after locking it for a command.
async function snapshotPg(client, { id, name }, now, target = null) {
  const result = await client.query(
    `WITH mine AS (
       UPDATE mb_friend_members SET seen=GREATEST(seen,$3::bigint), name=$2
       WHERE id=$1 AND seen >= $4 AND ($5::text IS NULL OR code=$5)
       RETURNING code
     )
     SELECT r.*, (
       SELECT json_agg(json_build_object(
         'id',m.id,'name',CASE WHEN m.id=$1 THEN $2::text ELSE m.name END,
         'side',m.side,'leverage',m.leverage
       ) ORDER BY m.ordinal)
       FROM mb_friend_members m WHERE m.code=r.code AND m.seen >= $4
     ) AS players
     FROM mb_friend_rooms r WHERE r.code=COALESCE((SELECT code FROM mine),$5::text)`,
    [id, name, now, now - away, target],
  )
  return result.rows[0]
}

async function clearPg(client, codes) {
  if (codes.length)
    await client.query(
      `DELETE FROM mb_friend_rooms r WHERE r.code=ANY($1::text[])
       AND NOT EXISTS (SELECT 1 FROM mb_friend_members m WHERE m.code=r.code)`,
      [codes],
    )
}

// The caller owns a READ COMMITTED transaction and rolls back on exceptions.
// Lock only this room for commands. Take a *new* statement snapshot after the
// lock so simultaneous joiners see seats committed while waiting for it.
export async function roomPg(client, player, input, now) {
  const { id, name } = player
  const { action, game, symbol } = input
  if (action === 'pulse') {
    const room = await snapshotPg(client, player, now)
    return room?.players?.some((p) => p.id === id) ? publicView(room, room.players, now) : null
  }

  // Stale seats are invisible immediately. Reclaim storage on commands,
  // keeping the cleanup work off the high-frequency heartbeat path.
  const lookup = await client.query(
    `WITH expired AS (DELETE FROM mb_friend_members WHERE seen < $2 RETURNING code)
     SELECT (SELECT code FROM mb_friend_members WHERE id=$1 AND seen >= $2) AS current_code,
            ARRAY(SELECT DISTINCT code FROM expired) AS expired_codes`,
    [id, now - away],
  )
  const { current_code: current, expired_codes: expired } = lookup.rows[0]
  await clearPg(client, expired)
  const code = destination(current, input)
  if (!code) {
    if (action === 'leave') return null
    if (action === 'join') checkJoin(null, 0)
    fail(404, 'Join a room first.')
  }
  let room
  if (action === 'create') {
    room = { code, game, symbol: game === 0 ? '' : symbol, started: null }
    await client.query('INSERT INTO mb_friend_rooms(code,game,symbol) VALUES ($1,$2,$3)', [
      code,
      game,
      room.symbol,
    ])
  } else {
    await client.query('SELECT code FROM mb_friend_rooms WHERE code=$1 FOR UPDATE', [code])
    room = await snapshotPg(client, player, now, code)
  }
  const players = room?.players ?? []
  const mine = players.find((p) => p.id === id)
  if (action === 'leave') {
    if (mine) {
      await client.query('DELETE FROM mb_friend_members WHERE code=$1 AND id=$2', [code, id])
      await clearPg(client, [code])
    }
    return null
  }
  if (action === 'create' || (action === 'join' && !mine)) {
    if (action === 'join') checkJoin(room, players.length)
    const added = await client.query(
      `INSERT INTO mb_friend_members(id,code,name,seen) VALUES ($1,$2,$3,$4)
       ON CONFLICT(id) DO NOTHING RETURNING id`,
      [id, code, name, now],
    )
    if (!added.rows.length) fail(409, 'Leave your current room first.')
    players.push({ id, name, side: null, leverage: null })
    return publicView(room, players, now)
  }
  if (!mine) fail(404, 'Join a room first.')
  if (action === 'join') return publicView(room, players, now)
  const update = changes(publicView(room, players, now), id, input, now)
  if (action === 'choose') {
    await client.query('UPDATE mb_friend_members SET side=$1,leverage=$2 WHERE id=$3 AND code=$4', [
      update.side,
      update.leverage,
      id,
      code,
    ])
    Object.assign(mine, update)
  } else {
    if (action === 'reset') {
      await client.query('UPDATE mb_friend_members SET side=NULL,leverage=NULL WHERE code=$1', [code])
      for (const p of players) Object.assign(p, { side: null, leverage: null })
    }
    await client.query('UPDATE mb_friend_rooms SET started=$1,seats=$2,path=$3 WHERE code=$4', [
      update.started,
      update.seats,
      update.path,
      code,
    ])
    Object.assign(room, update)
  }
  return publicView(room, players, now)
}
