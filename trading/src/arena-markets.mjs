import btc from './arena-deployment.json' with { type: 'json' }
import xlm from './arena-xlm-deployment.json' with { type: 'json' }
import vault from './deployment.json' with { type: 'json' }

// A candle is signed for one contract address. Each instrument must have its own arena.
const configs = {
  XLM: { ...xlm, digits: 6, pair: 'XLMUSD', resultKey: 'XXLMZUSD', practiceOpen: 120_000 },
  BTC: { ...btc, digits: 2, pair: 'XBTUSD', resultKey: 'XXBTZUSD', practiceOpen: 5_000_000 },
}
if (btc.id === xlm.id) throw Error('Markets cannot share an arena')
export const symbols = Object.keys(configs)
export const defaultMarket = symbols[0]
export function marketFor(symbol) {
  if (!symbols.includes(symbol)) throw Error('Unsupported market')
  const config = configs[symbol]
  if (config.vault !== vault.id || (config.symbol && config.symbol !== symbol))
    throw Error('Mismatched arena deployment')
  return config
}
export function usd(value, symbol) {
  const { digits } = marketFor(symbol)
  return (
    '$' +
    (value / 10 ** digits).toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  )
}
