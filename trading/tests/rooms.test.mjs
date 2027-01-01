import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { derbyResult, initRooms, roomCommand, roomView, touchRoom } from '../scripts/rooms.mjs'
import { standings } from '../src/arena-rules.mjs'

const player = (n) => ({ id: n.toString(16).padStart(24, '0'), name: 'Visitor ' + n })
const start = { action: 'start' }
const leave = { action: 'leave' }
const reset = { action: 'reset' }
const create = { action: 'create', game: 7, symbol: 'XLM' }
const pick = (side, leverage = 1000) => ({ action: 'choose', side, leverage })
const enter = (code) => ({ action: 'join', code })

function setup(t, file = ':memory:') {
  const db = new DatabaseSync(file)
  t.after(() => db.close())
  initRooms(db)
  return {
    view: (n, now = 0) => roomView(db, player(n).id, now),
    touch: (n, now) => touchRoom(db, player(n), now),
    send: (n, input, now = 0) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        const view = roomCommand(db, player(n), input, now)
        db.exec('COMMIT')
        return view
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}

test('two database connections share all 20 seats, timed candles and the same final standings', (t) => {
  const file = join(tmpdir(), 'mirage-rooms-' + randomUUID() + '.sqlite')
  const instances = [0, 1].map(() => setup(t, file))
  t.after(() => unlinkSync(file))
  const [a, b] = instances
  const { code } = a.send(0, create)
  assert.match(code, /^[A-HJ-NP-Z2-9]{16}$/)
  for (let i = 0; i < 20; i++) {
    if (i) instances[i % 2].send(i, enter(code.toLowerCase()))
    instances[i % 2].send(i, pick(i % 2, [500, 1000, 2000, 5000][i % 4]))
  }
  assert.throws(() => b.send(20, enter(code)), /Room full/)
  assert.equal(a.view(20), null)
  assert.equal(b.send(0, enter(code)).players.length, 20)
  const opened = a.send(0, start, 100)
  assert.equal(opened.started, 100)
  assert.equal(opened.ends, 18100)
  assert.equal(opened.phase, 'playing')
  assert.deepEqual(opened.bars, [])
  assert.ok(!('path' in opened))
  assert.equal(b.view(13, 599).bars.length, 0)
  assert.equal(b.view(13, 600).bars.length, 1)
  assert.equal(b.view(13, 18099).bars.length, 35)
  const final = b.view(13, 18100)
  assert.equal(final.phase, 'finished')
  assert.equal(final.bars.length, 36)
  assert.equal(final.bars[0][1], 120000)
  assert.deepEqual(
    final.board.map((row) => row.who),
    Array.from({ length: 20 }, (_, i) => player(i).id),
  )
  const seats = final.players.map(({ id: who, name, side, leverage }) => ({ who, name, side, leverage }))
  assert.deepEqual(final.board, standings(7, seats, final.bars))
  assert.equal(
    final.board.reduce((sum, row) => sum + row.paid, 0),
    20_000,
  )
  for (let i = 0; i < 20; i++) assert.deepEqual(instances[i % 2].view(i, 19000), final)
})

test('rooms are isolated, invite is required, joining again reconnects without switching', (t) => {
  const { send, view } = setup(t)
  assert.throws(() => send(1, { ...create, game: 1 }), { status: 400 })
  assert.throws(() => send(1, { ...create, symbol: 'INVALID' }), { status: 400 })
  const a = send(1, create)
  const b = send(2, create)
  assert.notEqual(a.code, b.code)
  assert.throws(() => send(3, enter('unknown')), { status: 404 })
  assert.throws(() => send(3, start), { status: 404 })
  assert.throws(() => send(1, enter(b.code)), { status: 409 })
  assert.throws(() => send(2, create), { status: 409 })
  assert.equal(view(3), null)
  send(3, enter(a.code))
  send(3, pick(0))
  const again = send(3, enter(a.code))
  assert.deepEqual(
    again.players.map((p) => p.side),
    [null, 0],
  )
  assert.deepEqual(view(2), b)
  assert.equal(send(3, leave), null)
  assert.equal(view(3), null)
  assert.equal(send(3, enter(b.code)).players.length, 2)
  assert.deepEqual(view(1), a)
})

test('only hosts can start and reopen, Bull vs Bear requires both teams, and picks lock', (t) => {
  const { send, view } = setup(t)
  const { code } = send(0, { ...create, game: 8, symbol: 'BTC' })
  send(0, pick(0))
  assert.throws(() => send(0, start), /other player/)
  send(1, enter(code))
  assert.throws(() => send(0, start), /pick a side/)
  assert.throws(() => send(1, pick('0')), { status: 400 })
  send(1, pick(0))
  assert.throws(() => send(0, start), /bull and one bear/)
  send(1, pick(1))
  assert.throws(() => send(1, start), { status: 403 })
  const game = send(0, start)
  assert.equal(game.ends, 6000)
  assert.ok(game.players.every((p) => p.leverage === 1))
  assert.throws(() => send(0, start), { status: 409 })
  assert.throws(() => send(1, pick(0)), { status: 409 })
  assert.throws(() => send(0, reset), { status: 409 })
  assert.throws(() => send(2, enter(code)), { status: 409 })
  assert.deepEqual(send(1, enter(code), 1000), view(0, 1000))
  const final = view(1, 6000)
  assert.equal(final.bars[0][1], 5000000)
  assert.equal(
    final.board.reduce((sum, row) => sum + row.paid, 0),
    200,
  )
  assert.throws(() => send(1, reset, 6000), { status: 403 })
  assert.throws(() => send(2, enter(code), 6000), { status: 409 })
  const next = send(0, reset, 6000)
  assert.equal(next.phase, 'lobby')
  assert.deepEqual(next.board, [])
  assert.deepEqual(next.bars, [])
  assert.ok(next.players.every((p) => p.side === null && p.leverage === null))
  assert.equal(send(2, enter(code), 6001).players.length, 3)
})

test('departing hosts pass control without changing the locked seats or payout', (t) => {
  const { send, view } = setup(t)
  const { code } = send(0, create)
  send(1, enter(code))
  send(2, enter(code))
  send(0, leave)
  assert.equal(view(2).host, player(1).id)
  assert.throws(() => send(1, pick(0, 100)), { status: 400 })
  send(1, pick(0))
  send(2, pick(1))
  send(1, start)
  send(1, leave, 100)
  const final = view(2, 18000)
  assert.equal(final.host, player(2).id)
  assert.equal(final.players.length, 1)
  assert.equal(final.board[0].name, player(1).name)
  assert.equal(
    final.board.reduce((sum, row) => sum + row.paid, 0),
    2000,
  )
  send(2, leave, 18001)
  assert.throws(() => send(3, enter(code), 18002), { status: 404 })
})

test('heartbeats preserve a seat across a disconnect, stale seats and abandoned rooms expire', (t) => {
  const { send, touch, view } = setup(t)
  const { code } = send(1, create)
  send(2, enter(code))
  send(2, pick(1))
  assert.equal(touch(2, 89000), code)
  assert.equal(view(2, 90001).host, player(2).id)
  assert.equal(touch(1, 90001), null)
  assert.equal(view(1, 90001), null)
  assert.equal(view(2, 90001).players[0].side, 1)
  assert.equal(touch(2, 180000), null)
  assert.throws(() => send(3, enter(code), 180000), { status: 404 })
})

test('Derby weights match the contract and each winning ticket pays the correct gross multiple', () => {
  const seats = [2, 3, 5, 10].flatMap((size, side) => Array.from({ length: size }, () => ({ side })))
  const winners = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3]
  for (const [roll, runner] of winners.entries()) {
    const result = derbyResult(seats, roll)
    assert.equal(result.winner, runner)
    const gross = [800, 600, 400, 200][runner]
    for (const row of result.board) assert.equal(row.paid, row.side === runner ? gross : 0)
  }
  assert.ok(derbyResult([{ side: 3 }, { side: 3 }], 0).board.every((row) => row.paid === 0))
})

