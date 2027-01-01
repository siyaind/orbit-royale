import {createElement,UsersRound,LockKeyhole,Copy,RefreshCw,LogOut,X,ChevronRight,UserRound,Plus} from 'lucide'
const icon=i=>createElement(i).outerHTML
const games={derby:'Royal Derby',slots:'Sunset Sevens',blackjack:'Blackjack',baccarat:'Baccarat',poker:'Poker',craps:'Craps',roulette:'Roulette'}
const parse=input=>{
 const text=input.trim()
 const code=(text.includes('#')?new URLSearchParams(text.slice(text.indexOf('#')+1)).get('room')||'':text)
   .replace(/[\s-]/g,'').toUpperCase()
 return /^[A-F0-9]{24}$/.test(code)?code:''
}
export function lobby({net,toast,play,profile,share,meet,mute}){
 const d=document.createElement('dialog')
 d.id='orbit-lobby'
 d.setAttribute('aria-labelledby','orbit-room-title')
 d.innerHTML=`
  <div class="ol-flex"><div><b>Orbit Royale · Social</b><h2 id="orbit-room-title">Public plaza</h2></div>
   <button data-op="close" aria-label="Close lobby">${icon(X)}</button></div>
  <div class="ol-columns">
   <section class="ol-card">
    <div data-public>
     <h3>${icon(LockKeyhole)} Private room</h3>
     <p>Invite up to eight players to the plaza. <a href="/arena.html#friends" style="color:#88f8db">Open 20-player arena practice</a></p>
     <button class="ol-primary" data-op="create">${icon(Plus)} Create room</button>
     <form><label for="ol-invite">Have an invite?</label>
      <input id="ol-invite" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="2048" placeholder="Paste link or room code">
      <button data-op="join">Join room ${icon(ChevronRight)}</button></form>
    </div>
    <div data-private hidden>
     <h3>${icon(LockKeyhole)} <span></span></h3>
     <p>Anyone with your invite can join. Share it only with friends.</p>
     <small class="ol-network"></small>
     <code></code>
     <button data-op="share" class="ol-primary">${icon(Copy)} Copy invite link</button>
     <button data-op="rotate">${icon(RefreshCw)} Replace invite</button>
     <button data-op="leave">${icon(LogOut)} Return to public</button>
    </div>
    <small>Empty rooms expire after 30 minutes.</small>
    <div class="ol-error" role="alert"></div>
   </section>
   <section class="ol-members">
    <h3>${icon(UsersRound)} Online <span></span></h3>
    <ul aria-label="Players online"></ul>
    <p></p>
    <label class="ol-mute"><input type="checkbox" id="ol-mute"> Mute incoming reactions</label>
    <button data-op="profile">${icon(UserRound)} My profile</button>
   </section>
  </div>`
 d.querySelector('.ol-network').textContent=location.hostname==='localhost'?'Localhost links work on this device. Other devices need LAN mode.':'This link works on your local network.'
 document.body.append(d)
 const get=s=>d.querySelector(s),op=id=>get('[data-op="'+id+'"]')
 const list=get('ul'),field=get('#ol-invite'),error=get('.ol-error')
 get('#ol-mute').onchange=e=>mute(e.target.checked)
 let me=null,people=[],room=null,busy=false,confirming=false,stamp=''
 function warn(msg,success=false){error.classList.toggle('success',success);error.textContent=msg||''}
 function resetRotate(){
   confirming=false
   op('rotate').innerHTML=icon(RefreshCw)+' Replace invite'
 }
 function lock(){
   for(const id of ['create','join','share','rotate','leave'])op(id).disabled=busy||!me
   field.disabled=busy
 }
 function render(){
   const code=me?.lobby||''
   if(room!==code){
     room=code
     field.value=''
     resetRotate()
     warn('')
     get('h2').textContent=code?'Private room':'Public plaza'
     get('[data-private]').hidden=!code
     get('[data-public]').hidden=!!code
     get('code').textContent=code.match(/.{1,4}/g)?.join(' ')||''
   }
   get('[data-private] h3 span').textContent=me?.host?'Private · Host':'Private · Guest'
   op('rotate').hidden=!me?.host
   lock()
   const next=JSON.stringify([me?.id,!!me?.wallet,code,people.map(p=>[p.id,p.name,p.game,p.avatar,p.host,p.nearby])])
   if(next===stamp)return
   stamp=next
   get('.ol-members p').textContent=me?.wallet?'BAY poker pairs passkey players. Choose a game to follow a friend.':'Guest poker pairs guests using practice chips. Sign in at the cashier for BAY play.'
   get('.ol-members h3 span').textContent=people.length+(code?' / 8':'')
   const rows=new Map(Array.from(list.children,r=>[r.dataset.id,r]))
   const present=new Set(people.map(p=>p.id))
   for(const [id,row] of rows)if(!present.has(id))row.remove()
   for(const p of people){
     let row=rows.get(p.id)
     if(!row){
       row=document.createElement('li')
       row.dataset.id=p.id
       row.innerHTML='<i></i><div><strong></strong><small></small></div><button data-op="follow">Follow</button>'
       list.append(row)
     }
     const self=p.id===me?.id,game=Object.hasOwn(games,p.game)?p.game:''
     row.querySelector('i').textContent=Array.from(p.name||'?')[0].toUpperCase()
     row.querySelector('i').style.setProperty('--tone',String(175+(Number(p.avatar)||0)*24))
     row.querySelector('strong').textContent=p.name+(self?' · You':'')+(p.host?' · Host':'')
     row.querySelector('small').textContent=game?games[game]:p.nearby?'Nearby':'Exploring'
     const follow=row.querySelector('button')
     follow.hidden=self||(!game&&!code)
     follow.dataset.op=game?'follow':'meet'
     follow.dataset.game=game||p.id
     follow.textContent=game?'Follow':p.nearby?'React':'Walk to'
     follow.setAttribute('aria-label',game?'Follow '+p.name+' to '+games[game]:(p.nearby?'React to ':'Walk to ')+p.name)
   }
 }
 function update(who,roster){
   me=who
   people=roster||[]
   if(d.open)render()
 }
 function open(){
   if(d.open)return
   me=net.me||me
   warn('')
   render()
   d.showModal()
 }
 const close=()=>d.close()
 d.onclose=()=>{field.value='';resetRotate()}
 d.onkeydown=e=>e.stopPropagation()
 d.onsubmit=e=>{e.preventDefault();act('join')}
 d.onclick=e=>{
   const btn=e.target.closest('button')
   if(!btn||btn.disabled||btn.dataset.op==='join')return
   act(btn.dataset.op,btn.dataset.game)
 }
 async function act(id,game){
   if(id==='close')return close()
   if(busy)return
   warn('')
   if(id==='profile'){close();profile();return}
   if(id==='follow'&&Object.hasOwn(games,game)){close();play(game);return}
   if(id==='meet'){
     const person=people.find(p=>p.id===game)
     if(!person||person.game)return warn('This player moved. Choose them again.')
     close()
     return meet(person)
   }
   if(['create','join','leave'].includes(id)&&me?.progress?.contest?.joined&&
      !confirm('Changing rooms leaves the current tournament and clears its score. Continue?'))return
   if(id==='rotate'&&!confirming){
     confirming=true
     op('rotate').textContent='Confirm replacement'
     return warn('Previous invitations will stop working.')
   }
   const code=id==='join'?parse(field.value):undefined
   if(id==='join'&&!code){field.focus();return warn('Enter a 24-character room code or paste the invite link.')}
   busy=true
   lock()
   try{
     if(id==='share'){warn(await share(),true);return}
     if(await net.request('lobby',{op:id,code})){
       if(net.me)me=net.me
       render()
       const note=({create:'Room created',join:'Joined room',rotate:'Invite replaced',leave:'Back in public'})[id]
       if(d.open)warn(note,true);else toast(note)
     }
   }catch(e){warn(e.message||'Please try again.')}
   finally{busy=false;lock();resetRotate()}
 }
 function failed(msg,retry){
   close()
   const notice=document.createElement('dialog')
   notice.id='orbit-expired'
   notice.innerHTML='<h2>Room unavailable</h2><p></p><button class="solid">Continue without invite</button>'
   notice.querySelector('p').textContent=msg+' Continue to your last available room or the public plaza.'
   notice.querySelector('button').onclick=()=>{notice.close();notice.remove();retry()}
   notice.oncancel=e=>e.preventDefault()
   document.body.append(notice)
   notice.showModal()
 }
 return {open,update,close,warn,failed}
}
