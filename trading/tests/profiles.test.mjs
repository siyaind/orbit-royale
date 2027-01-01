import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { initProfiles, profileCommand, profileName } from '../scripts/profiles.mjs'
import { activeProfile, syncProfile, getProfileKey, resetProfile } from '../src/profile.js'
import { record, summary } from '../src/academy.js'

const day = 20500
const now = day * 86_400_000
const item = (id, event, correct, age = 0) => ({
  id: id.toString(16).padStart(32, '0'),
  event,
  correct,
  day: day - age,
})
function setup(t) {
  const db = new DatabaseSync(':memory:')
  initProfiles(db)
  t.after(() => db.close())
  const run = (input) => profileCommand(db, input, now)
  const create = (name) => run({ action: 'profileCreate', name })
  const sync = (key, events, epoch = 0) => run({ action: 'profileSync', key, events, epoch })
  return { db, run, create, sync }
}

test('profile codes stay private, names are validated and each player has independent progress', (t) => {
  const { db, run, create, sync } = setup(t)
  const first = create('  Golden  Bay   ')
  const second = create('Golden Bay')
  assert.match(first.key, /^MBP_[A-Za-z0-9_-]{32}$/)
  assert.equal(first.name, 'Golden Bay')
  assert.notEqual(first.key, second.key)
  assert.equal(profileName(db, first.key), first.name)
  assert.equal(profileName(db, undefined), null)
  assert.equal(profileName(db, 'room-code'), null)
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM profiles').all()).includes(first.key))
  const changed = run({ action: 'profileRename', key: first.key, name: 'New_Visitor-1' })
  assert.equal(changed.key, undefined)
  assert.equal(profileName(db, first.key), 'New_Visitor-1')
  assert.equal(profileName(db, second.key), second.name)
  for (const name of [' ', null, 'x'.repeat(19), 'Bay!']) assert.throws(() => create(name), { status: 400 })
  assert.throws(() => sync('room-code'), { status: 404 })
  assert.throws(() => sync(first.key, [item(1, 'invalid')]), { status: 400 })
  assert.throws(() => sync(first.key, [item(1, 'pre', 1)]), { status: 400 })
  sync(first.key, [item(1, 'practice')])
  assert.deepEqual(sync(second.key).stats, {})
})

test('two devices converge after retries, simultaneous answers and out-of-order activity', (t) => {
  const { create, sync } = setup(t)
  const { key } = create('Player')
  const a = [item(1, 'pre', false), item(2, 'post', true), item(3, 'daily', false)]
  const b = [item(4, 'pre', true), item(5, 'post', false), item(6, 'daily', true), item(7, 'practice')]
  const initial = sync(key, a)
  assert.deepEqual(sync(key, a), initial)
  sync(key, b)
  sync(key, [item(8, 'daily', true, 2), item(9, 'practice', undefined, 1)])
  const final = sync(key, b)
  assert.equal(final.revision, 3)
  assert.deepEqual(final.stats, {
    pre: false,
    post: true,
    lessons: 2,
    practice: 2,
    daily: 2,
    correct: 1,
    dailyDay: day,
    dailyResult: false,
    days: 3,
    firstDay: day - 2,
    lastDay: day,
    dayOne: true,
  })
  assert.match(summary(final.stats, day, true), /One profile/)
})

test('reset removes activity and stale clients cannot restore erased answers', (t) => {
  const { db, run, create, sync } = setup(t)
  const { key } = create('Player')
  const batch = [item(1, 'pre', true)]
  sync(key, batch)
  const reset = run({ action: 'profileReset', key, epoch: 0 })
  assert.equal(reset.epoch, 1)
  assert.deepEqual(reset.stats, {})
  assert.equal(db.prepare('SELECT count(*) AS n FROM profile_activity').get().n, 0)
  assert.deepEqual(sync(key, batch), reset)
  assert.equal(sync(key, [item(2, 'pre', false)], 1).stats.pre, false)
  assert.throws(() => run({ action: 'profileReset', key, epoch: 0 }), { status: 409 })
})

test('the Academy outbox survives a lost acknowledgement and never mixes in guest activity', async (t) => {
  const { create, run, sync } = setup(t)
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const entries = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => entries.get(key),
      setItem: (key, data) => entries.set(key, data),
      removeItem: (key) => entries.delete(key),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  let drop = true
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, '/social')
    const result = run(JSON.parse(opts.body))
    if (drop) throw Error('Connection interrupted')
    return Response.json(result)
  })
  record('pre', false, day)
  const profile = create('Mira')
  localStorage.setItem('orbit:arena:profile:v1', JSON.stringify({ ...profile, pending: [] }))
  assert.equal(getProfileKey(), profile.key)
  record('pre', true, day)
  record('post', true, day)
  record('practice', undefined, day)
  assert.equal(await syncProfile(), false)
  assert.equal(activeProfile().pending.length, 3)
  drop = false
  assert.equal(await syncProfile(), true)
  assert.equal(activeProfile().pending.length, 0)
  assert.equal(activeProfile().stats.pre, true)
  assert.equal(activeProfile().stats.practice, 1)
  assert.equal(activeProfile().stats.lessons, 1)
  sync(profile.key, [item(9, 'practice')])
  await syncProfile()
  assert.equal(activeProfile().stats.practice, 2)
  await resetProfile()
  assert.deepEqual(activeProfile().stats, {})
  localStorage.removeItem('orbit:arena:profile:v1')
  const guest = record('post', false, day)
  assert.equal(guest.pre, false)
  assert.equal(guest.practice, undefined)
})
