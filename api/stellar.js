import {createServer} from 'node:http'
import {WebSocketServer} from 'ws'
import {chain} from '../stellar-client/chain.js'
import {hybridSession} from '../stellar-client/hybrid-table.js'
function allowed(req){
 const origin=req.headers.origin
 return !!origin&&origin===(process.env.ORBIT_ORIGIN||'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL)&&new URL(origin).host===req.headers.host
}
const server=createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json')
 res.setHeader('Cache-Control','no-store')
 if(req.method==='GET')return res.end(stringify({network:'Testnet',configured:!!process.env.ORBIT_OPERATOR&&!!process.env.ORBIT_SPONSOR}))
 if(req.method!=='POST'||!allowed(req)||!req.headers['content-type']?.startsWith('application/json')){
   res.statusCode=403;return res.end('{}')
 }
 try{
   let raw=''
   for await(const chunk of req){
     raw+=chunk
     if(raw.length>24000){res.statusCode=413;return res.end('{}')}
   }
   const body=JSON.parse(raw)
   if(!['prepare','confirm','status','history','recoveries'].includes(body?.step))throw Error('Unknown step')
   const events=[]
   const net=chain(req.headers.origin,async()=>body.approval,event=>events.push(event))
   const result=await net.claimStep(body)
   res.end(stringify({...result,events}))
 }catch(e){
   res.statusCode=400
   const expired=e.message?.startsWith('Session expired')
   const message=expired||e.message?.startsWith('Claim approval expired')?e.message:'Stellar could not confirm this request. Check your balance before trying again.'
   console.warn('Cashier request failed',expired?'expired':e.name)
   res.end(stringify({error:message,expired}))
 }
})
const wss=new WebSocketServer({server,maxPayload:16000,verifyClient:({req})=>allowed(req)})
const stringify=v=>JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x)
const attempts=new Map()
wss.on('connection',(socket,req)=>{
 const send=v=>{if(socket.readyState===1)socket.send(stringify(v))}
 // A per-instance safety limit for the demo. The vault enforces its own global claim cap.
 const limit=(action,max)=>{
   const ip=req.headers['x-real-ip']||req.socket.remoteAddress
   const k=action+'/'+ip,now=Date.now()
   for(const [key,list] of attempts)if(list.at(-1)<=now-3600000)attempts.delete(key)
   const list=(attempts.get(k)||[]).filter(t=>now-t<3600000)
   if(list.length>=max)throw Error('Hourly sponsorship limit reached. Try again later.')
   attempts.set(k,[...list,now])
 }
 let pending,busy=false,seq=0,table,active=0,count=0
 const ask=value=>new Promise((resolve,reject)=>{
   if(socket.readyState!==1)return reject(Error('Disconnected'))
   const n=++seq
   const timeout=setTimeout(()=>{pending=null;reject(Error('Approval timed out'))},60000)
   pending={n,finish(data){pending=null;clearTimeout(timeout);if(data)resolve(data);else reject(Error('Approval cancelled'))}}
   send({type:'ask',n,...value})
 })
 const net=chain(req.headers.origin,ask,send)
 const hybrid=hybridSession(net)
 const fail=e=>{
   const message=String(e.message)
   if(!process.env.VERCEL)console.warn(message.slice(0,950))
   return /(?:HostError|diagnostic|simulation|XDR|transaction source)/i.test(message)?'Stellar rejected this action. Check your balance and session.':message.replace(/S[A-Z2-7]{55}/g,'[private]').slice(0,160)
 }
 const tick=setInterval(async()=>{
   if(!table||busy)return
   busy=true
   try{const view=await table.tick();if(view)send({type:'view',...view})}
   catch(e){table=null;send({type:'failure',roundClosed:true,error:fail(e)})}
   finally{busy=false}
 },240)
 socket.on('close',code=>{
   clearInterval(tick)
   pending?.finish(null)
   if(table)console.info('Table connection closed',code,table.current()?.game,table.locked()?'active':'idle')
 })
 socket.on('error',()=>socket.terminate())
 socket.on('message',async buf=>{
   let m
   try{m=JSON.parse(buf);if(!m||typeof m!=='object')return}catch{return}
   if(Date.now()-active>10000){active=Date.now();count=0}
   if(++count>70)return socket.close(4008)
   if(m.type==='answer'){if(pending?.n===m.n)pending.finish(m.value);return}
   if(m.type==='ping')return send({type:'pong'})
   if(busy)return send({seq:m.seq,error:'Wait for the previous transaction to finish.'})
   busy=true
   try{
     let value
     if(m.type==='connect'){
       if(m.register)limit('account',8)
       value=await net.connect(!!m.register)
     }else if(m.type==='resume'){
       net.resume(m.ticket,m.key)
       value=true
     }else if(m.type==='act'&&table)value=await table.act(m.action)
     else if(m.type==='view'&&table)value=table.current()
     else{
       if(table?.locked())throw Error('Complete this round before leaving the table.')
       if(m.type==='limits'){
         if(m.change)limit('controls',30)
         value=await hybrid.limits(m.change)
       }else if(m.type==='championship'){
         if(m.op==='enter'&&net.player&&(await hybrid.limits()).until>Date.now())throw Error('Play break is active.')
         if(['enter','reveal','timeout'].includes(m.op))limit('cup',90)
         value=await net.championship(m)
       }else if(m.type==='join'){
         if(!net.player)throw Error('Connect your wallet')
         table=await hybrid.join(m.game)
         value=table.current()
       }else if(m.type==='leave'){table=null;value=true}
       else if(m.type==='cash'){
         if(m.action?.type==='authorize_play'){
           limit('session',16)
           const rule=await hybrid.limits()
           m.action.limit=Math.min(rule.limit,m.action.limit??rule.limit)
         }
         value=await net.cashier(m.action)
       }
       else if(m.type==='stack')value=await hybrid.sync()
       else if(m.type==='reserve')value=await hybrid.open(m.stack,m.client)
       else if(m.type==='activate')value=await hybrid.activate(m.salt)
       else if(m.type==='proof')value=await hybrid.evidence()
       else if(m.type==='settleStack'){
         table=null
         value=await hybrid.close(m.digest)
       }
       else if(m.type==='refund')value=await net.refund(m.id)
       else throw Error('Unknown action')
     }
     send({seq:m.seq,value})
   }catch(e){send({seq:m.seq,error:fail(e)})}
   finally{busy=false}
 })
})
export default server
