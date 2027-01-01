import { net, addr, send, Networks, Keypair, TransactionBuilder } from './network.mjs'
import { Account, Contract, scValToNative } from '@stellar/stellar-sdk'
import { vec, number, signedValue } from './arena-xdr.mjs'
import { defaultMarket, marketFor } from './arena-markets.mjs'
const viewer = Keypair.random().publicKey()
export async function lobby(who, game, symbol = defaultMarket) {
  const contract = new Contract(marketFor(symbol).id)
  const tx = new TransactionBuilder(new Account(viewer, '0'), {
    fee: '1000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(contract.call('lobby', addr(who), number(game)))
    .setTimeout(60)
    .build()
  const sim = await net.simulateTransaction(tx)
  if (!sim.result) throw Error('Arena unavailable')
  const [now, start, joined, room] = JSON.parse(
    JSON.stringify(scValToNative(sim.result.retval), (_, v) => (typeof v === 'bigint' ? Number(v) : v)),
  )
  return { now, start, joined, ...room }
}
export function trade(wallet, method, game, start, side, lever, prices, pending, symbol = defaultMarket) {
  const contract = new Contract(marketFor(symbol).id)
  const rest =
    method === 'join' ? [number(side), number(lever), signedValue(prices[0])] : [vec(prices.map(signedValue))]
  return send(
    wallet,
    contract.call(method, addr(wallet.publicKey()), number(game), number(start, 'u64'), ...rest),
    pending,
  )
}
