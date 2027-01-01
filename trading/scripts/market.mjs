// No client-provided prices. The dedicated attestation key is never funded.
import { readFileSync, existsSync } from 'node:fs'
import { Keypair } from '@stellar/stellar-sdk'
import { payload } from '../src/arena-xdr.mjs'
import { defaultMarket, marketFor, symbols } from '../src/arena-markets.mjs'
export function compare(kraken, coinbase, now, symbol = defaultMarket) {
  const { resultKey, digits } = marketFor(symbol)
  const units = (v) => Math.round(Number(v) * 10 ** digits)
  if (kraken.error?.length || !Array.isArray(kraken.result?.[resultKey]) || !Array.isArray(coinbase))
    throw Error('Unavailable')
  const rows = kraken.result[resultKey].slice(-32)
  const ref = new Map(coinbase.map((v) => [v[0], units(v[4])]))
  const bars = rows.map(([t, o, h, l, c]) => [t, units(o), units(h), units(l), units(c)])
  if (!bars.length || bars.at(-1)[0] !== Math.floor(now / 60) * 60) throw Error('Stale ' + symbol + ' market')
  const final = []
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i],
      [t, o, h, l, c] = b
    if (
      !b.every(Number.isSafeInteger) ||
      t % 60 ||
      t > now ||
      l <= 0 ||
      l > Math.min(o, c) ||
      h < Math.max(o, c) ||
      h > 0xffffffff ||
      h * 100 > l * 110 ||
      (i && t !== bars[i - 1][0] + 60)
    )
      throw Error('Invalid candle')
    const alt = ref.get(t)
    if (i < bars.length - 1 && now >= t + 65 && alt > 0 && Math.abs(alt - c) * 100 <= c) final.push(b)
  }
  return { bars, final, reference: bars.map(([t]) => [t, ref.get(t) ?? null]) }
}
let signer
const feeds = new Map(symbols.map((s) => [s, { until: 0, signed: new Map() }]))
const coinbaseUrl = (symbol, end) =>
  'https://api.exchange.coinbase.com/products/' +
  symbol +
  '-USD/candles?granularity=60&start=' +
  (end - 2180) +
  '&end=' +
  end

// Older public feeds carry signed Kraken prices but no Coinbase display data.
// Only request a separate cross-check when a visitor opens the dashboard.
async function withReference(feed, symbol) {
  if (feed.reference) return feed
  try {
    const end = Math.floor(Date.now() / 10000) * 10
    const rows = await get(coinbaseUrl(symbol, end))
    const scale = 10 ** marketFor(symbol).digits
    return { ...feed, reference: rows.map((r) => [r[0], Math.round(Number(r[4]) * scale)]) }
  } catch {
    return feed
  }
}
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9500) })
  if (!response.ok) throw Error('Price feed unavailable')
  return response.json()
}
export async function quotes(symbol = defaultMarket) {
  const d = marketFor(symbol)
  const feed = feeds.get(symbol)
  if (Date.now() < feed.until) return feed.cache
  const { signed } = feed
  feed.until = Date.now() + 6500
  feed.cache = (async () => {
    const source = 'https://api.kraken.com/0/public/OHLC?pair=' + d.pair + '&interval=1'
    if (!signer) {
      let seed = process.env.ARENA_ORACLE_SEED
      if (!seed) {
        const filename = '.local/arena-oracle.seed'
        if (process.env.VERCEL || !existsSync(filename)) {
          const remote = await get('https://mirage-bay-stellar.vercel.app/market?symbol=' + symbol)
          if (
            remote.symbol !== symbol ||
            !Array.isArray(remote.prices) ||
            Math.abs(remote.now - Date.now() / 1000) > 60
          )
            throw Error('Stale market')
          return remote
        }
        seed = readFileSync(filename, 'utf8')
      }
      if (!seed) throw Error('Missing price signer')
      signer = Keypair.fromSecret(seed.trim())
    }
    if (signer.publicKey() !== d.oracle) throw Error('Wrong signer')
    const end = Math.floor(Date.now() / 10000) * 10
    const [k, c] = await Promise.all([get(source + '&since=' + (end - 2190)), get(coinbaseUrl(symbol, end))])
    const now = Math.floor(Date.now() / 1000)
    const { bars, final, reference } = compare(k, c, now, symbol)
    for (const [t] of signed) if (t < now - 1900) signed.delete(t)
    for (const bar of final)
      if (!signed.has(bar[0])) signed.set(bar[0], [bar, [...signer.sign(payload(d.id, bar))]])
    return { symbol, now, bars, reference, prices: [...signed.values()].sort((a, b) => a[0][0] - b[0][0]) }
  })()
  return feed.cache
}
export async function marketHandler(req, res) {
  if (req.method !== 'GET') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET')
    return res.end('{}')
  }
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  const symbol = new URL(req.url, 'http://localhost').searchParams.get('symbol') ?? defaultMarket
  if (!symbols.includes(symbol)) {
    res.statusCode = 400
    res.end('{"error":"Unknown market"}')
    return
  }
  try {
    const feed = await quotes(symbol)
    const check = new URL(req.url, 'http://localhost').searchParams.has('checks')
    res.end(JSON.stringify(check ? await withReference(feed, symbol) : feed))
  } catch {
    res.statusCode = 503
    res.end('{"error":"Waiting for verified prices"}')
  }
}
