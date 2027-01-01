import { marketFor, symbols, usd } from './arena-markets.mjs'
import { inspectFeed } from './price-checks.mjs'

function panel(check, symbol) {
  const {
    bar: [t, o, h, l, c],
    reference,
    difference,
    fresh,
    signed,
    agrees,
  } = check
  const price = (n) => usd(n, symbol)
  const minute = new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ')
  const signer = marketFor(symbol).oracle
  return `<div class="between fine"><b>${minute} UTC · 1 min</b><b class="${fresh ? 'mint' : 'rose'}">${fresh ? 'Closed at last check' : 'Stale snapshot'}</b></div>
    <div class="quotes">
      <div class="ticker"><small>Kraken close</small><strong>${price(c)}</strong></div>
      <div class="ticker"><small>Coinbase close</small><strong>${reference ? price(reference) : 'Unavailable'}</strong></div>
    </div>
    <div class="priceNote">
      <div class="between"><b class="${agrees ? 'mint' : 'rose'}">${difference === null ? 'No reference' : difference.toFixed(4) + '% difference'}</b><span class="fine">1% tolerance · ${agrees ? 'Within range' : 'No match'}</span></div>
      <hr/>
      <div class="feedDetail">
        <div><span>Kraken high</span><b>${price(h)}</b></div>
        <div><span>Kraken low</span><b>${price(l)}</b></div>
        <div><span>Kraken open</span><b>${price(o)}</b></div>
        <div><span>Operator signature</span><b class="${signed ? 'mint' : 'rose'}">${signed ? '✓ Verified' : signed === null ? 'Unavailable' : 'Mismatch'}</b></div>
      </div>
    </div>
    <p class="mono">Signer · ${signer.slice(0, 9)}…${signer.slice(-8)} · Stellar Testnet</p>`
}
export function priceChecks({ modal, btn, initial }) {
  modal(
    'prices',
    'Price checks',
    '<div id="priceTabs" class="markets" role="group" aria-label="Price feed">' +
      symbols.map((s) => '<button data-price="' + s + '">' + s + '/USD</button>').join('') +
      '</div><section id="pricePanel" aria-live="polite"></section>' +
      '<p>One operator signs Kraken candles. The server compares only the close with Coinbase. The high and low decide liquidations. A valid signature identifies the signer but cannot prove the prices are accurate.</p>' +
      '<div class="replayActions">' +
      btn('refreshPrice', 'Refresh') +
      btn('replay', 'Recorded XLM match', 'gold') +
      '</div>',
  )
  const root = document.querySelector('#pricePanel')
  const tabs = document.querySelector('#priceTabs')
  let active = initial,
    request = 0
  async function refresh(symbol) {
    active = symbol
    const id = ++request
    for (const b of tabs.children) b.setAttribute('aria-pressed', b.dataset.price === symbol)
    root.textContent = 'Checking the latest completed minute…'
    try {
      const res = await fetch('/market?symbol=' + symbol + '&checks=1', {
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) throw Error('Feed offline')
      const check = inspectFeed(await res.json(), symbol)
      if (id === request) root.innerHTML = panel(check, symbol)
    } catch {
      if (id === request)
        root.textContent = 'Price checks unavailable. Refresh to try again or open the recorded match below.'
    }
  }
  tabs.onclick = (e) => {
    const s = e.target.closest('button')?.dataset.price
    if (symbols.includes(s)) refresh(s)
  }
  document.querySelector('[data-do=refreshPrice]').onclick = () => refresh(active)
  refresh(initial)
}
