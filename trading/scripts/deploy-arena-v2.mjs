import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { Address, Operation, Keypair, nativeToScVal } from '@stellar/stellar-sdk'
import { addr, native, send, status } from '../src/network.mjs'
import { vec } from '../src/arena-xdr.mjs'
import vault from '../src/deployment.json' with { type: 'json' }
import { testKey } from './keys.mjs'
import { validateKeys } from './oracle-v2.mjs'
import { deployment, fileFor } from './v2-service.mjs'

const [symbol, ...oracles] = process.argv.slice(2)
if (oracles.pop() !== '--deploy') throw Error('Testnet write requires --deploy as the last argument')
const file = fileFor(symbol)
validateKeys(oracles)
if (existsSync(file)) throw Error('Existing v2 deployment. Use a separate checkout for a new committee.')
const wasm = readFileSync('contract/target/wasm32v1-none/release/mirage_arena_v2.wasm')
const wasmHash = createHash('sha256').update(wasm).digest()
const operator = await testKey('arena-v2-deployer')
await status(vault.id, operator.publicKey())
const upload = await send(operator, Operation.uploadContractWasm({ wasm }))
console.log('Upload', upload.hash)
const launch = await send(
  operator,
  Operation.createCustomContract({
    address: Address.fromString(operator.publicKey()),
    wasmHash,
    salt: randomBytes(32),
    constructorArgs: [
      addr(vault.id),
      addr(native),
      nativeToScVal(symbol, { type: 'symbol' }),
      vec(oracles.map((k) => nativeToScVal(Keypair.fromPublicKey(k).rawPublicKey()))),
    ],
  }),
)
const d = {
  version: 2,
  symbol,
  id: launch.value,
  vault: vault.id,
  oracles,
  sha256: wasmHash.toString('hex'),
  upload: upload.hash,
  launch: launch.hash,
}
console.log(JSON.stringify(d, null, 2))
writeFileSync(file, JSON.stringify(d, null, 2) + '\n', { flag: 'wx' })
await deployment(symbol)
console.log('Verified v2 committee on Testnet')
