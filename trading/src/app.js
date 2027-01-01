import { leaderboard } from './leaderboard.js'
import { replay } from './replay.js'
import { readHorizon } from './archived.mjs'
import xlmSamples from '../proof/arena-xlm.json'
import { createArena } from './arena.js'
import { lobby } from './arena-net.mjs'
import { marketFor, symbols } from './arena-markets.mjs'
import './style.css'
import { academy } from './academy.js'
import './academy.css'
import { priceChecks } from './price-checks.js'
import './learning.css'
import { createFriends } from './friends.js'
import './friends.css'
import './profile.css'
import {
  createIcons,
  Wallet,
  Compass,
  Menu,
  ArrowUpRight,
  Vault,
  Info,
  Users,
  ArrowLeft,
  Hand,
  X,
  ChevronRight,
  Coins,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  ArrowLeftRight,
  ExternalLink,
  Copy,
  Camera,
  Maximize,
  CircleHelp,
  Footprints,
  Gamepad2,
  GraduationCap,
  Trophy,
  Zap,
  Mouse,
  Volume2,
  VolumeX,
  UserRound,
} from 'lucide'
import { games, expected, fmt, rate } from './tables.mjs'
import deployment from './deployment.json'
import arenaSamples from '../proof/arena.json'
import samples from '../proof/testnet.json'
import { Keypair, Networks, TransactionBuilder, fund, status, invoke, receipt } from './network.mjs'
const $ = (q) => document.querySelector(q),
  dlg = $('#pop'),
  id = deployment.id
const icon = (name) => '<i data-lucide="' + name + '"></i>'
const icons = () =>
  createIcons({
    icons: {
      Wallet,
      Compass,
      Menu,
      ArrowUpRight,
      Vault,
      Info,
      Users,
      ArrowLeft,
      Hand,
      X,
      ChevronRight,
      Coins,
      ShieldCheck,
      ArrowRight,
      RefreshCw,
      ArrowLeftRight,
      ExternalLink,
      Copy,
      Camera,
      Maximize,
      CircleHelp,
      Footprints,
      Gamepad2,
      GraduationCap,
      Trophy,
      Zap,
      Mouse,
      Volume2,
      VolumeX,
      UserRound,
    },
  })
const btn = (a, t, cls = 'outline', disabled = false) =>
  '<button class="' + cls + '" data-do="' + a + '" ' + (disabled ? 'disabled' : '') + '>' + t + '</button>'
const short = (s) => s.slice(0, 6) + '…' + s.slice(-6)
const explorer = (hash, caption = short(hash)) =>
  '<a target="_blank" rel="noopener noreferrer" href="https://stellar.expert/explorer/testnet/tx/' +
  hash +
  '">' +
  caption +
  ' ↗</a>'
const url = 'https://stellar.expert/explorer/testnet/contract/' + id
// Use the vault's existing address for public round queries before a visitor connects.
const guest = id
const memoryKey = 'orbit:arena:' + id
let wallet = null,
  data = null,
  pending = false,
  page = '',
  game = 7,
  selectedMarket = 'XLM',
  buy = false,
  toastId,
  after = 'account',
  proofSet = [],
  source = '',
  request = 0
const user = () => wallet?.publicKey() || guest,
  player = () => (wallet ? data?.player : null)
