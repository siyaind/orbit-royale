import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// One optional, anonymized Academy summary per participant. No network calls.
export function parseSummary(raw) {
  const rows = raw
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/)
  const fields = [
    /^Orbit Royale · Trading Academy · One browser$/,
    /^First answers · Before (Correct|Incorrect|Pending) · After (Correct|Incorrect|Pending)$/,
    /^Lessons completed · (\d+)$/,
    /^Daily challenges · (\d+)\/(\d+) correct$/,
    /^Practice matches finished · (\d+)$/,
    /^Active UTC days · (\d+)$/,
    /^Active the next UTC day · (Yes|No|Pending)$/,
  ]
  if (rows.length !== fields.length || fields.some((r, i) => !r.test(rows[i])))
    throw Error('Expected one unedited Academy summary')
  const values = fields.map((r, i) => r.exec(rows[i]).slice(1))
  const [, [pre, post], [lessons], [correct, daily], [practice], [days], [next]] = values
  if (
    (post !== 'Pending' && (pre === 'Pending' || !Number(lessons))) ||
    Number(correct) > Number(daily) ||
    (next === 'Yes' && Number(days) < 2)
  )
    throw Error('Inconsistent summary')
  return { pre, post, practice: Number(practice) > 0, daily: Number(daily) > 0, next }
}
export function totals(rows) {
  const learners = rows.filter((r) => r.pre !== 'Pending')
  const pairs = learners.filter((r) => r.post !== 'Pending')
  const observed = rows.filter((r) => r.next !== 'Pending')
  return {
    summaries: rows.length,
    started: learners.length,
    completed: pairs.length,
    matchedBeforeCorrect: pairs.filter((r) => r.pre === 'Correct').length,
    matchedAfterCorrect: pairs.filter((r) => r.post === 'Correct').length,
    practicePlayers: rows.filter((r) => r.practice).length,
    dailyPlayers: rows.filter((r) => r.daily).length,
    nextDayActive: observed.filter((r) => r.next === 'Yes').length,
    nextDayKnown: observed.length,
    nextDayPending: rows.length - observed.length,
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = '.local/pilot'
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^P\d+\.txt$/.test(f)) : []
  if (!files.length) {
    console.log('No participant summaries yet. See trading/PILOT.md.')
  } else {
    const rows = files.map((f) => {
      try {
        return parseSummary(readFileSync(join(dir, f), 'utf8'))
      } catch (e) {
        throw Error(f + ' • ' + e.message)
      }
    })
    console.log('Optional browser reports. Use paired answers only for the before/after comparison.')
    console.table(totals(rows))
    console.log('Activity may be prompted. Pending results are unknown.')
  }
}
