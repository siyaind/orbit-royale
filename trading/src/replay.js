import snapshot from '../proof/round-xlm.json'
import saved from '../proof/arena-xlm.json'
import { simulateShort } from './lesson.mjs'
import { leverage, standings } from './arena-rules.mjs'
import { usd } from './arena-markets.mjs'
import { fmt } from './tables.mjs'

export function replay({ modal, btn, short, verifyRow }) {
  const { bars, seats, start } = snapshot
  const outcomes = saved.calls.filter((r) => r.method === 'collect' && r.game === 7 && r.start === start)
  const open = bars[0][1]
  const time = new Date(start * 1000).toISOString()
  modal(
    'replay',
    'XLM match replay',
    '<div class="between fine"><b>Liquidation Royale · Recorded Testnet round</b><span>' +
      time.slice(0, 10) +
      ' · ' +
      time.slice(11, 16) +
      ' UTC</span></div>' +
      '<div id="recording"><div class="replaySteps" aria-label="Select a candle">' +
      bars
        .map((_, i) => '<button class="outline" data-minute="' + i + '">Minute ' + (i + 1) + '</button>')
        .join('') +
      '</div><div id="replayFrame" aria-live="polite"></div></div>' +
      '<div class="replayActions">' +
      btn('verifyReplay', 'Check winning receipt ↗', 'gold block') +
      btn('royale', 'Play XLM Royale', 'outline block') +
      '</div>',
  )
  const root = document.getElementById('recording')
  const winner = outcomes.find((r) => r.value > 0)
  root.parentElement.querySelector('[data-do=verifyReplay]').onclick = () => verifyRow(winner)
  function frame(i) {
    const [, , high, low, close] = bars[i]
    const last = i === bars.length - 1
    const change = ((close - open) * 100) / open
    const racers = standings(7, seats, bars.slice(0, i + 1))
    const explanation = last
      ? 'The high rose ' +
        (((high - open) * 100) / open).toFixed(3) +
        '% above entry. At 2,000×, a 0.05% rise liquidated the short. The long took the pool.'
      : 'XLM held at its opening price. Neither position crossed its liquidation threshold. Both traders stayed in.'
    for (const b of root.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(+b.dataset.minute === i))
    root.querySelector('#replayFrame').innerHTML =
      '<div class="ticker"><div class="between"><b>XLM / USD</b><span>2 seats · 2,000 BAY pool</span></div>' +
      '<div class="price">' +
      usd(close, 'XLM') +
      ' <span class="mint">+' +
      change.toFixed(3) +
      '%</span></div>' +
      '<div class="track"><div style="width:' +
      (100 * (i + 1)) / bars.length +
      '%"></div></div>' +
      '<div class="between"><span>Entry ' +
      usd(open, 'XLM') +
      '</span><span>Low ' +
      usd(low, 'XLM') +
      '</span><span>High ' +
      usd(high, 'XLM') +
      '</span></div><p>' +
      explanation +
      '</p>' +
      racers
        .map((s) => {
          const paid = outcomes.find((r) => r.who === s.who)?.value
          const result = s.out ? 'Liquidated' : last ? 'Winner' : 'In play'
          return (
            '<div class="between replaySeat"><b class="' +
            (s.side ? 'rose' : 'mint') +
            '">' +
            (s.side ? 'Short' : 'Long') +
            ' · ' +
            fmt(s.leverage) +
            '×<small>' +
            short(s.who) +
            '</small></b><b>' +
            result +
            '</b><b>' +
            (last ? fmt(paid) + ' BAY paid' : '1,000 BAY in') +
            '</b></div>'
          )
        })
        .join('') +
      '</div>' +
      (last
        ? '<section id="whatIf"><div class="between"><b>What if I changed the short?</b><span class="fine">Simulation only</span></div>' +
          '<div class="multipliers" role="group" aria-label="Simulate short leverage">' +
          leverage
            .map((n) => '<button class="pick" data-what="' + n + '">' + fmt(n) + '×</button>')
            .join('') +
          '</div><div id="whatIfResult"></div></section>'
        : '')
    if (last) simulate(2000)
  }
  function simulate(multiple) {
    const result = simulateShort(seats, bars, multiple)
    for (const b of root.querySelectorAll('[data-what]')) {
      const selected = Number(b.dataset.what) === multiple
      b.classList.toggle('on', selected)
      b.setAttribute('aria-pressed', selected)
    }
    const shade = result.out ? 'rose' : 'mint'
    const scale = 100 / 0.215
    root.querySelector('#whatIfResult').innerHTML =
      '<div class="between"><b class="' +
      shade +
      '">' +
      (result.out ? 'Liquidated' : 'Survives') +
      ' · +' +
      result.move.toFixed(3) +
      '%</b><b style="color:var(--gold)">Limit +' +
      result.limit.toFixed(2) +
      '%</b></div>' +
      '<div class="leverageMeter" aria-hidden="true"><div class="' +
      shade +
      '" style="width:' +
      scale * result.move +
      '%"></div><i style="left:' +
      scale * result.limit +
      '%"></i></div>' +
      '<p>' +
      (result.out
        ? 'The minute 3 high crossed the limit.'
        : 'The high stayed below the limit, but the long still had more equity.') +
      ' The receipt always shows the original 2,000× short.</p>'
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-minute]')
    if (b) frame(Number(b.dataset.minute))
    const pick = e.target.closest('[data-what]')
    if (pick) simulate(Number(pick.dataset.what))
  })
  frame(bars.length - 1)
}
