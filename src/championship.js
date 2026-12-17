import {plan,submission,blind,audit} from '../engine/jockey.js'
import {leaderboard,btn,setup,standing,pitch,settings,reserves,lab,chainLinks,short} from './cup-panels.js'
import {prove} from './prover.js'
import {replay} from './cup-replay.js'
const valid=id=>/^[1-9][0-9]{0,15}$/.test(id)
const randomId=()=>String(Number(BigInt('0x'+crypto.randomUUID().replaceAll('-','').slice(0,12)))||1)
const shareUrl=id=>location.origin+'/?play=jockey&race='+id
const remember=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
const recall=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
export function championship({game,wallet,call,act,desk}){
 const d=document.createElement('dialog')
 d.id='jockey';d.setAttribute('aria-label','Orbit Championships')
 document.body.append(d)
 const $=s=>d.querySelector(s)
 const player=()=>wallet()?.player
 const cup=(op,data={})=>call('championship',{op,...data})
 const key=()=>['orbit-proof',player(),id].join('-')
 let tab='home',seats=2,listed=true,alloc=[40,30,30],boost=2
 let id=new URLSearchParams(location.search).get('race')
 if(!valid(id))id=null
 let race,working=false,msg='',busyPoll=null,stop,info,download,timer,retryAt=0
 const personal=()=>race?.riders.find(r=>r.player===player())
 const historyKey=()=> 'cup-history-'+player()
 const signup=()=>`<section><b>Player access</b><h3>Ride with a passkey</h3><p>Open a free smart wallet. No deposit, welcome claim or browser extension needed.</p>${btn('login','Use existing passkey','gold')}${btn('register','Create passkey wallet')}</section>`
 function controls(){
   if(!player())return signup()
   if(!wallet().session||Number(wallet().session.expires)*1000<Date.now())return `<section><b>Free entry</b><h3>Approve a rider key</h3><p>This uses the existing gameplay key system. The new 30-minute permission replaces an expired or missing key with a 1 BAY cap, below the minimum paid stack. No chips are spent.</p>${btn('rider','Approve free play','gold')}</section>`
   return ''
 }
 function lobby(){
   const history=recall(historyKey())
   return pitch()+`<div class="jc-grid">${setup(alloc,boost)}
   ${controls()||`<section><b>Matchmaking</b><h3>Choose your field</h3>
   <div class="jc-buttons">${btn('two','Duel · 2',seats===2?'chosen':'')}${btn('four','Cup · 4',seats===4?'chosen':'')}</div>
   <div class="jc-buttons">${btn('listed','Public',listed?'chosen':'')}${btn('private','Unlisted',!listed?'chosen':'')}</div>
   <p>${listed?'Meet the next available riders.':'Invite friends with a link. The room ID is public on Stellar.'} The field must fill in 5 minutes. Tied winners split the prize.</p>
   ${btn('join',listed?'Find a race':'Create invite race','gold')}
   </section>`}</div>
   <div class="jc-buttons"><input name="code" aria-label="Cup ID" inputmode="numeric" placeholder="Enter a Cup ID" maxlength="16">${btn('watch','Join or watch')}</div>
   ${Array.isArray(history)?'<div class="jc-buttons">'+history.filter(valid).slice(0,3).map(x=>btn('past-'+x,'#'+x)).join('')+'</div>':''}
   <div class="jc-buttons">${btn('past-112617770473582','Watch a four-rider tie')}${btn('week','Weekly leaderboard')}</div>
   <small>Prizes are sponsored Testnet assets with no monetary value. Watch a race by sharing its ID.</small>`
 }
 function room(){
   if(!race)return '<section>Reading this Cup from Stellar…</section>'+btn('home','Back to lobby')
   let action=''
   if(race.stage===0&&!personal())action=controls()||setup(alloc,boost)+btn('enter','Lock plan & join','gold')
   else if(race.stage<2){
     const text=race.stage===0?'Share the link or wait for the other riders.':personal()&&!personal().pace?'Keep the original tab open for proof submission.':'Waiting for all riders to reveal.'
     action=`<section><h3>${personal()?'You’re in':'Spectating'}</h3><p>${text} The last accepted proof triggers payout and the 3D replay. Missing reveals forfeit after 150 seconds. An unfilled race releases the prize.</p>${btn('sync','Refresh race')}</section>`
   }else action=`<section><h3>${race.stage===3?'Gates closed':Number(personal()?.paid)>0?'Champion payout sent':'Competition complete'}</h3><p>${race.stage===3?'No award was issued.':'Sector powers are shown in racing order. Each duel gives two points per win and one per draw. Payouts go straight to the smart wallet.'}</p>${race.stage===2?btn('replay','Watch 3D replay','gold'):''}${btn('home','Race again')}${btn('cash','Open cashier')}${chainLinks}</section>`
   return `<div class="jc-grid">${standing(race,player())}<div class="jc-side">${action}</div></div>
   <div class="jc-buttons"><input aria-label="Invite URL" readonly value="${shareUrl(id)}">${btn('share','Copy invite','mint')}${btn('home','Lobby')}</div>`
 }
 function draw(){
   if(stop)return
   const content=tab==='home'?lobby():tab==='race'?room():tab==='lab'?lab():!info?'<p>Loading…</p>':tab==='week'?leaderboard(info):tab==='reserves'?reserves(info):player()?settings(info):signup()
   d.innerHTML=`<header><div><b>Orbit Royale · Testnet</b><h3>Championships</h3></div>${btn('close','✕')}</header>
    <nav>${[['home','Jockey Cup'],['reserves','Reserves'],['limits','Play limits'],['lab','Privacy lab']].map(([k,v])=>btn(k,v,k===tab||k==='home'&&tab==='race'?'chosen':'')).join('')}</nav>
    ${content}<div role="status" class="jc-status"></div>`
   status(msg);countdown()
 }
 function status(text){
   msg=text
   if($('.jc-status'))$('.jc-status').textContent=text
   for(const b of d.querySelectorAll('button,input,select'))b.disabled=working&&b.dataset.jc!=='close'
 }
 function countdown(){
   const el=$('[data-countdown]')
   if(!el||!race)return
   const left=Math.ceil((Number(race.due)*1000-Date.now())/1000)
   el.textContent=left>0?(race.stage?'Reveal':'Entry')+' closes in '+left+'s':'Closing on Stellar…'
 }
 function startReplay(){
   if(!race||!audit(race))throw Error('Could not verify the final results.')
   status('')
   stop=replay(d,game,race,player(),()=>{stop=null;draw()})
 }
 async function openRoom(code){
   if(!valid(code))throw Error('Enter a numeric Cup ID.')
   id=code;race=null;tab='race';draw()
   const data=await cup('race',{id})
   if(!data){tab='home';id=null;throw Error('Cup not found. Check the invite.')}
   race=data
   seats=race.seats;listed=race.listed
   draw()
 }
 async function loadTab(next){
   stop?.();if(next==='home'){id=null;race=null}tab=next;info=null;msg='';draw()
   if(['week','reserves'].includes(next))info=await cup(next)
   if(next==='limits')info=player()?await call('limits'):{}
   if(next==='home'&&player()){
     const seat=await cup('seat')
     if(seat!=='0')return openRoom(seat)
   }
   draw()
 }
 async function enter(joining){
   let code=joining?id:listed?await cup('waiting',{seats}):'0'
   if(code==='0')code=randomId()
   if(listed&&!joining){
     const current=await cup('race',{id:code})
     if(current&&Number(current.due)*1000<Date.now()){
       await cup('timeout',{id:code})
       code=randomId()
     }
   }
   id=code
   const storage=key()
   const saved=recall(storage)
   if(saved&&await cup('seat')===id)return openRoom(id)
   status('Proving your plan locally…')
   const x=submission(await prove('ride',plan(player(),id,alloc,boost)))
   remember(storage,x)
   if(recall(storage)?.lock!==x.lock)throw Error('Enable browser storage to recover your reveal.')
   status('Reserving a free seat on Stellar…')
   await cup('enter',{id,listed,seats,lock:x.lock})
   remember(historyKey(),[id,...(recall(historyKey())||[]).filter(v=>v!==id)].slice(0,8))
   await openRoom(id)
   status('Plan locked. Keep this page open.')
 }
 async function sync(){
   if(!race||race.stage>=2)return
   const data=await cup('race',{id})
   if(!data||String(data.id)!==id)return
   // Keep sliders and pending clicks intact across unchanged background reads.
   if(data.stage===0&&race.stage===0&&data.riders.length===race.riders.length&&Number(data.due)*1000+6000>Date.now()){
     countdown();return
   }
   race=data
   if(race.stage<2&&Number(race.due)*1000+6000<Date.now()){
     if(!player()){draw();return}
     await cup('timeout',{id})
     race=await cup('race',{id})
   }else if(race.stage===1&&personal()&&!personal().pace){
     const x=recall(key())
     if(!x||x.lock!==personal().lock)throw Error('Missing proof. Reopen the original browser and wallet.')
     status('Soroban is checking your proof…')
     await cup('reveal',{id,pace:x.pace,proof:x.proof})
     race=await cup('race',{id})
   }
   status('')
   if(race.stage>=2&&player())await act('status')
   if(race.stage===2&&d.open)startReplay()
   else draw()
 }
 function poll(){
   if(working||busyPoll||!d.open||tab!=='race'||!race||race.stage>=2||Date.now()<retryAt)return
   busyPoll=sync().catch(e=>{retryAt=Date.now()+4500;status(e.message)}).finally(()=>{busyPoll=null})
 }
 async function handle(k){
   if(k==='close')return d.close()
   if(k==='share'){
     const input=$('[aria-label="Invite URL"]');input.select()
     try{await navigator.clipboard.writeText(input.value);status('Invite link copied.')}catch{status('Copy the selected invite link.')}
     return
   }
   if(k==='replay')return startReplay()
   if(k==='cash'){d.close();desk();return}
   if(k==='download'){
     const link=document.createElement('a')
     link.href=URL.createObjectURL(new Blob([JSON.stringify(download)],{type:'application/json'}))
     link.download='orbit-notes-proof.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);return
   }
   if(k==='split'){
     const value=Number($('[name=original]').value),pay=Number($('[name=payment]').value)
     if(!Number.isInteger(value)||!Number.isInteger(pay)||pay<1||value<pay||value>100000000)throw Error('Enter whole amounts within the sample balance.')
     status('Generating and checking the proof on this device…')
     download=await prove('notes',{value:[value,pay,value-pay],blind:[blind(),blind(),blind()]})
     $('#jc-notes').innerHTML='<h3 class="jc-match">✓ Split verified</h3>'+download.publicSignals.map((v,i)=>rowForNote(i,v)).join('')+btn('download','Download public proof')
     status('No payment was made.');return
   }
   if(['week','reserves','home','lab','limits'].includes(k))return loadTab(k)
   if(['register','login','rider'].includes(k)){
     status('Approve the passkey request…')
     await act(k)
     if(!player()||(k==='rider'&&!wallet().session))throw Error('Approval incomplete. Try your original passkey.')
     if(tab==='race')return openRoom(id)
     return loadTab(tab)
   }
   if(k==='save'||k.startsWith('rest-')){
     const change=k==='save'?Object.fromEntries([...d.querySelectorAll('select')].map(s=>[s.name,Number(s.value)])):{rest:Number(k.slice(5))}
     if(k==='save')change.games=[...d.querySelectorAll('input:checked')].map(c=>c.value)
     info=await call('limits',{change})
     draw();status(k==='save'?'Saved. Revoke and re-enable play to update the onchain budget.':'Break active.');return
   }
   if(k==='watch'||k.startsWith('past-'))return openRoom(k==='watch'?$('[name=code]').value.trim():k.slice(5))
   if(k==='join'||k==='enter')return enter(k==='enter')
   if(k==='sync')return sync()
   if(k==='two'||k==='four')seats=k==='two'?2:4
   if(k==='private'||k==='listed')listed=k==='listed'
   if(k.startsWith('boost-'))boost=Number(k.slice(6))
   if(k==='front')alloc=[55,25,20]
   if(k==='even')alloc=[34,33,33]
   if(k==='late')alloc=[20,35,45]
   draw()
 }
 function rowForNote(i,v){return '<small>'+['Input','Payment','Change'][i]+' · '+short(v)+'</small>'}
 d.oninput=e=>{
   if(!e.target.hasAttribute('data-leg'))return
   const i=Number(e.target.dataset.leg),a=(i+1)%3,b=(i+2)%3
   alloc[i]=Number(e.target.value)
   const rest=100-alloc[i]
   alloc[b]=Math.min(alloc[b],rest);alloc[a]=rest-alloc[b]
   d.querySelectorAll('.jc-range').forEach((r,j)=>{r.querySelector('input').value=alloc[j];r.querySelector('output').value=alloc[j]})
 }
 async function run(f){
   working=true;status('')
   try{await f()}catch(e){msg=e.message;draw()}
   finally{working=false;status(msg)}
 }
 d.onclick=e=>{
   const k=e.target.closest('[data-jc]')?.dataset.jc
   if(!k||working)return
   if(k==='close')return d.close()
   if(k==='share')return handle(k)
   if(busyPoll){
     const pending=busyPoll
     return run(async()=>{
       await pending
       if(!d.open||stop)return
       if(k==='enter'&&(race?.stage!==0||personal()))throw Error('Entry closed. Check the updated field.')
       await handle(k)
     })
   }
   run(()=>handle(k))
 }
 d.oncancel=e=>{if(working)e.preventDefault()}
 d.onclose=()=>{clearInterval(timer);stop?.()}
 return async function open(target='home'){
   if(d.open||working)return
   if(busyPoll)await busyPoll
   if(d.open||working)return
   d.showModal();clearInterval(timer)
   timer=setInterval(()=>{countdown();poll()},2500)
   await run(()=>target==='home'&&id?openRoom(id):loadTab(target))
 }
}
