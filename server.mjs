import {handleArena} from './trading/server.mjs'
import {createServer} from 'node:http'
import {createServer as secureServer} from 'node:https'
import {endpoint} from './engine/endpoint.js'
import {readFile} from 'node:fs/promises'
import {WebSocketServer} from 'ws'
import {resort} from './engine/world.js'
import {audit} from './engine/audit.js'
import {createWallet} from './wallet/server.js'

const port=Number(process.env.PORT||3317)
const {bind,origin,hosts,tls}=endpoint(port)
const file=process.env.BAY_STATE||(tls?'.bay-lan-state.json':'.bay-state.json')
const world=resort(file,null,{socialOnly:false})
const wallet=createWallet({file:file+'.passkeys',origin})
const sameSite=req=>hosts.has(req.headers.host)&&req.headers.origin===origin
const handler=async(req,res)=>{
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('X-Frame-Options','DENY')
 const json=(data,status=200)=>{
   res.writeHead(status,{'Content-Type':'application/json'})
   res.end(JSON.stringify(data))
 }
 if(!hosts.has(req.headers.host))return json({error:'Local access only'},403)
 if(req.method==='GET'&&!tls&&req.headers.host.startsWith('127.0.0.1')&&(['/','/index.html'].includes(req.url.split('?')[0]))){
   res.writeHead(302,{Location:origin+req.url})
   return res.end()
 }
 if(await wallet.handle(req,res))return
 const path=req.url.split('?')[0]
 try{
   if(await handleArena(req,res))return
   if(path==='/cashier'||path==='/audit'){
     if(!sameSite(req)||req.method!=='POST'||req.headers['content-type']!=='application/json')return json({error:'Local access only'},403)
     let raw=''
     for await(const chunk of req){raw+=chunk;if(raw.length>4096)throw Error('Request too long')}
     const {token,approval,action}=JSON.parse(raw)
     if(path==='/audit'){
       const address=wallet.verify(token)
       const state=world.cashier(address,{type:'status'})
       if(state.treasury.locked)throw Error('Finish pending wagers before running a balance replay.')
       return json(await audit(state))
     }
     if(!['status','claim','buy','redeem','faucet'].includes(action?.type))throw Error('Unknown operation')
     const addr=action.type==='status'?wallet.verify(token):wallet.verify(token,approval,action)
     return json(world.cashier(addr,action))
   }
   if(path==='/treasury')return json(world.treasury())
   if(path==='/health'||path==='/api/live')return json({ok:true,online:world.count(),network:'local',storage:'file'})
   if(path!=='/'&&path!=='/index.html')return json({error:'Unknown page'},404)
   const page=await readFile('dist/index.html')
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
   res.end(page)
 }catch(e){json({error:e instanceof SyntaxError?'Invalid JSON':e.message},400)}
}
const server=tls?secureServer(tls,handler):createServer(handler)
const wss=new WebSocketServer({server,path:'/api/live',maxPayload:4096,verifyClient:({req})=>sameSite(req)})
wss.on('connection',(socket,req)=>{
 const conn=world.connect(data=>socket.send(data),(n,s)=>socket.close(n,s),req.headers.origin)
 let authenticated=false
 socket.on('message',data=>{
   let msg
   try{
     msg=JSON.parse(data)
     if(msg.kind==='hello'){
       if(authenticated)throw Error('Reconnect to switch players.')
       if(msg.passkey){
         const token=msg.passkey
         conn.stellar=wallet.verify(token)
         conn.play=()=>wallet.play(token)
       }else if(!/^[a-f0-9]{64}$/.test(msg.token))throw Error('Missing guest ID')
       authenticated=true
       msg={kind:'hello',seq:msg.seq,token:msg.token,invite:msg.invite}
     }
     world.receive(conn,JSON.stringify(msg))
   }catch{socket.send(JSON.stringify({kind:'error',seq:msg?.seq,authError:!!msg?.passkey,error:'Sign in again with your passkey.'}))}
 })
 socket.on('close',()=>world.disconnect(conn))
 socket.on('error',()=>world.disconnect(conn))
})
server.listen(port,bind,()=>console.log('Orbit Royale · local Stellar sandbox at '+origin))
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{world.stop();process.exit(0)})
