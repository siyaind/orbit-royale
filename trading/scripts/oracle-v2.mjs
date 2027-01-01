import { Keypair, StrKey, nativeToScVal } from '@stellar/stellar-sdk'
import { marketFor, symbols } from '../src/arena-markets.mjs'
import { barValue, number, payload, vec } from '../src/arena-xdr.mjs'
import vault from '../src/deployment.json' with { type: 'json' }

export const seconds = () => Math.floor(Date.now() / 1000)
export function validateKeys(oracles) {
  if (
    !Array.isArray(oracles) ||
    oracles.length !== 3 ||
    !oracles.every((key) => typeof key === 'string' && StrKey.isValidEd25519PublicKey(key)) ||
    new Set(oracles).size !== 3 ||
    symbols.some((s) => oracles.includes(marketFor(s).oracle))
  ) {
    throw Error('Supply three distinct dedicated v2 public keys in committee order')
  }
}
export function validateDeployment(d) {
  if (
    d.version !== 2 ||
    !symbols.includes(d.symbol) ||
    d.vault !== vault.id ||
    !StrKey.isValidContract(d.id) ||
    d.id === vault.id ||
    symbols.some((s) => marketFor(s).id === d.id)
  ) {
    throw Error('Expected a separate v2 Testnet deployment')
  }
  validateKeys(d.oracles)
}

function validBar(bar, now) {
  if (!Array.isArray(bar) || bar.length !== 5 || !bar.every(Number.isSafeInteger)) return false
  const [ts, open, high, low, close] = bar
  return (
    ts > 0 &&
    ts % 60 === 0 &&
    now >= ts + 65 &&
    now - ts <= 1920 &&
    low > 0 &&
    high <= 0xffffffff &&
    low <= open &&
    open <= high &&
    low <= close &&
    close <= high &&
    high * 100 <= low * 110
  )
}
const signatureBytes = (bytes) =>
  Array.isArray(bytes) && bytes.length === 64 && bytes.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)

// The operator's journal preserves the first observation across restarts.
// A revised candle is withheld. A second signature is never issued for that minute.
export function attest(d, signer, bars, previous = [], now = seconds()) {
  validateDeployment(d)
  const index = d.oracles.indexOf(signer.publicKey())
  if (index < 0) throw Error('Signer is not on this committee')
  const journal = new Map(previous.filter((bar) => validBar(bar, now)).map((bar) => [bar[0], bar]))
  const prices = []
  for (const bar of bars) {
    if (!validBar(bar, now)) throw Error('Expected finalized candle')
    const seen = journal.get(bar[0])
    if (seen && seen.some((v, i) => v !== bar[i])) continue
    journal.set(bar[0], bar)
    prices.push([bar, [...signer.sign(payload(d.id, bar))]])
  }
  return { journal: [...journal.values()], feed: { id: d.id, symbol: d.symbol, index, prices } }
}

// Count each committee member once, and only on an identical complete candle.
// Ignore malformed replies or a third operator lagging behind the rest.
export function consensus(d, feeds, now = seconds()) {
  validateDeployment(d)
  const votes = new Map()
  for (const feed of feeds) {
    if (
      feed?.id !== d.id ||
      feed.symbol !== d.symbol ||
      !Array.isArray(feed.prices) ||
      feed.prices.length > 32 ||
      ![0, 1, 2].includes(feed.index)
    )
      continue
    const signer = Keypair.fromPublicKey(d.oracles[feed.index])
    for (const row of feed.prices) {
      if (!Array.isArray(row) || row.length !== 2) continue
      const [bar, sig] = row
      if (
        !validBar(bar, now) ||
        !signatureBytes(sig) ||
        !signer.verify(payload(d.id, bar), Uint8Array.from(sig))
      )
        continue
      const minute = bar[0]
      if (!votes.has(minute)) votes.set(minute, new Map())
      const bySigner = votes.get(minute)
      const old = bySigner.get(feed.index)
      // If an operator signs conflicting observations, discard both votes.
      if (old === null || (old && old.bar.some((n, i) => n !== bar[i]))) bySigner.set(feed.index, null)
      else bySigner.set(feed.index, { bar, sig })
    }
  }
  const prices = []
  for (const [, bySigner] of [...votes].sort(([a], [b]) => a - b)) {
    const groups = new Map()
    for (const [index, row] of [...bySigner].sort(([a], [b]) => a - b)) {
      if (!row) continue
      const key = row.bar.join(',')
      if (!groups.has(key)) groups.set(key, [])
      const pair = groups.get(key)
      pair.push([index, row.sig])
      if (pair.length === 2) {
        prices.push([row.bar, pair])
        break
      }
    }
  }
  return { id: d.id, symbol: d.symbol, now, prices }
}

// Clients independently verify the relay's result before constructing a transaction.
export function checkRelay(d, feed, now = seconds()) {
  if (feed?.id !== d.id || feed.symbol !== d.symbol || !Array.isArray(feed.prices) || feed.prices.length > 32)
    throw Error('Unexpected relay response')
  const perOperator = d.oracles.map((_, index) => ({ id: d.id, symbol: d.symbol, index, prices: [] }))
  for (const [bar, votes] of feed.prices) {
    if (!Array.isArray(votes) || votes.length !== 2) throw Error('Expected two votes')
    for (const [i, sig] of votes) {
      if (![0, 1, 2].includes(i)) throw Error('Invalid operator index')
      perOperator[i].prices.push([bar, sig])
    }
  }
  const verified = consensus(d, perOperator, now)
  if (verified.prices.length !== feed.prices.length) throw Error('Invalid relay quorum')
  return verified
}

export const signedValueV2 = ([bar, votes]) =>
  vec([
    barValue(bar),
    vec(votes.map(([index, sig]) => vec([number(index), nativeToScVal(Uint8Array.from(sig))]))),
  ])
