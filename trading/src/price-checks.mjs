import { Keypair } from '@stellar/stellar-sdk'
import { marketFor } from './arena-markets.mjs'
import { payload } from './arena-xdr.mjs'

// Validate the exact OHLC tuple displayed, even if the exchange revised it since signing.
export function inspectFeed(feed, symbol, now = Math.floor(Date.now() / 1000)) {
  const { id, oracle } = marketFor(symbol)
  if (feed.symbol !== symbol) throw Error('Wrong market')
  const bar = feed.bars.findLast(([t]) => t + 65 <= now && t + 65 <= feed.now)
  if (!bar || bar.length !== 5 || !bar.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 0xffffffff))
    throw Error('Invalid candle')
  const [t, o, h, l, c] = bar
  if (t % 60 || h < Math.max(o, c) || l > Math.min(o, c) || h * 100 > l * 110) throw Error('Invalid candle')
  const quote = feed.reference?.find(([ts]) => ts === t)?.[1]
  const reference = Number.isSafeInteger(quote) && quote > 0 ? quote : null
  const sig = feed.prices.find(([b]) => b[0] === t)?.[1]
  const signed =
    sig == null
      ? null
      : Array.isArray(sig) &&
        sig.length === 64 &&
        sig.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
        Keypair.fromPublicKey(oracle).verify(payload(id, bar), Uint8Array.from(sig))
  return {
    bar,
    reference,
    signed,
    fresh: now < t + 125 && Math.abs(feed.now - now) <= 60,
    difference: reference ? (100 * Math.abs(reference - c)) / c : null,
    agrees: !!reference && Math.abs(reference - c) * 100 <= c,
  }
}
