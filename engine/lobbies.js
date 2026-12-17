// One account per player across all rooms. The invite is separate from the
// internal room ID so replacing a link keeps existing players and tables.
import {randomBytes} from 'node:crypto'
const key=()=>randomBytes(12).toString('hex').toUpperCase()
const expires=30*60*1000
const limit=8
const members=(world,id)=>[...world.players.values()].filter(p=>p.roomId===id&&!p.left)
const hasTickets=({derby,roulette},id)=>
 (!derby.paid&&derby.bets?.has(id))||(!roulette.settled&&roulette.tickets?.some(t=>t.id===id))

function forgetRoom(p){
 delete p.roomId
 // Contest points must never appear on another room's board.
 if(p.club){delete p.club.contest;p.club.starts={}}
}
export function maintain(world,now){
 for(const [id,room] of world.lobbies){
   const live=members(world,id)
   if(live.length){
     delete room.emptySince
     if(!live.some(p=>p.id===room.host))room.host=live[0].id
   }else{
     room.emptySince??=now
     if(now-room.emptySince<expires)continue
     const players=[...world.players.values()].filter(p=>p.roomId===id)
     // Give the game clock a chance to settle stakes even after a long sleep.
     if(players.some(p=>p.game||hasTickets(room.rooms,p.id)))continue
     for(const p of players)forgetRoom(p)
     world.lobbies.delete(id)
   }
 }
}
export function chooseRoom(world,player,id,op,code,now,newRooms){
 const previous=player?.roomId||''
 const old=world.lobbies.get(previous)
 if(op==='rotate'){
   if(!old||old.host!==id)throw Error('Only the host can replace this invite.')
   old.code=key()
   return previous
 }
 let next=''
 if(op==='join'){
   if(typeof code!=='string'||!/^[0-9A-F]{24}$/.test(code))throw Error('Enter a valid room code.')
   for(const [rid,room] of world.lobbies){
     if(room.code===code && (room.emptySince==null||now-room.emptySince<expires))next=rid
   }
   if(!next)throw Error('Invite expired or replaced. Ask the host for a fresh link.')
   const holds=[...world.players.values()].filter(p=>p.id!==id&&p.roomId===next&&
     (!p.left||p.game||hasTickets(world.lobbies.get(next).rooms,p.id)))
   if(holds.length>=limit)throw Object.assign(Error('All 8 places in this room are taken.'),{full:true})
 }else if(op==='create'){
   if(previous)throw Error('Leave your current room first.')
   if(world.lobbies.size>=100)throw Error('No more private rooms available. Try again later.')
   next=key()
 }else if(op!=='leave')throw Error('Unknown room action.')
 if(previous===next)return next
 if(player?.game)throw Error('Leave your table before switching rooms.')
 if(player&&hasTickets((old||world).rooms,id))throw Error('Wait for your Derby or roulette ticket to settle before switching rooms.')
 if(op==='create')world.lobbies.set(next,{code:key(),rooms:newRooms(),host:id})
 if(player){
   forgetRoom(player)
   if(next)player.roomId=next
 }
 return next
}
export function nearby(a,b){
 if(!a||!b||a.id===b.id||a.roomId!==b.roomId)return false
 if(a.game||b.game)return !!a.game&&a.game===b.game&&a.pair===b.pair
 return Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2])<=8
}
