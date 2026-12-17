import {test} from 'node:test'
import assert from 'node:assert/strict'
import {exchange,stellarId,treasury,checkStake} from '../engine/bank.js'

const addr='C'+'A'.repeat(55),id=stellarId(addr)
const rooms=()=>({derby:{},poker:{},roulette:{}})
function setup(){
 const lobby=rooms()
 const state={players:new Map(), rooms:rooms(), lobbies:new Map([['friends',{rooms:lobby}]])}
 exchange(state,addr,{type:'claim'})
 return {state,lobby,player:state.players.get(id)}
}

test('public and private wagers stay backed after switching rooms, solo hands count once',()=>{
 const {state,lobby,player}=setup()
 const other=rooms()
 state.lobbies.set('other',{rooms:other})
 state.players.set('guest',{chips:10000})
 state.rooms.roulette.tickets=[{id,bets:[{amount:10,spot:'red'}]}]
 lobby.roulette.tickets=[{id,bets:[{amount:100,spot:'2'}]},{id:'guest',bets:[{amount:500,spot:'2'}]}]
 other.derby.bets=new Map([[id,{stake:25,odds:37}]])
 player.tables.blackjack={phase:'playing',hands:[{stake:100},{stake:200}]}
 player.tables.craps={point:4,bet:50}
 const total=20+3600+92+750+100
 const stats=treasury(state)
 assert.equal(stats.locked,total)
 assert.equal(stats.circulation,10000)
 state.bank.reserve=2000000+total+589
 assert.throws(()=>checkStake(state,'slots',10),/bankroll/)
 lobby.roulette.settled=true
 assert.equal(treasury(state).locked,total-3600)
 checkStake(state,'slots',10)
 other.derby.paid=true
 player.tables.blackjack.phase='settled'
 player.tables.craps.point=0
 assert.equal(treasury(state).locked,20)
})

test('withdrawing cannot strand a player facing a raise, and fold releases the stack',()=>{
 for(const privateRoom of [true,false]){
   const {state,lobby,player}=setup()
   const table={cap:500,seats:[{id,paid:20},{bot:true,paid:100}]}
   const room=privateRoom?lobby:state.rooms
   room.poker.tables=[table]
   player.chips-=20
   const before=treasury(state)
   assert.equal(before.locked,520)
   assert.throws(()=>exchange(state,addr,{type:'redeem',amount:9501}),/poker hand/)
   assert.deepEqual(treasury(state),before)
   const partial=exchange(state,addr,{type:'redeem',amount:9500})
   assert.equal(partial.chips,480)
   assert.equal(partial.treasury.available,before.available)
   table.outcome={winner:1}
   const after=exchange(state,addr,{type:'redeem',amount:480})
   assert.equal(after.chips,0)
   assert.equal(after.treasury.locked,0)
 }
})
