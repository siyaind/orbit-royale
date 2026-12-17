// A separate playback clock keeps network jitter and Stellar confirmation
// time out of the last straight. The gate and betting deadline stay live.
// Use the race's 22 seconds of motion over 24.40 seconds of playback,
// leaving ~2.3s for the final observed margins to arrive before the line.
export function derbyClock(time=()=>performance.now()){
 let race,anchor,started,ticket,track,finishAt,confirmedAt,nextAt
 function now(){
   const t=time(),raw=anchor+t
   if(raw<=track.start)return raw
   const duration=track.end-track.start
   const elapsed=(raw-track.start)*duration/(duration+2400)
   // If the connection stalls longer than the buffer, ease into a
   // slow-motion approach instead of inventing a finish or hard-stopping.
   if(track.keys.length<9&&elapsed>20450){
     return track.start+20450+450*(1-Math.exp((20450-elapsed)/450))
   }
   if(elapsed<duration)return track.start+elapsed
   // Let the field coast while settlement is in flight. Never rewind it
   // to the stripe when the server resumes the next-race countdown.
   if(confirmedAt==null)return track.end+3000*(1-Math.exp((duration-elapsed)/3000))
   const ratio=Math.min(1,Math.max(0,(t-confirmedAt)/(nextAt-confirmedAt)))
   return finishAt+(track.next-finishAt)*ratio
 }
 function update(v){
   const t=time(),next=v.view.track,bet=v.view.ticket?.id
   if(race!==next.race||started!==next.start||ticket!==bet){
     race=next.race;started=next.start;ticket=bet
     anchor=v.now-t
     confirmedAt=null
   }else if(track.keys.length<9&&next.keys.length===9){
     const duration=track.end-track.start
     const elapsed=now()-track.start
     if(elapsed>20450)anchor=track.start+elapsed*(duration+2400)/duration-t
   }
   track=next
   if(v.view.result&&confirmedAt==null){
     finishAt=Math.max(track.end,now())
     confirmedAt=Math.max(t,track.end+2400-anchor)
     nextAt=Math.max(confirmedAt+1,t+track.next-v.now)
   }
 }
 // The server confirms a result before buffered playback crosses the line.
 // Keep the balance and the verification notice in sync with the camera.
 const untilFinish=()=>Math.max(0,track.end+2400-anchor-time())
 return {update,now,untilFinish}
}
