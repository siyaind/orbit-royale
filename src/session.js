import * as wallet from '../wallet/client.js'
const key='stellar-bay:guest'
function guestKey(fresh=false){
  let saved
  try {
    saved=sessionStorage.getItem(key)
    if(!saved){
      saved=localStorage.getItem(key)
      if(saved){sessionStorage.setItem(key,saved);localStorage.removeItem(key)}
    }
  }catch{}
  if(fresh||!/^[a-f0-9]{64}$/.test(saved)){
    saved=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
    try{sessionStorage.setItem(key,saved)}catch{}
  }
  return saved
}
export function session(events){
 let token=guestKey()
 // Fragments never enter HTTP request logs or referrer headers.
 function consumeInvite(){
   const hash=new URLSearchParams(location.hash.slice(1))
   if(!hash.has('room'))return
   history.replaceState(history.state,'',location.pathname+location.search)
   return hash.get('room').replace(/[\s-]/g,'').toUpperCase().slice(0,25)
 }
 let invite=consumeInvite()
 let blocked=false
 let socket,seq=0,delay=750,lastPos='',skew=0,online=false,me=null
 const waiting=new Map()
 const send=data=>{
    if(socket?.readyState!==1)return false
    socket.send(JSON.stringify(data))
    return true
 }
 function request(kind,extra={}){
   const id=++seq
   if((kind!=='hello'&&!online)||!send({...extra,kind,seq:id})){
     events.warn('Still connecting to the resort. Try again in a moment.')
     return Promise.resolve(false)
   }
   const connection=socket
   return new Promise(resolve=>{
     const timeout=setTimeout(()=>{waiting.delete(id);resolve(false);connection.close()},12000)
     waiting.set(id,result=>{clearTimeout(timeout);waiting.delete(id);resolve(result)})
   })
 }
 function detach(){
    online=false

    for(const cb of waiting.values())cb(false)
 }
 function open(){
    if(blocked||socket&&socket.readyState<2)return
    // A browser online event may arrive before the old socket's close event.
    detach()
    events.online(false)
    const url=new URL('/api/live',location.href)
    url.protocol=url.protocol==='https:'?'wss:':'ws:'
    const connection=socket=new WebSocket(url)
    connection.onmessage=({data})=>{
       if(connection!==socket||connection.readyState!==1)return
       const a=JSON.parse(data)
       if(a.kind==='challenge'){
          const passkey=wallet.token()
          request('hello',passkey?{passkey,invite}:{token,invite})
          return
       }
       if(a.inviteError){
          blocked=true
          waiting.get(a.seq)?.(false)
          events.inviteError(a.error,()=>{
            blocked=false
            invite=undefined
            refresh(false)
          })
          return
       }
       if(a.authError){
          waiting.get(a.seq)?.(false)
          wallet.logout().catch(()=>{}).finally(()=>{if(connection===socket)refresh(false)})
          return
       }
       if(a.kind==='pong'){skew=a.now-(Date.now()+a.sent)/2;return}
       if(!online&&a.now)skew=a.now-Date.now()
       if(a.error)events.warn(a.error)
       if(a.kind==='state'){
          invite=undefined
          me=a.me
          if(!online){online=true;delay=750;lastPos='';events.online(true);send({kind:'ping',sent:Date.now()})}
          try{events.state(me,a.view)}catch(e){console.error(e);events.warn('Reopen this table to try again.')}
       }
       if(a.kind==='reaction')events.reaction(a)
       if(a.kind==='world'){events.world(a.people,a.track)}
       waiting.get(a.seq)?.(!a.error)
    }
    connection.onclose=({code})=>{
      if(connection!==socket)return
      detach()
      events.online(false,code)
      if(code===4001){events.warn('This profile is open in another tab. Reload here to play.');return}
      setTimeout(open,delay);delay=Math.min(delay*1.6,12000)
    }
 }
 function refresh(keepRoom=true){
   if(keepRoom&&me?.lobby)invite=me.lobby
   const old=socket
   socket=null
   old?.close()
   open()
 }
 function move(p,d){
    if(!online)return
    const pos=[p.x,p.y,p.z,d].map(n=>+n.toFixed(2))
    const s=pos.join()
    if(lastPos!==s){lastPos=s;send({kind:'pos',pos})}
 }
 setInterval(()=>{if(online)send({kind:'ping',sent:Date.now()})},15000)
 window.addEventListener('hashchange',()=>{
   const code=consumeInvite()
   if(code===undefined)return
   if(blocked){history.replaceState(history.state,'',location.pathname+location.search+'#room='+encodeURIComponent(code));location.reload();return}
   if(!online){invite=code;refresh(false);return}
   if(me?.progress?.contest?.joined&&code!==me.lobby&&
       !confirm('Joining another room clears your current tournament score. Continue?'))return
   request('lobby',{op:'join',code})
 })
 // A duplicate tab may inherit sessionStorage from its opener. Keep the
 // first guest online and assign a separate practice identity to the copy.
 function begin(){
   window.addEventListener('online',open)
   open()
 }
 function claimGuest(){
   if(!navigator.locks)return begin()
   const name='orbit-guest-'+token.slice(0,16)
   navigator.locks.request(name,{ifAvailable:true},lock=>{
     if(!lock){token=guestKey(true);return claimGuest()}
     begin()
     return new Promise(resolve=>window.addEventListener('pagehide',resolve,{once:true}))
   }).catch(begin)
 }
 claimGuest()
 return {request,move,refresh,now:()=>Date.now()+skew,get me(){return me},get online(){return online}}
}
