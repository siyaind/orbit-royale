import { getProfileKey, openProfile, syncProfile } from './profile.js'
import { labels, leverage, stake } from './arena-rules.mjs'
import { symbols, usd } from './arena-markets.mjs'
import { graph } from './arena.js'
import { roundLesson } from './lesson.mjs'
import { games, fmt, runners, jockeys } from './tables.mjs'
import { racer } from './art.js'
import { recordPractice } from './academy.js'

const $ = (q) => document.querySelector(q)
const playerName = (text) =>
  String(text)
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .slice(0, 18)
const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')
const sessionKey = 'orbit:arena:friends:seat'
function sessionId() {
  // Browsers can copy sessionStorage from an opener into a new tab.
  // Only a refresh or history restoration should resume the old seat.
  let session
  try {
    if (['reload', 'back_forward'].includes(performance.getEntriesByType('navigation')[0]?.type)) {
      session = sessionStorage.getItem(sessionKey)
    }
    if (!session) {
      session = randomId()
      sessionStorage.setItem(sessionKey, session)
    }
  } catch {
    session ||= randomId()
  }
  return session
}
const button = (action, label, cls = 'outline', disabled = false) =>
  `<button type="button" class="${cls}" data-friend="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`
const options = (group, list, selected) =>
  `<div class="friend-picks">${list
    .map(
      ([value, label]) =>
        `<button type="button" data-friend="${group}-${value}" class="pick ${value === selected ? 'on' : ''}" aria-pressed="${value === selected}">${label}</button>`,
    )
    .join('')}</div>`
const codeFrom = (value) => {
  const code = value.trim().split('#invite=').at(-1).trim().toUpperCase()
  return /^[A-HJ-NP-Z2-9]{16}$/.test(code) ? code : ''
}

function setup(game, symbol, invite) {
  const join = `<form id="join-room" class="friend-tile">
    <label for="friend-code">Join with an invite</label>
    <div class="friend-join"><input id="friend-code" type="text" value="${invite}" placeholder="Link or room code" autocomplete="off" spellcheck="false" maxlength="512">
    <button class="outline">Join room</button></div></form>`
  const create = `<div class="friend-tile"><strong>Host a private game</strong>
    ${options(
      'game',
      [7, 8, 0].map((g) => [g, games[g][0]]),
      game,
    )}
    ${
      game === 0
        ? ''
        : options(
            'market',
            symbols.map((s) => [s, s + '/USD']),
            symbol,
          )
    }
    <p>${game === 0 ? 'Pick a runner for an eight-second race. Each player enters with 100 practice points.' : game === 7 ? 'Choose a direction and leverage. Survive the price moves for 18 seconds.' : 'Pick a side. Bulls win on a rise, bears on a fall. One round lasts 6 seconds.'}</p>
    ${button('create', 'Create room', 'gold block')}</div>`
  return (
    (invite ? join + create : create + join) +
    '<p>2–20 people · Simulated prices and points · No wallet needed. Share the invite only with your group.</p>'
  )
}

function roster(room, id) {
  const { players, board, game, phase, host } = room
  const done = phase === 'finished'
  const data = board.length
    ? [...board].sort((a, b) => (done ? b.paid - a.paid : Number(a.out) - Number(b.out) || b.score - a.score))
    : players
  const rows = data.map((p) => {
    const key = p.who || p.id
    const picked = p.side !== null
    const choice = picked
      ? (game === 0 ? runners : labels(game))[p.side] + (game === 7 ? ' · ' + fmt(p.leverage) + '×' : '')
      : 'Choosing'
    const value = done ? fmt(p.paid) + ' pts' : p.out ? 'Out' : choice
    return `<li data-player="${key}" class="${key === id ? 'mine' : ''}">
      <span>${playerName(p.name)}${key === id ? ' (you)' : ''} ${key === host ? '<small>Host</small>' : ''}</span>
      <b class="${done ? (p.paid ? 'mint' : 'fine') : !picked ? 'fine' : game === 0 ? '' : p.out || p.side ? 'rose' : 'mint'}">${value}</b></li>`
  })
  return `<div class="between"><strong>${done ? 'Final standings' : phase === 'lobby' ? 'Players' : 'Live standings'}</strong>
    <span class="fine">${data.length}/20 · ${done ? fmt(board.reduce((sum, p) => sum + p.paid, 0)) + ' pts awarded' : phase === 'playing' ? fmt(data.length * stake(game)) + ' pts entered' : players.filter((p) => p.side !== null).length + ' ready'}</span></div>
    <ul class="friend-roster">${rows.join('')}</ul>`
}

