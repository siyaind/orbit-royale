import {
  rpc,
  Networks,
  Keypair,
  Account,
  Address,
  Contract,
  nativeToScVal,
  scValToNative,
  TransactionBuilder,
  Asset,
} from '@stellar/stellar-sdk'
export const rpcUrl = 'https://soroban-testnet.stellar.org'
const browser = typeof window !== 'undefined'
export const net = new rpc.Server(browser ? location.origin + '/rpc' : rpcUrl, { allowHttp: true })
export const native = Asset.native().contractId(Networks.TESTNET)
export const addr = (a) => Address.fromString(a).toScVal()
export const num = (n, type = 'i128') => nativeToScVal(type === 'u32' ? Number(n) : BigInt(n), { type })
export const wait = (n) => new Promise((resolve) => setTimeout(resolve, n))
const js = (x) =>
  JSON.parse(JSON.stringify(scValToNative(x), (_, v) => (typeof v === 'bigint' ? Number(v) : v)))
export async function fund(id) {
  try {
    await net.getAccount(id)
    return
  } catch (err) {
    if (!/account not found|not found|does not exist/i.test(String(err))) throw err
  }
  const r = await fetch((browser ? '/friendbot' : 'https://friendbot.stellar.org/') + '?addr=' + id)
  if (!r.ok && r.status !== 400) throw Error('Friendbot is unavailable. Retry in a moment.')
  for (let i = 0; i < 15; i++) {
    await wait(1100)
    try {
      await net.getAccount(id)
      return
    } catch {}
  }
  throw Error('Funding pending. Check the account before retrying.')
}
const tx = (acct, op) =>
  new TransactionBuilder(acct, { fee: '1000', networkPassphrase: Networks.TESTNET })
    .addOperation(op)
    .setTimeout(120)
    .build()
const observer = new Account(Keypair.random().publicKey(), '0')
export async function status(id, user) {
  const t = tx(observer, new Contract(id).call('status', addr(user)))
  const sim = await net.simulateTransaction(t)
  if (!sim.result) throw Error(sim.error || 'Contract is unavailable')
  const [player, xlm, vault, owed, round, race, time] = js(sim.result.retval)
  return { player, xlm: xlm / 1e7, vault: vault / 1e7, owed, round, race, time }
}
export async function receipt(hash) {
  const res = await net.getTransaction(hash)
  if (res.status === 'FAILED') throw Error('Transaction failed. ' + hash)
  if (res.status !== 'SUCCESS') return null
  const op = res.envelopeXdr?.v1?.tx.operations[0]?.body.invokeHostFunctionOp?.hostFunction.invokeContract
  return {
    hash,
    value: res.returnValue ? js(res.returnValue) : null,
    ledger: res.ledger,
    contract: op ? Address.fromScAddress(op.contractAddress).toString() : null,
    method: op ? new TextDecoder().decode(op.functionName.bytes) : null,
    args: op?.args.map(js),
  }
}
export async function send(wallet, op, pending = () => {}) {
  const a = await net.getAccount(wallet.publicKey())
  const t = await net.prepareTransaction(tx(a, op))
  let signed = t
  if (wallet.signTx) signed = await wallet.signTx(t)
  else t.sign(wallet)
  const sent = await net.sendTransaction(signed)
  if (!['PENDING', 'DUPLICATE'].includes(sent.status))
    throw Error('Submission rejected. Refresh your balance and try again. ' + sent.status)
  pending(sent.hash)
  for (let i = 0; i < 45; i++) {
    await wait(1300)
    const r = await net.getTransaction(sent.hash)
    if (r.status === 'SUCCESS')
      return { hash: sent.hash, ledger: r.ledger, value: r.returnValue ? js(r.returnValue) : null }
    if (r.status === 'FAILED') throw Error('Transaction failed. ' + sent.hash)
  }
  throw Error('Confirmation pending. Check your receipt before retrying. ' + sent.hash)
}
export function invoke(id, w, method, args = [], pending) {
  const p = addr(w.publicKey())
  const types = {
    claim: [],
    exchange: ['i128'],
    play: ['u32', 'u32', 'i128'],
    enter: ['u64', 'u32', 'i128'],
    settle: [],
    deal: [],
    showdown: ['bool'],
  }[method]
  if (!types || types.length !== args.length) throw Error('Invalid game action')
  return send(
    w,
    new Contract(id).call(
      method,
      p,
      ...args.map((n, i) => (types[i] === 'bool' ? nativeToScVal(n) : num(n, types[i]))),
    ),
    pending,
  )
}
export { Keypair, Networks, TransactionBuilder }
