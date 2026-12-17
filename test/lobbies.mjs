import test from 'node:test'
import assert from 'node:assert/strict'
import {resort} from '../engine/world.js'

// Run production world messages with a deterministic clock. The WebAuthn
// boundary is stubbed at the same point where the socket binds a verified user.
function setup(t){
 let now=1_800_000_000_000
 t.mock.method(Date,'now',()=>now)
 const world=resort(null)
 t.after(()=>world.stop())
 function connect(n,invite,address){
   const log=[]
   const socket=world.connect(frame=>log.push(JSON.parse(frame)),()=>{})
   if(address){socket.stellar=address;socket.play=()=>address}
   let seq=0
   function send(kind,data={}){
     const start=log.length
     world.receive(socket,JSON.stringify({kind,...data,seq:++seq}))
     if(kind==='pos')return
     const reply=log.slice(start).find(m=>m.seq===seq)
     assert.ok(reply,'missing '+kind+' reply')
     return reply
   }
   const hello=send('hello',{token:n.toString(16).padStart(64,'0'),invite})
   return {hello,log,send,id:hello.me?.id,
     room:(op,code)=>send('lobby',{op,code}),
     state:()=>send('profile'),
     join:id=>send('join',{id}),
     act:(id,action)=>send('act',{id,action}),
     people:()=>log.findLast(m=>m.kind==='world').people,
     ids:()=>log.findLast(m=>m.kind==='world').people.map(p=>p.id).sort(),
     move:(x,z)=>send('pos',{pos:[x,0,z,0]}),
     react:(emote,target)=>send('emote',{emote,target}),
     reactions:()=>log.filter(m=>m.kind==='reaction'),
     disconnect:()=>world.disconnect(socket)}
 }
 return {world,connect,advance:ms=>{now+=ms}}
}

test('only the host rotates invites, existing seats stay, leavers see only public guests',t=>{
 const {connect,world}=setup(t)
 const a=connect(1),b=connect(2),c=connect(3)
 const first=a.room('create').me.lobby
 assert.match(first,/^[A-F0-9]{24}$/)
 assert.equal(b.room('join',first).me.host,false)
 assert.equal(world.count(),1)
 assert.deepEqual(c.ids(),[c.id])
 assert.deepEqual(a.ids(),[a.id,b.id].sort())
 assert.match(b.room('rotate').error,/host/i)
 const second=a.room('rotate').me.lobby
 assert.notEqual(first,second)
 assert.equal(b.state().me.lobby,second)
 assert.match(c.room('join',first).error,/expired|replaced/i)
 const blocked=connect(4,first)
 assert.equal(blocked.hello.inviteError,true)
 assert.equal(blocked.log.some(m=>m.kind==='world'),false)
 assert.equal(c.room('join',second).me.lobby,second)
 assert.equal(a.room('leave').me.lobby,'')
 assert.deepEqual(a.ids(),[a.id])
 assert.deepEqual(c.ids(),[b.id,c.id].sort())
 assert.equal(b.state().me.host,true)
 assert.equal(b.people().filter(p=>p.host).length,1)
 assert.match(a.room('rotate').error,/host/i)
})

test('offline seats are released, returning players cannot exceed eight, disconnect hands off host',t=>{
 const {connect}=setup(t)
 const host=connect(1),code=host.room('create').me.lobby
 const members=Array.from({length:7},(_,i)=>connect(i+2,code))
 assert.equal(host.people().length,8)
 assert.match(connect(9,code).hello.error,/8|full/i)
 host.disconnect()
 assert.equal(members[0].state().me.host,true)
 const replacement=connect(10,code)
 assert.equal(replacement.people().length,8)
 const blocked=connect(1,code)
 assert.match(blocked.hello.error,/8|full/i)
 assert.equal(blocked.log.some(m=>m.kind==='world'),false)
 replacement.disconnect()
 const back=connect(1)
 assert.equal(back.hello.me.lobby,code)
 assert.equal(back.hello.me.host,false)
 assert.equal(back.people().length,8)
 assert.equal(back.people().filter(p=>p.host).length,1)
})

test('an empty room permits a return before 30 minutes, then expires without leaking its roster',t=>{
 const {connect,advance}=setup(t)
 const a=connect(1),code=a.room('create').me.lobby
 a.disconnect()
 advance(30*60000-1)
 const back=connect(1,code)
 assert.equal(back.hello.me.host,true)
 back.disconnect()
 advance(30*60000)
 const denied=connect(2,code)
 assert.match(denied.hello.error,/expired/i)
 assert.equal(denied.log.some(m=>m.kind==='world'),false)
 const publicPlayer=connect(1)
 assert.equal(publicPlayer.hello.me.lobby,'')
 assert.deepEqual(publicPlayer.ids(),[a.id])
})

test('private and public poker queues match independently even with identical numeric tickets',t=>{
 const {connect}=setup(t)
 const a=connect(1),code=a.room('create').me.lobby
 const b=connect(2,code),c=connect(3),d=connect(4)
 for(const p of [a,b,c,d])p.join('poker')
 assert.equal(a.act('poker',{type:'join'}).view.phase,'waiting')
 const ticket=b.state().view.invite.ticket
 assert.equal(c.state().view.invite,null)
 assert.match(c.act('poker',{type:'join',ticket}).error,/no longer/i)
 assert.equal(c.act('poker',{type:'join'}).view.phase,'waiting')
 assert.equal(b.act('poker',{type:'join',ticket}).view.rival.name,a.hello.me.name)
 assert.equal(d.act('poker',{type:'join'}).view.rival.name,c.hello.me.name)
 assert.match(a.room('leave').error,/table/i)
 a.send('leave')
 assert.equal(b.state().view.outcome.winner,'you')
 assert.equal(c.state().view.phase,'hand')
})

