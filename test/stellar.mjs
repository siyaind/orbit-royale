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

import {submitGameCall,submitSponsored} from '../stellar-client/submit.js'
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

import {joinTable} from '../stellar-client/table.js'
import {roundCodec} from '../stellar-client/round.js'

for(const game of ['derby','roulette']){
 test(game+' restores the same ticket and finish across instances without repeating the debit or payout',async t=>{
   let now=1800000000000
   t.mock.method(Date,'now',()=>now)
   const key=Buffer.alloc(32,42)
   let debits=0,credits=0,chips=10000
   const host=()=>({
     player:'alice',rounds:roundCodec(key,'https://royale.test','vault'),
     balance:async()=>chips,
     wager:async(g,n)=>{assert.equal(n,500);chips-=n;debits++;return '5'},
     pending:async()=>credits?null:{player:'alice',game:game==='derby'?0:4,stake:500n},
     settle:async(id,payout)=>{assert.equal(id,'5');credits++;chips+=payout}
   })
   const original=await joinTable(host(),game)
   const v=original.current().view
   const ticket=await original.act(game==='derby'?{type:'bet',race:v.track.race,horse:0,stake:500}:{type:'bet',round:v.round,spot:'red',amount:500})
   assert.equal(ticket.chips,9500)
   assert(ticket.snapshot)
   const tampered=ticket.snapshot.slice(0,50)+(ticket.snapshot[50]==='x'?'y':'x')+ticket.snapshot.slice(51)
   await assert.rejects(joinTable(host(),game,tampered))
   await assert.rejects(joinTable({...host(),player:'bob'},game,ticket.snapshot))
   await assert.rejects(joinTable(host(),game==='derby'?'roulette':'derby',ticket.snapshot))
   now+=10000
   const restored=await joinTable(host(),game,ticket.snapshot)
   assert.deepEqual(restored.current().pending,['5'])
   assert.equal(restored.current().chips,9500)
   now+=100000
   await restored.tick()
   const missed=await joinTable(host(),game,ticket.snapshot)
   assert.equal(missed.current().locked,false)
   assert.deepEqual(missed.current().view,restored.current().view)
   assert.equal(missed.current().chips,chips)
   assert.equal(debits,1)
   assert.equal(credits,1)
   now+=900000
   await assert.rejects(joinTable(host(),game,ticket.snapshot),/expired/)
 })
}

test('lost wager acknowledgement is reconciled by hash before the round is restored',async t=>{
 let now=1800000000000
 t.mock.method(Date,'now',()=>now)
 let snapshot,charges=0,payments=0,chips=10000
 const net={player:'alice',rounds:roundCodec(Buffer.alloc(32,1),'https://example.org','vault'),
   balance:async()=>chips,
   wager:async(game,stake,remember)=>{
      charges++;chips-=stake
      snapshot=remember('accepted-hash')
      throw Error('Lost reply')
   },
   wagerReceipt:async hash=>{assert.equal(hash,'accepted-hash');return {id:'500',hash,ledger:123}},
   pending:async()=>payments?null:{stake:500n,game:0,player:'alice'},
   settle:async(id,payout)=>{assert.equal(id,'500');payments++;chips+=payout}
 }
 const table=await joinTable(net,'derby')
 await assert.rejects(table.act({type:'bet',race:1,horse:2,stake:500}),/Lost reply/)
 const active=await joinTable(net,'derby',snapshot)
 assert.equal(active.current().recovered.id,'500')
 assert.equal(active.current().view.ticket.horse,2)
 assert.equal(active.current().view.ticket.id,'500')
 now+=60000
 await active.tick()
 const back=await joinTable(net,'derby',snapshot)
 assert.deepEqual(back.current().view.receipt,active.current().view.receipt)
 assert.equal(back.current().view.receipt.id,'500')
 assert.equal(charges,1)
 assert.equal(payments,1)
})

test('500 BAY Derby keeps the result private until payout and balance are confirmed',async t=>{
 let now=1800000000000
 t.mock.method(Date,'now',()=>now)
 for(const win of [false,true]){
   const net=wallet()
   let release,paid
   const settled=new Promise(resolve=>{release=resolve})
   const settle=net.settle
   net.settle=async(id,amount,game)=>{
     paid=amount
     await settled
     await settle(id,amount,game)
   }
   const table=openTable(net,'derby',10000)
   const ticket=await table.act({type:'bet',horse:0,race:1,stake:500})
   // Fix the finish in a restored table so both branches are deterministic.
   const room={race:1,start:now-22000,close:now-25000,end:now,next:now+8000,
     strength:[0,1,2,3],history:[[],[],[],[]],bets:new Map([[net.player,ticket.view.ticket]]),
     keys:Array.from({length:9},()=>[0,0,0,0]),result:win?[0,1,2,3]:[2,0,1,3]}
   const restored=openTable(net,'derby',9500,{state:{
     me:{id:net.player},bets:[{id:1,stake:500}],room,paid:0
   }})
   const closing=restored.tick()
   assert.equal(paid,win?500*ticket.view.ticket.odds/10:0)
   assert.equal(restored.current(),undefined)
   assert.equal(await net.balance(),9500)
   release()
   await closing
   const result=restored.current()
   assert.equal(result.view.receipt.paid,paid)
   assert.equal(result.chips,9500+paid)
   assert.equal(result.view.receipt.id,1)
   assert.equal(result.locked,false)
 }
})

test('wallet deployment retries explicit sponsor congestion with a fresh sequence and stops at acceptance',async()=>{
 let seq=0
 const build=async()=>({sequence:++seq})
 const tx=await submitSponsored(build,t=>({status:t.sequence===1?'TRY_AGAIN_LATER':'PENDING'}),true,async()=>{})
 assert.equal(tx.sequence,2)
 await assert.rejects(submitSponsored(build,()=>{throw Error('unknown outcome')},true,async()=>{}),/unknown outcome/)
 assert.equal(seq,3)
 await assert.rejects(submitSponsored(build,()=>({status:'TRY_AGAIN_LATER'}),true,async()=>{}))
 assert.equal(seq,7)
})
