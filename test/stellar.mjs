import test from 'node:test'
import assert from 'node:assert/strict'
import {openTable} from '../stellar-client/table.js'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import deployed from '../stellar-client/testnet.json' with {type:'json'}
function wallet(){
 let balance=10000,id=0
 const pending=new Map()
 return {player:'test',pending,balance:async()=>balance,
   async wager(game,stake){balance-=stake;pending.set(++id,{game,stake});return id},
   async settle(i,payout,game){assert.equal(pending.get(i).game,game);pending.delete(i);balance+=payout}}
}
test('compiled passkey wallet matches the published code hash',()=>{
 assert.equal(createHash('sha256').update(readFileSync('stellar/artifacts/orbit_passkey.wasm')).digest('hex'),deployed.account.wasm)
})
test('all seven tables reserve and settle each charge once, including losses',async t=>{
 let now=1800000000000
 t.mock.method(Date,'now',()=>now)
 const net=wallet()
 for(const game of ['slots','baccarat','blackjack','craps','poker','roulette','derby']){
   const table=openTable(net,game,await net.balance())
   const v=table.current().view
   let result=await table.act({
     slots:{type:'spin',stake:10,rev:0},baccarat:{type:'deal',side:'player',stake:10,rev:0},
     blackjack:{type:'deal',bet:10,rev:0},craps:{type:'roll',bet:10,line:'pass',rev:0},
     poker:{type:'bot'},roulette:{type:'bet',spot:'red',amount:10,round:v.round},
     derby:{type:'bet',race:v.track?.race,horse:1,stake:10}
   }[game])
   if(game==='blackjack'&&result.locked)result=await table.act({type:'stand',rev:1})
   if(game==='craps')while(result.locked)result=await table.act({type:'roll',rev:result.view.rev})
   if(game==='poker'){
     for(let i=0;table.locked()&&i<40;i++){
       const h=table.current().view
       if(h.options)await table.act({type:h.options.due?'call':'check',rev:h.rev,hand:h.hand})
       else {now+=2000;await table.tick()}
     }
   }
   if(game==='roulette'||game==='derby'){now+=game==='roulette'?21000:58000;await table.tick();await table.tick()}
   assert.equal(net.pending.size,0,game)
   assert.equal(table.current().chips,await net.balance())
   assert.equal(table.locked(),false)
 }
})
test('declined wager cannot advance a reel or reveal a result',async()=>{
 const net=wallet()
 net.wager=async()=>{throw Error('declined')}
 const table=openTable(net,'slots',10000)
 await assert.rejects(table.act({type:'spin',stake:10,rev:0}),/declined/)
 assert.deepEqual(table.current().view,{rev:0,last:null})
})

import {submitGameCall} from '../stellar-client/submit.js'
test('sponsor collisions rebuild the same settlement after explicit rejection only',async()=>{
 const calls=[],queue=[{status:'TRY_AGAIN_LATER'},{status:'ERROR',reason:'txBadSeq'},{status:'PENDING'}]
 const action={type:'settle',id:'16',payout:10}
 const bridge={sign:async a=>({hash:calls.push({...a})}),submit:async()=>queue.shift()}
 const tx=await submitGameCall(bridge,action,{},async()=>{})
 assert.equal(tx.hash,3)
 assert.deepEqual(calls,[action,action,action])
})
test('ambiguous writes, duplicates and passkey approvals never trigger another signature',async()=>{
 for(const status of ['timeout','DUPLICATE','ERROR','TRY_AGAIN_LATER']){
   let count=0
   const bridge={sign:async()=>({hash:++count}),submit:async()=>{
     if(status==='timeout')throw Error('timeout')
     return {status}
   }}
   const type=status==='TRY_AGAIN_LATER'?'redeem':'wager'
   const result=submitGameCall(bridge,{type},{},async()=>{})
   if(status==='DUPLICATE')await result
   else await assert.rejects(result)
   assert.equal(count,1)
 }
})