test('shared private roulette settles a wallet exactly once before its balance returns to public play',t=>{
 const {world,connect,advance}=setup(t)
 const address='C'+'A'.repeat(55)
 world.cashier(address,{type:'claim'})
 const a=connect(1,undefined,address),code=a.room('create').me.lobby
 const b=connect(2,code),outside=connect(3)
 const round=a.join('roulette').view.round
 assert.equal(b.join('roulette').view.round,round)
 assert.equal(outside.join('roulette').view.seated,1)
 assert.equal(a.act('roulette',{type:'bet',spot:'red',amount:100,round}).me.chips,9900)
 assert.equal(b.state().view.seated,2)
 assert.deepEqual(b.state().view.bets,[])
 assert.equal(world.treasury().locked,200)
 a.send('leave')
 assert.match(a.room('leave').error,/settle/i)
 advance(21000)
 assert.equal(b.state().view.phase,'result')
 assert.equal(world.treasury().locked,0)
 const balance=world.cashier(address,{type:'status'}).chips
 assert.ok([9900,10100].includes(balance))
 assert.equal(a.room('leave').me.chips,balance)
 assert.equal(a.state().me.lobby,'')
 assert.equal(a.room('join',code).me.chips,balance)
 assert.throws(()=>world.cashier(address,{type:'claim'}),/already/i)
 assert.equal(world.treasury().circulation,balance)
})

test('positions, directed or nearby reactions and cooldowns respect room and table boundaries',t=>{
 const {connect,advance}=setup(t)
 const a=connect(1),code=a.room('create').me.lobby
 const b=connect(2,code),c=connect(3,code),d=connect(4)
 a.move(0,0);b.move(8,0);c.move(9,0);d.move(0,0)
 a.state()
 const lookup=p=>a.people().find(q=>q.id===p.id)
 assert.equal(lookup(d),undefined)
 assert.equal(lookup(b).nearby,true)
 assert.equal(lookup(c).nearby,false)
 assert.deepEqual(lookup(b).pos,[8,0,0,0])
 assert.match(a.react(8,d.id).error,/moved away/i)
 assert.match(a.react(1,c.id).error,/moved away/i)
 assert.match(a.react(9).error,/reaction/i)
 assert.equal(a.react(8).count,1)
 assert.equal(b.reactions().at(-1).from,a.id)
 assert.equal(c.reactions().length,0)
 advance(1199)
 assert.match(a.react(2,b.id).error,/wait/i)
 advance(1)
 c.move(1,1)
 assert.equal(a.react(3,c.id).target,c.id)
 assert.equal(c.reactions().length,1)
 assert.equal(b.reactions().length,1)
 advance(1200)
 assert.equal(a.react(4).count,2)
 c.move(999,-999);a.state()
 assert.deepEqual(lookup(c).pos,[52,0,-51,0])
 a.join('slots');c.join('slots');d.join('slots')
 advance(1200)
 assert.equal(a.react(5).count,1)
 assert.equal(c.reactions().at(-1).emote,5)
 assert.equal(b.reactions().length,2)
 assert.equal(d.reactions().length,0)
 assert.deepEqual(d.ids(),[d.id])
})

test('a deserted private Derby pays the original wallet before the room expires',t=>{
 const {world,connect,advance}=setup(t)
 const address='C'+'B'.repeat(55)
 world.cashier(address,{type:'claim'})
 const a=connect(1,undefined,address)
 const code=a.room('create').me.lobby
 const {race}=a.join('derby').view.track
 const {ticket}=a.act('derby',{type:'bet',race,stake:100,horse:1}).view
 assert.equal(world.treasury().locked,10*ticket.odds)
 a.send('leave')
 a.disconnect()
 advance(31*60000)
 const outsider=connect(2)
 const status=()=>world.cashier(address,{type:'status'})
 const settled=status()
 assert.equal(settled.treasury.locked,0)
 assert.ok([9900,9900+10*ticket.odds].includes(settled.chips))
 assert.equal(settled.history.filter(h=>h.type==='derby'&&h.amount>=0).length,1)
 assert.match(outsider.room('join',code).error,/expired/i)
 const back=connect(3,undefined,address)
 assert.equal(back.hello.me.lobby,'')
 assert.equal(back.hello.me.chips,settled.chips)
 assert.deepEqual(status().history,settled.history)
})

test('a returning guest can reach public play when their former room filled up',t=>{
 const {connect}=setup(t)
 const first=connect(1),code=first.room('create').me.lobby
 first.disconnect()
 for(let n=2;n<=9;n++)connect(n,code)
 const back=connect(1)
 assert.equal(back.hello.me.lobby,'')
 assert.deepEqual(back.ids(),[first.id])
 assert.ok(back.log.some(m=>m.kind==='notice'&&m.error.includes('full')))
 assert.match(back.room('').error,/Unknown/)
})

test('two simultaneous heads-up hands in one room have separate emoji audiences',t=>{
 const {connect}=setup(t)
 const a=connect(1),code=a.room('create').me.lobby
 const b=connect(2,code),c=connect(3,code),d=connect(4,code)
 for(const p of [a,b,c,d]){p.join('poker');p.act('poker',{type:'join'})}
 assert.equal(a.react(5).count,1)
 assert.equal(b.reactions().length,1)
 assert.equal(c.reactions().length+d.reactions().length,0)
 assert.match(d.react(1,b.id).error,/moved away/)
 assert.equal(d.react(1,c.id).count,1)
})
