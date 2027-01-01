import test from 'node:test'
import assert from 'node:assert/strict'
import { summary } from '../src/academy.js'
import { parseSummary, totals } from '../scripts/pilot-report.mjs'

test('pilot reporting pairs completed first attempts and excludes missing next-day outcomes', () => {
  const completed = { pre: false, post: true, lessons: 1, days: 2, firstDay: 5, practice: 1, dayOne: true }
  const rows = [
    completed,
    { pre: true, firstDay: 4, days: 1 },
    { daily: 1, correct: 1, days: 1, firstDay: 7 },
  ]
  assert.deepEqual(totals(rows.map((row) => parseSummary(summary(row, 7)))), {
    summaries: 3,
    started: 2,
    completed: 1,
    matchedBeforeCorrect: 0,
    matchedAfterCorrect: 1,
    practicePlayers: 1,
    dailyPlayers: 1,
    nextDayActive: 1,
    nextDayKnown: 2,
    nextDayPending: 1,
  })
  assert.throws(() => parseSummary('Notes'))
  assert.throws(() => parseSummary(summary({ pre: true, post: true, lessons: 0 }, 7)))
})
