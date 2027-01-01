const storage = 'orbit:arena:profile:v1'
const validKey = (key) => typeof key === 'string' && /^MBP_[A-Za-z0-9_-]{32}$/.test(key)
let syncing

// Guest progress stays in its original browser-only slot. The active profile,
// its last synced snapshot and its outbox are removed together on disconnect.
export function activeProfile() {
  try {
    const data = JSON.parse(localStorage.getItem(storage))
    if (validKey(data?.key) && data.stats && Array.isArray(data.pending)) return data
  } catch {}
  return null
}
export const getProfileKey = () => activeProfile()?.key ?? null

function store(profile) {
  try {
    if (profile) localStorage.setItem(storage, JSON.stringify(profile))
    else localStorage.removeItem(storage)
  } catch {
    throw Error('Allow browser storage to save your profile on this device.')
  }
}

function refreshViews() {
  if (typeof document === 'undefined') return
  for (const panel of document.querySelectorAll('#academy, #profile-panel'))
    panel.dispatchEvent(new Event('profilechange'))
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key || e.key === storage) refreshViews()
  })
  window.addEventListener('online', () => syncProfile())
}

async function request(action, data) {
  const response = await fetch('/social', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
    signal: AbortSignal.timeout(9000),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Could not reach your profile.')
  return result
}

function accept(key, updated, sent = []) {
  const current = activeProfile()
  if (current?.key !== key) return
  // A delayed response must never replace a newer profile or resurrect an
  // activity erased by a reset on another device.
  const newer = updated.revision > current.revision
  const pending =
    updated.epoch > current.epoch ? [] : current.pending.filter((item) => !sent.some((e) => e.id === item.id))
  if (newer || pending.length !== current.pending.length) {
    store({ ...current, ...(newer ? updated : {}), pending })
    refreshViews()
  }
}

async function flush(key) {
  let current = activeProfile()
  while (current?.key === key) {
    const events = current.pending.slice(0, 32)
    const result = await request('profileSync', { key, epoch: current.epoch, events })
    accept(key, result, events)
    current = activeProfile()
    if (!current?.pending.length) break
  }
  return true
}

export function syncProfile() {
  const key = getProfileKey()
  if (!key) return Promise.resolve(false)
  if (syncing?.key === key) return syncing.promise
  const promise = flush(key)
    .catch(() => false)
    .finally(() => {
      if (syncing?.promise === promise) syncing = undefined
    })
  syncing = { key, promise }
  return promise
}

export function queueActivity(event, correct, day) {
  const current = activeProfile()
  if (!current) return
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  current.pending.push({ id, event, correct, day })
  store(current)
  syncProfile()
}

export async function resetProfile() {
  const current = activeProfile()
  if (!current) return
  const { key, epoch } = current
  accept(key, await request('profileReset', { key, epoch }))
}

const button = (id, label, style = 'outline') =>
  '<button type="button" class="' + style + '" data-profile="' + id + '">' + label + '</button>'
const nameField = (existing) => `
  <label for="profile-name">Display name</label>
  <div class="profile-row">
    <input id="profile-name" maxlength="18" autocomplete="off" autocapitalize="words" placeholder="Your name">
    ${existing ? button('rename', 'Rename') : button('create', 'Create profile', 'gold')}
  </div>`
const setup = `
  <p>Your display name is visible in the plaza and in private rooms. Academy progress syncs on this server. Guest progress stays separate on this browser.</p>
  <div class="profile-card">
    ${nameField(false)}
    <p>Use up to 18 letters, numbers, spaces, hyphens or underscores.</p>
  </div>
  <div class="profile-card">
    <label for="profile-link">Already have a profile?</label>
    <div class="profile-row">
      <input type="password" id="profile-link" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="Private sync code">
      ${button('link', 'Link profile')}
    </div>
    <p>Use the sync code from your other device. Keep wallet keys and room invites separate.</p>
  </div>`
const linked = `
  <div class="profile-card">
    ${nameField(true)}
    <div class="profile-stats">
      <span><b id="profile-lessons"></b>Lessons</span>
      <span><b id="profile-practice"></b>Practice games</span>
      <span><b id="profile-days"></b>Active days</span>
    </div>
    <div class="between"><span class="fine" id="profile-sync"></span>${button('sync', 'Sync now', 'textlink')}</div>
  </div>
  <div class="profile-card">
    <strong>Link another device</strong>
    <p>Anyone with this code can access your profile and change your progress. Keep it private and save it before disconnecting.</p>
    <div id="profile-secret" hidden>
      <input aria-label="Private sync code" id="profile-code" autocomplete="off" spellcheck="false" readonly>
    </div>
    <div class="profile-row">
      ${button('reveal', 'Show sync code')}
      ${button('copy', 'Copy code')}
    </div>
  </div>
  <p>Only your display name and Academy activity sync. Your wallet stays separate.</p>
  ${button('disconnect', 'Disconnect this device', 'textlink')}
  <div hidden id="profile-discard">${button('discard', 'Discard unsynced activity and disconnect')}</div>`

export function openProfile({ modal, back }) {
  modal('profile', 'Player profile', '<section id="profile-panel"></section>')
  const root = document.querySelector('#profile-panel')
  const find = (selector) => root.querySelector(selector)
  const message = (text) => {
    find('#profile-status').textContent = text
  }
  let shownKey
  function render() {
    const profile = activeProfile()
    shownKey = profile?.key
    root.innerHTML =
      (profile ? linked : setup) +
      '<div id="profile-status" role="status"></div>' +
      button('back', '← Friends', 'textlink')
    update()
  }
  function update() {
    const current = activeProfile()
    if (current?.key !== shownKey) return render()
    if (!current) return
    const { stats, name, pending } = current
    if (document.activeElement !== find('#profile-name')) find('#profile-name').value = name
    find('#profile-lessons').textContent = stats.lessons || 0
    find('#profile-practice').textContent = stats.practice || 0
    find('#profile-days').textContent = stats.days || 0
    find('#profile-sync').textContent = pending.length
      ? 'Waiting to sync · ' + pending.length
      : 'Saved on this server'
    if (!pending.length) find('#profile-discard').hidden = true
  }
  root.addEventListener('profilechange', update)
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    if (e.target.id === 'profile-name')
      find(shownKey ? '[data-profile=rename]' : '[data-profile=create]').click()
    if (e.target.id === 'profile-link') find('[data-profile=link]').click()
  })
  root.addEventListener('click', async (e) => {
    const target = e.target.closest('button')
    const action = target?.dataset.profile
    if (!action || target.disabled) return
    if (action === 'back') return back()
    const current = activeProfile()
    if (current?.key !== shownKey) return render()
    const key = current?.key
    const name = find('#profile-name').value
    const secret = find('#profile-secret')
    const code = find('#profile-code')
    const reveal = (visible) => {
      secret.hidden = !visible
      code.value = visible ? key : ''
      find('[data-profile=reveal]').textContent = visible ? 'Hide sync code' : 'Show sync code'
    }
    message('')
    const controls = [...root.querySelectorAll('button,input')]
    controls.forEach((el) => {
      el.disabled = true
    })
    try {
      if (action === 'create' || action === 'link') {
        const key = find('#profile-link').value.trim()
        if (action === 'link' && !validKey(key)) throw Error('Enter a private sync code starting with MBP_.')
        const result =
          action === 'create'
            ? await request('profileCreate', { name })
            : await request('profileSync', { key })
        if (getProfileKey()) return render()
        store({ key, ...result, pending: [] })
        render()
        message(action === 'create' ? 'Profile created. Save your private sync code.' : 'Profile linked.')
      } else if (action === 'rename') {
        accept(key, await request('profileRename', { key, name }))
        message('Display name updated.')
      } else if (action === 'sync') {
        if (!(await syncProfile())) throw Error('Sync unavailable. Check your connection and server.')
        update()
        message('Progress synced.')
      } else if (action === 'reveal') {
        reveal(secret.hidden)
      } else if (action === 'copy') {
        try {
          await navigator.clipboard.writeText(key)
          message('Private sync code copied.')
        } catch {
          reveal(true)
          code.disabled = false
          code.select()
          message('Copy the selected code to your other device.')
        }
      } else if (action === 'disconnect' || action === 'discard') {
        if (action === 'disconnect' && current.pending.length && !(await syncProfile())) {
          if (getProfileKey() !== key) return render()
          find('#profile-discard').hidden = false
          return message('Sync failed. Reconnect to save pending activity or discard it on this device.')
        }
        if (getProfileKey() !== key) return render()
        store(null)
        render()
        message('Disconnected. Guest progress is active again.')
      }
    } catch (error) {
      message(error.message)
    } finally {
      controls.forEach((el) => {
        el.disabled = false
      })
    }
  })
  render()
  if (shownKey) syncProfile()
}
