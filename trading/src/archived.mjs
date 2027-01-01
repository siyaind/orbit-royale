import {
  Address,
  hash,
  nativeToScVal,
  Networks,
  scValToNative,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'
import { addr, native, num } from './network.mjs'
import vault from './deployment.json' with { type: 'json' }

const hex = (bytes) => Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('')

// Horizon retains envelopes and operation results beyond RPC's rolling window.
// A successful invocation commits to its exact return value and contract events.
// Re-encode the saved result using the Rust contract's field types to check that commitment.
function encodeReturn({ method, value }) {
  if (method === 'enter') return num(value, 'u64')
  if (method === 'deal') return num(value, 'u32')
  if (!['play', 'showdown', 'settle'].includes(method)) return num(value)
  const fields = Object.keys(value)
    .sort()
    .map((key) => {
      const val =
        key === 'draw'
          ? xdr.ScVal.scvVec(value.draw.map((v) => num(v, 'u32')))
          : num(value[key], ['pick', 'game'].includes(key) ? 'u32' : 'i128')
      return new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val })
    })
  return xdr.ScVal.scvMap(fields)
}

function transfer(from, to, bay) {
  const topics = [xdr.ScVal.scvSymbol('transfer'), addr(from), addr(to), nativeToScVal('native')]
  return new xdr.ContractEvent({
    ext: xdr.ExtensionPoint.v0(),
    contractId: Address.fromString(native).toScAddress().contractId,
    type: xdr.ContractEventType.contract,
    body: xdr.ContractEventBody.v0(new xdr.ContractEventV0({ topics, data: num(BigInt(bay) * 10000n) })),
  })
}

function expectedEvents({ method, args, contract, value }) {
  const [who, amount] = args
  if (method === 'exchange')
    return [amount > 0 ? transfer(who, vault.id, amount) : transfer(vault.id, who, -amount)]
  if (method === 'join') return [transfer(vault.id, who, value), transfer(who, contract, value)]
  if (method === 'collect' && value > 0)
    return [transfer(contract, who, value), transfer(who, vault.id, value)]
  return []
}

export function horizonReceipt(record, call) {
  if (record.successful !== true) throw Error('Horizon transaction failed')
  const tx = TransactionBuilder.fromXDR(record.envelope_xdr, Networks.TESTNET)
  if (record.hash !== call.hash || hex(tx.hash()) !== call.hash) throw Error('Envelope hash mismatch')
  if (tx.operations.length !== 1) throw Error('Expected a single contract invocation')
  const op = tx.operations[0].func.invokeContract
  const actual = {
    hash: record.hash,
    ledger: record.ledger,
    contract: Address.fromScAddress(op.contractAddress).toString(),
    method: new TextDecoder().decode(op.functionName.bytes),
    args: op.args.map((v) =>
      JSON.parse(JSON.stringify(scValToNative(v), (_, n) => (typeof n === 'bigint' ? Number(n) : n))),
    ),
    value: call.value,
  }
  const result = xdr.TransactionResult.fromXDR(record.result_xdr, 'base64')
  const commitment = result.result.results[0].tr.invokeHostFunctionResult.success.value
  const preimage = new xdr.InvokeHostFunctionSuccessPreImage({
    returnValue: encodeReturn(actual),
    events: expectedEvents(actual),
  })
  if (hex(hash(preimage.toXDR())) !== hex(commitment))
    throw Error('Horizon return value or XLM transfer mismatch')
  return actual
}

export async function readHorizon(call) {
  if (!/^[0-9a-f]{64}$/.test(call.hash)) throw Error('Invalid transaction hash')
  const response = await fetch('https://horizon-testnet.stellar.org/transactions/' + call.hash, {
    signal: AbortSignal.timeout(15000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw Error('Horizon HTTP ' + response.status)
  return horizonReceipt(await response.json(), call)
}
