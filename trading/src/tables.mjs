export const runners = ['Ember', 'Blue Moon', 'Saffron', 'Orchid']
export const jockeys = ['#ff7761', '#7bdcf7', '#ffc955', '#cf9cfa']
export const games = [
  [
    'Midnight Derby',
    'Shared track',
    'Pick a runner. The same winner settles every ticket in a one-minute round. Gross returns range from 2× to 8× by pool share.',
    runners,
    'Enter race',
  ],
  [
    'Cipher Poker',
    'Against the house',
    'One card each from J, Q, K. Reserve 100 BAY, check for 50 or raise to 100. The house may fold to a raise. Highest card wins. Public hand on testnet.',
    [],
    'Deal a card',
  ],
  [
    'Bay Slots',
    'Three reels',
    'Three matching symbols pay 6×. One pair returns your stake. Draws are public in this build.',
    [],
    'Spin reels',
  ],
  [
    'Roulette',
    'Half wheel',
    'Pick the lower or upper half. Zero loses on both sides. Win pays 2×.',
    ['1 – 18', '19 – 36'],
    'Spin wheel',
  ],
  [
    'Blackjack',
    'Dealer on 16',
    'The dealer draws one value from 1 to 10. Predict safe or bust. Win pays 2×.',
    ['Safe · 1–5', 'Bust · 6–10'],
    'Draw card',
  ],
  [
    'Craps',
    'Lucky seven',
    'Pick under or over 7. A total of 7 returns your stake. Win pays 2×.',
    ['Under 7', 'Over 7'],
    'Roll dice',
  ],
  [
    'Baccarat',
    'Point duel',
    'Each side draws from 0 to 9. Pick the higher value. Ties return your stake. Win pays 2×.',
    ['Player', 'Banker'],
    'Deal cards',
  ],
  ['Liquidation Royale', '3 min · 20 seats', 'Last trader standing.', ['Long', 'Short'], 'Join Royale'],
  ['Bull vs Bear', '60 sec · Team battle', 'Predict the minute close.', ['Bull', 'Bear'], 'Join team'],
]
export const pockets = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22,
  18, 29, 7, 28, 12, 35, 3, 26,
]
export function expected({ game, bet, pick, draw: [a, b, c] }) {
  switch (game) {
    case 0:
      return a === pick ? bet * (b * 8 <= c ? 8 : b * 6 <= c ? 6 : b * 4 <= c ? 4 : 2) : 0
    case 1:
      return c || a > b ? 2 * bet : 0
    case 2:
      return bet * [0, 6, 1, 0][new Set([a, b, c]).size]
    case 3:
      return a && Number(a > 18) === pick ? bet * 2 : 0
    case 4:
      return Number(a > 5) === pick ? bet * 2 : 0
    case 5:
      return a + b === 7 ? bet : Number(a + b > 7) === pick ? bet * 2 : 0
    case 6:
      return a === b ? bet : Number(b > a) === pick ? bet * 2 : 0
    default:
      throw Error('Unknown game')
  }
}
export const rate = 1000
export const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 })
