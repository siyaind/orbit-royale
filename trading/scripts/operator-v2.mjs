import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Keypair } from '@stellar/stellar-sdk'
import { marketFor } from '../src/arena-markets.mjs'
import { compare } from './market.mjs'
import { attest, seconds } from './oracle-v2.mjs'
import { deployment, readJson, serve } from './v2-service.mjs'

const d = await deployment(process.argv[2])
const signer = Keypair.fromSecret((process.env.ARENA_V2_SIGNER_SEED || '').trim())
const index = d.oracles.indexOf(signer.publicKey())
if (index < 0) throw Error('Signer is not on this committee')
const file = '.local/votes-' + d.id + '-' + index + '.json'
const { pair } = marketFor(d.symbol)
serve('/attest', process.env.PORT || 5201, async () => {
  const end = Math.floor(seconds() / 10) * 10
  const [kraken, coinbase] = await Promise.all([
    readJson('https://api.kraken.com/0/public/OHLC?pair=' + pair + '&interval=1&since=' + (end - 2190)),
    readJson(
      'https://api.exchange.coinbase.com/products/' +
        d.symbol +
        '-USD/candles?granularity=60&start=' +
        (end - 2180) +
        '&end=' +
        end,
    ),
  ])
  const now = seconds()
  const { final } = compare(kraken, coinbase, now, d.symbol)
  const previous = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  const { journal, feed } = attest(d, signer, final, previous, now)
  writeFileSync(file + '.tmp', JSON.stringify(journal), { flush: true })
  renameSync(file + '.tmp', file)
  return feed
})
