import { leverage } from './arena-rules.mjs'
import { activeProfile, getProfileKey, queueActivity, resetProfile } from './profile.js'

// Price moves use integer basis points. Equality is a liquidation in Royale.
export const before = { side: 'Short', move: 8, choices: [1000, 2000], scale: 10 }
export const after = { side: 'Long', move: 3, choices: [1000, 5000], recovers: true }
export const liquidated = (move, multiple) => move * multiple >= 10_000
const limit = (multiple) => 10_000 / multiple
const percent = (move) => (move / 100).toFixed(2) + '%'
const label = (multiple) => multiple.toLocaleString('en-US') + '×'
const utcDay = () => Math.floor(Date.now() / 86_400_000)

// Everyone sees the same exercise for one UTC day. No price feed is needed.
export function dailyCase(day) {
  const multiple = leverage[(day * 3 + Math.floor(day / 4)) % leverage.length]
  const distance = [-1, 2, 0, -2, 1, -3, 3][(day * 5) % 7]
  return {
    side: day % 2 ? 'Long' : 'Short',
    move: Math.max(1, limit(multiple) + distance),
    multiple,
    recovers: day % 3 === 0,
  }
}

const key = 'orbit:arena:academy:v1'
let fallback = false
let memory = {}
let failedProfileSave = false

function load() {
  const profile = activeProfile()
  if (profile) {
    const stats = profile.stats
    for (const { event, correct, day } of profile.pending) applyActivity(stats, event, correct, day)
    return stats
  }
  if (fallback) return memory
  try {
    const saved = JSON.parse(localStorage.getItem(key)) || {}
    const clean = {}
    for (const field of [
      'firstDay',
      'lastDay',
      'dailyDay',
      'days',
      'practice',
      'daily',
      'correct',
      'lessons',
    ]) {
      if (Number.isSafeInteger(saved[field]) && saved[field] >= 0) clean[field] = saved[field]
    }
    for (const field of ['pre', 'post', 'dailyResult', 'dayOne']) {
      if (typeof saved[field] === 'boolean') clean[field] = saved[field]
    }
    return clean
  } catch {
    fallback = true
    return memory
  }
}

// Store only activity totals, first answers and day boundaries. Opening the
// Academy (or refreshing it) never counts as learning or a return.
function applyActivity(stats, event, correct, day) {
  if (event === 'daily' && stats.dailyDay === day) return stats
  if (event === 'pre') stats.pre ??= correct
  if (event === 'post') {
    stats.post ??= correct
    stats.lessons = (stats.lessons || 0) + 1
  }
  if (event === 'daily') {
    stats.daily = (stats.daily || 0) + 1
    stats.correct = (stats.correct || 0) + Number(correct)
    stats.dailyDay = day
    stats.dailyResult = correct
  }
  if (event === 'practice') stats.practice = (stats.practice || 0) + 1
  stats.firstDay ??= day
  if (stats.lastDay === undefined || day > stats.lastDay) {
    stats.days = (stats.days || 0) + 1
    stats.lastDay = day
  }
  if (day === stats.firstDay + 1) stats.dayOne = true
  return stats
}

export function record(event, correct, day = utcDay()) {
  const stats = load()
  if (event === 'daily' && stats.dailyDay === day) return stats
  applyActivity(stats, event, correct, day)
  if (getProfileKey()) {
    try {
      queueActivity(event, correct, day)
      failedProfileSave = false
    } catch {
      failedProfileSave = true
    }
  } else save(stats)
  return stats
}

function save(stats) {
  memory = stats
  if (fallback) return
  try {
    if (Object.keys(stats).length) localStorage.setItem(key, JSON.stringify(stats))
    else localStorage.removeItem(key)
  } catch {
    fallback = true
  }
}

export function recordPractice() {
  record('practice')
}

const grade = (value) => (value === undefined ? 'Pending' : value ? 'Correct' : 'Incorrect')
export function summary(stats, day = utcDay(), linked = false) {
  const windowClosed = stats.firstDay !== undefined && day > stats.firstDay + 1
  const returning = stats.dayOne ? 'Yes' : windowClosed ? 'No' : 'Pending'
  return [
    'Orbit Royale · Trading Academy · ' + (linked ? 'One profile' : 'One browser'),
    'First answers · Before ' + grade(stats.pre) + ' · After ' + grade(stats.post),
    'Lessons completed · ' + (stats.lessons || 0),
    'Daily challenges · ' + (stats.correct || 0) + '/' + (stats.daily || 0) + ' correct',
    'Practice matches finished · ' + (stats.practice || 0),
    'Active UTC days · ' + (stats.days || 0),
    'Active the next UTC day · ' + returning,
  ].join('\n')
}

