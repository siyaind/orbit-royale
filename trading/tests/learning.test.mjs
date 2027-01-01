import { test } from 'node:test'
import assert from 'node:assert/strict'
import { roundLesson, simulateShort } from '../src/lesson.mjs'
import { standings } from '../src/arena-rules.mjs'
import { inspectFeed } from '../src/price-checks.mjs'
import replay from '../proof/round-xlm.json' with { type: 'json' }

test('same XLM candles, four leverage settings and an untouched record', () => {
  const copy = structuredClone(replay)
  for (const n of [500, 1000, 2000, 5000]) {
    const r = simulateShort(replay.seats, replay.bars, n)
    assert.equal(r.limit, 100 / n)
    assert.equal(r.move.toFixed(3), '0.078')
    assert.equal(r.out, n >= 2000)
    assert.equal(r.paid, 0)
  }
  assert.deepEqual(replay, copy)
})

test('practice explains the first liquidation even if the close recovers', () => {
  const bars = [
    [0, 10000, 10004, 9999, 10003],
    [1, 10003, 10005, 9999, 10000],
    [2, 10000, 10030, 9980, 10010],
  ]
  const board = standings(
    7,
    [
      { side: 1, leverage: 2000 },
      { side: 0, leverage: 1000 },
    ],
    bars,
  )
  assert.match(roundLesson(7, board[0], board, bars), /tick 2.*high rose 0.050%.*0.05%/)
  assert.match(roundLesson(7, board[1], board, bars), /last survivor/)
  assert.match(roundLesson(8, board[1], board, bars.slice(0, 2)), /matched/)
})

test('price checks exclude incomplete data and show missing reference, bad signatures and stale snapshots', () => {
  const feed = {
    now: 185,
    symbol: 'XLM',
    bars: [
      [120, 100, 100, 100, 100],
      [180, 100, 101, 100, 101],
    ],
    prices: [],
    reference: [[120, 101]],
  }
  const report = () => inspectFeed(feed, 'XLM', 185)
  assert.deepEqual(report(), {
    bar: feed.bars[0],
    reference: 101,
    difference: 1,
    agrees: true,
    fresh: true,
    signed: null,
  })
  assert.equal(inspectFeed(feed, 'XLM', 300).fresh, false)
  feed.reference = [[120, 102]]
  assert.equal(report().agrees, false)
  feed.reference = [[180, 100]]
  assert.equal(report().reference, null)
  feed.prices = [[feed.bars[0], [1]]]
  assert.equal(report().signed, false)
  assert.throws(() => inspectFeed(feed, 'BTC', 185))
  assert.throws(() => inspectFeed(feed, 'XLM', 184))
})
