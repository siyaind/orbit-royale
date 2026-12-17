import {Vector3} from 'three'
import {createElement,Reply} from 'lucide'

const choices=[['👋','Wave'],['👏','Applause'],['🔥','On fire'],['💎','Diamond'],['❤️','Love'],['😂','Laugh'],['🎉','Celebrate'],['🍀','Good luck']]

export function reactions({net,toast,game}){
 const $=s=>document.querySelector(s)
 const world=$('#emotes'),panel=$('#reactions'),screen=$('#bay-screen')
 const table=world.cloneNode(true)
 table.id='table-emotes'
 table.hidden=true
 $('#bay-invite').before(table)
 const triggers=[world,table]
 const reply=document.createElement('button')
 reply.className='rx-reply'
 reply.hidden=true
 reply.setAttribute('aria-live','polite')
 reply.innerHTML='<b></b><span></span><small>Reply</small>'
 reply.querySelector('small').append(createElement(Reply))
 panel.setAttribute('role','group')
 panel.setAttribute('aria-label','Send a reaction')
 panel.innerHTML=`<div class="rx-head"><strong>React</strong><small></small></div>
 <select aria-label="Send to"></select>
 <div class="rx-grid">${choices.map(([icon,label],i)=>`<button data-emoji="${i+1}" aria-label="${label}" title="${label}">${icon}</button>`).join('')}</div>
 <p role="status"></p>`
 document.body.append(panel)
 const select=panel.querySelector('select'),message=panel.querySelector('p')
 const buttons=panel.querySelectorAll('[data-emoji]')
 const header=panel.querySelector('small')
 const title=$('#play-name').parentElement
 let muted=false,me=null,players=[],anchor,target='',recipient='',key='',busy=false,ready=0,replyTimer
 function update(player,people=[]){
   if(me?.id!==player?.id||me?.lobby!==player?.lobby||me?.game!==player?.game){
     close()
     target=''
     reply.hidden=true
     for(const el of bubbles.values())el.remove()
     bubbles.clear()
   }
   me=player
   players=me?people.filter(p=>p.id!==me.id&&p.nearby):[]
   table.hidden=!me?.game
   for(const t of triggers){
     t.classList.toggle('rx-live',players.length>0)
     t.title=players.length?('React · '+players.length+(me?.game?' at table':' nearby')):'Reactions'
   }
   if(!panel.hidden)render()
 }
 function render(){
   const group=me?.game?'At table':'Nearby'
   const next=JSON.stringify([group,...players.map(p=>[p.id,p.name])])
   if(next!==key){
     key=next
     select.replaceChildren(new Option(me?.game?'Everyone at this table':'Everyone nearby',''))
     const names=new Set()
     for(const p of players){
       const name=names.has(p.name)?p.name+' · '+p.id.slice(-4):p.name
       names.add(p.name)
       select.add(new Option(name,p.id))
     }
   }
   const missing=target&&!players.some(p=>p.id===target)
   select.value=target
   header.textContent=group+' · '+players.length
   select.disabled=!players.length
   message.textContent=!me?'Connecting…':!players.length?(me.game?'Waiting for another player at this table.':'Move within 8 m of another player to react.'):missing?'Player moved away. Pick another recipient.':busy?'Sending…':performance.now()<ready?'Ready in a moment…':target?'Only this player will see it.':''
   message.hidden=!message.textContent
   for(const b of buttons)b.disabled=busy||performance.now()<ready||!players.length||!!missing
   position()
 }
 function position(){
   if(panel.hidden||!anchor)return
   const r=anchor.getBoundingClientRect()
   if(!r.width){close();return}
   panel.style.left=Math.max(8,Math.min(innerWidth-panel.offsetWidth-8,anchor===world?r.left:r.right-panel.offsetWidth))+'px'
   panel.style.top=Math.max(8,Math.min(innerHeight-panel.offsetHeight-8,r.top>=panel.offsetHeight+12?r.top-panel.offsetHeight-8:r.bottom+8))+'px'
 }
 function close(){
   panel.hidden=true
   for(const t of triggers)t.setAttribute('aria-expanded','false')
 }
 function open(id=''){
   anchor=screen.hidden?world:table
   target=id
   reply.hidden=true
   anchor.setAttribute('aria-expanded','true')
   panel.hidden=false
   render()
 }
 for(const t of triggers){
   t.setAttribute('aria-expanded','false')
   t.setAttribute('aria-controls','reactions')
   t.onclick=()=>panel.hidden?open():close()
 }
 select.onchange=()=>{target=select.value;render()}
 reply.onclick=()=>open(recipient)
 panel.onclick=async e=>{
   const button=e.target.closest('button[data-emoji]')
   if(!button||button.disabled||busy||performance.now()<ready)return
   const emote=Number(button.dataset.emoji)
   busy=true
   close()
   try{
     if(await net.request('emote',{emote,...(target?{target}:{})})){
       ready=performance.now()+1200
       setTimeout(()=>{if(!panel.hidden)render()},1210)
     }
   }catch{toast('Unable to send reaction.')}
   finally{busy=false;if(!panel.hidden)render()}
 }
 document.addEventListener('pointerdown',e=>{
   if(!panel.hidden&&!panel.contains(e.target)&&!anchor.contains(e.target))close()
 },true)
 window.addEventListener('keydown',e=>{
   if(panel.hidden)return
   if(e.key==='Escape'){e.preventDefault();close();anchor.focus();e.stopPropagation()}
   else if(panel.contains(e.target))e.stopPropagation()
 },true)
 window.addEventListener('resize',position)
 new MutationObserver(()=>{close();reply.hidden=true}).observe(screen,{attributes:true,attributeFilter:['hidden','data-view']})

 // A direct reaction is an event, never a public field on a player snapshot.
 const bubbles=new Map(),point=new Vector3()
 function float(id,icon){
   const el=document.createElement('div')
   el.className='rx-float'
   el.setAttribute('aria-hidden','true')
   el.textContent=icon
   el.hidden=true
   bubbles.get(id)?.remove()
   bubbles.set(id,el)
   $('#interface').append(el)
   setTimeout(()=>{el.remove();if(bubbles.get(id)===el)bubbles.delete(id)},2500)
 }
 game.ticks.push(()=>{
   for(const [id,el] of bubbles){
     const self=id===me?.id,label=game.socialLabel?.(id)
     if(!self&&!label?.visible){el.hidden=true;continue}
     point.copy(self?game.position:label.position)
     if(self)point.y+=2.12
     point.project(game.camera)
     el.hidden=Math.abs(point.x)>1||Math.abs(point.y)>1||Math.abs(point.z)>1
     if(!el.hidden){
       el.style.left=50*(point.x+1)+'%'
       el.style.top=50*(1-point.y)+'%'
     }
   }
 })
 function receive(event){
   const icon=choices[event.emote-1]?.[0]
   if(!icon||!me||muted&&event.from!==me.id||event.target&&event.target!==me.id&&event.from!==me.id)return
   if(screen.hidden)float(event.from,icon)
   if(event.from===me.id){
     const to=players.find(p=>p.id===event.target)
     toast(icon+'  Sent to '+(to?.name||event.count+(event.count===1?' player':' players')))
     return
   }
   recipient=event.from
   reply.querySelector('b').textContent=icon
   reply.querySelector('span').textContent=event.name+(event.target?' → you':'')
   reply.setAttribute('aria-label','Reply to '+event.name+' '+icon)
   if(screen.hidden)$('#cheers').append(reply)
   else title.after(reply)
   reply.hidden=false
   cancelAnimationFrame(replyTimer)
   // Count frames the player can actually see. Hidden tabs pause animation
   // frames and software renderers may take seconds to paint a single frame.
   let shown=0,frames=0,last=0
   function expire(now){
     if(reply.hidden)return
     if(document.hidden||document.querySelector('dialog[open]')||reply.matches(':hover,:focus-visible')){
       last=0
     }else{
       if(last)shown+=Math.min(now-last,1000)
       last=now
       frames++
     }
     if(shown>=8200&&frames>=10)reply.hidden=true
     else replyTimer=requestAnimationFrame(expire)
   }
   replyTimer=requestAnimationFrame(expire)
 }
 function mute(value){
   muted=value
   if(!muted)return
   reply.hidden=true
   for(const el of bubbles.values())el.remove()
   bubbles.clear()
 }
 return {update,receive,direct:open,mute}
}
