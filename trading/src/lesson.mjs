import { leverage, standings } from './arena-rules.mjs'

export function simulateShort(seats, bars, multiple) {
  if (!leverage.includes(multiple)) throw Error('Unsupported leverage')
  const positions = seats.map((s) => (s.side ? { ...s, leverage: multiple } : s))
  const short = standings(7, positions, bars).find((s) => s.side)
  const open = bars[0][1]
  return { ...short, move: (100 * (Math.max(...bars.map((b) => b[2])) - open)) / open, limit: 100 / multiple }
}

export function roundLesson(game, me, board, bars) {
  const open = bars[0][1]
  if (game === 8) {
    const delta = bars.at(-1)[4] - open
    if (!delta) return 'The close matched the open. Both teams get their points back.'
    return (
      'The close was ' +
      (delta > 0 ? 'above' : 'below') +
      ' the open, so the ' +
      (delta > 0 ? 'bulls' : 'bears') +
      ' split the pool.'
    )
  }
  const threshold = (100 / me.leverage).toFixed(2) + '%'
  if (me.out) {
    const i = bars.findIndex(([ts]) => ts === me.eliminatedAt)
    const move = me.side ? bars[i][2] - open : open - bars[i][3]
    return (
      'At tick ' +
      (i + 1) +
      ', the ' +
      (me.side ? 'high rose ' : 'low fell ') +
      ((100 * move) / open).toFixed(3) +
      '% from entry. Your ' +
      (me.side ? 'short' : 'long') +
      ' hit its ' +
      threshold +
      ' limit.' +
      (me.paid ? ' All remaining players went out together and shared the pool.' : '')
    )
  }
  return (
    'Your position stayed inside its ' +
    threshold +
    ' limit. ' +
    (me.paid
      ? board.filter((s) => !s.out).length === 1
        ? 'You were the last survivor.'
        : 'You finished with the highest equity.'
      : 'Another survivor finished with more equity.')
  )
}
