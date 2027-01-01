import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { Keypair, fund, net, Networks } from '../src/network.mjs'
export async function testKey(name) {
  if ((await net.getNetwork()).passphrase !== Networks.TESTNET) throw Error('Expected Testnet')
  mkdirSync('.local', { recursive: true })
  const file = '.local/' + name + '.seed'
  if (!existsSync(file)) writeFileSync(file, Keypair.random().secret(), { mode: 0o600, flag: 'wx' })
  const key = Keypair.fromSecret(readFileSync(file, 'utf8').trim())
  await fund(key.publicKey())
  return key
}
