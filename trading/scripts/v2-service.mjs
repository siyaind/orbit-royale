import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { Account, Contract, Keypair, StrKey, TransactionBuilder, scValToNative } from '@stellar/stellar-sdk'
import { net, native, Networks } from '../src/network.mjs'
import { symbols } from '../src/arena-markets.mjs'
import { validateDeployment } from './oracle-v2.mjs'

export function fileFor(symbol) {
  if (!symbols.includes(symbol)) throw Error('Specify XLM or BTC')
  return '.local/arena-v2-' + symbol + '.json'
}
export async function simulate(d, method, ...args) {
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
    fee: '1000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(new Contract(d.id).call(method, ...args))
    .setTimeout(60)
    .build()
  const simulation = await net.simulateTransaction(tx)
  if (!simulation.result) throw Error('Cannot read v2 arena on Testnet')
  return scValToNative(simulation.result.retval)
}
export function checkCommittee(d, actual) {
  if (
    actual.market !== d.symbol ||
    actual.bay !== d.vault ||
    actual.xlm !== native ||
    actual.oracles.length !== 3 ||
    actual.oracles.some((bytes, i) => StrKey.encodeEd25519PublicKey(bytes) !== d.oracles[i])
  ) {
    throw Error('On-chain committee, vault or market does not match configuration')
  }
}
export async function deployment(symbol) {
  const d = JSON.parse(readFileSync(fileFor(symbol), 'utf8'))
  validateDeployment(d)
  if (d.symbol !== symbol) throw Error('Incorrect symbol')
  checkCommittee(d, await simulate(d, 'committee'))
  return d
}

export async function readJson(url, timeout = 9500) {
  const target = new URL(url)
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && target.hostname === '127.0.0.1')) {
    throw Error('Expected HTTPS or a local loopback URL')
  }
  const res = await fetch(target, { signal: AbortSignal.timeout(timeout), redirect: 'error' })
  if (!res.ok) throw Error('Feed unavailable')
  return res.json()
}

// No client-supplied prices, symbol, keys or contract IDs. A worker only serves one deployment.
export function serve(path, port, refresh) {
  let until = 0,
    running
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    if (req.method !== 'GET' || req.url !== path) {
      res.writeHead(404).end('{}')
      return
    }
    if (!running || Date.now() >= until) {
      until = Infinity
      running = Promise.resolve()
        .then(refresh)
        .finally(() => {
          until = Date.now() + 5000
        })
    }
    try {
      const result = await running
      res.end(JSON.stringify(result))
    } catch {
      res.writeHead(503).end('{"error":"Waiting for verified prices"}')
    }
  })
  server.listen(Number(port), '127.0.0.1', () =>
    console.log('Serving http://127.0.0.1:' + server.address().port + path),
  )
  return server
}
