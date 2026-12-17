import {randomInt} from 'node:crypto'
import blackjack from '../engine/blackjack.js'
import baccarat from '../engine/baccarat.js'
import craps from '../engine/craps.js'
import derby from '../engine/derby.js'
import slots from '../engine/slots.js'
import poker from '../engine/poker.js'
import roulette from '../engine/roulette.js'
const engines={blackjack,baccarat,craps,derby,slots,poker,roulette}
const maximum={blackjack:3,baccarat:10,craps:5,derby:5,slots:60,poker:2,roulette:36}
export function openTable(net,game,chips){
 if(!Object.hasOwn(engines,game))throw Error('Unknown venue')
 const engine=engines[game]
 let state={me:{id:net.player,game,name:'You',chips},room:{},self:{},bets:[],paid:0}
 let offset=0,current,last='',failed=false
 function ctx(s,now,charges){
   const me=s.me
   return {me,players:new Map([[me.id,me]]),self:s.self,room:s.room,now,int:randomInt,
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
   return current
 }
 result(state,engine.view(ctx(state,Date.now(),[])),Date.now())
 async function update(action){
   if(failed)throw Error('Reconnect to check this hand.')
   const before=Date.now(),now=before-offset,stage=structuredClone(state),charges=[]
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
     const id=await net.wager(game,stake)
     stage.bets.push({id,stake})
   }
   if(stage.bets.length&&finished(view)){
     let total=stage.paid
     try{
       for(const b of stage.bets){
         const payout=Math.min(total,b.stake*maximum[game])
         await net.settle(b.id,payout,game)
         total-=payout
       }
       if(total)throw Error('Settlement exceeds maximum')
       stage.me.chips=await net.balance()
       stage.bets=[];stage.paid=0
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
