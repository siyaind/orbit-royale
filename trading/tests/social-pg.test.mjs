import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { socialActionPg, socialSchemaPg } from '../scripts/social-pg.mjs'

test('Postgres multiplayer supports shared invites, 20 seats, settled games and linked profiles offline', async (t) => {
  const db = new PGlite()
  t.after(() => db.close())
  await db.exec(socialSchemaPg)
  await db.exec(socialSchemaPg)
  let now = 1000000000
  const send = (n, fields = {}) =>
    db.transaction((tx) =>
      socialActionPg(
        tx,
        {
          action: 'pulse',
          session: n.toString(16).padStart(32, '0'),
          x: n,
          z: 10,
          ...fields,
        },
        now,
      ),
    )
  const { key } = await send(1, { action: 'profileCreate', name: 'Islander' })
  const event = { id: 'a'.repeat(32), event: 'daily', day: 10, correct: true }
  const update = { action: 'profileSync', key, epoch: 0, events: [event, { ...event, id: 'b'.repeat(32) }] }
  assert.equal((await send(1, update)).stats.daily, 1)
  assert.equal((await send(2, update)).stats.daily, 1)
  await send(1, { key, wave: true })
  const guest = await send(2)
  assert.equal(guest.total, 2)
  assert.equal(guest.peers[0].wave, true)
  assert.equal(guest.peers[0].name, 'Islander')
  assert.ok(!JSON.stringify(guest).includes(key))
  await send(2, { action: 'profileReset', epoch: 0, key })
  assert.deepEqual((await send(1, update)).stats, {})
  for (const game of [7, 8, 0]) {
    const a = await send(1, { action: 'create', symbol: 'XLM', game })
    const join = { action: 'join', code: a.room.code }
    assert.equal((await send(2)).room, null)
    assert.equal(a.total, 1)
    for (let i = 2; i <= 20; i++) await send(i, join)
    await assert.rejects(send(21, join), { status: 409 })
    assert.equal((await send(21)).total, 1)
    for (let i = 1; i <= 20; i++)
      await send(i, { action: 'choose', side: i % (game === 0 ? 4 : 2), leverage: 1000 })
    await assert.rejects(send(2, { action: 'start' }), { status: 403 })
    const started = await send(1, { action: 'start' })
    assert.equal(started.room.players.length, 20)
    assert.equal(started.peers.length, 19)
    assert.equal(started.room.bars.length, 0)
    assert.equal(started.room.winner, null)
    now += 20000
    const final = (await send(2)).room
    assert.equal(final.phase, 'finished')
    assert.deepEqual((await send(20)).room.board, final.board)
    assert.equal(
      final.board.reduce((n, seat) => n + seat.paid, 0),
      game === 7 ? 20000 : 2000,
    )
    assert.equal((await send(1, { action: 'reset' })).room.phase, 'lobby')
    await send(1, { action: 'leave' })
    const next = await send(2)
    assert.equal(next.room.host, next.id)
    for (let i = 2; i <= 20; i++) await send(i, { action: 'leave' })
    await assert.rejects(send(21, join), { status: 404 })
  }
  await send(1, { action: 'create', game: 8, symbol: 'BTC' })
  now += 91000
  assert.equal((await send(1)).room, null)
})