test('Derby keeps the 20-player result private until eight seconds, locks runners and allows a rematch', (t) => {
  const { send, view } = setup(t)
  const lobby = send(0, { action: 'create', game: 0 })
  assert.equal(lobby.symbol, null)
  assert.equal(lobby.winner, null)
  for (const side of [-1, 4, 1.5, '1', null]) assert.throws(() => send(0, pick(side)), { status: 400 })
  send(0, pick(0))
  assert.throws(() => send(0, start), /other player/)
  for (let i = 1; i < 20; i++) send(i, enter(lobby.code))
  assert.throws(() => send(0, start), /pick a runner/)
  for (let i = 1; i < 20; i++) send(i, { ...pick(i % 4), bet: 9999 })
  const race = send(0, start, 100)
  assert.equal(race.ends, 8100)
  assert.equal(race.phase, 'playing')
  assert.equal(race.symbol, null)
  assert.deepEqual(race.bars, [])
  assert.equal(race.winner, null)
  assert.equal(race.board.length, 20)
  assert.ok(race.board.every((p) => p.paid === 0 && p.leverage === 1))
  assert.ok(!('roll' in race) && !('path' in race))
  assert.throws(() => send(1, pick(2), 1000), { status: 409 })
  assert.throws(() => send(0, reset, 8000), { status: 409 })
  assert.deepEqual(view(17, 8099), race)
  const final = view(12, 8100)
  assert.equal(final.phase, 'finished')
  assert.deepEqual(final.bars, [])
  assert.ok([0, 1, 2, 3].includes(final.winner))
  for (const [i, row] of final.board.entries()) {
    assert.equal(row.who, player(i).id)
    assert.equal(row.side, i % 4)
    assert.equal(row.paid, row.side === final.winner ? 400 : 0)
    assert.deepEqual(view(i, 8200), final)
  }
  const next = send(0, reset, 8300)
  assert.equal(next.winner, null)
  assert.deepEqual(next.board, [])
  for (let i = 0; i < 20; i++) send(i, pick(3), 8400)
  assert.equal(send(0, start, 8500).winner, null)
  const rematch = view(19, 16500)
  assert.equal(rematch.phase, 'finished')
  assert.ok(rematch.board.every((p) => p.paid === (rematch.winner === 3 ? 200 : 0)))
})
