import { recordPractice } from './academy.js'
import { roundLesson } from './lesson.mjs'
import { lobby, trade } from './arena-net.mjs'
import { duration, labels, leverage, practice, stake, standings, ticket } from './arena-rules.mjs'
import { games, fmt } from './tables.mjs'
import './arena.css'
import { defaultMarket, symbols, usd } from './arena-markets.mjs'
function switcher(symbol) {
  return (
    '<div class="markets" role="group" aria-label="Price market">' +
    symbols
      .map(
        (s) =>
          '<button data-arena="market' +
          s +
          '" aria-pressed="' +
          (s === symbol) +
          '"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">' +
          (s === 'BTC'
            ? '<circle cx="12" cy="12" r="11" fill="#ff9c32"/><text x="12" y="17.5" font-size="16" font-family="Arial" fill="#1d132a" text-anchor="middle" transform="rotate(12 12 12)">₿</text>'
            : '<circle cx="12" cy="12" r="11" fill="#a2f4ee"/><path d="M6.5 12a5.5 5.5 0 0 1 9-4.25M17.5 12a5.5 5.5 0 0 1-9 4.25M4 15 20 7M4 18 20 10" stroke="#1d132a" fill="none" stroke-width="1.6"/>') +
          '</svg>' +
          s +
          '/USD</button>',
      )
      .join('') +
    '</div>'
  )
}
const clock = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
const gain = (x) => (x > 0 ? '+' : '') + x.toFixed(2) + '%'
const shade = (x) => (x >= 0 ? 'mint' : 'rose')
const tag = (act, text, cls = '', disabled = false) =>
  '<button data-arena="' +
  act +
  '" class="' +
  cls +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  text +
  '</button>'
