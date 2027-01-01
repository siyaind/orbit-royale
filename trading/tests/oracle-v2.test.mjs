import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Keypair, StrKey, scValToNative, nativeToScVal } from '@stellar/stellar-sdk'
import { attest, consensus, checkRelay, signedValueV2, validateDeployment } from '../scripts/oracle-v2.mjs'
import { checkCommittee, fileFor } from '../scripts/v2-service.mjs'
import { native } from '../src/network.mjs'
import { marketFor } from '../src/arena-markets.mjs'
import { ticket } from '../src/arena-rules.mjs'
import vault from '../src/deployment.json' with { type: 'json' }
import round from '../proof/round-xlm.json' with { type: 'json' }

const operators = [1, 2, 3].map((i) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, i)))
const d = {
  id: StrKey.encodeContract(Buffer.alloc(32, 4)),
  symbol: 'XLM',
  version: 2,
  vault: vault.id,
  oracles: operators.map((k) => k.publicKey()),
}
const { bars, start, seats } = round
const now = start + 185
const vote = (i, list = bars) => attest(d, operators[i], list, [], now).feed
const reviseHigh = (bar) => bar.map((n, i) => (i === 2 ? n + 1 : n))

test('v2 uses a new market, verifies the on-chain committee and never repurposes v1 keys', () => {
  const actual = {
    bay: vault.id,
    xlm: native,
    market: 'XLM',
    oracles: operators.map((k) => k.rawPublicKey()),
  }
  checkCommittee(d, actual)
  assert.throws(() => checkCommittee(d, { ...actual, market: 'BTC' }))
  assert.throws(() => checkCommittee(d, { ...actual, oracles: actual.oracles.toReversed() }))
  assert.throws(() => validateDeployment({ ...d, id: marketFor('BTC').id }))
  for (const oracles of [
    [d.oracles[0], d.oracles[0], d.oracles[2]],
    [marketFor('XLM').oracle, ...d.oracles.slice(1)],
  ]) {
    assert.throws(() => validateDeployment({ ...d, oracles }))
  }
  assert.equal(fileFor('XLM'), '.local/arena-v2-XLM.json')
  assert.throws(() => fileFor('ETH'))
})

test('two operators suffice when a third is unavailable, independently of relay order', () => {
  const feed = consensus(d, [null, vote(2), vote(0)], now)
  assert.deepEqual(
    feed.prices.map(([b]) => b),
    bars,
  )
  assert.deepEqual(feed, checkRelay(d, JSON.parse(JSON.stringify(feed)), now))
  assert.deepEqual(feed, consensus(d, [vote(0), vote(2)], now))
  const [bar, pair] = scValToNative(signedValueV2(feed.prices[2]))
  assert.deepEqual(bar.map(Number), bars[2])
  assert.deepEqual(
    pair.map(([idx]) => idx),
    [0, 2],
  )
  assert.ok(pair.every(([, bytes]) => bytes.length === 64))
  assert.deepEqual(consensus(d, [vote(2), vote(1), vote(0)], now), consensus(d, [vote(0), vote(1)], now))
  const room = { start, joined: true, seats, winners: 0 }
  assert.equal(ticket(7, room, feed, now).method, 'collect')
  assert.equal(ticket(7, room, null, start + 180 + 900).refund, true)
  assert.equal(scValToNative(nativeToScVal(d.symbol, { type: 'symbol' })), 'XLM')
})

test('the JavaScript relay produces the exact XDR entry accepted by the Soroban host', () => {
  const recent = [[480, 115470, 115470, 115470, 115470]]
  const votes = operators.map((k) => attest(d, k, recent, [], 570).feed)
  const entry = signedValueV2(consensus(d, votes, 570).prices[0])
  const fixture = new URL('../arena-v2/src/entry.xdr.hex', import.meta.url)
  assert.equal(entry.toXDR('hex'), readFileSync(fixture, 'utf8').trim())
})

test('votes bind the arena, signer, high, low, minute, open and close', () => {
  const first = vote(0)
  for (const second of [
    { ...first, index: 1 },
    vote(1, bars.map(reviseHigh)),
    { ...vote(1), id: marketFor('XLM').id },
    { ...vote(1), symbol: 'BTC' },
    { ...vote(1), prices: [[bars[0], [1]], null] },
    first,
  ]) {
    assert.deepEqual(consensus(d, [first, second], now).prices, [])
  }
  const conflict = consensus(d, [vote(0), vote(0, bars.map(reviseHigh)), vote(1)], now)
  assert.deepEqual(conflict.prices, [])
  const mixed = consensus(d, [vote(0), vote(1, bars.map(reviseHigh)), vote(2)], now)
  assert.deepEqual(
    mixed.prices.map(([bar]) => bar),
    bars,
  )
  mixed.prices[0][0] = reviseHigh(mixed.prices[0][0])
  assert.throws(() => checkRelay(d, mixed, now))
})

test('finality, operator journal and client validation reject premature or conflicting observations', () => {
  assert.throws(() => attest(d, operators[0], bars, [], now - 1))
  const { journal } = attest(d, operators[0], bars, [], now)
  assert.deepEqual(attest(d, operators[0], bars.map(reviseHigh), journal, now).feed.prices, [])
  assert.deepEqual(attest(d, operators[0], bars, journal, now).feed, vote(0))
  const quorum = consensus(d, [vote(0), vote(1)], now)
  assert.throws(() => checkRelay(d, quorum, now + 1921))
  quorum.prices[0][1].pop()
  assert.throws(() => checkRelay(d, quorum, now))
})
