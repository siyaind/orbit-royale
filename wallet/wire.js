import {chainLink,hash,verify} from '../engine/fair.js'
import {bytesToHex} from '@noble/hashes/utils.js'
import {startAuthentication,startRegistration} from '@simplewebauthn/browser'
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const endpoint='/api/stellar'
export function wire(emit){
 const url=new URL(endpoint,location.origin)
 url.protocol=location.protocol==='https:'?'wss:':'ws:'
 let ticket,key,publicKey,opening,connection,seat,recovering,closed=false
 const interrupted='Connection interrupted. Check your balance before trying again.'
 // Keep the last server-authenticated round in this tab. Rejoin never
 // replays a player action, even when the response was lost.
 function remember(value){
   seat={game:value.game,hybrid:!!value.hybrid,snapshot:value.snapshot,locked:value.locked,pending:value.pending}
   delete value.snapshot
   return value
 }
 async function restore(previous){
   for(const ms of [0,750,2000,4500]){
     await delay(ms)
     if(closed||previous!==seat)return
     try{
       const send=await open()
       if(closed||previous!==seat)return
       const value=await send('join',{game:previous.game,snapshot:previous.snapshot})
       if(closed||previous!==seat)return
       if(value.recovered&&!previous.pending.includes(value.recovered.id)){
         emit({type:'receipt',action:'wager',...value.recovered})
         previous.pending.push(value.recovered.id)
       }
       const reconciled=previous.pending.filter(id=>!value.pending.includes(id))
       emit({type:'view',...remember(value),reconciled,restored:true})
       return
     }catch(e){
       connection?.ws.close()
       if(e.message.includes('expired'))break
     }
   }
   if(!closed&&previous===seat){
     seat=null
     emit({type:'disconnect',resumable:!!ticket})
   }
 }
 async function establish(){
   // No register, grant, bet or settle request has been sent at this point.
   for(const ms of [0,800,1800,3500]){
     if(ms)await delay(ms)
     if(closed)throw Error(interrupted)
     try{return await open()}catch(e){
       if(ms===3500||e.message.includes('expired'))throw e
     }
   }
 }
 function open(){
   const ws=new WebSocket(url),waiting=new Map()
   const born=Date.now()
   let seq=0,lastContact=born,renewing=false
   const ready=new Promise((ok,no)=>{
     const timeout=setTimeout(()=>ws.close(),18000)
     ws.onopen=()=>{clearTimeout(timeout);ok()}
     ws.onerror=()=>no(Error('Unable to connect to Stellar.'))
     ws.onclose=()=>{
       clearTimeout(timeout);clearInterval(ping)
       no(Error(interrupted))
       const uncertain=waiting.size>0
       for(const f of waiting.values())f({error:interrupted})
       if(connection?.ws!==ws||closed)return
       connection=null
       if(recovering)return
       if(ticket&&seat&&(seat.hybrid||(!uncertain||seat.submitted)&&(!seat.locked||seat.snapshot))){
         if(!renewing)emit({type:'restoring'})
         recovering=restore(seat).finally(()=>{recovering=null})
       }else{
         seat=null
         emit({type:'disconnect',resumable:!!ticket})
       }
     }
   })
   const ping=setInterval(()=>{
     if(ws.readyState!==1)return
     // Rotate before the hosting limit, only between wagers. Never close
     // for maintenance while a passkey or ledger response is in flight.
     if(ticket&&!waiting.size&&!recovering&&!seat?.locked&&Date.now()-born>155000){
       renewing=true;ws.close(1000,'renew');return
     }
     if(!waiting.size&&Date.now()-lastContact>55000){ws.close();return}
     ws.send('{"type":"ping"}')
   },14000)
   ws.onmessage=async({data})=>{
     if(connection?.ws!==ws||closed)return
     lastContact=Date.now()
     const m=JSON.parse(data)
     if(m.type==='ask'){
       let value=null
       try{
         if(m.kind==='debit'){
           const bytes=Uint8Array.from(atob(m.challenge.replaceAll('-','+').replaceAll('_','/')),v=>v.charCodeAt(0))
           value=b64(await crypto.subtle.sign('Ed25519',key.privateKey,bytes))
         }else value=await (m.kind==='register'?startRegistration:startAuthentication)({optionsJSON:m.options})
       }catch(e){emit({type:'failure',error:e.message})}
       if(ws.readyState===1)ws.send(JSON.stringify({type:'answer',n:m.n,value}))
     }else if(m.seq)waiting.get(m.seq)?.(m)
     else if(m.type==='view'){if(seat&&!recovering)emit(remember(m))}
     else if(m.type!=='pong'){
       if(seat&&m.type==='pending'&&m.action==='wager'&&m.snapshot){
         seat={...seat,snapshot:m.snapshot,submitted:true,locked:true}
         delete m.snapshot
       }
       if(seat?.submitted&&m.type==='receipt'&&m.action==='wager')seat.pending.push(m.id)
       if(m.roundClosed)seat=null
       emit(m)
     }
   }
   function send(type,fields){
     const n=++seq
     return new Promise((resolve,reject)=>{
       if(ws.readyState!==1)return reject(Error(interrupted))
       const timer=setTimeout(()=>ws.close(),175000)
       waiting.set(n,m=>{clearTimeout(timer);waiting.delete(n);if(m.error)reject(Error(m.error));else resolve(m.value)})
       ws.send(JSON.stringify({...fields,seq:n,type}))
     })
   }
   connection={ws,send}
   return ready.then(async()=>{
     if(ticket)await send('resume',{ticket,key:publicKey})
     return send
   }).catch(e=>{ws.close();throw e})
 }
 async function post(step,fields={}){
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({step,ticket,key:publicKey,...fields}),cache:'no-store',signal:AbortSignal.timeout(85000)})
   const m=await response.json()
   if(!response.ok||m.error)throw Error(m.error||interrupted)
   for(const event of m.events||[])if(event.type==='receipt')emit(event)
   return m
 }
 async function claim(){
   const start=await post('prepare')
   if(start.value)return start.value
   const approval=await startAuthentication({optionsJSON:start.options})
   emit({type:'pending',action:'claim'})
   try{
     return (await post('confirm',{intent:start.intent,approval})).value
   }catch(error){
     // A dropped response can follow a successful submission. Never resend
     // the signature or prompt for another one to recover from that case.
     emit({type:'checking'})
     for(const ms of [0,2200,4500]){
       await delay(ms)
       try{
         const {value}=await post('status')
         if(value.claimed)return value
       }catch{}
     }
     throw error
   }
 }
 async function request(type,fields={}){
   if(closed)throw Error('Use your existing passkey.')
   if(type==='recoveries')return (await post('recoveries',{ids:fields.ids})).value
   if(type==='cash'&&fields.action?.type==='claim')return claim()
   if(type==='cash'&&['status','history'].includes(fields.action?.type))return (await post(fields.action.type)).value
   if(type==='leave'){
     seat=null
     if(recovering||connection?.ws.readyState!==1)return true
   }
   if(recovering||type==='act'&&connection?.ws.readyState!==1)throw Error('Restoring your table. Please wait.')
   if(!opening&&connection?.ws.readyState!==1)opening=establish().finally(()=>{opening=null})
   const send=opening?await opening:connection.send
   if(type==='openStack'){
     const salt=bytesToHex(crypto.getRandomValues(new Uint8Array(32)))
     const client=chainLink(salt)
     try{localStorage.setItem('orbit-seed-'+client,salt)}catch{}
     const reservation=await send('reserve',{client,stack:fields.stack})
     if(reservation.client!==client||reservation.stack!==fields.stack||reservation.phase!=='reserved')throw Error('Commitment mismatch')
     return send('activate',{salt})
   }
   if(type==='stack'){
     const stack=await send('stack')
     if(stack?.phase==='reserved'){
       let salt
       try{salt=localStorage.getItem('orbit-seed-'+stack.client)}catch{}
       if(salt&&chainLink(salt)===stack.client)return send('activate',{salt})
     }
     return stack
   }
   if(type==='settleStack'){
     const {book,record}=await send('proof')
     const digest=book.salt?verify(book,record).digest:hash(book)
     if(!book.salt&&book.rounds.length)throw Error('Missing seed')
     return send('settleStack',{digest})
   }
   if(fields.action?.type==='authorize_play'){
     const next=await crypto.subtle.generateKey('Ed25519',false,['sign','verify'])
     const raw=b64(await crypto.subtle.exportKey('raw',next.publicKey))
     const value=await send(type,{...fields,action:{...fields.action,key:raw}})
     key=next;publicKey=raw
     return value
   }
   const value=await send(type,fields)
   if(type==='connect'){ticket=value.ticket;delete value.ticket}
   if(type==='join'||type==='act'||type==='view')return remember(value)
   return value
 }
 return {request,close(){closed=true;ticket=key=publicKey=null;connection?.ws.close()}}
}
