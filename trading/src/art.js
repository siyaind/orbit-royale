import { pockets, jockeys } from './tables.mjs'
const loop = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
const box = (x, y, w, h, f, rx = 0) =>
  '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + f + '" rx="' + rx + '"/>'
const orb = (x, y, r, f) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"/>'
const path = (d, f) => '<path d="' + d + '" fill="' + f + '"/>'
const g = (transform, child) => '<g transform="' + transform + '">' + child + '</g>'
const txt = (x, y, s, c, k) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  c +
  '" font-size="' +
  k +
  '" text-anchor="middle" font-weight="bold" font-family="Georgia,serif">' +
  s +
  '</text>'
const svg = (v, html, p = 'xMidYMid meet') =>
  '<svg viewBox="' + v + '" aria-hidden="true" preserveAspectRatio="' + p + '">' + html + '</svg>'
const gold = '#ffd68b',
  ink = '#10162b',
  red = '#bf163c'
let uid = 0
function gradient(id, shades, rad = false) {
  const type = rad ? 'radialGradient' : 'linearGradient'
  return (
    '<' +
    type +
    ' id="' +
    id +
    '" ' +
    (rad ? '' : 'x2=".35" y2="1"') +
    '>' +
    shades.map((s, i) => '<stop offset="' + i / (shades.length - 1) + '" stop-color="' + s + '"/>').join('') +
    '</' +
    type +
    '>'
  )
}
function card(x, y, angle, rank, suit, c) {
  const id = 'ivory' + uid++
  return g(
    'translate(' + x + ' ' + y + ') rotate(' + angle + ')',
    gradient(id, ['#f3d7ab', '#fff9e7', '#f4ede0', '#c4a787']) +
      box(-43, -65, 96, 140, '#10061572', 8) +
      box(-46, -70, 94, 139, '#ffeabd', 8) +
      box(-45, -69, 92, 137, 'url(#' + id + ')', 8) +
      txt(-28, -41, rank, c, 24) +
      txt(-28, -24, suit, c, 19) +
      txt(1, 23, suit, c, 65) +
      g('rotate(180)', txt(-28, -41, rank, c, 24) + txt(-28, -24, suit, c, 19)),
  )
}
function die(n) {
  const id = 'ruby' + uid++
  return (
    gradient(id, ['#fff5cb', '#ff594c', '#cd0d37', '#680d33']) +
    box(-40, -36, 80, 82, '#500c25', 12) +
    box(-40, -40, 80, 80, 'url(#' + id + ')', 12) +
    box(-37, -37, 74, 74, '#b4083290', 10) +
    box(-31, -38, 58, 3, '#fff3df99', 2) +
    [
      [0, 0],
      [-21, -21],
      [21, 21],
      [21, -21],
      [-21, 21],
      [21, 0],
      [-21, 0],
    ]
      .map(([x, y], i) =>
        (i === 0 ? n % 2 : i <= n - (n % 2)) ? orb(x, y, 8, '#882332') + orb(x, y + 1, 6.5, '#fff4df') : '',
      )
      .join('')
  )
}
export const dieIcon = (n) => svg('-46 -46 92 96', die(n))
function wheel() {
  const id = 'brass' + uid++,
    metal = 'url(#' + id + ')'
  return (
    gradient(id, ['#ffdb91', '#ad5a21', '#ffe2af', '#c07129', '#7c3c20']) +
    orb(0, 0, 129, metal) +
    orb(0, 0, 124, '#66311f') +
    orb(0, 0, 119, metal) +
    orb(0, 0, 113, '#321324') +
    pockets
      .map((n, i) =>
        g(
          'rotate(' + (i * 360) / 37 + ')',
          path('M-9 -111H9L5  -68H-5Z', i === 0 ? '#198969' : i % 2 ? '#bf1b32' : '#151222') +
            txt(0, -93, n, '#fff5ce', 11) +
            box(-0.8, -89, 1.6, 22, gold),
        ),
      )
      .join('') +
    orb(0, 0, 68, metal) +
    orb(0, 0, 65, '#582129') +
    orb(0, 0, 59, metal) +
    orb(0, 0, 56, '#883629') +
    orb(0, 0, 46, '#5e2226') +
    loop(4, (i) =>
      g('rotate(' + (i * 90 + 30) + ')', box(-5, -44, 10, 45, metal, 5) + orb(0, -44, 8, metal)),
    ) +
    orb(0, 0, 21, metal) +
    orb(0, 0, 14, '#9c4925') +
    orb(0, -3, 13, metal) +
    orb(-4, -9, 3, '#fffce6')
  )
}
export const roulette = () => svg('-132 -132 264 264', wheel())
export function racer(i) {
  const c = jockeys[i],
    coat = ['#aa4525', '#ebdac2', '#3b293a', '#ba7449'][i]
  return svg(
    '0 0 155 90',
    path('M42 34Q20 24 13 44L1 50 18 48 3 59Q26 55 30 41Z', '#31202b') +
      '<g class="leg">' +
      path('M46 50L24 62 4 78 14 79 32 68 57 56Z M51 58L50 71 73 83 79 80 60 65 65 52Z', '#422233') +
      '</g><g class="leg fore">' +
      path(
        'M87 48L103 64 136 66 143 74 130 75 96 69 78 53Z M90 47L128 42 131 57 125 57 121 49 102 57Z',
        '#653226',
      ) +
      '</g>' +
      path(
        'M32 53Q26 35 47 33Q77 39 91 30L114 18 124 15 130 6 132 16 140 14 137 20 153 32 148 40 126 33 108 51Q95 65 73 56L57 55 39 62Z',
        coat,
      ) +
      path('M63 37L99 22 92 19 115 16 127 16 104 25 93 34Z', '#2e1927') +
      path('M108 36L124 21 145 30 130 27Z', '#ffc79d80') +
      orb(135, 24, 2, ink) +
      path('M57 33H85V52H60Z', c) +
      txt(71, 47, i + 1, ink, 15) +
      path('M62 32L76 25 96 42 95 49 74 34 59 36Z', ink) +
      path('M65 30L88 8 97 16 81 31Z', c) +
      path('M81 22L97 26 122 24 102 30 80 29Z', '#fff5da') +
      orb(99, 14, 7, '#df9060') +
      path('M91 11Q95 -3 106 6L112 12Z', c) +
      box(97, 11, 10, 4, ink),
    'xMidYMid meet',
  )
}
function stallion() {
  return (
    path(
      'M-12 180Q44 142 63 73L41 99 56 63 82 44 98 17 101 39 145 14 143 36 166 12 163 45 179 57 182 87 213 123 208 144 187 149 158 128 136 127Q128 164 150 198Z',
      '#23132b',
    ) +
    path('M-7 169Q54 115 65 80L38 100 89 40 138 38 84 60 48 123Z', '#58273a') +
    path(
      'M46 173 92 72 149 40 163 47 176 61 176 92 211 126 205 139 188 142 158 118 120 112 100 101 131 152 126 193Z',
      '#8d4739',
    ) +
    path('M161 48 165 74 198 115 186 116 146 65 123 57 150 42Z', '#ea8f58') +
    path('M144 37 166 14 162 51 180 59 179 82 167 57Z', '#ffcb7d') +
    path('M86 167 115 120 126 126 144 192Z M159 108 169 124 149 118 123 117 114 96Z', '#442039') +
    path('M35 160 75 75 56 89 83 50 131 28 91 55 116 51 75 86 94 79Z', '#291b31') +
    path('M143 93 153 81 164 84 157 92Z', '#140e1a') +
    orb(156, 86, 2.5, '#ffe8b0') +
    path('M96 59 106 52 169 117 188 101 193 108 164 132Z', '#33192a') +
    orb(164, 122, 8, gold) +
    orb(164, 122, 5, '#6f352e') +
    path('M161 120Q103 150 36 137Q109 160 161 125Z', gold) +
    orb(201, 125, 4, ink)
  )
}
export function cover(i) {
  const back = [
    ['#ffc870', '#c85d39', '#351629'],
    ['#7cdec6', '#116258', '#032f39'],
    ['#e17496', '#9b285e', '#391141'],
    ['#ea8058', '#94303e', '#4d1e38'],
    ['#679eea', '#28488b', '#121b43'],
    ['#fbad6d', '#c34732', '#5c1632'],
    ['#dc9ce2', '#71369a', '#271646'],
    ['#fd845b', '#8a245d', '#210e36'],
    ['#5adbc6', '#124756', '#231839'],
  ][i]
  let id = 'light' + uid++,
    art =
      gradient(id, back, true) +
      box(-80, -115, 404, 460, 'url(#' + id + ')') +
      loop(22, (j) =>
        g('translate(120 92) rotate(' + (j * 360) / 22 + ')', path('M0 0L-8 -200H8Z', '#fff1c70d')),
      ) +
      loop(43, (j) => orb((j * 131) % 241, (j * 73) % 172, 1 + (j % 4), '#fff1c72e'))
  if (i === 7 || i === 8) {
    art += loop(12, (j) => {
      const x = 10 + j * 20,
        y = 90 + Math.sin(j + 0.4) * 30 + (i === 7 ? j - 6 : 6 - j) * 6
      const col = Math.cos(j) > 0.15 ? '#ff517c' : '#43f9d3'
      return box(x, y - 41, 2, 82, col) + box(x - 5, y - 20, 12, 39, col, 2)
    })
    art +=
      orb(120, 87, 55, '#180e38') +
      orb(120, 87, 49, i === 7 ? '#ffae3b' : '#67fbdb') +
      orb(120, 87, 45, '#261634')
    if (i === 7) art += path('M125 43 90 95 116 95 106 132 151 77 125 77 139 43', '#ffcc56')
    else
      art +=
        path('M83 85 103 58 122 85 110 85 110 110 96 110 96 85', '#58f2c2') +
        path('M118 90 137 117 157 90 145 90 145 65 131 65 131 90', '#ff507b')
  }
  if (i === 0) art += orb(113, 97, 83, '#ffde9366') + stallion()
  if (i === 1)
    art +=
      card(74, 114, -24, 'J', '♣', ink) + card(117, 97, -4, 'Q', '♦', red) + card(167, 108, 17, 'K', '♠', ink)
  if (i === 2)
    art += g(
      'rotate(-9 120 105)',
      box(18, 45, 198, 126, '#63122e', 22) +
        box(16, 40, 198, 126, gold, 21) +
        box(21, 45, 188, 116, '#9a263d', 17) +
        loop(13, (j) => orb(35 + j * 13.3, 54, 4, '#fff5bc')) +
        loop(
          3,
          (j) =>
            box(28 + j * 58, 65, 57, 80, '#ffe4b6', 8) +
            box(28 + j * 58, 75, 57, 56, '#fff8dd') +
            txt(56 + j * 58, 128, '7', red, 72),
        ) +
        box(214, 54, 6, 60, gold) +
        orb(217, 53, 13, '#ef2741') +
        orb(212, 49, 5, '#ffdfbe'),
    )
  if (i === 3) art += g('translate(144 132) rotate(-14) scale(.95)', wheel() + orb(-74, -34, 9, '#fff8e9'))
  if (i === 4) art += card(87, 105, -18, '10', '♣', ink) + card(155, 110, 12, '6', '♥', red)
  if (i === 5)
    art +=
      g('translate(80 95) rotate(-25) scale(1.17)', die(5)) +
      g('translate(163 116) rotate(21) scale(1.13)', die(2))
  if (i === 6)
    art +=
      card(81, 107, -12, '9', '♥', red) +
      card(155, 103, 17, '8', '♠', ink) +
      orb(117, 133, 23, gold) +
      orb(117, 133, 20, '#8a325e') +
      txt(117, 140, 'VS', gold, 17)
  return svg('0 0 240 254', art, 'xMidYMin slice')
}
export function portrait(i) {
  const colors = [
    ['#963e36', '#ff8d56'],
    ['#d7ddee', '#ffffff'],
    ['#492630', '#bf7e45'],
    ['#c37953', '#ffd09e'],
  ][i]
  const head = stallion()
    .replaceAll('#8d4739', colors[0])
    .replaceAll('#ea8f58', colors[1])
    .replaceAll('#ffcb7d', jockeys[i])
  return svg('0 0 225 165', head, 'xMidYMin slice')
}
