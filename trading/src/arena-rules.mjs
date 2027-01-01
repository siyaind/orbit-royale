import { defaultMarket, marketFor } from './arena-markets.mjs'
export const leverage = [500, 1000, 2000, 5000]
export const stake = (g) => (g === 7 ? 1000 : 100)
export const duration = (g) => (g === 7 ? 180 : 60)
export const labels = (g) => (g === 7 ? ['Long', 'Short'] : ['Bull', 'Bear'])
export const unmatched = (g, seats) =>
  seats.length < 2 || (g === 8 && seats.every((s) => s.side === seats[0].side))
export function standings(g, seats, bars) {
  const racers = seats.map((s) => ({ ...s, score: 0, out: false, paid: 0 }))
  if (!racers.length || !bars.length) return racers
  const open = bars[0][1]
  let leaders = []
  for (const [ts, , h, l, c] of bars) {
    const live = racers.filter((s) => !s.out)
    for (const s of live) {
      s.score = (c - open) * s.leverage * (s.side ? -1 : 1)
      if (g === 7 && (s.side ? h - open : open - l) * s.leverage >= open) {
        s.out = true
        s.eliminatedAt = ts
        s.score = -open
      }
    }
    const survivors = live.filter((s) => !s.out)
    if (!survivors.length) {
      leaders = live
      break
    }
    const best = Math.max(...survivors.map((s) => s.score))
    leaders = survivors.filter((s) => s.score === best)
    if (survivors.length === 1) break
  }
  const pool = stake(g) * seats.length
  leaders.forEach((s, i) => (s.paid = Math.floor(pool / leaders.length) + Number(i < pool % leaders.length)))
  return racers
}
export function ticket(g, room, feed, now, symbol = defaultMarket) {
  const { seats, start, joined, winners } = room
  const end = start + duration(g)
  const prices = feed?.symbol && feed.symbol !== symbol ? [] : feed?.prices || [],
    recent = prices.filter(([[ts]]) => ts + 60 <= now && ts + 165 > now).at(-1)
  if (!joined) {
    if (seats.length >= 20) return { wait: 'Room full' }
    if (now >= start - 7) return { wait: 'Next room opening…' }
    return recent ? { method: 'join', prices: [recent] } : { wait: 'Waiting for verified prices' }
  }
  if (winners) return { method: 'collect', prices: [] }
  if (now >= start && (unmatched(g, seats) || now >= end + 900))
    return { method: 'collect', refund: true, prices: [] }
  if (now < end) return { wait: now < start ? 'Seat secured' : 'Watching ' + symbol + '/USD' }
  const exact = prices.filter(([[ts]]) => ts >= start && ts < end)
  if (exact.length !== duration(g) / 60 || exact.some(([[ts]], i) => ts !== start + 60 * i))
    return { wait: 'Awaiting final prices' }
  return { method: 'collect', prices: exact }
}
export function practice(g, side, lever, random = Math.random, symbol = defaultMarket) {
  const seats = Array.from({ length: g === 7 ? 19 : 9 }, (_, i) => ({
    who: 'Bot ' + (i + 1),
    side: i % 2,
    leverage: g === 7 ? leverage[Math.floor(random() * 4)] : 1,
  }))
  seats.unshift({ who: 'You', side, leverage: g === 7 ? lever : 1 })
  return { seats, path: practicePath(g, random, symbol), started: Date.now() }
}
export function practicePath(g, random = Math.random, symbol = defaultMarket) {
  const path = []
  const { practiceOpen } = marketFor(symbol)
  let c = practiceOpen
  for (let i = 0; i < duration(g) / 5; i++) {
    const o = c
    c += Math.round(practiceOpen * 0.00029 * (random() - 0.5))
    path.push([
      i,
      o,
      Math.max(c, o) + Math.round(random() * practiceOpen * 0.000024),
      Math.min(c, o) - Math.round(random() * practiceOpen * 0.000024),
      c,
    ])
  }
  return path
}
