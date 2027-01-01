import { test } from 'node:test'
import assert from 'node:assert/strict'
import { before, after, dailyCase, liquidated, record, summary } from '../src/academy.js'
import { leverage, standings } from '../src/arena-rules.mjs'

test('Academy predictions match Royale, including a dip that later recovers', () => {
  assert.deepEqual(
    before.choices.map((l) => liquidated(before.move, l)),
    [false, true],
  )
  assert.deepEqual(
    after.choices.map((l) => liquidated(after.move, l)),
    [false, true],
  )
  for (const trial of [before, after, ...Array.from({ length: 56 }, (_, i) => dailyCase(20700 + i))]) {
    const { side, move, recovers } = trial
    const short = side === 'Short'
    const open = 10_000
    const peak = open + (short ? move : -move)
    const bar = [60, open, Math.max(open, peak), Math.min(open, peak), recovers ? open : peak]
    const seats = leverage.map((l) => ({ side: Number(short), leverage: l }))
    assert.deepEqual(
      standings(7, seats, [bar]).map((s) => s.out),
      leverage.map((l) => liquidated(move, l)),
    )
  }
})

test('Daily scenarios rotate leverage and direction and include exact limits', () => {
  const cases = Array.from({ length: 56 }, (_, i) => dailyCase(20700 + i))
  assert.deepEqual(new Set(cases.map((c) => c.multiple)), new Set(leverage))
  assert.deepEqual(new Set(cases.map((c) => c.side)), new Set(['Short', 'Long']))
  assert.ok(cases.some((c) => c.move * c.multiple === 10_000))
  assert.ok(cases.some((c) => c.move * c.multiple < 10_000))
  assert.ok(cases.some((c) => c.move * c.multiple > 10_000))
  assert.deepEqual(dailyCase(20700), cases[0])
  assert.notDeepEqual(dailyCase(20701), cases[0])
})

test('Pilot summary preserves first attempts, daily limits and the next-day observation window', () => {
  const day = 20700
  const first = record('pre', false, day)
  assert.match(summary(first, day), /After Pending/)
  assert.match(summary(first, day + 1), /next UTC day · Pending/)
  assert.match(summary(first, day + 2), /next UTC day · No/)
  record('post', true, day)
  record('pre', true, day)
  record('post', false, day)
  record('daily', false, day)
  record('daily', true, day)
  record('daily', true, day + 1)
  const stats = record('practice', undefined, day + 1)
  assert.equal(stats.lessons, 2)
  assert.equal(stats.practice, 1)
  const report = summary(stats, day + 1)
  assert.match(report, /Before Incorrect · After Correct/)
  assert.match(report, /1\/2 correct/)
  assert.match(report, /Active UTC days · 2/)
  assert.match(report, /next UTC day · Yes/)
  assert.doesNotMatch(report, /20700|20701/)
})