const set = (q, s) => {
  const el = $(q)
  if (el) el.textContent = s
}
const toast = (s) => {
  clearTimeout(toastId)
  $('#toast').hidden = false
  set('#toast', s)
  toastId = setTimeout(() => ($('#toast').hidden = true), 4800)
}
function notice(s, err = false) {
  if (!$('#msg')) return toast(s)
  set('#msg', s)
  $('#msg').classList.toggle('error', err)
}
function errorText(err) {
  console.error(err)
  const s = String(err.message || err)
  if (s.includes('Simulation failed') || s.includes('HostError'))
    return 'Testnet rejected the request. Check your available BAY, XLM and round time, then refresh.'
  return s.slice(0, 260)
}
function top() {
  $('#account').innerHTML =
    icon(wallet ? 'coins' : 'user-round') +
    '<span><small>Stellar Testnet</small><b>' +
    (player() ? fmt(player().balance) + ' BAY' : wallet ? short(user()) : 'Get free credits') +
    '</b></span>'
  icons()
}
function modal(key, title, inner, wide = false) {
  dlg.dataset.page = key
  page = key
  dlg.className = wide ? 'wide' : ''
  dlg.innerHTML =
    '<div class="between"><div class="eyebrow">Orbit Royale · ' +
    (key === 'friends' || key === 'profile' ? 'Friends' : ['academy', 'replay'].includes(key) ? 'Learn' : 'Trading arena') +
    '</div>' +
    btn('close', icon('x'), 'close') +
    '</div><h2 id="title">' +
    title +
    '</h2>' +
    inner +
    '<div role="status" class="notice" id="msg"></div>'
  $('.close').setAttribute('aria-label', 'Close')
  if (!dlg.open) dlg.showModal()
  dlg.scrollTop = 0
  icons()
}
function close() {
  if (!pending) {
    dlg.close()
    page = ''
  }
}
dlg.oncancel = (e) => {
  if (pending) e.preventDefault()
  else page = ''
}
dlg.onclick = (e) => {
  if (e.target === dlg) {
    const b = dlg.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close()
  }
}
async function sync() {
  const prev = user(),
    seq = ++request
  const info = await status(id, prev)
  if (prev !== user() || seq !== request) return
  data = info
  top()
}
function lock(flag) {
  pending = flag
  dlg.querySelectorAll('button,input').forEach((b) => {
    if (flag) {
      b.dataset.lock = b.disabled ? '1' : '0'
      b.disabled = true
    } else if ('lock' in b.dataset) {
      b.disabled = b.dataset.lock === '1'
      delete b.dataset.lock
    }
  })
}
function connect(next = 'account') {
  after = next
  modal(
    'connect',
    'Your Testnet wallet',
    '<p>Arena BAY and this wallet are separate from the resort passkey and balance. Claim 10,000 free Testnet BAY once per address. Create a fresh Testnet account or connect your own wallet. The Academy and practice games work without one. Friendbot can fund new accounts with free test XLM. Only test assets are used.</p>' +
      btn('guest', icon('wallet') + ' Create a Testnet wallet', 'gold block') +
      btn('freighter', 'Connect Freighter / Varial', 'outline block') +
      '<div class="banner">The built-in wallet signs Testnet actions locally. Its key lives in this tab until you disconnect or close it.</div><p>Public ledger · Test fees apply · No real money. Never enter a recovery phrase here.</p>',
  )
}
async function walletSetup(method) {
  lock(true)
  try {
    notice('Connecting to Stellar Testnet…')
    let candidate
    if (method === 'guest') {
      const key = sessionStorage.getItem(memoryKey)
      candidate = key ? Keypair.fromSecret(key) : Keypair.random()
      sessionStorage.setItem(memoryKey, candidate.secret())
    } else {
      const f = await import('@stellar/freighter-api')
      const a = await f.requestAccess()
      if (!a.address) throw Error('Unlock your Stellar extension, select Testnet and allow this site.')
      const n = await f.getNetwork()
      if (n.networkPassphrase !== Networks.TESTNET)
        throw Error('Switch your wallet to Stellar Testnet first.')
      candidate = {
        publicKey: () => a.address,
        signTx: async (t) => {
          const r = await f.signTransaction(t.toXDR(), {
            address: a.address,
            networkPassphrase: Networks.TESTNET,
          })
          if (!r.signedTxXdr) throw Error('Wallet did not approve the transaction.')
          return TransactionBuilder.fromXDR(r.signedTxXdr, Networks.TESTNET)
        },
      }
    }
    notice('Checking account and requesting test XLM if needed…')
    await fund(candidate.publicKey())
    const info = await status(id, candidate.publicKey())
    wallet = candidate
    source = method
    data = info
    request++
    if (method === 'freighter') sessionStorage.removeItem(memoryKey)
    top()
    lock(false)
    if (!player()) account()
    else if (after === 'table') table()
    else if (after === 'cash') cashier()
    else account()
  } catch (e) {
    lock(false)
    notice(errorText(e), true)
  }
}
function account() {
  if (!wallet) return connect(after)
  modal(
    'account',
    'My wallet',
    '<div class="between"><div><div class="fine">Available chips</div><div class="amount">' +
      fmt(player()?.balance || 0) +
      ' BAY</div></div><div><div class="fine">Network balance</div><div class="amount">' +
      fmt(data?.xlm || 0) +
      ' XLM</div></div></div>' +
      '<p>' +
      (source === 'guest' ? 'Temporary Testnet account' : 'Extension account') +
      '</p><div class="mono">' +
      user() +
      '</div>' +
      btn('copy', icon('copy') + ' Copy address', 'link textlink') +
      '<hr>' +
      (player()
        ? btn('cash', 'Open cashier', 'gold block')
        : '<p>One free allocation per address. BAY is a public contract balance associated with this address.</p>' +
          btn('mint', icon('coins') + ' Claim 10,000 BAY', 'gold block')) +
      '<div id="arenaSeats"></div>' +
      btn('refresh', 'Refresh balances', 'outline block') +
      btn('disconnect', 'Disconnect', 'outline block') +
      '<p>Test XLM and BAY have no cash value. Testnet may reset.</p>',
  )
  const seats = $('#arenaSeats')
  if (player())
    for (const symbol of symbols)
      for (const i of [7, 8])
        lobby(user(), i, symbol)
          .then((r) => {
            if (r.joined && seats?.isConnected)
              seats.insertAdjacentHTML(
                'beforeend',
                btn(
                  'resume' + i + '-' + symbol,
                  'Return to ' + games[i][0] + ' · ' + symbol + '/USD',
                  'outline block',
                ),
              )
          })
          .catch(() => {})
}
const logKey = () => memoryKey + ':receipts:' + user()
function history() {
  try {
    return JSON.parse(localStorage.getItem(logKey()) || '[]')
      .filter((v) => typeof v.hash === 'string' && /^[a-f0-9]{64}$/.test(v.hash))
      .slice(0, 24)
  } catch {
    return []
  }
}
function remember(row) {
  try {
    localStorage.setItem(
      logKey(),
      JSON.stringify([row, ...history().filter((v) => v.hash !== row.hash)].slice(0, 24)),
    )
  } catch {}
}
async function transact(method, args = []) {
  if (!wallet) return connect()
  if (pending) return
  lock(true)
  try {
    notice('Preparing ' + method + ' on Testnet…')
    const r = await invoke(id, wallet, method, args, (hash) => {
      remember({ hash, method })
      notice('Confirming ' + short(hash) + ' on Stellar…')
    })
    remember({ ...r, method })
    let fresh = true
    try {
      await sync()
    } catch {
      fresh = false
    }
    lock(false)
    if (!fresh) {
      account()
      notice('Transaction confirmed. Refresh to get the latest balance. ' + r.hash)
      return
    }
    if (method === 'claim') {
      if (after === 'table') table()
      else if (after === 'cash') cashier()
      else {
        close()
        toast('10,000 BAY claimed on Testnet · View your receipt in Proof Center')
      }
    } else if (method === 'exchange') {
      cashier()
      $('#msg').innerHTML = 'Settled ' + fmt(Math.abs(args[0])) + ' BAY · ' + explorer(r.hash)
    }
  } catch (err) {
    lock(false)
    notice(errorText(err), true)
  }
}
function cashier() {
  if (!player()) {
    after = 'cash'
    return account()
  }
  modal(
    'cash',
    'Cashier',
    '<div class="between"><div><div class="fine">Chips</div><div class="amount">' +
      fmt(player().balance) +
      ' BAY</div></div><div><div class="fine">Testnet wallet</div><div class="amount">' +
      fmt(data.xlm) +
      ' XLM</div></div></div><hr>' +
      '<div class="group">' +
      btn('sell', 'BAY → XLM', 'pick ' + (!buy ? 'on' : '')) +
      btn('buy', 'XLM → BAY', 'pick ' + (buy ? 'on' : '')) +
      '</div>' +
      '<p><label for="quantity">Send ' +
      (buy ? 'test XLM' : 'BAY') +
      '</label></p><input id="quantity" type="number" min="' +
      (buy ? 0.001 : 1) +
      '" step="' +
      (buy ? 0.001 : 1) +
      '" value="' +
      (buy ? 1 : Math.min(1000, player().balance)) +
      '">' +
      '<div class="banner between"><span>You receive</span><strong id="estimate"></strong></div>' +
      '<p>1 test XLM = 1,000 BAY. Network fees apply. The vault transfers test XLM to the same wallet on redemption.</p>' +
      btn('swap', icon('arrow-left-right') + ' Confirm exchange', 'gold block') +
      '<hr><div class="between fine"><span>Vault reserve</span><span>' +
      fmt(data.vault) +
      ' test XLM</span></div><div class="between fine"><span>Chips and maximum open payouts</span><span>' +
      fmt(data.owed) +
      ' BAY</span></div>' +
      btn('proof', 'View Testnet receipts →', 'textlink block'),
  )
  $('#quantity').oninput = quote
  quote()
}
function quote() {
  const raw = $('#quantity').valueAsNumber * (buy ? rate : 1),
    units = Math.round(raw)
  let error = ''
  if (!Number.isSafeInteger(units) || units <= 0 || Math.abs(raw - units) > 0.00001)
    error = 'Use a positive whole number of BAY.'
  else if (buy && (units > 1000000 || units / rate >= data.xlm - 1))
    error = 'Keep a reserve for fees. Maximum 1,000 test XLM per exchange.'
  else if (!buy && units > player().balance) error = 'Insufficient BAY.'
  set('#estimate', error ? '—' : fmt(buy ? units : units / rate) + (buy ? ' BAY' : ' test XLM'))
  notice(error, true)
  $('[data-do=swap]').disabled = !!error || pending
  return error ? 0 : buy ? units : -units
}
function openAcademy() {
  academy({ modal, openPractice: () => openGame(7, 'XLM'), openReplay })
}
function openReplay() {
  replay({
    modal,
    btn,
    short,
    verifyRow(row) {
      proofSet = [row]
      verify(0)
    },
  })
}
function proof() {
  const own = wallet ? history() : []
  proofSet = [
    ...own,
    ...(xlmSamples.id === marketFor('XLM').id ? xlmSamples.calls.filter((r) => r.method === 'collect') : []),
    ...(arenaSamples.id === marketFor('BTC').id
      ? arenaSamples.calls.filter((r) => r.method === 'collect')
      : []),
    ...(samples.id === id ? samples.calls : []).filter(
      (v) => v.value?.draw || v.method === 'claim' || v.method === 'exchange',
    ),
  ]
  modal(
    'proof',
    'Proof Center',
    '<p>Sample transactions come from the original Mirage Bay Testnet contracts shared by this arena.</p>' +
      btn('replay', '▶ Replay a settled XLM match', 'gold block') +
      btn('prices', 'Inspect live prices & signatures', 'outline block') +
      '<p>Check the wallet, action and payout against Stellar Testnet. Each arena has a separate contract. Shared BAY vault · <a href="' +
      url +
      '" class="mono" target="_blank" rel="noreferrer">' +
      short(id) +
      ' ↗</a></p>' +
      '<div class="list">' +
      proofSet
        .map((x, j) => {
          const name =
            games[x.value?.game]?.[0] ||
            (x.method === 'join' || x.method === 'collect'
              ? games[x.game]?.[0] +
                ' · ' +
                (symbols.includes(x.symbol) ? x.symbol : 'BTC') +
                '/USD · ' +
                x.method
              : '') ||
            {
              claim: 'Welcome claim',
              exchange: 'Cashier',
              deal: 'Poker deal',
              enter: 'Derby ticket',
              play: 'Game',
              settle: 'Derby',
              showdown: 'Poker',
            }[x.method] ||
            'Receipt'
          return (
            (j === own.length
              ? '<h3>Recorded Testnet plays</h3>'
              : j === 0
                ? '<h3>Your transactions</h3>'
                : '') +
            btn(
              'verify' + j,
              '<strong>' + name + '</strong> <span>' + short(x.hash) + ' · Check ↗</span>',
              '',
            )
          )
        })
        .join('') +
      '</div><p>RPC history is limited. These checks verify execution and payout arithmetic. They cannot certify randomness or confidentiality.</p>',
  )
}
async function verify(j) {
  const row = proofSet[j]
  modal(
    'detail',
    'Check receipt',
    '<div class="mono">' +
      explorer(row.hash, row.hash) +
      '</div><div id="verification" class="banner">Reading Stellar Testnet…</div>' +
      (['join', 'collect'].includes(row.method)
        ? btn(row.symbol === 'XLM' ? 'prices' : 'pricesBTC', 'Inspect the live price feed', 'outline block')
        : '') +
      btn('proof', 'All receipts', 'outline block'),
  )
  const node = $('#verification')
  try {
    const live = await receipt(row.hash).catch((err) => {
      if (!row.ledger || err.message?.startsWith('Transaction failed')) throw err
      return null
    })
    const checked = live ?? (row.ledger ? await readHorizon(row) : null)
    if (!checked && samples.id === id && samples.calls.includes(row) && row.value?.draw) {
      if (expected(row.value) !== row.value.paid) throw Error('Payout mismatch in saved sample.')
      node.innerHTML =
        '<strong>Archived example · No live confirmation</strong><p>This receipt is unavailable from the RPC. Arithmetic was checked using the saved result only.</p><p>' +
        games[row.value.game][0] +
        ' · ' +
        fmt(row.value.bet) +
        ' BAY staked · ' +
        fmt(row.value.paid) +
        ' BAY returned</p><b>Payout matches the saved draw.</b>'
      return
    }
    if (!checked)
      throw Error('Pending or outside the RPC retention window. Check the explorer for archival evidence.')
    const result = checked.value
    const arena = ['join', 'collect'].includes(row.method)
    if (
      checked.contract !== (arena ? marketFor(row.symbol ?? 'BTC').id : id) ||
      checked.method !== row.method
    )
      throw Error('Contract or action mismatch.')
    if (
      arenaSamples.calls.includes(row) || xlmSamples.calls.includes(row)
        ? checked.args[0] !== row.who
        : checked.args[0] !== user() && checked.args[0] !== samples.address
    )
      throw Error('Unexpected wallet.')
    if (arena && (checked.args[1] !== row.game || checked.args[2] !== row.start))
      throw Error('Arena round mismatch.')
    if (result?.draw && expected(result) !== result.paid) throw Error('Payout mismatch.')
    if (row.ledger && (row.ledger !== checked.ledger || JSON.stringify(result) !== JSON.stringify(row.value)))
      throw Error('Recorded values differ from the ledger.')
    node.innerHTML =
      '<strong class="verified">✓ Contract call confirmed</strong><p>' +
      (live ? 'Stellar RPC' : 'Horizon archive') +
      ' · Ledger ' +
      checked.ledger +
      ' · ' +
      checked.method +
      ' · ' +
      short(checked.args[0]) +
      '</p>' +
      (result?.draw
        ? '<p>' +
          games[result.game][0] +
          ' · Draw ' +
          result.draw.join(' / ') +
          '</p><p>Stake ' +
          fmt(result.bet) +
          ' BAY · Gross payout ' +
          fmt(result.paid) +
          ' BAY</p><strong class="verified">✓ Payout matches the game rules</strong>'
        : arena
          ? games[row.game][0] +
            ' · ' +
            (row.symbol ?? 'BTC') +
            '/USD' +
            ' · ' +
            fmt(result) +
            (row.method === 'join' ? ' BAY locked' : ' BAY returned')
          : 'Returned value · ' + fmt(result)) +
      (arena
        ? '<p>Stellar confirms the contract result. One operator signs Kraken prices. Coinbase checks only the close. The receipt cannot confirm the exchange data.</p>'
        : '<p>Public Testnet execution. Randomness is outside this check.</p>')
  } catch (e) {
    node.textContent = errorText(e)
  }
}

