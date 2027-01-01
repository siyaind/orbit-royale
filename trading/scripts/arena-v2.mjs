import { readFileSync } from 'node:fs'
import { Contract, Keypair } from '@stellar/stellar-sdk'
import { addr, invoke, send, status } from '../src/network.mjs'
import { leverage, ticket } from '../src/arena-rules.mjs'
import { number, vec } from '../src/arena-xdr.mjs'
import { testKey } from './keys.mjs'
import { checkRelay, signedValueV2 } from './oracle-v2.mjs'
import { deployment, readJson, simulate } from './v2-service.mjs'

const args = process.argv.slice(2)
const write = args.at(-1) === '--send'
if (write) args.pop()
const [symbol, method, account, gameText, sideText, levText] = args
const [game, side, lever] = [gameText, sideText, levText].map(Number)
if (
  !['claim', 'lobby', 'join', 'collect'].includes(method) ||
  !['a', 'b'].includes(account) ||
  (method !== 'claim' && ![7, 8].includes(game)) ||
  (method === 'join' && (![0, 1].includes(side) || !(game === 7 ? leverage.includes(lever) : lever === 1)))
) {
  throw Error('See ORACLE-V2.md for command arguments')
}
if (method !== 'lobby' && !write) throw Error('Testnet write requires --send as the last argument')
const d = await deployment(symbol)
const name = 'arena-v2-player-' + account
const wallet =
  method === 'claim'
    ? await testKey(name)
    : Keypair.fromSecret(readFileSync('.local/' + name + '.seed', 'utf8').trim())
const who = wallet.publicKey()
if (method === 'claim') {
  const { player } = await status(d.vault, who)
  console.log(who, player ?? (await invoke(d.vault, wallet, 'claim')))
} else {
  const [now, start, joined, data] = await simulate(d, 'lobby', addr(who), number(game))
  const room = { now: Number(now), start: Number(start), joined, ...data }
  if (method === 'lobby') {
    console.log(who, room)
  } else {
    if ((method === 'collect') !== joined) throw Error(joined ? 'Already seated' : 'No open seat')
    // A fixed result or a timeout refund must work even when every signer and relay is offline.
    let action = ticket(game, room, null, room.now, symbol)
    if (!action.method) {
      const relay = process.env.ARENA_V2_RELAY || 'http://127.0.0.1:5200/market'
      const feed = checkRelay(d, await readJson(relay, 18000))
      action = ticket(game, room, feed, room.now, symbol)
    }
    if (action.method !== method) throw Error(action.wait || 'Action unavailable')
    const rest =
      method === 'join'
        ? [number(side), number(lever), signedValueV2(action.prices[0])]
        : [vec(action.prices.map(signedValueV2))]
    const operation = new Contract(d.id).call(
      method,
      addr(who),
      number(game),
      number(room.start, 'u64'),
      ...rest,
    )
    console.log(who, method, await send(wallet, operation))
  }
}
