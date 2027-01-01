import { marketFor, usd } from '../src/arena-markets.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { standings, unmatched, ticket, practice } from '../src/arena-rules.mjs'
import { compare } from '../scripts/market.mjs'
const seat = (side, leverage = 1) => ({ side, leverage })
const bar = (time, open, close) => [time, open, Math.max(open, close), Math.min(open, close), close]
const round = (seats, prices, game = 7) => standings(game, seats, prices).map((s) => s.paid)
test('Royale stops at the last survivor, including intraminute liquidation', () => {
  const seats = [seat(0, 1000), seat(1, 1000)]
  assert.deepEqual(round(seats, [[60, 10000, 10003, 9990, 10003], bar(120, 10003, 10100)]), [0, 2000])
  assert.deepEqual(round(seats, [[60, 10000, 10010, 9990, 10003]]), [1000, 1000])
})
test('Timeout by equity and equal-score splits conserve the whole pot', () => {
  const seats = [seat(0, 1000), seat(1, 1000), seat(0, 1000), seat(0, 1000)]
  assert.deepEqual(round(seats, [bar(60, 10000, 10001)]), [1334, 0, 1333, 1333])
  assert.deepEqual(round([seat(0, 500), seat(0, 2000)], [bar(60, 10000, 9999)]), [2000, 0])
})
test('Bull vs Bear pays the winning side and refunds a flat close', () => {
  const seats = [seat(0), seat(1), seat(0)]
  assert.deepEqual(round(seats, [bar(60, 100, 101)], 8), [150, 0, 150])
  assert.deepEqual(round(seats, [bar(60, 100, 99)], 8), [0, 300, 0])
  assert.deepEqual(round(seats, [bar(60, 100, 100)], 8), [100, 100, 100])
  assert.ok(unmatched(8, [seat(0), seat(0)]))
  assert.ok(!unmatched(7, [seat(0), seat(0)]))
})
test('Reject partial, stale or wrong-minute data and unlock timed refunds', () => {
  const room = { joined: true, seats: [seat(0), seat(1)], start: 600 }
  const prices = [600, 660, 720].map((t) => [bar(t, 100, 101), []])
  assert.equal(ticket(7, room, { prices }, 779).method, undefined)
  assert.equal(ticket(7, room, { prices: prices.slice(1) }, 800).method, undefined)
  assert.equal(ticket(7, room, { prices }, 800).method, 'collect')
  assert.equal(ticket(7, room, null, 1680).refund, true)
  assert.equal(ticket(8, { ...room, seats: [seat(0)] }, null, 600).refund, true)
  assert.equal(ticket(7, { ...room, joined: false, start: 960 }, { prices }, 900).method, undefined)
})
test('Signer rejects gaps, unfinished candles and divergent reference closes', () => {
  const data = { error: [], result: { XXBTZUSD: [bar(60, 100, 101), bar(120, 101, 102)] } }
  assert.equal(compare(data, [[60, 0, 0, 0, 101]], 125, 'BTC').final.length, 1)
  assert.equal(compare(data, [[60, 0, 0, 0, 105]], 125, 'BTC').final.length, 0)
  assert.equal(compare(data, [[60, 0, 0, 0, 101]], 124, 'BTC').final.length, 0)
  assert.throws(() => compare(data, [], 185, 'BTC'))
  data.result.XXBTZUSD[0][0] = 0
  assert.throws(() => compare(data, [], 130, 'BTC'))
})
test('Bots never use a wallet, and practice distributes every point', () => {
  for (const g of [7, 8]) {
    const d = practice(g, 1, 1000, () => 0.36)
    assert.equal(d.seats[0].who, 'You')
    assert.equal(
      round(d.seats, d.path, g).reduce((a, b) => a + b),
      g === 7 ? 20000 : 1000,
    )
  }
})
test('XLM market preserves moves smaller than a cent and checks the same asset', () => {
  const k = { error: [], result: { XXLMZUSD: [bar(60, 0.1154, 0.115401), bar(120, 0.115401, 0.115499)] } }
  const alt = [[60, 0, 0, 0, 0.115404]]
  const { final } = compare(k, alt, 126)
  assert.deepEqual(final, [[60, 115400, 115401, 115400, 115401]])
  assert.deepEqual(round([seat(0), seat(1)], final, 8), [200, 0])
  assert.throws(() => compare(k, alt, 126, 'BTC'))
  assert.deepEqual(compare(k, [[60, 0, 0, 0, 50000]], 126, 'XLM').final, [])
  assert.equal(usd(final[0][4], 'XLM'), '$0.115401')
  assert.equal(usd(5000000, 'BTC'), '$50,000.00')
  assert.equal(practice(8, 0, 1, () => 0.5).path[0][1], 120000)
})
test('Contract IDs isolate the two feeds and tickets', () => {
  assert.notEqual(marketFor('XLM').id, marketFor('BTC').id)
  assert.throws(() => marketFor('DOGE'))
  assert.throws(() => marketFor('__proto__'))
  const room = { joined: false, seats: [], start: 180 }
  assert.equal(
    ticket(8, room, { symbol: 'BTC', prices: [[bar(60, 1, 1), []]] }, 125, 'XLM').method,
    undefined,
  )
})
