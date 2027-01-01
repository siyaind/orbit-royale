import test from 'node:test'
import assert from 'node:assert/strict'
import { expected, pockets, rate } from '../src/tables.mjs'
import deployment from '../src/deployment.json' with { type: 'json' }
import proof from '../proof/testnet.json' with { type: 'json' }

test('sample calls match this deployment and all seven payout calculations', () => {
  assert.equal(deployment.id, proof.id)
  const seen = new Set()
  let previous = 0
  for (const row of proof.calls) {
    assert.match(row.hash, /^[0-9a-f]{64}$/)
    assert.equal(row.contract, deployment.id)
    assert.equal(row.args[0], proof.address)
    if (row.method === 'claim') assert.equal(row.value, 10000)
    if (row.method === 'exchange') assert.equal(row.value, previous + row.args[1])
    if (row.value.draw) {
      assert.equal(expected(row.value), row.value.paid)
      seen.add(row.value.game)
    }
    if (typeof row.value === 'number' && ['claim', 'exchange'].includes(row.method)) previous = row.value
    else if (row.value?.draw) previous = row.value.balance
  }
  assert.equal(seen.size, 7)
  assert.equal(rate, 1000)
})
const payout = (game, pick, ...draw) => expected({ game, bet: 100, pick, draw })
test('all wheel numbers, zero and both halves', () => {
  assert.equal(pockets.length, 37)
  assert.equal(new Set(pockets).size, 37)
  for (let n = 0; n < 37; n++) {
    assert.equal(payout(3, 0, n), n >= 1 && n <= 18 ? 200 : 0)
    assert.equal(payout(3, 1, n), n > 18 ? 200 : 0)
  }
})
test('all 64 reel combinations', () => {
  let gross = 0
  for (let n = 0; n < 64; n++) gross += payout(2, 0, n % 4, (n >> 2) % 4, n >> 4)
  assert.equal(gross, 6000)
})
test('push, hand and score boundaries', () => {
  assert.equal(payout(1, 1, 1, 2, 1), 200)
  assert.equal(payout(1, 0, 1, 2, 0), 0)
  assert.equal(payout(4, 0, 5), 200)
  assert.equal(payout(4, 0, 6), 0)
  assert.equal(payout(5, 1, 6, 1), 100)
  assert.equal(payout(5, 0, 2, 3), 200)
  assert.equal(payout(6, 0, 9, 9), 100)
  assert.equal(payout(6, 1, 3, 8), 200)
})
test('Derby multipliers at exact pool thresholds', () => {
  for (const [n, m] of [
    [3, 8],
    [4, 6],
    [6, 4],
    [7, 2],
    [24, 2],
  ]) {
    assert.equal(payout(0, 2, 2, n, 24), m * 100)
    assert.equal(payout(0, 1, 2, n, 24), 0)
  }
})
