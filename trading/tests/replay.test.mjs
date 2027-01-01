import test from 'node:test'
import assert from 'node:assert/strict'
import { standings } from '../src/arena-rules.mjs'
import snapshot from '../proof/round-xlm.json' with { type: 'json' }
import samples from '../proof/arena-xlm.json' with { type: 'json' }
test('XLM replay matches every recorded join, candle time, liquidation and payout', () => {
  const { seats, bars, start } = snapshot
  assert.deepEqual(
    bars.map((b) => b[0]),
    [start, start + 60, start + 120],
  )
  const calls = samples.calls.filter((c) => c.game === 7 && c.start === start)
  assert.deepEqual(
    calls.filter((c) => c.method === 'join').map((c) => c.who),
    seats.map((s) => s.who),
  )
  assert.deepEqual(
    standings(7, seats, bars.slice(0, 2)).map((s) => s.out),
    [false, false],
  )
  const results = standings(7, seats, bars)
  assert.deepEqual(
    results.map((s) => s.out),
    [false, true],
  )
  for (const s of results)
    assert.equal(s.paid, calls.find((c) => c.method === 'collect' && c.who === s.who).value)
})
