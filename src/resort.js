import * as T from 'three'

import {createElement, Coins,Gamepad2, UserRound, UsersRound, Activity, Wallet, GraduationCap, Flag, Spade, Diamond, Club, ChevronRight, Footprints, X, CircleDot, Cherry, Check, Smile, Share2, RefreshCw, Dice5, ArrowLeft} from 'lucide'
import {sites,local,nearCashier} from './plaza.js'
import {lobby} from './lobby.js'
import {reactions} from './reactions.js'
import {session} from './session.js'
import {social} from './social.js'
import {person} from './people.js'
import {poster} from './posters.js'
import blackjack from './games/blackjack.js'
import poker from './games/poker.js'
import roulette from './games/roulette.js'
import slots from './games/slots.js'
import craps from './games/craps.js'
import baccarat from './games/baccarat.js'
import derby from './games/derby.js'
import {derbyClock} from './derby-clock.js'
import {testnet} from './testnet.js'
import {cashier} from './cashier.js'
import {progressPanel} from './progression.js'

const icon=n=>createElement(n).outerHTML
const places={
  cup:['BAY Cashier','Wallet & treasury',Wallet],
  derby:['Royal Derby','Live racing',Flag,derby,0,-7.75],
  poker:['Poker','Heads-up Hold’em',Spade,poker,-6.47,-15.71],
  blackjack:['Blackjack','Beat the dealer',Club,blackjack,-6.47,-7.27],
  roulette:['Roulette','Live European wheel',CircleDot,roulette,6.47,-7.27],
  slots:['Sunset Sevens','Three-reel slots',Cherry,slots,-12.5,-7.95],
  craps:['Craps','Pass line & field',Dice5,craps,0,-15.71],
  baccarat:['Baccarat','Punto banco',Diamond,baccarat,6.47,-15.71]
}
const classic=true
const ids=Object.keys(places)
const $=s=>document.querySelector(s)
const money=n=>n.toLocaleString('en-US')
const bind=(sel,fn)=>$(sel).onclick=fn
const gameLink=new URL(location.href).searchParams.get('play')
const tabBtn=(id,title,sym)=>`<button type="button" id="${id}" aria-label="${title}" title="${title}">${icon(sym)}</button>`
// Anchor the menu and the proximity triggers to the same points on the resort map.
function anchor(id,x=places[id][4],z=places[id][5]){
 const race=id==='derby'
 const [cx,cz,r]=sites[race?'derby':'casino']
 const at=(a,b,y)=>new T.Vector3(cx+a*Math.cos(r)+b*Math.sin(r),y,cz+b*Math.cos(r)-a*Math.sin(r))
 const slot=id==='slots'
 const home=race?at(x,z,0):slot?at(x-Math.sign(x)*1.71,z,0):at(x,z+2.65,0)
 const focal=at(x,z,slot?1.65:1.18)
 const cam=slot?at(x-Math.sign(x)*2.66,z,1.92):at(x,z+3.36,2.78)
 return {id,home,focal,cam,yaw:slot?Math.sign(x)*Math.PI/2-r:-r,tag:at(x,z,slot?2.68:2.05)}
}
export const points=ids.filter(id=>id!=='cup').map(id=>anchor(id))
for(const x of [-12.5,12.5])for(const z of [-7.95,-15.48])if(x>0||z!==-7.95)points.push(anchor('slots',x,z))
export function resort(game,input,hero,shadow,sonic){
 const {position:p,camera}=game,sceneGuests=social(game)
 game.ticks.push(sceneGuests.tick)
 let live=null,isLive=false,practiceClock
 let me=null,avatar=0,outfit=0,roster=[],panel='',busy=false,requested=null,active='',mount,focused
 let toastTimer,newPlayer=true,lastSend=0,near,lastView=null
 let focusAt=0,resetAngle,focusPoint,ownMesh=hero.root.children[0]
 const originalHero={...hero}
 const visitor=()=>me?.name||'Guest'
 const setAvatar=(index,look=0)=>{
   if(avatar===index&&outfit===look)return
   const model=index||look?person(index,look):originalHero
   hero.root.remove(ownMesh)
   ownMesh=index||look?model.root.children[0]:originalHero.mesh
   hero.root.add(ownMesh)
   hero.update=model.update;avatar=index;outfit=look
 }
 originalHero.mesh=ownMesh
 const hud=$('#interface')
 hud.insertAdjacentHTML('beforeend',`
  <div id="bank-strip"><button id="profile" title="Profile and chips" aria-label="Profile and chips" class="glass"><i>${icon(UserRound)}</i><span><small id="myname">Guest</small><strong>${icon(Coins)}<span id="chips">…</span></strong></span></button>
  <button class="glass" id="online" title="Friends and private rooms (L)" aria-keyshortcuts="L"><i></i><span>Connecting</span>${icon(UsersRound)}</button></div>
  <div id="live-marks"></div>
  <div id="play-dock">
   <a class="glass" id="academy-dock" href="/arena.html" aria-label="Trading Academy and arena">${icon(GraduationCap)} Academy</a>
   ${ORBIT_TESTNET?'<button class="glass" id="jockey-dock">'+icon(Flag)+' Jockey Cup</button>':''}
   <button class="glass" id="cash-dock" aria-label="BAY Cashier">${icon(Wallet)}<span>Cashier</span></button>
   <button class="solid" id="games">${icon(Gamepad2)} Games <kbd>G</kbd></button>
  </div>
  <button class="glass" id="nearby" hidden></button>
  <div id="cheers"><button class="glass" id="emotes" aria-label="Reactions">${icon(Smile)}</button>
  <div class="glass" id="reactions" hidden></div></div>`)
 document.body.insertAdjacentHTML('beforeend',`
 <div id="bay-screen" hidden><section id="bay-box" role="dialog" aria-modal="true" aria-labelledby="play-name">
  <div class="bay-bar"><button id="bay-back" title="All games" aria-label="All games">${icon(ArrowLeft)}</button><span class="bay-symbol"></span><div><small id="play-sub"></small><strong id="play-name"></strong></div><div class="bay-spacer"></div>
  <button id="bay-stack" title="Test chips · no cash value">${icon(Coins)} <span></span></button>
  ${tabBtn('bay-invite','Invite a friend',Share2)}
  <button id="exit-play" title="Exit" aria-label="Exit"><span>Leave</span>${icon(X)}</button></div>
  <div class="play-body"></div>
 </section></div>
 <div id="bay-toast" role="status" hidden></div>`)
 const screen=$('#bay-screen'),box=$('#bay-box'),body=()=>box.querySelector('.play-body')
 const nearby=$('#nearby')
 const iconTags=points.map((a,i)=>{
    const label=document.createElement('button')
    label.className='table-mark'
    label.innerHTML=icon(places[a.id][2])+places[a.id][0]
    label.onclick=()=>walkTo(a)
    $('#live-marks').appendChild(label);label.hidden=true
    return label
 })
 function toast(s){
    const m=$('#bay-toast');m.textContent=s;m.hidden=false
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>m.hidden=true,4100)
 }
 function balance(){
    if(!me&&!live)return
    const showing=live||me
    $('#myname').textContent=visitor()
    const asset=live?.stack?' BAY · stack':live||me.wallet?' BAY':' practice'
    $('#chips').textContent=money(showing.chips)+asset
    if(classic){
       $('#bay-stack span').textContent=money(showing.chips)+asset
       $('#bay-stack').classList.toggle('needs-refill',showing.chips<100)
    }
    $('#profile').classList.toggle('member',!!live||!!me.wallet)
 }
 function onlineText(){
   $('#online').classList.toggle('connected',net.online)
   $('#online span').textContent=net.online?(me?.lobby?'Private':'Friends')+' · '+Math.max(1,roster.length)+' online':'Connecting'
   if(panel==='games')for(const b of document.querySelectorAll('[data-count]')){
      const count=roster.filter(a=>a.game===b.dataset.count).length
      b.hidden=!count;b.textContent=count+' playing'
   }
 }
 const net=session({
    reaction:event=>cheers.receive(event),
    inviteError:(msg,retry)=>{
       newPlayer=false
       input.cancel()
       friends.failed(msg,retry)
    },
    warn:msg=>{
       if($('#orbit-lobby')?.open)friends.warn(msg)
       else toast(msg)
       if(msg.includes('Enable gameplay')||msg.includes('Sign in again'))openDesk()
    },
    online(on,code){
       queueMicrotask(()=>{onlineText();if(code===4001)$('#online span').textContent='Reconnect'})
    },
    world(people,track){
       if(!isLive)game.derbyStatus=track;roster=people;sceneGuests.update(people,me?.id);onlineText()
       friends.update(me,people);cheers.update(me,people)
    },
    state(player,view){
       if(me&&(me.id!==player.id||!!me.lobby!==!!player.lobby)){
         roster=[];sceneGuests.update([],player.id)
       }
       me=player;friends.update(me,roster);cheers.update(me,roster);onlineText();balance();setAvatar(me.avatar,me.outfit||0)
       if(!isLive&&active&&active!=='cup'&&active!==me.game&&mount){
          close();toast('Your seat expired while you were away. Choose a game to sit down again.')
       }
       if(!isLive&&active==='derby'&&me.game==='derby'&&view?.track){
         practiceClock??=derbyClock()
         practiceClock.update({now:net.now(),view})
       }
       if(!isLive&&classic&&me.game&&active===me.game&&view){lastView=view;mount?.update(view)}
       if(newPlayer){
          newPlayer=false
          if(ORBIT_TESTNET&&['jockey','reserves','limits','lab'].includes(gameLink))return
          const id=gameLink==='cashier'?'cup':ids.includes(gameLink)?gameLink:me.game
          if(id&&ids.includes(id)&&!game.layer)setTimeout(()=>{if(!panel)play(id,undefined,id==='cup'?new URLSearchParams(location.search).get('game')||'derby':'derby')},100)
       }
    }
 })
 const friends=lobby({net,toast,play,profile,share,mute:value=>cheers.mute(value),meet(person){
   if(person.nearby)return cheers.direct(person.id)
   game.manual()
   const [x,,z]=person.pos
   const gap=Math.hypot(p.x-x,p.z-z)||1
   input.go(x+(p.x-x)/gap,z+(p.z-z)/gap,person.name)
   toast(input.path.length?'Walking to '+person.name+'’s last position.':'No clear path. Try a closer spot.')
 }})
 const cheers=reactions({net,toast,game})
 function openFriends(){
   input.clear();input.cancel();game.manual()
   friends.open()
 }
 game.now=()=>isLive?counter.now():practiceClock?.now()??net.now()
 const counter=(ORBIT_TESTNET?testnet:cashier)({toast,game,
 onView:v=>{
   if(!isLive||v.game!==active)return
   lastView=v.view
   if(active==='derby')game.derbyStatus=v.view.track
   mount?.update(lastView)
 },
 onChange:state=>{
   live=state
   if(active&&!isLive&&state)close()
   balance()
 },
 onLost:()=>{
   live=null
   if(isLive)close()
   balance()
 },
 refresh:()=>{
   if(panel==='profile'||active)close()
   net.refresh()
 },openGame:id=>{
   if(panel)leave()
   if(!panel){if(id==='games')menu();else play(id)}
 }})
 const desk={id:'cup'}
 function openDesk(){
   if(isLive&&(busy||counter.locked)){toast('Finish your Testnet round to open the cashier.');return}
   if(isLive)close()
   input.cancel()
   counter.open()
 }
 function frame(type,title,sub,symbol){
   if($('#panel').open)$('#close').click()
   game.layer=true;input.paused=true;input.cancel();requested=null
   $('#reactions').hidden=true
   panel=type;screen.dataset.view=type;screen.hidden=false
   hud.hidden=true
   $('#play-sub').textContent=sub
   $('#play-name').textContent=title
   $('.bay-symbol').innerHTML=icon(symbol)
   $('#bay-back').hidden=!ids.includes(type)
   $('#bay-invite').hidden=type==='profile'
   $('#bay-stack').hidden=!classic||type==='cup'||type==='profile'
   $('#exit-play span').hidden=!ids.includes(type)
   body().replaceWith(Object.assign(document.createElement('div'),{className:'play-body'}))
   $('#exit-play').focus({preventScroll:true})
   return body()
 }
 function end(){
   mount?.destroy?.();mount=null
   if(isLive)counter.leave()
   isLive=false;practiceClock=null;delete box.dataset.testnet
   if(active&&active!=='cup'&&net.online)net.request('leave')
   active='';game.playing=false;focused=null;game.pauseWorld=false
   hero.root.visible=shadow.visible=true
 }
 function close(){
   end();game.layer=false;panel='';hud.hidden=false;screen.hidden=true
   body().replaceChildren();input.paused=false;$('#view').focus({preventScroll:true})
 }
 function leave(home=false){
   if(!panel)return
   if(isLive&&(busy||counter.locked)){toast('Wait for confirmation or finish your Testnet round.');return}
   if(active==='poker'&&lastView?.phase==='hand'&&!confirm('Leave the hand and fold?'))return
   if(home){end();menu()}else close()
 }
 bind('#exit-play',()=>leave())
 bind('#bay-back',()=>leave(true))
 bind('#bay-invite',()=>{if(active)share();else {close();openFriends()}})
 bind('#bay-stack',async()=>{
   if(live||me?.wallet||me?.chips>=100)return openDesk()
   if(await net.request('refill'))toast('Your practice balance is back to 10,000 chips.')
 })
 screen.onpointerdown=e=>{if(e.target===screen&&!active)leave()}
 document.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat||document.querySelector('dialog[open]'))return
    if(e.key==='Escape'&&panel){e.preventDefault();leave();return}
    if(e.target.matches('input,textarea')||panel)return
    if(e.code==='KeyL'){e.preventDefault();openFriends()}
    if(e.code==='KeyG'){e.preventDefault();menu()}
    if(e.code==='KeyE'&&near){e.preventDefault();play(near.id,near)}
 })
 async function share(){
   const url=new URL(location.origin+location.pathname)
   if(active)url.searchParams.set('play',active)
   if(me?.lobby)url.hash=new URLSearchParams({room:me.lobby})
   try{
     await navigator.clipboard.writeText(url.href)
     const note=me?.lobby?'Private invite copied.':'Public game link copied.'
     if(!$('#orbit-lobby').open)toast(note)
     return note
   }catch{prompt('Copy this invite link',url.href)}
 }
 function walkTo(a){
    if(panel)close()
    const d=p.distanceTo(a.home)
    if(d<1.1)return play(a.id,a)
    input.go(a.home.x,a.home.z,places[a.id][0])
    requested=a
    if(!input.path.length){requested=null;toast('Move a little closer to the table.')}
 }
 game.manual=()=>{requested=null}
 game.arrive=()=>{const a=requested;requested=null;if(a&&!panel&&a.home.distanceTo(p)<1.05)queueMicrotask(()=>play(a.id,a))}
 function menu(){
    const content=frame('games','Choose a game','Orbit Royale',Gamepad2)
    content.innerHTML=`<div role="navigation" class="arena-nav" aria-label="Trading arena">
      <a href="/arena.html">${icon(GraduationCap)} Trading Academy ${icon(ChevronRight)}</a>
      <a href="/arena.html#royale">Liquidation Royale</a>
      <a href="/arena.html#bull">Bull vs Bear</a>
      <a href="/arena.html#friends">20-player practice</a>
      <a href="/arena.html#replay">XLM replay</a>
    </div><section class="play-menu">${ids.map(id=>{
      const [title,desc]=places[id]
      return `<article class="tile tile-${id}"><button data-play="${id}">
      <div class="picture">${poster(id)}<small hidden data-count="${id}"></small></div>
      <div class="tile-info"><strong>${title}</strong><span>${desc}</span></div></button>
      ${id==='cup'?'<span class="chain-chip">BAY</span>':`<button class="walk-here" data-walk="${id}" title="Walk to ${title}" aria-label="Walk to ${title}">${icon(Footprints)}</button>`}</article>`
    }).join('')}</section><div class="bay-note">${icon(Footprints)} Select a game to sit down, or tap its footprints to walk there.</div><div class="bay-notice">Local Stellar simulation · Practice chips and BAY have no monetary value.</div>`
    content.onclick=e=>{
       const {play:id,walk}=e.target.closest('button')?.dataset||{}
       if(id)play(id)
       if(walk)walkTo(points.find(a=>a.id===walk))
    }
    onlineText()
 }
 async function play(id,a=points.find(pt=>pt.id===id),initial='derby'){
    if(id==='cup'||id==='cashier')return openDesk()
    if(busy||active||!ids.includes(id))return
    if(!live&&!net.online){toast('Connecting to the resort. Try again shortly.');return}
    if(counter.busy){toast('Please wait for the cashier.');return}
    if(live&&(!counter.canPlay()||live.stack?.game&&live.stack.game!==id))return openDesk()
    busy=true
    isLive=!!live
    if(isLive)box.dataset.testnet='1'
    const [title,,sym,load]=places[id]
    const root=frame(id,title,isLive?'Play stack · Testnet':me.wallet?'Stellar · local BAY':'Guest · practice chips',sym)
    const api={testnet:isLive,world:game,now:game.now,me:()=>live?{...me,chips:live.chips}:me,close:()=>leave(),
       sound:s=>sonic[s]?.(),
       async send(action){
          if(busy||active!==id||!root.isConnected)return false
          if(me?.wallet&&!counter.canPlay()){openDesk();return false}
          busy=true
          try{return isLive?await counter.action(action):await net.request('act',{id,action})}finally{busy=false}
       }}
    try{
       if(id!=='cup'){
          // Preserve the character's location on leaving, with a clear path away from the table.
          hero.root.visible=shadow.visible=false;game.playing=true
          input.place(a.home.x,a.home.z,a.yaw)
          net.move(p,hero.root.rotation.y)
          focused=a
          focusAt=performance.now()
          const viewMatrix=new T.Matrix4().lookAt(a.cam,a.focal,new T.Vector3(0,1,0))
          resetAngle=new T.Quaternion().setFromRotationMatrix(viewMatrix)
          focusPoint=a.cam
          active=id;lastView=null
          root.innerHTML='<div class="bay-wait">Taking your seat…</div>'
          // The resort socket shares presence. A Testnet seat is opened
          // independently by the passkey session, even during a room restart.
          if(isLive&&net.online)void net.request('join',{id})
          const ok=isLive?await counter.enter(id):await net.request('join',{id})
          if(!root.isConnected||active!==id)return
          if(!ok||!lastView){if(ok)toast('Could not load this table. Try again.');close();return}
          if(id==='derby')game.derbyStatus=lastView.track
       }else active=id
       root.replaceChildren()
       mount=load(root,api)
       mount.update(lastView)
       sonic.step()
    }catch(e){console.error(e);toast('Unable to open the game. Try again.');close()}
    finally{busy=false}
 }
 bind('#games',menu)
 bind('#cash-dock',openDesk)
 if(ORBIT_TESTNET){
   bind('#jockey-dock',()=>{input.cancel();counter.cup()})
   if(['jockey','reserves','limits','lab'].includes(gameLink))setTimeout(()=>counter.cup(gameLink==='jockey'?'home':gameLink),220)
 }
 bind('#nearby',()=>{if(near)play(near.id,near)})
 function profile(tab='player'){
    if(tab==='online'){close();openFriends();return}
    if(!net.me){toast('Connecting to the resort…');return}
    const who=net.me
    const b=frame('profile',tab==='player'?'Your profile':tab==='club'?'Midnight Club':'Players online','Orbit Royale',tab==='player'?UserRound:UsersRound)
    const club=tab==='club'
    const pics=sceneGuests.portraits()
    const actionName=id=>places[id]?.[0]||'Free roam'
    let look=who.avatar
    b.innerHTML=`<section class="account"><div class="tabrow"><button data-tab="player" class="${tab==='player'?'sel':''}">${icon(UserRound)} My player</button>${classic?`<button data-tab="club" class="${club?'sel':''}">${icon(Flag)} Club</button>`:''}<button data-tab="online" >${icon(UsersRound)} Friends · ${roster.length}</button></div>
    ${club?'<div id="club-panel"></div>':`
      <div class="purse">
      <div><small>${who.wallet?'LOCAL BAY':'PRACTICE CHIPS'}</small><strong>${icon(Coins)} ${money(who.chips)}</strong></div>
      <div class="balance-actions"><button id="history">${icon(Activity)} History</button>${!who.wallet&&who.chips<100?`<button id="refill">${icon(RefreshCw)} Refill</button>`:''}</div></div>
      <section id="receipt-list" hidden>${who.activity.length?who.activity.map(row=>`<div><span>${actionName(row.game)}</span><span>${new Date(row.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</span><strong class="${row.amount>0?'gain':''}">${row.amount>0?'+':''}${money(row.amount)}</strong></div>`).join(''):'Play a round to see your chip history here.'}</section>
      <form id="editplayer"><label for="handle">Display name</label><input id="handle" type="text" maxlength="16" required autocomplete="off">
      <span>Character</span>
      <div class="looks">${pics.map((data,i)=>`<button type="button" class="${i===look?'chosen':''}" aria-label="Character ${i+1}" data-portrait="${i}"><img src="${data}" alt=""></button>`).join('')}</div>
      <button class="solid" type="submit">${icon(Check)} Save player</button></form>
      <button id="auth" class="member-btn">${icon(Wallet)} Open BAY Cashier</button>
      <p class="member-note">Guest practice chips are separate from local BAY. No real funds.</p>`}
      </section>`
    b.querySelectorAll('[data-tab]').forEach(btn=>btn.onclick=()=>profile(btn.dataset.tab))
    if(club){
       progressPanel(b.querySelector('#club-panel'),who,net,toast,id=>{close();play(id)})
       return
    }
    $('#handle').value=who.name
    bind('#history',()=>$('#receipt-list').hidden=!$('#receipt-list').hidden)
    if($('#refill'))bind('#refill',async()=>{if(await net.request('refill'))profile()})
    b.querySelectorAll('[data-portrait]').forEach(btn=>btn.onclick=()=>{
      $('.looks .chosen').classList.remove('chosen');btn.classList.add('chosen');look=Number(btn.dataset.portrait)
    })
    $('#editplayer').onsubmit=async e=>{
      e.preventDefault()
      const name=$('#handle').value.trim()
      if(!name){toast('Choose a display name.');return}
      if(await net.request('profile',{name,avatar:look})){close();toast('Saved as '+net.me.name)}
    }
    bind('#auth',openDesk)
 }
 bind('#profile',()=>live?openDesk():profile())
 bind('#online',openFriends)
 const pos=new T.Vector3()
 function proximity(){
   const [x,z]=local(p.x,p.z,'casino')
   const [dx,dz]=local(p.x,p.z,'derby')
   let nearest=nearCashier(p.x,p.z)?desk:null,best=100
   const inHall=z<=.95&&z>=-24&&Math.abs(x)<=16
   const onTrack=dz<=6&&dz>-34&&Math.abs(dx)<19
   const labeled=[]
   for(let i=0;i<points.length;i++){
      const a=points[i],label=iconTags[i],race=a.id==='derby',slot=a.id==='slots'
      const d=p.distanceTo(a.focal)
      const enabled=(race&&onTrack)||(!race&&inHall)
      const nearSlot=slot&&Math.abs(Math.abs(x)-11.6)<1.5&&Math.abs(z-places.slots[5])<4
      if(enabled&&d<best&&(d<4.05||race||nearSlot)){
         nearest=a;best=d
      }
      let show=false
      if(!race&&inHall&&d>2.6&&d<18){
         pos.copy(a.tag).project(camera)
         const u=(pos.x+.999)*innerWidth*.5,v=(1-pos.y)*innerHeight*.5
         if(pos.z>0&&pos.z<1&&u>62&&u<innerWidth-62&&v>95&&v<innerHeight-145&&!labeled.some(([l,t])=>Math.abs(u-l)<125&&Math.abs(v-t)<34)){
           label.style.left=u+'px';label.style.top=v+'px';show=true;labeled.push([u,v])
         }
      }
      label.hidden=!show
   }
   if(near!==nearest){
     near=nearest;game.near=!!near;nearby.hidden=!near
     if(near)nearby.innerHTML=`<kbd>E</kbd>${icon(places[near.id][2])} ${near===desk?'Open':near.id==='derby'?'Watch':'Play'} ${places[near.id][0]} ${icon(ChevronRight)}`
   }
 }
 return (time,dt)=>{
   if(!panel)proximity()
   if(net.online&&time-lastSend>.087){
      net.move(p,hero.root.rotation.y);lastSend=time
   }
   if(game.playing&&active!=='derby'&&focused){
      const age=(performance.now()-focusAt)*.001
      const alpha=1-Math.exp(-dt*9)
      if(age>.67||game.software){game.pauseWorld=true;camera.position.copy(focusPoint);camera.quaternion.copy(resetAngle)}
      else {camera.position.lerp(focusPoint,alpha);camera.quaternion.slerp(resetAngle,alpha)}
      camera.updateMatrixWorld()
   }
 }
}
