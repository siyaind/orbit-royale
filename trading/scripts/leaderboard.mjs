import { Address, Contract, rpc, scValToNative, xdr } from '@stellar/stellar-sdk'
import { marketFor, defaultMarket, symbols } from '../src/arena-markets.mjs'
import { duration, stake, standings, unmatched } from '../src/arena-rules.mjs'
import { number, vec } from '../src/arena-xdr.mjs'
import { rpcUrl } from '../src/network.mjs'
import { readHorizon } from '../src/archived.mjs'
import XLM from '../proof/arena-xlm.json' with { type: 'json' }
import BTC from '../proof/arena.json' with { type: 'json' }

const stellar = new rpc.Server(rpcUrl, { timeout: 6500 })
const cache = new Map()
const recentLimit = 4

// A settled Room changes once on the first collect. Later collectors remove their
// own seats from separate storage, without changing this immutable match record.
function roomKey(id, game, start) {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Contract(id).address().toScAddress(),
      key: vec([xdr.ScVal.scvSymbol('Round'), number(game), number(start, 'u64')]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  )
}

function collection(tx, id, hash = tx.txHash) {
  if (tx.status !== 'SUCCESS') return
  const operations = tx.envelopeXdr.v1?.tx.operations
  if (operations?.length !== 1) return
  const op = operations[0].body.invokeHostFunctionOp?.hostFunction.invokeContract
  if (
    !op ||
    Address.fromScAddress(op.contractAddress).toString() !== id ||
    new TextDecoder().decode(op.functionName.bytes) !== 'collect' ||
    op.args.length !== 4
  )
    return
  const meta = tx.resultMetaXdr
  const value = tx.returnValue || meta?.[meta.type]?.sorobanMeta?.returnValue
  if (!value) return
  return {
    contract: id,
    hash,
    ledger: tx.ledger,
    who: scValToNative(op.args[0]),
    game: scValToNative(op.args[1]),
    start: Number(scValToNative(op.args[2])),
    value: Number(scValToNative(value)),
  }
}

// Verify one successful first collection against the actual ledger record.
// Count every seat once, including players who never withdraw a losing ticket.
export function verifiedRound({ id, game, start, ledger, room }, tx) {
  const { seats, bars, winners } = room
  if (
    !tx ||
    tx.contract !== id ||
    tx.game !== game ||
    tx.start !== start ||
    tx.ledger !== ledger ||
    !/^[a-f0-9]{64}$/.test(tx.hash) ||
    !winners ||
    unmatched(game, seats) ||
    bars.length !== duration(game) / 60 ||
    bars.some(([ts], i) => Number(ts) !== start + 60 * i)
  )
    return
  const scores = standings(game, seats, bars)
  const mask = scores.reduce((m, s, i) => (s.paid ? m | (1 << i) : m), 0)
  const collector = scores.find((s) => s.who === tx.who)
  if (!collector || collector.paid !== tx.value || mask !== winners) return
  return { start, hash: tx.hash, scores }
}

export function rankRounds(game, rounds) {
  const players = new Map()
  for (const { scores } of rounds) {
    for (const { who, paid, out } of scores) {
      const p = players.get(who) || { who, matches: 0, wins: 0, net: 0, survived: 0 }
      p.matches++
      p.wins += Number(paid > stake(game))
      p.net += paid - stake(game)
      if (game === 7 && !out) p.survived++
      players.set(who, p)
    }
  }
  const rows = [...players.values()].sort(
    (a, b) => b.net - a.net || b.wins - a.wins || a.who.localeCompare(b.who),
  )
  rows.forEach((p, i) => {
    const prev = rows[i - 1]
    p.rank = p.net === prev?.net && p.wins === prev.wins ? prev.rank : i + 1
    if (game === 7) p.survival = Math.round((100 * p.survived) / p.matches)
    delete p.survived
  })
  return rows
}

async function verify(record, hint) {
  if (hint) {
    // Proof files provide discovery hints. Verify any archived payout against
    // Horizon's operation result and replay the live contract room as usual.
    const tx = await stellar.getTransaction(hint.hash)
    if (tx.status === 'NOT_FOUND' && hint.ledger < tx.oldestLedger) {
      const archived = await readHorizon(hint)
      if (archived?.method !== 'collect') return
      const [who, game, start] = archived.args
      return verifiedRound(record, { ...archived, who, game, start })
    }
    return verifiedRound(record, collection(tx, record.id, hint.hash))
  }
  // Only scan a bounded first page of the exact ledger that finalized the room.
  const { transactions } = await stellar.getTransactions({
    startLedger: record.ledger,
    pagination: { limit: 64 },
  })
  for (const tx of transactions) {
    if (tx.ledger !== record.ledger) break
    const round = verifiedRound(record, collection(tx, record.id))
    if (round) return round
  }
}

async function readBoard(symbol, game) {
  const { id } = marketFor(symbol)
  const example = { XLM, BTC }[symbol]
  const seed = example.id === id && example.calls.find((c) => c.method === 'collect' && c.game === game)
  const minute = Math.floor(Date.now() / 60000) * 60
  const starts = new Set(Array.from({ length: 60 }, (_, i) => minute - 60 * (i + 1)))
  if (seed) starts.add(seed.start)
  const times = new Map()
  const keys = [...starts].map((start) => {
    const key = roomKey(id, game, start)
    times.set(key.toXDR('base64'), start)
    return key
  })
  const { entries, latestLedger } = await stellar.getLedgerEntries(...keys)
  const rooms = []
  for (const entry of entries) {
    const start = times.get(entry.key.toXDR('base64'))
    if (!start) continue
    const room = scValToNative(entry.val.contractData.val)
    // Unmatched seats and timeouts pay a refund and have no price bars.
    if (room.winners && room.bars.length)
      rooms.push({ id, game, start, ledger: entry.lastModifiedLedgerSeq, room })
  }
  // Demo seats only appear on an otherwise quiet board.
  const recent = rooms.filter((r) => r.start !== seed?.start)
  const selected = (recent.length ? recent : rooms).sort((a, b) => b.start - a.start).slice(0, recentLimit)
  const results = await Promise.allSettled(
    selected.map((record) =>
      verify(record, seed?.start === record.start && seed.ledger === record.ledger ? seed : null),
    ),
  )
  const verified = results.map((x) => x.value).filter(Boolean)
  return {
    symbol,
    game,
    latestLedger,
    skipped: results.length - verified.length,
    rounds: verified.map(({ hash, start }) => ({ hash, start, example: start === seed?.start })),
    rows: rankRounds(game, verified),
  }
}

export async function leaders(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.statusCode = 405
    return res.end('{}')
  }
  if (req.url.length > 512) {
    res.statusCode = 414
    return res.end('{}')
  }
  const params = new URLSearchParams(req.url.split('?')[1] || '')
  const symbol = params.get('symbol') ?? defaultMarket
  const game = params.get('game') ?? '7'
  if (!symbols.includes(symbol) || !['7', '8'].includes(game)) {
    res.statusCode = 400
    return res.end('{}')
  }
  // Only four possible cache keys. Share in-flight work across visitors.
  const key = symbol + game
  let entry = cache.get(key)
  if (!entry || entry.expires < Date.now()) {
    entry = { expires: Date.now() + 20_000, promise: readBoard(symbol, Number(game)) }
    cache.set(key, entry)
  }
  try {
    const result = await entry.promise
    res.end(JSON.stringify(result))
  } catch {
    res.statusCode = 503
    res.end(JSON.stringify({ error: 'Unable to verify Stellar settlements.' }))
  }
}