const showArena = createArena({
  user,
  onMarket: symbol => { selectedMarket = symbol },
  wallet: () => wallet,
  player,
  modal,
  notice,
  lock,
  busy: () => pending,
  remember,
  sync,
  errorText,
  explorer,
  short,
})

function openGame(index, symbol = 'XLM') {
  if (![7, 8].includes(index) || !symbols.includes(symbol)) return close()
  game = index
  selectedMarket = symbol
  after = 'table'
  showArena(index, symbol)
}
function table() {
  openGame(game, selectedMarket)
}
dlg.addEventListener('close', () => {
  if (!dlg.open && location.hash) window.history.replaceState(null, '', location.pathname + location.search)
})
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button')
  if (!b || pending || b.disabled) return
  if (b.dataset.game !== undefined) return openGame(Number(b.dataset.game), selectedMarket)
  const a = b.dataset.do
  if (!a) return
  if (a === 'verifyReplay') return
  if (a.startsWith('verify')) return verify(Number(a.slice(6)))
  if (a.startsWith('resume')) {
    const [index, market] = a.slice(6).split('-')
    return openGame(Number(index), market)
  }
  switch (a) {
    case 'friends':
      friends.open({ game: Number(b.dataset.mode), symbol: b.dataset.market })
      break
    case 'academy':
      openAcademy()
      break
    case 'prices':
    case 'pricesBTC':
      priceChecks({ modal, btn, initial: a === 'pricesBTC' ? 'BTC' : 'XLM' })
      break
    case 'royale':
      openGame(7, 'XLM')
      break
    case 'leaders':
      leaderboard({ modal, user })
      break
    case 'replay':
      openReplay()
      break
    case 'bull':
      openGame(8)
      break
    case 'close':
      close()
      break
    case 'account':
    case 'claim':
      after = 'account'
      account()
      break
    case 'join':
      after = 'table'
      account()
      break
    case 'guest':
    case 'freighter':
      await walletSetup(a)
      break
    case 'disconnect':
      if (source === 'guest' && page !== 'forget')
        return modal(
          'forget',
          'Forget this wallet?',
          '<p>This removes the temporary Testnet key. You will lose access to this account, its BAY and any open hands in this tab.</p>' +
            btn('disconnect', 'Forget temporary wallet', 'gold block') +
            btn('account', 'Keep wallet', 'outline block'),
        )
      sessionStorage.removeItem(memoryKey)
      wallet = null
      data = null
      source = ''
      request++
      close()
      top()
      break
    case 'refresh':
      try {
        await sync()
        account()
      } catch (err) {
        notice(errorText(err), true)
      }
      break
    case 'copy':
      try {
        await navigator.clipboard.writeText(user())
        notice('Address copied')
      } catch {
        notice('Select and copy the address above.')
      }
      break
    case 'mint':
      await transact('claim')
      break
    case 'games':
      close()
      break
    case 'cash':
      cashier()
      break
    case 'buy':
    case 'sell':
      buy = a === 'buy'
      cashier()
      break
    case 'swap': {
      let value = quote()
      if (value) await transact('exchange', [value])
      break
    }
    case 'proof':
      proof()
      break
  }
})
const friends = createFriends({ modal, toast })
top()
try {
  const stored = sessionStorage.getItem(memoryKey)
  if (stored) wallet = Keypair.fromSecret(stored)
} catch {
  toast('Session storage is unavailable. Practice and replay still work.')
}
if (wallet) {
  source = 'guest'
  sync().catch(() => {
    wallet = null
    top()
    toast('Reconnect your test wallet to refresh the balance.')
  })
}
function openLink() {
  if (pending) return
  if (location.hash.startsWith('#invite=')) friends.open({ invite: location.hash.slice(8) })
  else if (location.hash === '#friends') friends.open()
  else if (location.hash === '#royale') openGame(7, 'XLM')
  else if (location.hash === '#bull') openGame(8)
  else if (location.hash === '#academy') openAcademy()
  else if (location.hash === '#prices') priceChecks({ modal, btn, initial: 'XLM' })
  else if (location.hash === '#replay') openReplay()
  else if (location.hash === '#proof') proof()
  else if (location.hash === '#leaders') leaderboard({ modal, user })
}
window.addEventListener('hashchange', openLink)
openLink()

import './hub.css'
