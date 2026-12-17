import {startAuthentication,startRegistration} from '@simplewebauthn/browser'
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
export function wire(emit){
 const url=new URL('/api/stellar',location.origin)
 url.protocol=location.protocol==='https:'?'wss:':'ws:'
 const ws=new WebSocket(url),waiting=new Map()
 let key,seq=0
 const ready=new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=()=>no(Error('Unable to connect to Stellar.'))})
 const ping=setInterval(()=>{if(ws.readyState===1)ws.send('{"type":"ping"}')},14000)
 ws.onclose=()=>{
    clearInterval(ping)
    for(const f of waiting.values())f({error:'Connection closed. Reconnect with your passkey.'})
    emit({type:'disconnect'})
 }
 ws.onmessage=async({data})=>{
   const m=JSON.parse(data)
   if(m.type==='ask'){
     let value=null
     try{
       if(m.kind==='debit'){
         const bytes=Uint8Array.from(atob(m.challenge.replaceAll('-','+').replaceAll('_','/')),v=>v.charCodeAt(0))
         value=b64(await crypto.subtle.sign('Ed25519',key.privateKey,bytes))
       }else value=await (m.kind==='register'?startRegistration:startAuthentication)({optionsJSON:m.options})
     }catch(e){emit({type:'failure',error:e.message})}
     ws.send(JSON.stringify({type:'answer',n:m.n,value}))
   }else if(m.seq)waiting.get(m.seq)?.(m)
   else if(m.type!=='pong')emit(m)
 }
 async function request(type,fields={}){
   await ready
   if(ws.readyState!==1)throw Error('Reconnect with your passkey.')
   if(fields.action?.type==='authorize_play'){
     key=await crypto.subtle.generateKey('Ed25519',false,['sign','verify'])
     fields.action.key=b64(await crypto.subtle.exportKey('raw',key.publicKey))
   }
   const n=++seq
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>ws.close(),175000)
     waiting.set(n,m=>{clearTimeout(timer);waiting.delete(n);if(m.error)reject(Error(m.error));else resolve(m.value)})
     ws.send(JSON.stringify({...fields,seq:n,type}))
   })
 }
 return {request,close:()=>ws.close()}
}
