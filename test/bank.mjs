import test from 'node:test'
import {audit} from '../engine/audit.js'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {resort} from '../engine/world.js'
import {exchange,treasury,checkStake,stellarId} from '../engine/bank.js'

const account='C'+'A'.repeat(55)
const purse=(world,type='status',amount)=>world.cashier(account,{type,amount})
function seat(world,address=account){
 const log=[]
 const s=world.connect(msg=>log.push(JSON.parse(msg)),()=>{})
 if(address){s.stellar=address;s.play=()=>address}
 let seq=0
 function send(kind,opt={}){
   const n=++seq
   world.receive(s,JSON.stringify({kind,seq:n,...opt}))
   return log.find(a=>a.seq===n)
 }
 const hello=send('hello',{token:'a'.repeat(64)})
 return {s,send,hello,join:id=>send('join',{id}),act:(id,action)=>send('act',{id,action})}
}
test('wallet-only balances, exact exchange conservation and durable receipts',()=>{
 const dir=mkdtempSync(join(tmpdir(),'local-bay-'))
 const file=join(dir,'state')
 let world=resort(file)
 try{
   assert.equal(seat(world).hello.me.chips,0)
   assert.equal(purse(world,'claim').chips,10000)
   assert.throws(()=>purse(world,'claim'),/already/)
   assert.equal(purse(world,'redeem',9999).xlm,9.999)
   const initial=purse(world)
   assert.equal(initial.treasury.reserve,9490.001)
   for(const n of [0,-1,1.3,NaN,'1',2**53])assert.throws(()=>purse(world,'buy',n))
   assert.throws(()=>purse(world,'redeem',2))
   assert.throws(()=>purse(world,'buy',10000))
   assert.deepEqual(purse(world),initial)
   assert.equal(purse(world,'buy',9999).chips,10000)
   assert.equal(purse(world,'faucet').xlm,10000)
   assert.equal(purse(world,'buy',1234).xlm,9998.766)
   const receipt=purse(world)
   world.stop()
   world=resort(file)
   assert.deepEqual(purse(world),receipt)
   assert.throws(()=>purse(world,'faucet'))
   assert.throws(()=>purse(world,'claim'))
   assert.equal(seat(world).hello.me.chips,11234)
 }finally{world.stop();rmSync(dir,{recursive:true})}
})
test('session required for wagers, guest poker isolated and pending stakes remain backed',()=>{
 const world=resort(null)
 try{
   purse(world,'claim')
   const w=seat(world),guest=seat(world,null)
   assert.match(w.send('refill').error,/cashier/)
   w.join('slots')
   w.s.play=()=>{throw Error('Session ended')}
   assert.match(w.act('slots',{type:'spin',stake:10,rev:0}).error,/ended/)
   assert.equal(purse(world).chips,10000)
   w.s.play=()=>account
   const spin=w.act('slots',{type:'spin',stake:10,rev:0})
   assert.equal(purse(world).chips,9990+spin.view.last.payout)
   const {round}=w.join('roulette').view
   assert.equal(w.act('roulette',{type:'bet',round,spot:'1',amount:100}).error,'')
   assert.equal(world.treasury().locked,3600)
   assert.equal(w.act('roulette',{type:'clear',round}).error,'')
   assert.equal(world.treasury().locked,0)
   guest.join('poker');guest.act('poker',{type:'join'})
   assert.equal(w.join('poker').view.invite,null)
   assert.equal(w.act('poker',{type:'join'}).view.phase,'waiting')
   assert.equal(world.treasury().locked,0)
   w.act('poker',{type:'cancel'})
   assert.equal(w.act('poker',{type:'bot'}).error,'')
   assert.ok(world.treasury().locked>=510)
   w.send('leave')
   assert.equal(world.treasury().locked,0)
 }finally{world.stop()}
})
test('promotional and game allocations cannot exhaust backing',()=>{
 const state={players:new Map(),rooms:{roulette:{},derby:{},poker:{}}}
 for(const c of 'ABCDEFGHIJ')exchange(state,'C'+c.repeat(55),{type:'claim'},100)
 assert.throws(()=>exchange(state,'C'+'K'.repeat(55),{type:'claim'},101),/limit/)
 assert.equal(treasury(state).available,7500000)
 state.bank.reserve=2000000
 assert.throws(()=>checkStake(state,'slots',10),/bankroll/)
 const p=state.players.get(stellarId(account))
 p.tables.craps={point:6,bet:100}
 assert.throws(()=>treasury(state),/backing/)
})
test('all seven venues settle into one passkey account across clock ticks and full cashout',async t=>{
 let now=Date.now()
 t.mock.method(Date,'now',()=>now)
 const world=resort(null)
 try{
   purse(world,'claim')
   const w=seat(world)
   function act(game,action){
     const result=w.act(game,action)
     assert.equal(result.error,'')
     const status=purse(world)
     assert.equal(status.chips,result.me.chips)
     assert.equal(status.chips,status.treasury.circulation)
     return result.view
   }
   const {race}=w.join('derby').view.track
   const ticket=act('derby',{race,horse:1,stake:100,type:'bet'}).ticket
   assert.equal(world.treasury().locked,ticket.odds*10)
   const {round}=w.join('roulette').view
   act('roulette',{type:'bet',round,amount:100,spot:'red'})
   assert.equal(world.treasury().locked,ticket.odds*10+200)
   now+=21000
   w.join('slots')
   act('slots',{type:'spin',stake:100,rev:0})
   assert.equal(world.treasury().locked,ticket.odds*10)
   w.join('blackjack')
   const deal=act('blackjack',{type:'deal',bet:100,rev:0})
   if(deal.phase==='playing')act('blackjack',{type:'stand',rev:1})
   w.join('baccarat')
   act('baccarat',{type:'deal',stake:100,side:'banker',rev:0})
   w.join('craps')
   let roll=act('craps',{type:'roll',line:'pass',bet:100,rev:0})
   while(roll.point){now+=1100;roll=act('craps',{type:'roll',rev:roll.rev})}
   // Advance with the normal presence heartbeat so slow craps rounds cannot expire the seat.
   now+=17000
   w.send('profile')
   now+=20000
   w.join('poker')
   act('poker',{type:'bot'})
   w.send('leave')
   assert.equal(world.treasury().locked,0)
   const before=purse(world)
   assert.equal(before.history.reduce((total,h)=>total+h.amount,0),before.chips)
   const paid=purse(world,'redeem',before.chips)
   assert.equal(paid.xlm,before.chips/1000)
   assert.equal(paid.treasury.circulation,0)
   assert.equal(paid.treasury.available,before.treasury.available)
   if(process.env.BAY_CHECK_RUST==='1'){
     const checked=await audit(paid)
     assert.equal(checked.chips,0)
     assert.equal(checked.xlm,paid.xlm)
   }
 }finally{world.stop()}
})
