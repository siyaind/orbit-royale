import {draw} from './round.js'
import {randomBytes,randomInt} from 'node:crypto'
import blackjack from '../engine/blackjack.js'
import baccarat from '../engine/baccarat.js'
import craps from '../engine/craps.js'
import derby from '../engine/derby.js'
import slots from '../engine/slots.js'
import poker from '../engine/poker.js'
import roulette,{openMs,spinMs} from '../engine/roulette.js'
const engines={blackjack,baccarat,craps,derby,slots,poker,roulette}
const maximum={blackjack:3,baccarat:10,craps:5,derby:5,slots:60,poker:2,roulette:36}
export async function joinTable(net,game,token){
 const restored=token?net.rounds.load(net.player,game,token):null
 let recovered
 if(restored?.submitted){
   const {hash,stake}=restored.submitted
   recovered={...await net.wagerReceipt(hash),game,stake}
   restored.state.bets.push({id:recovered.id,stake})
 }
 const bet=restored?.state.bets[0]
 if(bet){
   const pending=await net.pending(bet.id)
   if(pending&&(pending.player!==net.player||Number(pending.stake)!==bet.stake||pending.game!==(game==='derby'?0:4)))throw Error('Wager does not match this table')
   // If another connection already settled, reconstruct only the display.
   restored.closed=!pending
 }
 const table=openTable(net,game,await net.balance(),restored)
 if(restored)await table.tick()
 if(recovered)table.current().recovered=recovered
 return table
}
export function openTable(net,game,chips,restored){
 if(!Object.hasOwn(engines,game))throw Error('Unknown venue')
 const engine=engines[game]
 const timed=game==='derby'||game==='roulette'
 let state=restored?.state??{me:{id:net.player,game,name:'You',chips},room:{},self:{},bets:[],paid:0}
 state.me.chips=chips
 if(game==='derby'&&state.bets.length)state.room.bets.get(net.player).id=state.bets[0].id
 let offset=restored?.offset??0,current,last='',failed=false
 let saved,stamp,alreadyClosed=restored?.closed

 function ctx(s,now,charges){
   const me=s.me
   return {me,players:new Map([[me.id,me]]),self:s.self,room:s.room,now,int:s.stream?n=>draw(s.stream,n):randomInt,
    take:n=>{
     if(!Number.isSafeInteger(n)||n<=0||n>me.chips||charges.length)throw Error('Insufficient BAY or invalid wager.')
     charges.push(n);me.chips-=n
    },
    pay:n=>{if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid payout');s.paid+=n}
   }
 }
 function finished(v){
   if(game==='blackjack')return v.phase==='settled'
   if(game==='poker')return v.phase==='done'
   if(game==='craps')return !v.point
   if(game==='roulette')return v.phase==='result'
   if(game==='derby')return !!v.result
   return true
 }
 function result(s,view,now){
   current={game,view,now,chips:s.me.chips,locked:!!s.bets.length,pending:s.bets.map(b=>b.id)}
   if(timed&&net.rounds){
     const mark=[s.room.race??s.room.round,s.bets[0]?.id??'',s.room.settled||s.room.paid].join('/')
     if(mark!==stamp){
       saved=net.rounds.save(net.player,game,{state:s,offset})
       stamp=mark
     }
     current.snapshot=saved
   }
   return current
 }
 if(!restored)result(state,engine.view(ctx(state,Date.now(),[])),Date.now())
 async function update(action){
   if(failed)throw Error('Reconnect to check this hand.')
   const before=Date.now(),stage=structuredClone(state),charges=[]
   let now=before-offset
   // A suspended tab may have missed the entire results window. Finish
   // this ticket and show its receipt before starting another round.
   if(timed&&stage.bets.length){
     const end=game==='derby'?stage.room.end:stage.room.round+openMs+spinMs
     if(now>end){offset+=now-end;now=end}
   }
   const c=ctx(stage,now,charges)
   if(action){
     if(game==='poker'&&action.type==='join')throw Error('Testnet poker plays against Sol. Use practice for heads-up multiplayer.')
     if(game==='roulette'&&stage.bets.length)throw Error('One confirmed ticket per Testnet spin.')
     if(game==='derby'&&action.type==='cancel')throw Error('Confirmed Testnet tickets are final.')
     engine.act(c,action)
   }else engine.tick?.(c)
   const view=engine.view(c)
   if(charges.length){
     const stake=charges[0]
     if(timed)stage.stream={seed:randomBytes(32),index:0}
     // Keep the same sealed draw even if the connection drops between
     // submission and the ledger reply. Recovery only looks up this hash.
     const savePending=timed&&net.rounds?hash=>net.rounds.save(net.player,game,{
       state:stage,offset:offset+Date.now()-before,submitted:{hash,stake}
     }):undefined
     const id=await net.wager(game,stake,savePending)
     stage.bets.push({id,stake})
     if(game==='derby'){
       stage.room.bets.get(net.player).id=id
       view.ticket.id=id
     }
   }
   if(stage.bets.length&&finished(view)){
     let total=stage.paid
     try{
       for(const b of stage.bets){
         const payout=Math.min(total,b.stake*maximum[game])
         if(!alreadyClosed)await net.settle(b.id,payout,game)
         total-=payout
       }
       if(total)throw Error('Settlement exceeds maximum')
       stage.me.chips=await net.balance()
       stage.bets=[];stage.paid=0;delete stage.stream;alreadyClosed=false
     }catch(e){failed=true;throw e}
   }
   offset+=Date.now()-before
   state=stage
   return result(state,view,now)
 }
 return {current:()=>current,locked:()=>failed||!!state.bets.length,
  act:action=>update(action),
  async tick(){
   if(!engine.tick||failed)return
   const v=await update()
   const digest=JSON.stringify(v.view)
   if(last===digest)return
   last=digest
   return v
  }}
}
