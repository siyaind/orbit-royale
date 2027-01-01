import './leaderboard.css'

const explorer = 'https://stellar.expert/explorer/testnet/'
const games = { 7: 'Liquidation Royale', 8: 'Bull vs Bear' }
const amount = new Intl.NumberFormat('en-US', { signDisplay: 'exceptZero' })
const short = (id) => id.slice(0, 5) + '…' + id.slice(-4)

function standingsHTML({ game, rows, rounds, skipped, latestLedger }, publicKey) {
  const hasSurvival = game === 7
  const count = rounds.length
  const incomplete = skipped ? '<p>Some receipts could not be verified. Those matches are excluded.</p>' : ''
  if (!count)
    return (
      '<p class="lb-empty">' +
      (skipped
        ? 'No verifiable settlement receipts right now. Try refreshing in a moment.'
        : 'No recent settled matches. Play a round with another wallet to get ranked.') +
      '</p>'
    )
  const me = rows.find((p) => p.who === publicKey)
  const summary =
    '<div class="lb-summary"><span>' +
    count +
    ' verified ' +
    (count === 1 ? 'match' : 'matches') +
    ' · ' +
    rows.length +
    ' wallets</span>' +
    (me ? '<strong>Your rank #' + Number(me.rank) + '</strong>' : '') +
    '</div>'
  const body = rows
    .map((p) => {
      if (!/^[GC][A-Z2-7]{55}$/.test(p.who)) throw Error('Unexpected player')
      const mine = p.who === publicKey
      const link =
        '<a target="_blank" rel="noopener noreferrer" title="' +
        p.who +
        '" href="' +
        explorer +
        (p.who[0] === 'C' ? 'contract/' : 'account/') +
        p.who +
        '">' +
        (mine ? 'You' : short(p.who)) +
        '</a>'
      return (
        '<tr' +
        (mine ? ' class="lb-mine"' : '') +
        '><td><b' +
        (p.rank === 1 ? ' class="lb-first"' : '') +
        '>' +
        Number(p.rank) +
        '</b></td><th scope="row">' +
        link +
        '</th><td>' +
        Number(p.wins) +
        '</td><td>' +
        Number(p.matches) +
        '</td><td>' +
        (hasSurvival ? Number(p.survival) : Math.round((100 * p.wins) / p.matches)) +
        '%</td><td class="' +
        (p.net > 0 ? 'mint' : p.net < 0 ? 'rose' : '') +
        '">' +
        amount.format(Number(p.net)) +
        '</td></tr>'
      )
    })
    .join('')
  const results =
    '<div class="lb-scroll"><table aria-label="Arena rankings"><thead><tr><th scope="col">#</th><th scope="col">Wallet</th><th scope="col">Wins</th><th scope="col">Played</th><th scope="col">' +
    (hasSurvival ? 'Survival' : 'Win rate') +
    '</th><th scope="col">Net BAY</th></tr></thead><tbody>' +
    body +
    '</tbody></table></div>'
  const links = rounds
    .map(({ hash, start, example }) => {
      if (!/^[0-9a-f]{64}$/.test(hash)) throw Error('Unexpected receipt')
      const date = new Date(Number(start) * 1000).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
      return (
        '<a href="' +
        explorer +
        'tx/' +
        hash +
        '" target="_blank" rel="noopener noreferrer">' +
        (example ? 'Demo match · ' : '') +
        date +
        ' ↗</a>'
      )
    })
    .join('')
  return (
    summary +
    results +
    incomplete +
    '<div class="lb-receipts"><strong>Settlement receipts</strong>' +
    links +
    '</div><p>Checked at ledger ' +
    Number(latestLedger).toLocaleString('en-US') +
    '. Net BAY includes unclaimed payouts. Wins break ties. Draws count as matches. Solo rounds and timeout refunds are excluded.' +
    (hasSurvival ? ' Survival measures how often you avoided liquidation.' : '') +
    '</p>'
  )
}

export function leaderboard({ modal, user }) {
  let game = 7,
    symbol = 'XLM',
    request
  modal(
    'leaders',
    'Arena leaderboard',
    '<section id="leaderboard"><div class="lb-filters"><div role="group" aria-label="Game"><button data-lb-game="7">Liquidation Royale</button><button data-lb-game="8">Bull vs Bear</button></div><div role="group" aria-label="Market"><button data-lb-symbol="XLM">XLM</button><button data-lb-symbol="BTC">BTC</button></div></div>' +
      '<p>Ranked by net BAY in up to four matches from the past hour. A verified demo match appears when the board is quiet.</p>' +
      '<div aria-live="polite" id="lb-results"></div><div class="lb-actions"><button class="outline" id="lb-refresh">Refresh</button><button class="gold" id="lb-play"></button></div></section>',
    true,
  )
  const root = document.getElementById('leaderboard')
  const output = root.querySelector('#lb-results')
  const refresh = root.querySelector('#lb-refresh')
  const play = root.querySelector('#lb-play')
  async function update() {
    request?.abort()
    const controller = (request = new AbortController())
    const { signal } = controller
    for (const btn of root.querySelectorAll('.lb-filters button')) {
      btn.setAttribute(
        'aria-pressed',
        String(btn.dataset.lbGame === String(game) || btn.dataset.lbSymbol === symbol),
      )
    }
    play.dataset.do = 'resume' + game + '-' + symbol
    play.textContent = 'Play ' + games[game] + ' · ' + symbol
    refresh.disabled = true
    output.setAttribute('aria-busy', 'true')
    output.innerHTML = '<p class="lb-empty">Verifying Stellar testnet receipts…</p>'
    const timer = setTimeout(() => controller.abort(), 29000)
    try {
      const res = await fetch('/leaders?symbol=' + symbol + '&game=' + game, { signal })
      if (!res.ok) throw Error()
      const data = await res.json()
      if (data.game !== game || data.symbol !== symbol) throw Error()
      if (root.isConnected && request === controller) output.innerHTML = standingsHTML(data, user())
    } catch {
      if (request === controller)
        output.innerHTML = '<p class="lb-empty">Couldn’t check testnet receipts. Refresh to try again.</p>'
    } finally {
      clearTimeout(timer)
      if (request === controller) {
        refresh.disabled = false
        output.setAttribute('aria-busy', 'false')
      }
    }
  }
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (!button || button.getAttribute('aria-pressed') === 'true') return
    if (button.dataset.lbGame) game = Number(button.dataset.lbGame)
    else if (button.dataset.lbSymbol) symbol = button.dataset.lbSymbol
    else if (button !== refresh) return
    void update()
  })
  void update()
}
