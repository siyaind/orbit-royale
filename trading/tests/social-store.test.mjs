import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { unlinkSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { relayTo, socialHandler } from '../scripts/presence.mjs'
import { coordinator } from '../scripts/social-server.mjs'
import { openSocial, visibleFor } from '../scripts/social-store.mjs'

const pulse = (n, input) => ({
  action: 'pulse',
  session: n.toString(16).padStart(32, '0'),
  x: n,
  z: -n,
  ...input,
})
const create = { action: 'create', game: 7, symbol: 'XLM' }
const enter = (code) => ({ action: 'join', code })

function localStore(t, file = ':memory:') {
  const store = openSocial(file)
  t.after(store.close)
  return store.dispatch
}

test('two app instances share positions and transient waves, while Academy data survives restarts', (t) => {
  const file = join(tmpdir(), 'mirage-social-' + randomUUID() + '.sqlite')
  const a = openSocial(file)
  const b = openSocial(file)
  let key
  try {
    const profile = a.dispatch({ action: 'profileCreate', name: 'Marina' })
    key = profile.key
    const first = a.dispatch(pulse(1, { key }), 1000)
    const second = b.dispatch(pulse(2), 1001)
    assert.equal(first.total, 1)
    assert.equal(second.total, 2)
    assert.deepEqual(second.peers, [{ id: first.id, name: 'Marina', x: 1, z: -1, wave: false }])
    const moved = b.dispatch(pulse(1, { key, wave: true, x: 12.5, z: -2 }), 1100)
    assert.equal(moved.id, first.id)
    assert.equal(moved.peers[0].id, second.id)
    a.dispatch(pulse(1, { key, x: 13, z: -2 }), 2400)
    assert.deepEqual(a.dispatch(pulse(2), 2401).peers, [
      { id: first.id, name: 'Marina', x: 13, z: -2, wave: true },
    ])
    assert.equal(b.dispatch(pulse(2), 4100).peers[0].wave, false)
    b.dispatch({
      action: 'profileSync',
      key,
      epoch: profile.epoch,
      events: [{ id: 'a'.repeat(32), event: 'practice', day: 1 }],
    })
    assert.equal(a.dispatch({ action: 'profileSync', key }).stats.practice, 1)
  } finally {
    a.close()
    b.close()
  }
  const restarted = localStore(t, file)
  t.after(() => unlinkSync(file))
  const saved = restarted({ action: 'profileSync', key })
  assert.equal(saved.name, 'Marina')
  assert.equal(saved.stats.practice, 1)
  const returning = restarted(pulse(3, { key }))
  assert.equal(returning.name, 'Marina')
  assert.deepEqual(returning.peers, [])
})

test('private groups share their own plaza and standings, separate from other groups and visitors', (t) => {
  const send = localStore(t)
  const visit = (n, input) => send(pulse(n, input), 1200)
  const { key } = send({ action: 'profileCreate', name: 'Bay Pilot' })
  visit(1, { wave: true, key })
  const a = visit(1, { ...create, key })
  const b = visit(2, create)
  assert.notEqual(a.room.code, b.room.code)
  const guest = visit(3)
  assert.equal(guest.total, 1)
  assert.equal(guest.room, null)
  assert.deepEqual(guest.peers, [])
  const teammate = visit(4, enter(a.room.code))
  assert.equal(teammate.total, 2)
  assert.equal(teammate.peers[0].wave, false)
  assert.equal(teammate.peers[0].name, 'Bay Pilot')
  assert.equal(teammate.room.host, a.id)
  assert.ok(!JSON.stringify(teammate).includes(key))
  assert.ok(!JSON.stringify(teammate).includes(pulse(1).session))
  assert.throws(() => visit(4, enter(b.room.code)), { status: 409 })
  assert.equal(visit(4).room.code, a.room.code)
  visit(1, { key, action: 'choose', side: 0, leverage: 500 })
  visit(4, { action: 'choose', side: 1, leverage: 1000 })
  const round = visit(1, { key, action: 'start' })
  assert.deepEqual(visit(4).room.board, round.room.board)
  assert.deepEqual(visit(2).room.board, [])
  assert.equal(visit(3).total, 1)
  assert.deepEqual(
    visit(4, { action: 'leave' }).peers.map((p) => p.id),
    [guest.id],
  )
  const host = visit(1, { key })
  assert.equal(host.peers.length, 0)
  assert.equal(host.room.board.length, 2)
})

test('disconnect removes an avatar before expiring the reserved seat, then transfers control', (t) => {
  const send = localStore(t)
  const a = send(pulse(1, create), 100)
  const b = send(pulse(2, enter(a.room.code)), 110)
  assert.equal(b.total, 2)
  const alone = send(pulse(2), 100 + visibleFor + 1)
  assert.equal(alone.total, 1)
  assert.equal(alone.peers.length, 0)
  assert.equal(alone.room.players.length, 2)
  const reconnect = send(pulse(1), 100 + visibleFor + 2)
  assert.equal(reconnect.total, 2)
  assert.equal(reconnect.room.host, a.id)
  send(pulse(2), 70_000)
  const next = send(pulse(2), 100 + visibleFor + 90_003)
  assert.equal(next.room.host, b.id)
  assert.equal(next.room.players.length, 1)
  assert.equal(send(pulse(1), 120_000).room, null)
})

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return 'http://127.0.0.1:' + server.address().port
}

test('20 concurrent clients across two HTTP relays see one coordinator, room and set of picks', async (t) => {
  const token = randomUUID()
  const url = await listen(t, coordinator({ token, file: ':memory:' }))
  const frontends = await Promise.all(
    [0, 1].map(() => listen(t, createServer(socialHandler(relayTo(url, token))))),
  )
  const post = async (n, action, status = 200) => {
    const response = await fetch(frontends[n % 2] + '/social', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(pulse(n, action)),
      signal: AbortSignal.timeout(10000),
    })
    const data = await response.json()
    assert.equal(response.status, status, data.error)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return data
  }
  const clients = Array.from({ length: 20 }, (_, i) => i + 1)
  const together = (makeInput) => Promise.all(clients.map((n) => post(n, makeInput(n))))
  await together(() => ({}))
  const plaza = await together(() => ({}))
  const ids = new Set(plaza.map(({ id }) => id))
  assert.equal(ids.size, 20)
  for (const player of plaza) {
    assert.equal(player.total, 20)
    assert.equal(player.peers.length, 19)
    assert.deepEqual(new Set([player.id, ...player.peers.map((p) => p.id)]), ids)
  }
  const host = await post(1, create)
  const { code } = host.room
  await together(() => enter(code))
  assert.match((await post(21, enter(code), 409)).error, /Room full/)
  assert.equal((await post(21)).total, 1)
  await together((n) => ({ action: 'choose', side: n % 2, leverage: 1000 }))
  const opened = await post(1, { action: 'start' })
  const rounds = await together(() => ({}))
  for (const result of rounds) {
    assert.equal(result.room.host, host.id)
    assert.equal(result.room.started, opened.room.started)
    assert.equal(result.room.code, code)
    assert.deepEqual(result.room.players, opened.room.players)
    assert.deepEqual(new Set(result.room.board.map((p) => p.who)), ids)
  }
})