function lobby(room, id, multiple) {
  const { code, game, players, host } = room
  const me = players.find((p) => p.id === id)
  const ready = players.every((p) => p.side !== null)
  const why =
    players.length < 2
      ? 'Invite another player to begin.'
      : !ready
        ? 'Waiting for everyone to make a pick.'
        : game === 8 && players.every((p) => p.side === me.side)
          ? 'Choose at least one bull and one bear.'
          : ''
  return `<div class="friend-invite">
    <div><small>Room code</small><code id="room-code">${code}</code></div>
    ${button('copy', 'Copy invite')}</div>
    <div class="friend-tile"><b>${me.side === null ? (game === 0 ? 'Choose your runner' : 'Pick a side to get ready') : 'Ready · You can still change your pick'}</b>
    ${
      game === 0
        ? options(
            'side',
            runners.map((label, i) => [i, label + ' · ' + [37.5, 31.25, 18.75, 12.5][i] + '%']),
            me.side,
          )
        : options(
            'side',
            labels(game).map((label, i) => [i, (i ? '▼ ' : '▲ ') + label]),
            me.side,
          )
    }
    ${
      game === 7
        ? options(
            'lever',
            leverage.map((n) => [n, fmt(n) + '×']),
            me.leverage || multiple,
          )
        : ''
    }
    <p>${game === 0 ? 'Each pick uses 100 practice points. The winner pays 2× to 8× based on its share of the pool.' : game === 7 ? 'At ' + fmt(me.leverage || multiple) + '×, a ' + (100 / (me.leverage || multiple)).toFixed(2) + '% adverse move can liquidate you.' : 'An unchanged price returns the practice points.'}</p>
    ${id === host ? button('start', 'Start round', 'gold block', !!why) : ''}
    <p class="friend-status">${why || (id === host ? 'All players ready.' : 'Waiting for the host to start.')}</p></div>`
}

function match(room, id, now) {
  const { symbol, bars, game, board, phase, ends, host } = room
  const done = phase === 'finished',
    me = board.find((s) => s.who === id)
  const seconds = Math.max(0, Math.ceil((ends - now) / 1000))
  const replay = done
    ? id === host
      ? button('reset', 'Play again', 'gold block')
      : '<p>Waiting for the host to reopen the room.</p>'
    : ''
  if (game === 0) {
    const t = Math.min(1, (now - room.started) / (ends - room.started))
    const lanes = runners.map((name, i) => {
      const position = done
        ? room.winner === i
          ? 1
          : 0.82 - i * 0.03
        : t * (0.78 + 0.1 * Math.sin(i * 2 + t * 8))
      return `<div class="friend-lane" style="--silk:${jockeys[i]}"><span>${name}</span><div><i style="left:${position * 100}%">${racer(i)}</i></div></div>`
    })
    return `<div class="friend-tile"><b>${done ? runners[room.winner] + ' wins!' : seconds + 's to finish'}</b>
      <div class="friend-track">${lanes.join('')}</div>
      <p>${done ? 'Your pick was ' + runners[me.side] + '. You received ' + fmt(me.paid) + ' practice points.' : 'The race animation is illustrative. Everyone gets the same finish.'}</p>${replay}</div>`
  }
  return `<div class="friend-tile">
    <div class="between"><strong>${bars.length ? usd(bars.at(-1)[4], symbol) : 'Opening…'}</strong>
    <b class="mint">${done ? 'Round complete' : seconds + 's left'}</b></div>
    <div class="friend-chart">${bars.length ? graph(bars, bars[0][1], symbol) : ''}</div>
    ${
      done && me
        ? `<strong>You received ${fmt(me.paid)} practice points</strong>
    <p>${roundLesson(game, me, board, bars)}</p>`
        : '<p>Everyone sees the same simulated price path.</p>'
    }
    ${replay}</div>`
}

