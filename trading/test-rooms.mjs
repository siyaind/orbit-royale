import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { coordinator } from './scripts/social-server.mjs'

// Two independent app processes route to an ephemeral loopback coordinator.
// Test the built client and actual Orbit arena middleware, without any wallet or RPC.
if (process.argv[2] === '--frontend') {
  const { createServer } = await import('node:http')
  const { handleArena } = await import('./server.mjs')
  const srv = createServer(async (req,res) => {
    if (!await handleArena(req,res)) res.writeHead(404).end()
  })
  srv.listen(0,'127.0.0.1')
  await once(srv,'listening')
  process.once('disconnect', () => srv.close())
  process.send('http://127.0.0.1:' + srv.address().port)
} else {
  const { chromium, expect } = await import('@playwright/test')
  const token = randomBytes(32).toString('hex')
  const service = coordinator({ token, file: ':memory:' })
  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  const workers = [],
    errors = [],
    directory = '.local/multiplayer'
  let browser
  const frontend = async () => {
    const child = fork(fileURLToPath(import.meta.url), ['--frontend'], {
      env: {
        ...process.env,
        MIRAGE_SOCIAL_URL: 'http://127.0.0.1:' + service.address().port,
        MIRAGE_SOCIAL_TOKEN: token,
      },
    })
    workers.push(child)
    return new Promise((resolve, reject) => {
      child.once('message', resolve)
      child.once('error', reject)
      child.once('exit', (code) => reject(Error('Preview exited ' + code)))
    })
  }
  const required = expect
  const click = (p, a) => p.locator('[data-friend="' + a + '"]').click()
  const phase = (p, name) =>
    required(p.locator('#friends')).toHaveAttribute('data-phase', name, { timeout: 60000 })
  try {
    await mkdir(directory, { recursive: true })
    const origins = await Promise.all([frontend(), frontend()])
    assert.equal(new Set(origins).size, 2)
    browser = await chromium.launch({
      args: [
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    })
    const players = [],
      ids = new Set(),
      snapshots = new Map(),
      observed = new Map()
    let requests = 0
    const visit = async (i, hash) => {
      const p = await browser.newPage({
        viewport: i % 2 ? { width: 375, height: 812 } : { width: 1190, height: 830 },
      })
      p.setDefaultTimeout(40000)
      p.on('pageerror', (e) => errors.push(e.message))
      await p.route('**/*', (r) => {
        const u = new URL(r.request().url())
        if (origins.includes(u.origin) && !['/market', '/rpc', '/friendbot', '/leaders'].includes(u.pathname))
          return r.continue()
        errors.push('Unexpected network route ' + u.pathname)
        return r.abort()
      })
      p.on('response', async (r) => {
        const path = new URL(r.url()).pathname
        if (!['/presence', '/social'].includes(path)) return
        requests++
        if (!r.ok()) {
          if (!(i === 20 && r.status() === 409)) errors.push('HTTP ' + r.status() + ' on ' + path)
          return
        }
        try {
          const { room, id, peers, now } = await r.json()
          if (id && i < 20) ids.add(id)
          if (room?.phase === 'playing' && peers?.length === 19) {
            if (!observed.has(i)) observed.set(i, new Set())
            observed.get(i).add(room.game === 0 ? room.ends - now : room.bars.length)
          }
          if (room?.phase === 'finished') snapshots.set(i, room)
        } catch {}
      })
      await p.goto(origins[i % 2] + '/arena.html' + hash, { waitUntil: 'domcontentloaded' })
      await phase(p, 'setup')
      return p
    }
    const all = (f) => Promise.all(players.map(f))
    const host = await visit(0, '#friends')
    players.push(host)
    const matches = []
    for (const game of [7, 8, 0]) {
      const prefix = game === 7 ? '' : game === 8 ? 'teams-' : 'derby-'
      observed.clear()
      snapshots.clear()
      await click(host, 'game-' + game)
      if (game === 8) await click(host, 'market-BTC')
      await click(host, 'create')
      await phase(host, 'lobby')
      const code = await host.locator('#room-code').textContent()
      const hash = '#invite=' + code
      if (game === 7) {
        console.log('Loading 20 independent browser contexts across two local app servers…')
        // Ramp up tabs in groups to limit memory spikes, then keep all 20 connected.
        for (let i = 1; i < 20; i += 4)
          players.push(
            ...(await Promise.all(Array.from({ length: Math.min(4, 20 - i) }, (_, j) => visit(i + j, hash)))),
          )
      } else {
        await Promise.all(players.slice(1).map((p) => p.locator('#friend-code').fill(code)))
      }
      await all((p, i) => (i ? p.locator('#join-room button').click() : Promise.resolve()))
      await all((p) => required(p.locator('[data-player]')).toHaveCount(20, { timeout: 45000 }))
      assert.equal(ids.size, 20)
      const extra = await visit(20, hash)
      await extra.locator('#join-room button').click()
      await required(extra.locator('#msg')).toContainText('Room full', { timeout: 15000 })
      await phase(extra, 'setup')
      await extra.close()
      console.log(
        '20 seats filled, 21st rejected. Reloading one player and choosing positions simultaneously…',
      )
      await players[3].reload()
      await phase(players[3], 'lobby')
      await all((p, i) => click(p, 'side-' + (i % (game === 0 ? 4 : 2))))
      await required(host.locator('[data-friend=start]')).toBeEnabled({ timeout: 40000 })
      await host.screenshot({ path: directory + '/' + prefix + 'lobby.png' })
      await players[1].screenshot({ path: directory + '/' + prefix + 'mobile.png' })
      await click(host, 'start')
      await all((p) => phase(p, 'playing'))
      await host.waitForTimeout(game === 7 ? 7500 : 2000)
      await host.screenshot({ path: directory + '/' + prefix + 'playing.png' })
      await all((p) => phase(p, 'finished'))
      await all(async (p) => {
        await required(p.locator('[data-player]')).toHaveCount(20)
        await required(p.locator('[data-player].mine')).toHaveCount(1)
        assert.ok(await p.locator('#pop').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
      })
      await host.screenshot({ path: directory + '/' + prefix + 'result.png' })
      await expect.poll(() => snapshots.size, { timeout: 10000 }).toBe(20)
      const first = snapshots.get(0)
      for (let i = 0; i < 20; i++) {
        const match = snapshots.get(i)
        assert.deepEqual(match.board, first.board)
        assert.deepEqual(match.bars, first.bars)
        assert.equal(match.started, first.started)
        assert.equal(match.winner, first.winner)
        assert.ok(observed.get(i)?.size >= 2, 'Missing live peer updates for player ' + i)
      }
      assert.equal(first.game, game)
      assert.equal(first.bars.length, game === 7 ? 36 : game === 8 ? 12 : 0)
      const points = first.board.reduce((sum, s) => sum + s.paid, 0)
      assert.equal(points, game === 7 ? 20000 : 2000)
      if (game === 0) assert.ok([0, 1, 2, 3].includes(first.winner))
      matches.push({
        game,
        market: first.symbol,
        distinctLiveUpdatesPerClient: [...observed.values()].map((s) => s.size),
        bars: first.bars.length,
        points,
        resultsIdentical: true,
        extraSeatRejected: true,
        reload: true,
        rematch: true,
        hostTransfer: true,
      })
      console.log('Game', game, 'finished. All 20 clients agree on results and', points, 'points.')
      assert.equal(new Set(first.board.map((s) => s.who)).size, 20)
      await click(host, 'reset')
      await all((p) => phase(p, 'lobby'))
      await click(host, 'leave')
      await phase(host, 'setup')
      await all((p, i) =>
        i ? required(p.locator('[data-player]')).toHaveCount(19, { timeout: 25000 }) : Promise.resolve(),
      )
      const hosts = await all((p) => p.locator('[data-friend=start]').count())
      assert.equal(
        hosts.reduce((a, b) => a + b, 0),
        1,
      )
      await Promise.all(players.slice(1).map((p) => click(p, 'leave')))
      await all((p) => phase(p, 'setup'))
    }
    assert.deepEqual(errors, [])
    const report = {
      run: new Date().toISOString(),
      mode: 'Loopback private practice, simulated',
      appProcesses: 2,
      browserContexts: ids.size,
      roomSeats: 20,
      matches,
      responses: requests,
      unexpectedErrors: errors,
    }
    await writeFile(directory + '/result.json', JSON.stringify(report, null, 2) + '\n')
    console.log(JSON.stringify(report))
  } finally {
    await browser?.close()
    for (const child of workers) if (child.connected) child.disconnect()
    service.close()
  }
}
