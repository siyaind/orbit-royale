import test from 'node:test'
import assert from 'node:assert/strict'
import {hybridSession} from '../stellar-client/hybrid-table.js'
import {memoryStore} from '../stellar-client/stack-store.js'
import {verify,chainLink} from '../engine/fair.js'

async function setup(t){
 let now=1800000000000
 t.mock.method(Date,'now',()=>now)
 let anchor,balance=10000
 const calls=[],store=memoryStore()
 const player='alice'
 const net={player,
  reserve:async(stack,root,client,remember)=>{
    calls.push('lock');balance-=stack
    anchor={player,stack,deadline:now/1000+900,root:Buffer.from(root,'hex'),client:Buffer.from(client,'hex')}
    await remember('a'.repeat(64));return '33'
  },
  record:async()=>anchor,pending:async()=>!!anchor&&!anchor.digest,
  closeStack:async(id,payout,digest,remember)=>{
    assert.equal(id,'33');assert.equal(anchor.digest,undefined)
    calls.push('close');balance+=payout
    Object.assign(anchor,{payout,digest:Buffer.from(digest,'hex')})
    await remember('b'.repeat(64))
  }}
 const fresh=()=>hybridSession(net,store)
 const server=fresh(),salt='12'.repeat(32)
 await server.open(5000,chainLink(salt))
 await assert.rejects(server.activate('55'.repeat(32)))
 await server.activate(salt)
 return {fresh,server,advance:n=>{now+=n},calls,balance:()=>balance}
}
test('one lock and one payout across all seven games, independent verification and tamper rejection',async t=>{
 const {server,advance,calls,balance}=await setup(t)
 for(const game of ['slots','baccarat','blackjack','craps','poker','roulette','derby']){
   const table=await server.join(game)
   const v=table.current().view
   let out=await table.act({
     slots:{type:'spin',rev:0,stake:10},baccarat:{type:'deal',rev:0,side:'banker',stake:100},
     blackjack:{type:'deal',bet:100,rev:0},craps:{type:'roll',line:'pass',rev:0,bet:10,field:10},
     poker:{type:'bot'},roulette:{type:'bet',round:v.round,spot:'red',amount:10},
     derby:{type:'bet',race:v.track?.race,horse:2,stake:500}
   }[game])
   for(let i=0;out.locked&&i<80;i++){
     assert.equal(out.proof,undefined)
     const h=out.view
     if(game==='blackjack')out=await table.act({type:'stand',rev:h.rev})
     else if(game==='craps')out=await table.act({type:'roll',rev:h.rev})
     else if(game==='poker'&&h.options)out=await table.act({type:h.options.due?'call':'check',hand:h.hand,rev:h.rev})
     else {advance(game==='poker'?1600:60000);out=await table.tick()||table.current()}
   }
   assert.equal(out.locked,false)
   assert.equal(out.proof.game,game)
   const {book,record}=await server.evidence()
   assert.equal(verify(book,record).balance,out.chips)
   assert.equal(balance(),5000)
 }
 const {book,record}=await server.evidence()
 const good=verify(book,record)
 assert.equal(good.number,7)
 for(const edit of [
   x=>x.salt='00'.repeat(32),x=>x.rounds.reverse(),
   x=>x.rounds[0].seed='00'.repeat(32),x=>x.rounds[1].receipt.final++,
   x=>x.rounds[2].moves[0][1].bet=500,x=>x.rounds[6].moves[0][1].horse=3
 ]){
   const bad=structuredClone(book);edit(bad)
   assert.throws(()=>verify(bad,record))
 }
 await assert.rejects(server.close('00'.repeat(32)))
 await server.close(good.digest)
 await assert.rejects(server.close(good.digest))
 assert.deepEqual(calls,['lock','close'])
 assert.equal(balance(),good.balance+5000)
 assert.throws(()=>verify(book,{...record,digest:good.digest,payout:good.balance+1}))
})
test('recover an active round after reconnect and reject a stale tab',async t=>{
 const {fresh,server,advance}=await setup(t)
 const other=await fresh().join('slots')
 const derby=await server.join('derby')
 const locked=await derby.act({type:'bet',horse:0,race:1,stake:500})
 assert.equal(locked.hybrid.chips,4500)
 await assert.rejects(other.act({type:'spin',stake:10,rev:0}),/Session changed/)
 await assert.rejects(fresh().join('baccarat'))
 await assert.rejects(server.close(''))
 const resumed=await fresh().join('derby')
 assert.equal(resumed.current().view.ticket.stake,500)
 advance(62000)
 const final=await resumed.tick()
 assert.equal(final.chips,4500+final.view.ticket.paid)
 const {book,record}=await fresh().evidence()
 assert.equal(verify(book,record).balance,final.chips)
})

test('idle settlement replays a missed finish, pays once and ignores old jobs',async t=>{
 const {server,advance,fresh,calls}=await setup(t)
 const derby=await server.join('derby')
 await derby.act({type:'bet',horse:3,race:1,stake:250})
 await assert.rejects(fresh().finishIdle('33'),/not due/)
 advance(805000)
 await fresh().finishIdle('32')
 assert.equal(calls.length,1)
 const final=await fresh().finishIdle('33')
 assert.equal(final.phase,'closed')
 const {book,record}=await fresh().evidence()
 assert.equal(verify(book,record).balance,record.payout)
 await fresh().finishIdle('33')
 assert.deepEqual(calls,['lock','close'])
})
test('expiry stops new rounds and keeps interrupted cards replayable',async t=>{
 const {server,advance,fresh}=await setup(t)
 const table=await server.join('blackjack')
 await table.act({type:'deal',rev:0,bet:10})
 advance(805000)
 await fresh().finishIdle('33')
 const {book,record}=await fresh().evidence()
 assert.equal(verify(book,record).number,1)
 assert.equal(book.rounds[0].receipt.result.phase,'settled')
})

import {persist,objectVersion} from '../stellar-client/stack-store.js'
test('lost storage responses reconcile the same ciphertext, never overwrite newer bets',async()=>{
 const raw=Buffer.from('saved')
 let attempts=0
 const fail=async()=>{attempts++;throw Error('lost')}
 const noop=async()=>{}
 assert.equal(await persist(raw,'a',fail,async()=>({raw,version:'b'}),noop),'b')
 assert.equal(attempts,1)
 await assert.rejects(persist(raw,'a',fail,async()=>({raw:Buffer.from('newer'),version:'c'}),noop),/another tab/)
 assert.equal(attempts,2)
 const retry=async()=>++attempts===4?{etag:'b'}:null
 assert.equal(await persist(raw,'a',async()=>await retry()||{},async()=>({raw:Buffer.from('prior'),version:'a'}),noop),'b')
 assert.equal(attempts,4)
})

test('compressed private session reads preserve the conditional Blob write ID',()=>{
 const id='"0123456789abcdef0123456789abcdef"'
 assert.equal(objectVersion('W/'+id),id)
 assert.equal(objectVersion(id),id)
 assert.equal(objectVersion('W/"other"'),'W/"other"')
})