export function createFriends({ modal, toast }) {
  const session = sessionId()
  let state = null,
    game = 7,
    symbol = 'XLM',
    multiple = 1000,
    invite = '',
    wave = false,
    timer,
    scene,
    busy = false,
    lastRender = '',
    completed = '',
    queue = Promise.resolve(),
    offline = false
  const root = () => $('#pop[open] #friends')
  function report(message) {
    if (root()) $('#msg').textContent = message
    else toast(message)
  }
  function draw() {
    const el = root()
    if (!el) return
    const { room, id, name, now } = state || {}
    const current = room?.phase || 'setup'
    const html =
      `<div class="between friend-user"><span>${playerName(name || 'Guest')}</span>
      ${button('profile', 'Player profile ↗', 'textlink')}</div>` +
      (room
        ? `<div class="friend-game"><b>${games[room.game][0]}</b>${room.symbol ? ' · ' + room.symbol + '/USD' : ''} · Private practice</div>
      ${room.phase === 'lobby' ? lobby(room, id, multiple) : match(room, id, now)}
      ${roster(room, id)}
      <div class="between friend-foot"><span class="fine">Simulated · No BAY used</span>${button('leave', 'Leave room', 'textlink')}</div>`
        : setup(game, symbol, invite))
    const sig = html + current
    if (lastRender === sig) return
    const focused = el.contains(document.activeElement) ? document.activeElement : null
    const input = $('#friend-code')
    const text = input?.value
    const start = input?.selectionStart
    el.dataset.phase = current
    el.innerHTML = html
    lastRender = sig
    if (text !== undefined && $('#friend-code')) $('#friend-code').value = text
    if (focused?.dataset.friend)
      el.querySelector('[data-friend="' + focused.dataset.friend + '"]')?.focus({ preventScroll: true })
    if (focused && focused === input && $('#friend-code')) {
      $('#friend-code').focus({ preventScroll: true })
      $('#friend-code').setSelectionRange(start, start)
    }
  }
  function apply(next, action) {
    const old = state?.room
    state = next
    if (offline && root()) $('#msg').textContent = ''
    offline = false
    const { room, peers, total } = next
    $('#count').textContent = room ? total + ' in room' : total + ' online'
    $('#friends-button').classList.toggle('in-room', !!room)
    $('#offline-note').hidden = true
    scene?.visitors(peers)
    if (room?.phase !== old?.phase && root()) $('#msg').textContent = ''
    if (old && !room && action !== 'leave' && root())
      report('Room closed or seat expired. Use an invite to rejoin.')
    if (room && room.game !== 0 && room.phase === 'finished' && completed !== room.code + room.started) {
      completed = room.code + room.started
      const flag = 'orbit:arena:friends:completed'
      let saved
      try {
        saved = sessionStorage.getItem(flag)
        sessionStorage.setItem(flag, completed)
      } catch {}
      if (saved !== completed) recordPractice()
    }
    if (room && old?.phase === 'lobby' && room.phase === 'playing' && !root())
      toast('Your private round has started. Open Friends to watch.')
    if (room?.phase !== old?.phase && root()) $('#pop').scrollTop = 0
    draw()
  }
  function sync(action = 'pulse', fields = {}) {
    // A heartbeat queued before a join must never overwrite its newer response.
    const run = queue.then(async () => {
      const sendWave = wave
      const { x, z } = scene?.position || { x: 0, z: 20 }
      const response = await fetch(action === 'pulse' ? '/presence' : '/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session, action, key: getProfileKey(), x, z, wave: sendWave, ...fields }),
        signal: AbortSignal.timeout(8000),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || 'Please try again.')
      if (sendWave) wave = false
      apply(data, action)
    })
    queue = run.catch(() => {})
    return run
  }
  function schedule(delay) {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      try {
        await sync()
      } catch {
        offline = true
        $('#count').textContent = 'Offline'
        $('#offline-note').hidden = false
        scene?.visitors([])
        if (root()) report('Connection lost. Trying to reconnect…')
      }
      schedule(offline ? 8000 : document.hidden ? 4500 : state?.room?.phase === 'playing' ? 400 : state?.room ? 900 : 1400)
    }, delay)
  }
  async function command(action, fields) {
    if (busy) return
    busy = true
    if (root()) $('#msg').textContent = ''
    try {
      await sync(action, fields)
      if (action === 'join' || action === 'create') {
        invite = ''
        if (location.hash.startsWith('#invite='))
          history.replaceState(null, '', location.pathname + '#friends')
      }
      if (action === 'leave') {
        multiple = 1000
        if (root()) $('#msg').textContent = 'You left the room.'
      }
    } catch (error) {
      report(error.message)
    } finally {
      busy = false
      schedule(350)
    }
  }
  function open(settings = {}) {
    if ([0, 7, 8].includes(settings.game)) game = settings.game
    symbol = settings.symbol || symbol
    if (settings.invite !== undefined) invite = codeFrom(settings.invite)
    modal('friends', 'Play with friends', '<div id="friends"></div>')
    lastRender = ''
    draw()
    if (settings.invite !== undefined && !invite) report('Check the room code in your invite.')
    if (invite && state?.room && state.room.code !== invite) report('Leave this room to join the new invite.')
    root().onsubmit = (e) => {
      e.preventDefault()
      const code = codeFrom($('#friend-code').value)
      if (!code) return report('Paste a 16-character room code or a full invite link.')
      void command('join', { code })
    }
    root().onclick = async (e) => {
      const b = e.target.closest('[data-friend]')
      if (!b || b.disabled || busy) return
      const [action, value] = b.dataset.friend.split('-')
      const room = state?.room
      if (action === 'profile') return openProfile({ modal, toast, back: () => open() })
      if (action === 'game') game = Number(value)
      if (action === 'market') symbol = value
      if (action === 'copy' && room) {
        const url = location.origin + location.pathname + '#invite=' + room.code
        try {
          await navigator.clipboard.writeText(url)
          report('Invite copied. Anyone with this link can join the lobby.')
        } catch {
          const input = document.createElement('input')
          input.readOnly = true
          input.value = url
          input.setAttribute('aria-label', 'Invite link')
          $('#msg').replaceChildren('Copy this invite link', input)
          input.select()
        }
        return
      }
      if (action === 'create') return command('create', { game, symbol })
      if (action === 'lever' || action === 'side') {
        const me = room?.players.find((p) => p.id === state.id)
        if (!me) return
        if (action === 'lever') multiple = Number(value)
        else multiple = me.leverage || multiple
        const side = action === 'side' ? Number(value) : me.side
        if (side !== null) return command('choose', { side, leverage: multiple })
      }
      if (['start', 'reset', 'leave'].includes(action)) return command(action)
      draw()
    }
    schedule(0)
  }
  function refreshProfile() {
    if (getProfileKey()) void syncProfile().catch(() => {})
  }
  refreshProfile()
  setInterval(refreshProfile, 15000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      schedule(0)
      refreshProfile()
    }
  })
  schedule(0)
  return {
    open,
    attach(value) {
      scene = value
      schedule(0)
    },
    wave() {
      wave = true
      schedule(0)
    },
  }
}
