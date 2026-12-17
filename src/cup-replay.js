import {broadcast} from './games/derby.js'
import {audit,scores,sectors} from '../engine/jockey.js'
import {runners} from './derby-ticket.js'
const colors=['#fa5573','#63baff','#ffb35b','#4edeba']

export function replay(root,game,race,player,done,delay=0){
 if(!audit(race))throw Error('Score mismatch. Check the contract before replaying.')
 const riders=race.riders
 const lane=riders.findIndex(r=>r.player===player)
 const target=Math.max(0,lane)
 const ranking=[1,2,3].map(n=>scores(riders,n))
 const margin=n=>{
   const row=ranking[n],top=Math.max(...row)
   return [0,1,2,3].map(i=>i>=riders.length?0:row[i]<0?-48:-Math.min(42,(top-row[i])*7))
 }
 const a=margin(0),b=margin(1),c=margin(2),zero=[0,0,0,0]
 const start=game.now()+2200-delay
 const track={start,end:start+22000,next:start+30000,close:start-3000,carry:zero,
   seats:riders.length,keys:[zero,a,a,a,b,b,c,c,c]}
 const old=game.playing
 game.playing=true
 game.overrideTrack=track
 root.classList.add('jc-live')
 root.innerHTML=`<div class="rd-world">
  <div class="rd-score rd-glass"><b>Orbit Cup · Replay</b><strong></strong></div>
  <div class="rd-cameras rd-glass"><button data-angle="0">TV</button><button data-angle="1">Chase</button><button data-angle="3">Sky</button><button data-skip>Results →</button></div>
  <div class="rd-marker" hidden><span class="rd-number" style="--silk:${colors[target]}">${target+1}</span></div>
  <div class="rd-panel rd-glass"></div></div>`
 const cam=broadcast({world:game,now:game.now},root)
 let angle=0,last=-1,ended=false
 const tick=()=>{
   const age=game.now()-start
   if(age>=22200)return end()
   const step=age<0?0:age<7000?1:age<14500?2:3
   cam.frame(track,angle,target,lane>=0)
   root.querySelector('.rd-score strong').textContent=step?sectors[step-1]+' · '+Math.ceil((22000-age)/1000)+'s':'Gates open in '+Math.ceil(-age/1000)
   if(last!==step){
     last=step
     root.querySelector('.rd-panel').innerHTML=riders.map((r,i)=>`<div class="jc-line"><i style="color:${colors[i]}">#${i+1}</i> ${runners[i]} ${lane===i?' · You':''}<strong>${!r.pace?'DNS':step<2?'Start':ranking[step-2][i]+' pts'}</strong></div>`).join('')
   }
 }
 const timer=setInterval(tick,80)
 function end(){
   if(ended)return
   ended=true;clearInterval(timer);cam.destroy()
   game.overrideTrack=null;game.playing=old;game.paint=true
   root.classList.remove('jc-live')
   root.removeEventListener('click',click)
   done()
 }
 function click(e){
   if(e.target.hasAttribute('data-angle'))angle=Number(e.target.dataset.angle)
   if(e.target.hasAttribute('data-skip'))end()
 }
 root.addEventListener('click',click)
 tick()
 return end
}
