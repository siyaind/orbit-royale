import { readFile } from 'node:fs/promises'
import { presence, socialHandler } from './scripts/presence.mjs'
import { openSocial } from './scripts/social-store.mjs'

const assets = new Map([
  ['/arena.html','text/html'],
  ['/arena.js','application/javascript'],
  ['/arena.css','text/css'],
])
let social

// The browser uses same-origin paths on both local servers and Vercel.
async function stellar(req,res,path) {
  const isRpc = path === '/rpc'
  if (req.method !== (isRpc ? 'POST' : 'GET')) {
    res.writeHead(405).end()
    return
  }
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1024 * 1024) return res.writeHead(413).end()
  }
  const target = new URL(isRpc ? 'https://soroban-testnet.stellar.org/' : 'https://friendbot.stellar.org/')
  if (!isRpc) {
    const addr = new URL(req.url,'http://localhost').searchParams.get('addr')
    if (!/^G[A-Z2-7]{55}$/.test(addr)) return res.writeHead(400).end()
    target.searchParams.set('addr',addr)
  }
  const response = await fetch(target, {
    method:req.method, headers:{'Content-Type':'application/json'},
    body:isRpc ? body : undefined, signal:AbortSignal.timeout(20000),
  })
  res.writeHead(response.status,{'Content-Type':'application/json'}).end(await response.text())
}

export async function handleArena(req,res) {
  const path = req.url.split('?')[0]
  try {
    if (assets.has(path)) {
      const data = await readFile('dist' + path)
      res.writeHead(200,{'Content-Type':assets.get(path)+'; charset=utf-8'}).end(data)
    } else if (path === '/presence' || path === '/social') {
      social ??= process.env.MIRAGE_SOCIAL_URL ? presence :
        socialHandler(openSocial(process.env.ORBIT_ARENA_DB || '.local/arena.sqlite').dispatch)
      await social(req,res)
    } else if (path === '/market') await (await import('./scripts/market.mjs')).marketHandler(req,res)
    else if (path === '/leaders') await (await import('./scripts/leaderboard.mjs')).leaders(req,res)
    else if (path === '/rpc' || path === '/friendbot') await stellar(req,res,path)
    else return false
  } catch {
    if (!res.headersSent) res.writeHead(502,{'Content-Type':'application/json'})
    res.end(JSON.stringify({error:'Arena service unavailable'}))
  }
  return true
}