const button = (action, text, cls = 'outline', pressed) =>
  '<button type="button" data-academy="' +
  action +
  '" class="' +
  cls +
  '"' +
  (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') +
  '>' +
  text +
  '</button>'

function chart({ side, move, recovers, scale = 0 }, multiple) {
  const up = side === 'Short'
  // Keep the same price path in place when comparing the two opening choices.
  const max = Math.max(move, multiple ? limit(multiple) : 0, scale)
  const y = (n) => (up ? 94 - (81 * n) / max : 13 + (81 * n) / max)
  const values = [0, 0.05, 0.03, 0.17, 0.23, 0.21, 0.39, 0.34, 0.49, 0.57, 0.51, 0.67, 0.82, 0.79, 1]
  if (recovers) values.push(0.64, 0.39, 0.42, 0.05, 0)
  const x = (i) => (400 * i) / (values.length - 1)
  const points = values.map((v, i) => x(i) + ',' + y(v * move)).join(' ')
  const threshold = multiple && y(limit(multiple))
  return `<div class="academy-plot ${up ? '' : 'academy-down'}">
    <div class="between"><b>XLM / USD · Simulation</b><strong>${up ? 'High +' : 'Low −'}${percent(move)}</strong></div>
    <svg viewBox="0 0 400 107" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="academy-gradient" x2="0" y1="${up ? 0 : 1}" y2="${up ? 1 : 0}">
        <stop stop-color="currentColor" stop-opacity=".3"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/>
      </linearGradient></defs>
      <path d="M0 13H400 M0 40H400 M0 67H400 M0 94H400 M80 0V107 M160 0V107 M240 0V107 M320 0V107" stroke="#ffffff15"/>
      <polygon points="${points} 400,${y(0)} 0,${y(0)}" fill="url(#academy-gradient)"/>
      <polyline points="${points}" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linejoin="round"/>
      ${multiple ? `<path d="M0 ${threshold}H400" stroke="var(--gold)" stroke-width="2" stroke-dasharray="6 4"/>` : ''}
      <circle cx="${x(values.indexOf(1))}" cy="${y(move)}" r="6" fill="currentColor" opacity=".22"/>
      <circle cx="${x(values.indexOf(1))}" cy="${y(move)}" r="2.5" fill="currentColor"/>
    </svg>
    <div class="between"><span>Entry</span>${
      multiple
        ? '<b class="academy-limit">' + label(multiple) + ' limit · ' + percent(limit(multiple)) + '</b>'
        : '<span>' + (recovers ? 'Back to entry' : 'One minute') + '</span>'
    }</div>
  </div>`
}

function prompt(trial) {
  const { side, move, recovers, choices, multiple } = trial
  const moveText =
    (side === 'Short' ? 'rises ' : 'falls ') + percent(move) + (recovers ? ', then returns to entry' : '')
  const question = choices
    ? side === 'Short'
      ? 'Which short gets liquidated?'
      : 'Which long survives?'
    : 'What happens to a ' + label(multiple) + ' ' + side.toLowerCase() + '?'
  return '<h3 tabindex="-1">XLM ' + moveText + '. ' + question + '</h3>'
}

function quiz(trial, prefix) {
  return (
    prompt(trial) +
    chart(trial) +
    '<div class="academy-pair">' +
    trial.choices.map((l) => button(prefix + l, label(l) + ' ' + trial.side.toLowerCase())).join('') +
    '</div>' +
    '<p class="academy-note">' +
    (trial.side === 'Short'
      ? 'A short loses when prices rise. Liquidation takes the player out of the round.'
      : 'A long loses when prices fall. Check the lowest price, even if it only lasted a second.') +
    '</p>'
  )
}

function lesson(correct, multiple) {
  const out = liquidated(before.move, multiple)
  const title =
    multiple === 2000
      ? (correct ? 'Exactly.' : 'Here’s the rule.') + ' The 2,000× short is out.'
      : 'At ' + label(multiple) + ', the short ' + (out ? 'gets liquidated.' : 'survives.')
  return `<h3 tabindex="-1">${title}</h3>
    <p>In Royale, divide 100% by leverage to find the move that wipes out a position. Try a different multiplier on the same rise.</p>
    ${chart(before, multiple)}
    <div class="academy-levers" role="group" aria-label="Simulated short leverage">
      ${leverage.map((l) => button('lever' + l, label(l), 'outline', l === multiple)).join('')}
    </div>
    <div class="academy-verdict" role="status"><b class="${out ? 'rose' : 'mint'}">${out ? 'Liquidated' : 'Survives'}</b>
      <span>0.08% ${out ? 'exceeds' : 'is below'} the ${percent(limit(multiple))} limit.</span></div>
    ${button('next', 'Try a new scenario →', 'gold block')}`
}

function finish(correct) {
  return `<h3 tabindex="-1">${correct ? 'Correct.' : 'Almost.'} The 1,000× long survives.</h3>
    ${chart(after, 5000)}
    <p>The 0.03% dip crossed the 5,000× limit of 0.02%. A recovery can’t undo a liquidation. The 1,000× long stayed below its 0.10% limit.</p>
    <div class="academy-pair">${button('practice', 'Open XLM Royale', 'gold')}${button('replay', 'Watch XLM replay')}</div>
    <div class="academy-again">${button('again', 'Repeat lesson', 'textlink')}</div>`
}

function daily(trial, result) {
  const out = liquidated(trial.move, trial.multiple)
  const complete = result !== undefined
  const amount = percent(limit(trial.multiple))
  const comparison =
    trial.move === limit(trial.multiple) ? ' matched ' : out ? ' exceeded ' : ' stayed below '
  const reason = percent(trial.move) + comparison + 'the ' + amount + ' limit.'
  return (
    '<div class="academy-kicker">Daily challenge · Resets at 00:00 UTC</div>' +
    (complete
      ? '<h3 tabindex="-1">' +
        (result ? 'Correct. ' : 'Take another look. ') +
        'The ' +
        label(trial.multiple) +
        ' ' +
        trial.side.toLowerCase() +
        (out ? ' was liquidated.' : ' survived.') +
        '</h3>'
      : prompt(trial)) +
    chart(trial, complete ? trial.multiple : null) +
    (complete
      ? '<p>' +
        reason +
        (out && trial.recovers ? ' A recovery can’t reverse a liquidation.' : '') +
        '</p>' +
        button('practice', 'Open XLM Royale', 'gold block')
      : '<div class="academy-pair">' +
        button('survive', 'Survives') +
        button('out', 'Liquidated') +
        '</div><p class="academy-note">One prediction per UTC day ' +
        (getProfileKey() ? 'across linked devices.' : 'on this browser.') +
        '</p>')
  )
}

function progress(stats, confirming) {
  const profile = activeProfile()
  return `<h3 tabindex="-1">Your first predictions</h3>
    <div class="academy-metrics">${[
      ['Before', stats.pre],
      ['After', stats.post],
    ]
      .map(
        ([name, score]) =>
          `<div>${name}<strong class="${score === undefined ? '' : score ? 'mint' : 'rose'}">${grade(score)}</strong></div>`,
      )
      .join('')}</div>
    <p>Retries keep your first answers. Each day you answer or finish practice counts once.</p>
    <h4>${profile ? 'Profile activity' : 'Optional pilot feedback'}</h4>
    <pre id="academy-summary">${summary(stats, utcDay(), !!profile)}</pre>
    <p>${
      profile
        ? (profile.pending.length ? 'Waiting to sync. ' : '') +
          (confirming
            ? 'Erase Academy progress on every linked device?'
            : 'This profile syncs progress across linked devices.')
        : 'Progress stays in this browser. Nothing is shared automatically.'
    }</p>
    ${
      confirming
        ? '<div class="academy-pair">' +
          button('keep', 'Keep progress') +
          button('erase', 'Erase progress', 'outline rose') +
          '</div>'
        : '<div class="between">' +
          button('copy', 'Copy summary', 'gold') +
          button('reset', 'Reset progress', 'textlink') +
          '</div>'
    }
    <div class="academy-note" role="status" id="academy-copied"></div>`
}

export function academy({ modal, openPractice, openReplay }) {
  let stats = load()
  let profile = activeProfile()
  let tab = 'learn',
    multiple = 2000,
    confirming = false,
    day = utcDay()
  let pre = stats.pre,
    post = stats.post
  let step = post !== undefined ? 3 : pre !== undefined ? 1 : 0
  let learning = false
  modal('academy', 'Trading Academy', '<section id="academy"></section>')
  const root = document.getElementById('academy')
  function render(focus) {
    const tabs = [
      ['learn', 'Learn & play'],
      ['daily', 'Daily'],
      ['progress', 'My progress'],
    ]
    let body
    if (tab === 'daily') body = daily(dailyCase(day), stats.dailyDay === day ? stats.dailyResult : undefined)
    else if (tab === 'progress') body = progress(stats, confirming)
    else {
      const title = [
        '1 / 3 · Predict',
        '2 / 3 · Explore leverage',
        '3 / 3 · Final prediction',
        'Lesson complete',
      ][step]
      body =
        '<div class="between"><span class="academy-kicker">' +
        title +
        '</span><span class="fine">1 min · No wallet</span></div>' +
        (step === 0
          ? quiz(before, 'pre')
          : step === 1
            ? lesson(pre, multiple)
            : step === 2
              ? quiz(after, 'post')
              : finish(post))
    }
    root.innerHTML =
      '<div class="academy-tabs" role="group" aria-label="Academy sections">' +
      tabs.map(([id, title]) => button(id, title, '', tab === id)).join('') +
      '</div>' +
      body +
      (profile && failedProfileSave
        ? '<p class="academy-note">Progress could not be saved. Check available device storage.</p>'
        : !profile && fallback
          ? '<p class="academy-note">Storage unavailable. Progress lasts until you reload.</p>'
          : '')
    const dialog = root.closest('dialog')
    if (focus === 'h3') dialog.scrollTop = 0
    if (focus) root.querySelector(focus).focus({ preventScroll: focus === 'h3' })
  }

  root.addEventListener('profilechange', () => {
    const current = activeProfile()
    const changed = profile?.key !== current?.key || profile?.epoch !== current?.epoch
    profile = current
    stats = load()
    const resume = !learning && (pre !== stats.pre || post !== stats.post)
    if (changed || resume) {
      confirming = false
      learning = false
      pre = stats.pre
      post = stats.post
      multiple = 2000
      step = post !== undefined ? 3 : pre !== undefined ? 1 : 0
    }
    if (changed || resume || tab !== 'learn') render()
  })
  root.addEventListener('click', async (event) => {
    const action = event.target.closest('button')?.dataset.academy
    if (!action) return
    if (action === 'practice') return openPractice()
    if (action === 'replay') return openReplay()
    if (action === 'copy') {
      const status = root.querySelector('#academy-copied')
      try {
        await navigator.clipboard.writeText(root.querySelector('#academy-summary').textContent)
        status.textContent = 'Summary copied.'
      } catch {
        status.textContent = 'Select and copy the summary above.'
      }
      return
    }
    if (['learn', 'daily', 'progress'].includes(action)) {
      tab = action
      day = utcDay()
      confirming = false
      stats = load()
    } else if (action.startsWith('pre')) {
      learning = true
      pre = liquidated(before.move, Number(action.slice(3)))
      stats = record('pre', pre)
      step = 1
    } else if (action.startsWith('lever')) {
      multiple = Number(action.slice(5))
      return render('[data-academy="' + action + '"]')
    } else if (action === 'next') {
      learning = true
      step = 2
    } else if (action.startsWith('post')) {
      post = !liquidated(after.move, Number(action.slice(4)))
      stats = record('post', post)
      step = 3
    } else if (action === 'again' || action === 'erase') {
      if (action === 'erase') {
        if (getProfileKey()) {
          event.target.disabled = true
          try {
            await resetProfile()
          } catch {
            event.target.disabled = false
            const status = root.querySelector('#academy-copied')
            if (status) status.textContent = 'Connect to the server to erase profile progress.'
            return
          }
          if (!root.isConnected) return
        } else save({})
        stats = {}
        pre = post = undefined
      }
      learning = action === 'again'
      tab = 'learn'
      step = 0
      multiple = 2000
    } else if (action === 'reset' || action === 'keep') {
      confirming = action === 'reset'
      return render(confirming ? '[data-academy=keep]' : '[data-academy=reset]')
    } else if (action === 'survive' || action === 'out') {
      if (day === utcDay()) {
        const trial = dailyCase(day)
        stats = record('daily', liquidated(trial.move, trial.multiple) === (action === 'out'), day)
      } else day = utcDay()
    }
    render('h3')
  })
  render()
}
