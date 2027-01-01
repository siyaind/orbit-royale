import test from 'node:test'
import assert from 'node:assert/strict'
import { leaders, rankRounds, verifiedRound } from '../scripts/leaderboard.mjs'

const seats = ['alice', 'bob'].map((who, side) => ({ who, side, leverage: 1000 }))
const bars = [0, 1, 2].map((i) => [BigInt(120 + 60 * i), 100000, 100100, 100000, 100100])
const record = { id: 'arena', game: 7, start: 120, ledger: 123, room: { seats, bars, winners: 1 } }
const receipt = {
  contract: 'arena',
  game: 7,
  start: 120,
  ledger: 123,
  who: 'bob',
  value: 0,
  hash: 'a'.repeat(64),
}

test('one confirmed losing collection ranks everyone, including unclaimed seats', () => {
  const round = verifiedRound(record, receipt)
  assert.equal(round.hash, receipt.hash)
  assert.deepEqual(rankRounds(7, [round]), [
    { who: 'alice', rank: 1, matches: 1, wins: 1, net: 1000, survival: 100 },
    { who: 'bob', rank: 2, matches: 1, wins: 0, net: -1000, survival: 0 },
  ])
})

test('a liquidation tie can split the pot without a surviving seat', () => {
  const room = { seats, bars: bars.map(([t]) => [t, 100000, 100100, 99900, 100000]), winners: 3 }
  const tie = verifiedRound({ ...record, room }, { ...receipt, value: 1000 })
  const rows = rankRounds(7, [tie, verifiedRound(record, receipt)])
  assert.equal(rows[0].survival, 50)
  assert.equal(rows[0].matches, 2)
  assert.equal(rows[0].wins, 1)
  assert.equal(rows[1].survival, 0)
})

test('Bull vs Bear flat candle counts as a draw with joint rank and no survival claim', () => {
  const room = {
    seats: seats.map((s) => ({ ...s, leverage: 1 })),
    bars: [[120n, 500, 500, 500, 500]],
    winners: 3,
  }
  const round = verifiedRound({ ...record, game: 8, room }, { ...receipt, game: 8, value: 100 })
  assert.deepEqual(rankRounds(8, [round]), [
    { who: 'alice', rank: 1, matches: 1, wins: 0, net: 0 },
    { who: 'bob', rank: 1, matches: 1, wins: 0, net: 0 },
  ])
})

test('receipt must match contract, ledger, seat, payout, game, start and valid hash', () => {
  for (const invalid of [
    { contract: 'wrong' },
    { game: 8 },
    { start: 180 },
    { ledger: 999 },
    { who: 'mallory' },
    { value: 100 },
    { hash: 'invalid' },
  ]) {
    assert.equal(verifiedRound(record, { ...receipt, ...invalid }), undefined)
  }
  assert.equal(verifiedRound(record, null), undefined)
})

test('omit unfinished, refunded, unmatched and inconsistent records', () => {
  for (const invalid of [
    { winners: 0 },
    { winners: 2 },
    { bars: [] },
    { bars: bars.slice(1) },
    { bars: bars.toReversed() },
    { seats: [seats[0]] },
  ]) {
    assert.equal(verifiedRound({ ...record, room: { ...record.room, ...invalid } }, receipt), undefined)
  }
})

test('reject writes and unsupported games or symbols before an RPC request', async () => {
  for (const [method, url, status] of [
    ['POST', '/leaders', 405],
    ['GET', '/leaders?symbol=' + 'a'.repeat(512), 414],
    ['GET', '/leaders?game=9', 400],
    ['GET', '/?symbol=USD', 400],
    ['GET', '/leaders?game=7.0', 400],
  ]) {
    const response = { setHeader() {}, end() {} }
    await leaders({ method, url }, response)
    assert.equal(response.statusCode, status)
  }
})