export function graph(rows, open, symbol) {
  if (!rows.length) return '<div class="noFeed">Connecting to ' + symbol + '/USD…</div>'
  const data = rows.slice(-28)
  const hi = Math.max(open, ...data.map((x) => x[2])),
    lo = Math.min(open, ...data.map((x) => x[3]))
  const y = (n) => 14 + (128 * (hi - n)) / Math.max(1, hi - lo)
  return (
    '<svg aria-label="' +
    symbol +
    '/USD candlestick chart" viewBox="0 0 510 160">' +
    [14, 46, 78, 110, 142]
      .map(
        (v, i) =>
          '<path d="M0 ' +
          v +
          'H431" stroke="#ffffff17"/><text x="440" y="' +
          (v + 4) +
          '" fill="#c9bad4" font-size="11">' +
          usd(hi - ((hi - lo) * i) / 4, symbol) +
          '</text>',
      )
      .join('') +
    '<path d="M0 ' +
    y(open) +
    'H430" stroke="#ffcf59" stroke-dasharray="4 5"/>' +
    data
      .map(([, o, h, l, c], i) => {
        const x = 8 + (i * 414) / Math.max(1, data.length - 1)
        return (
          '<g class="' +
          shade(c - o) +
          '"><path d="M' +
          x +
          ' ' +
          y(h) +
          'V' +
          y(l) +
          '" stroke="currentColor" stroke-width="1.6"/><rect x="' +
          (x - 4.7) +
          '" y="' +
          Math.min(y(o), y(c)) +
          '" height="' +
          Math.max(2, Math.abs(y(c) - y(o))) +
          '" width="9.4" rx="1" fill="currentColor"/></g>'
        )
      })
      .join('') +
    '</svg>'
  )
}
function team(g, seats) {
  const up = seats.filter((s) => s.side === 0).length
  const names = labels(g)
  return (
    '<div class="between"><b class="mint">▲ ' +
    names[0] +
    ' · ' +
    up +
    '</b><b class="rose">' +
    (seats.length - up) +
    ' · ' +
    names[1] +
    ' ▼</b></div><div class="split"><div style="width:' +
    (seats.length ? (100 * up) / seats.length : 50) +
    '%"></div></div>'
  )
}
export function createArena({
  onMarket,
  user,
  wallet,
  player,
  modal,
  notice,
  lock,
  busy,
  remember,
  sync,
  errorText,
  explorer,
  short,
}) {
  let symbol = defaultMarket,
    game,
    side = 0,
    lever = 1000,
    feed = null,
    room = null,
    seen = 0,
    demo = null,
    version = 0,
    loading = false,
    receipt = ''
  const root = () => document.querySelector('dialog[open] #market')
  const put = (id, str) => {
    const n = document.getElementById(id)
    if (n && n.rendered !== str) {
      n.innerHTML = str
      n.rendered = str
    }
  }
  const now = () => (room ? room.now + Math.floor((Date.now() - seen) / 1000) : 0)
  function open(g, next = symbol) {
    if (!symbols.includes(next)) return
    symbol = next
    onMarket(symbol)
    feed = null
    version++
    game = g
    side = 0
    lever = 1000
    room = null
    demo = null
    loading = false
    receipt = ''
    const royale = g === 7
    modal(
      'arena',
      games[g][0],
      '<div class="tabs"><button data-game="7" class="' +
        (royale ? 'active' : '') +
        '">Liquidation Royale</button><button data-game="8" class="' +
        (!royale ? 'active' : '') +
        '">Bull vs Bear</button><button data-do="academy">Academy</button><button data-do="games">Arena home</button><button data-do="leaders">Leaderboard</button><button data-do="proof">Proof Center</button><button data-do="replay" class="replayLink">▶ XLM replay</button></div>' +
        '<div id="market" class="lounge"><div><section class="ticker">' +
        switcher(symbol) +
        '<div id="quote"></div><div id="graph"></div><div id="feedline"></div><div id="myScore"></div></section><div id="pool"></div></div>' +
        '<aside><div class="between"><div class="eyebrow">Position</div><button class="textlink" data-do="account">' +
        (player() ? fmt(player().balance) + ' BAY' : 'Wallet') +
        '</button></div><div id="position"></div><div id="practice"></div><div id="entry"></div><div id="paid"></div></aside><div id="ranks"></div></div>' +
        '<details class="rules"><summary>Rules & price checks</summary><p>' +
        (royale
          ? 'Each trader starts with 1,000 virtual equity. Long gains on a rise, short on a fall. Each minute, the high or low can wipe out your equity. Last survivor wins, otherwise highest equity after three minutes wins. If all remaining traders fall in one candle they split the pool.'
          : 'Pick a team before the minute begins. A higher close pays the bulls. A lower close pays the bears. A flat close or a one-sided pool refunds everyone.') +
        ' Equal splits give leftover BAY to the earliest winning seats. Up to 20 seats. Solo rooms refund at the start. Return here to collect. Entry redeems BAY into Testnet XLM escrow in one transaction. Collection converts your share back into BAY.</p><p>UTC minutes · Kraken ' +
        symbol +
        '/USD candles checked against Coinbase closes within 1%. A single operator signs finalized candles. If nobody settles within 15 minutes of the end, the room refunds. Testnet only. Leverage is simulated. Practice uses generated prices and bots.</p></details>',
      true,
    )
    root().addEventListener('click', click)
    render()
    refresh()
  }
  async function refresh() {
    if (loading || busy() || !root() || demo) return
    loading = true
    const stamp = version
    const [s, q] = await Promise.allSettled([
      lobby(user(), game, symbol),
      fetch('/market?symbol=' + symbol, { signal: AbortSignal.timeout(12500) }).then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      }),
    ])
    if (stamp !== version) return
    loading = false
    if (!root() || busy() || demo) return
    if (s.status === 'fulfilled') {
      room = s.value
      seen = Date.now()
    } else room = null
    feed = q.status === 'fulfilled' && q.value.symbol === symbol ? q.value : null
    render()
  }
  function action() {
    if (!room || Date.now() - seen > 22000) return { wait: 'Waiting for Testnet' }
    return ticket(game, room, feed, now(), symbol)
  }
  function render() {
    if (!root() || busy()) return
    const royale = game === 7,
      cost = stake(game),
      names = labels(game),
      t = now()
    const joined = !demo && room?.joined,
      start = room?.start || 0,
      end = start + duration(game)
    const seats = demo?.seats ?? room?.seats ?? []
    const myself = joined ? seats.find((s) => s.who === user()) : demo?.seats[0]
    const pick = myself?.side ?? side,
      level = myself?.leverage ?? lever
    const steps = demo ? Math.min(demo.path.length, 1 + Math.floor((Date.now() - demo.started) / 500)) : 0
    const finished = demo && steps === demo.path.length
    const candles = demo ? demo.path.slice(0, steps) : (feed?.bars ?? [])
    const active = demo
      ? candles
      : room?.bars.length
        ? room.bars
        : candles.filter(([ts]) => ts >= start && ts < end)
    const price = active.at(-1)?.[4] ?? candles.at(-1)?.[4],
      open = active[0]?.[1] ?? candles.at(-1)?.[1]
    const countdown = demo
      ? Math.ceil((demo.path.length - steps) / 2)
      : room
        ? Math.max(0, (t < start ? start : end) - t)
        : 0
    const phase = demo
      ? finished
        ? 'Final'
        : 'Practice'
      : !room
        ? 'Syncing'
        : t < start
          ? 'Starts in'
          : t < end
            ? 'Time left'
            : 'Closed'
    put(
      'quote',
      '<div class="between"><div><small>' +
        symbol +
        ' / USD · ' +
        (demo ? 'SIMULATED' : '1 MIN') +
        '</small><div class="price">' +
        (price
          ? usd(price, symbol) +
            ' <span class="' +
            shade(price - open) +
            '">' +
            gain(100 * (price / open - 1)) +
            '</span>'
          : '—') +
        '</div></div><div class="timer"><small>' +
        phase +
        '</small><b>' +
        clock(countdown) +
        '</b></div></div>',
    )
    put('graph', graph(candles, open, symbol))
    put(
      'feedline',
      '<div class="between fine"><span>' +
        (demo
          ? 'Practice · simulated prices'
          : feed
            ? '<button class="feedButton" data-do="' +
              (symbol === 'BTC' ? 'pricesBTC' : 'prices') +
              '">Kraken · Price checks ↗</button>'
            : '<button class="feedButton" data-do="' +
              (symbol === 'BTC' ? 'pricesBTC' : 'prices') +
              '">Feed unavailable · Check prices ↗</button>') +
        '</span><span>' +
        (open ? 'Open ' + usd(open, symbol) : '') +
        '</span></div>',
    )
    put(
      'pool',
      '<div class="between"><strong>' +
        seats.length +
        '/20 ' +
        (royale ? 'traders' : 'players') +
        '</strong><b>' +
        fmt(seats.length * cost) +
        (demo ? ' practice points' : ' BAY pool') +
        '</b></div>' +
        team(game, seats),
    )
    const pos = names
      .map((n, i) =>
        tag('side' + i, (i ? '▼ ' : '▲ ') + n, (i ? 'down' : 'up') + (pick === i ? ' chosen' : ''), !!myself),
      )
      .join('')
    put(
      'position',
      '<div class="directions">' +
        pos +
        '</div>' +
        (royale
          ? '<div class="fine">Simulated leverage</div><div class="multipliers">' +
            leverage
              .map((l) => tag('lev' + l, fmt(l) + '×', 'pick ' + (l === level ? 'on' : ''), !!myself))
              .join('') +
            '</div><p>Liquidation at ' +
            (100 / level).toFixed(2) +
            '% against you. Highest surviving equity wins.</p>'
          : '<p>Will ' +
            symbol +
            ' finish above or below its opening price? The winning team splits the pool.</p>'),
    )
    const move = action()
    let cta = ''
    if (!demo) {
      cta = !player()
        ? '<button class="outline block" data-do="join">Get 10,000 free BAY · Testnet</button>'
        : !joined && player().balance < cost
          ? '<button class="gold block" data-do="cash">Open cashier</button>'
          : tag(
              'send',
              move.wait ||
                (move.refund
                  ? 'Collect refund'
                  : joined
                    ? 'Collect result'
                    : 'Enter ' + symbol + ' · ' + fmt(cost) + ' BAY'),
              'gold block',
              !!move.wait,
            )
      if (joined && t >= end && move.wait)
        cta += '<p>Refund opens in ' + clock(Math.max(0, end + 900 - t)) + ' if unsettled.</p>'
      if (joined && room.winners) cta += '<p>Result locked on Stellar</p>'
    }
    put(
      'entry',
      '<div class="between fine"><b>' +
        (demo ? 'Practice' : royale ? '3 minutes' : '60 seconds') +
        '</b><b>' +
        (demo ? 'No BAY used' : fmt(cost) + ' BAY per seat') +
        '</b></div>' +
        cta,
    )
    put(
      'practice',
      demo
        ? (finished ? tag('train', 'Play again', 'gold block') : '') +
            tag('back', 'Back to Testnet', 'outline block')
        : joined
          ? ''
          : tag('train', 'Practice with bots', player() ? 'outline block' : 'gold block') +
            '<button data-do="friends" data-mode="' +
            game +
            '" data-market="' +
            symbol +
            '" class="outline block">Play with friends</button>' +
            (!player()
              ? '<div class="practiceNote">No wallet needed · ' + (royale ? '18' : '6') + ' seconds</div>'
              : ''),
    )
    const board = standings(game, seats, active)
    const me = board.find((s) => s.who === (demo ? 'You' : user()))
    put(
      'myScore',
      me && active.length
        ? '<div class="equity"><span>You · ' +
            names[me.side] +
            '</span><strong class="' +
            shade(me.score) +
            '">' +
            (me.out
              ? 'Liquidated · Spectating'
              : royale
                ? fmt(Math.round(1000 * (1 + me.score / open))) + ' equity'
                : me.score > 0
                  ? 'Leading'
                  : me.score < 0
                    ? 'Trailing'
                    : 'Level') +
            '</strong></div>'
        : '',
    )
    if (finished) {
      if (!demo.recorded) {
        recordPractice()
        demo.recorded = true
      }
      put(
        'paid',
        '<div class="banner">Practice complete · ' +
          (me.paid ? 'You received ' + fmt(me.paid) + ' points' : 'No payout') +
          ' · No BAY used<p>' +
          roundLesson(game, me, board, active) +
          '</p>' +
          (royale
            ? '<button class="practiceTip" data-do="replay">Try the XLM what-if replay →</button>'
            : '<button class="practiceTip" data-do="academy">Try the daily challenge →</button>') +
          '</div>',
      )
    } else put('paid', receipt)
    const list = board
      .sort((a, b) => b.score - a.score)
      .map(
        (s) =>
          '<div class="rank"><b>' +
          (s === me ? 'You' : demo ? s.who : short(s.who)) +
          '</b><span class="' +
          (s.side ? 'rose' : 'mint') +
          '">' +
          names[s.side] +
          (royale ? ' ' + s.leverage + '×' : '') +
          '</span><strong>' +
          (finished
            ? fmt(s.paid) + ' pts'
            : !active.length
              ? 'Ready'
              : s.out
                ? 'Eliminated'
                : royale
                  ? fmt(Math.round(1000 * (1 + s.score / open))) + ' equity'
                  : s.score > 0
                    ? 'Ahead'
                    : s.score < 0
                      ? 'Behind'
                      : 'Flat') +
          '</strong></div>',
      )
      .join('')
    put(
      'ranks',
      list
        ? '<div class="between"><b>' +
            (demo ? 'Practice standings' : room.winners ? 'Settled positions' : 'Live positions') +
            '</b><span class="fine">' +
            (royale ? board.filter((s) => !s.out).length + ' surviving' : 'Team battle') +
            '</span></div>' +
            list
        : '',
    )
  }
  async function click(e) {
    const act = e.target.closest('button')?.dataset.arena
    if (!act || busy()) return
    if (act.startsWith('market')) {
      const selected = act.slice(6)
      if (selected !== symbol) open(game, selected)
      return
    }
    if (act.startsWith('side')) side = Number(act.slice(4))
    if (act.startsWith('lev')) lever = Number(act.slice(3))
    if (act === 'train') {
      demo = practice(game, side, lever, Math.random, symbol)
      receipt = ''
      notice('')
    }
    if (act === 'back') {
      demo = null
      room = null
      refresh()
    }
    if (act === 'send') {
      const m = action()
      if (!m.method || !wallet() || demo) return
      lock(true)
      const start = room.start
      try {
        notice('Preparing arena transaction…')
        const meta = { method: m.method, game, start, symbol }
        const r = await trade(
          wallet(),
          m.method,
          game,
          start,
          side,
          game === 7 ? lever : 1,
          m.prices,
          (hash) => {
            remember({ ...meta, hash })
            notice('Confirming on Stellar Testnet…')
          },
          symbol,
        )
        remember({ ...meta, ...r })
        receipt =
          '<div class="banner">' +
          symbol +
          '/USD · ' +
          (m.method === 'join'
            ? 'Seat confirmed · ' + fmt(r.value) + ' BAY locked'
            : 'Round settled · ' + fmt(r.value) + ' BAY returned') +
          ' · ' +
          explorer(r.hash) +
          '</div>'
        room = null
        notice('')
        try {
          await sync()
        } catch {
          notice('Confirmed. Refresh your wallet for the latest balance.')
        }
        const account = root().querySelector('[data-do=account]')
        if (account && player()) account.textContent = fmt(player().balance) + ' BAY'
      } catch (err) {
        notice(errorText(err), true)
      } finally {
        lock(false)
        refresh()
      }
    }
    render()
  }
  setInterval(refresh, 8000)
  setInterval(() => {
    if (root()) render()
  }, 500)
  return open
}
