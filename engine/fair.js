// Identical code runs in the browser, the verifier CLI and the table server.
// Only completed rounds contain a revealed preimage. The unconsumed chain
// and unfinished hands never leave the session service.
import {sha256} from '@noble/hashes/sha256'
import {hmac} from '@noble/hashes/hmac'
import {bytesToHex,hexToBytes,utf8ToBytes} from '@noble/hashes/utils'
import slots from './slots.js'
import blackjack from './blackjack.js'
import roulette,{openMs,spinMs} from './roulette.js'
import derby from './derby.js'
import baccarat from './baccarat.js'
import craps from './craps.js'
import poker from './poker.js'
export const engines={slots,blackjack,roulette,derby,baccarat,craps,poker}
export const roundsMax=64
const canonical=v=>JSON.stringify(v,(_,x)=>x&&Object.getPrototypeOf(x)===Object.prototype?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)
export const hash=v=>bytesToHex(sha256(utf8ToBytes(canonical(v))))
export function chainLink(secret,n=1){
 let data=hexToBytes(secret)
 if(data.length!==32)throw Error('Invalid seed')
 for(let i=0;i<n;i++)data=sha256(data)
 return bytesToHex(data)
}
function generator(key){
 let index=0,block
 return range=>{
   const ceiling=4294967296-(4294967296%range)
   for(;;){
     if(index%8===0){
       const b=hmac(sha256,key,utf8ToBytes('orbit-draw-v1/'+(index/8)))
       block=new DataView(b.buffer,b.byteOffset,b.byteLength)
     }
     const n=block.getUint32(4*(index++%8))
     if(n<ceiling)return n%range
   }
 }
}
export function finished(game,v){
 switch(game){
   case 'derby':return !!v.result
   case 'roulette':return v.phase==='result'
   case 'poker':return v.phase==='done'
   case 'blackjack':return v.phase==='settled'
   case 'craps':return !v.point
   default:return true
 }
}
const exposure={derby:5,roulette:36,blackjack:3,poker:2,craps:5,baccarat:9,slots:60}
export function deadline(r){
 return r.game==='derby'?r.start+57000:r.game==='roulette'?r.start+openMs+spinMs:Infinity
}
export function simulate(book,r,when){
 const {game,start,number,initial,rev,moves}=r
 if(!Object.hasOwn(engines,game)||!Number.isSafeInteger(start)||!Number.isSafeInteger(rev))throw Error('Invalid game')
 const engine=engines[game]
 const me={game,name:'You',id:'seat',chips:initial}
 let stake=0,paid=0,view,done=false
 const ctx={me,players:new Map([[me.id,me]]),room:{},self:{rev},now:start,
   int:generator(hexToBytes(hash(['orbit-form-v1',book.root,book.salt,number,game]))),
   take(n){
     if(!Number.isSafeInteger(n)||n<=0||n>me.chips)throw Error('Not enough BAY in this stack.')
     if(initial+(stake+n)*(exposure[game]-1)>book.stack*60)throw Error('Choose a smaller bet or settle this stack first.')
     stake+=n;me.chips-=n
   },
   pay(n){
     if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid return')
     paid+=n;me.chips+=n
   }}
 if(game==='blackjack')ctx.self.round=number-1
 if(game==='poker')ctx.room={tables:[],queue:[],serial:number-1}
 if(game==='baccarat')ctx.room.serial=number-1
 if(game==='derby'){
   engine.view(ctx)
   ctx.room.race=r.race
 }
 view=engine.view(ctx)
 if(r.seed)ctx.int=generator(hmac(sha256,hexToBytes(r.seed),utf8ToBytes(canonical(['orbit-v1',book.salt,book.id,number,game]))))
 function step(at,action){
   if(!Number.isSafeInteger(at)||at<ctx.now||at>deadline(r)||done)throw Error('Invalid event timing')
   ctx.now=at
   if(action){
     if(game==='poker'&&action.type==='join')throw Error('Play against Sol on Testnet.')
     if(game==='derby'&&action.type!=='bet')throw Error('Confirmed race tickets are final.')
     if(game==='roulette'&&stake)throw Error('One placement per hybrid spin.')
     engine.act(ctx,action)
   }else engine.tick?.(ctx)
   view=engine.view(ctx)
   done=stake>0&&finished(game,view)
 }
 for(const [at,a] of moves)step(at,a)
 if(when!=null&&!done&&engine.tick)step(Math.max(ctx.now,Math.min(when,deadline(r))),null)
 if(me.chips>book.stack*60||me.chips<0)throw Error('Return outside reserved limits')
 return {stake,paid,chips:me.chips,view,done}
}
export function proofResult(out){
 return {stake:out.stake,paid:out.paid,final:out.chips,result:out.view}
}
export function verify(book,anchor){
 if(book.version!==1||!Array.isArray(book.rounds)||book.rounds.length>roundsMax||
   !Number.isSafeInteger(book.stack)||book.stack<10||book.stack>5000||
   !/^[a-f0-9]{64}$/.test(book.salt)||chainLink(book.salt)!==book.client)throw Error('Invalid stack or browser seed')
 let expected=book.root,balance=book.stack,number=0
 for(const r of book.rounds){
   if(r.number!==++number||r.initial!==balance||!r.moves.length||!r.moves[0][1]||chainLink(r.seed)!==expected)throw Error('Broken commitment at round '+number)
   const out=simulate(book,r)
   if(!out.done||hash(proofResult(out))!==hash(r.receipt))throw Error('Incorrect outcome at round '+number)
   balance=out.chips;expected=r.seed
 }
 const digest=hash(book)
 if(anchor){
   for(const field of ['player','stack','root','client','id'])if(anchor[field]!==book[field])throw Error('Stellar mismatch · '+field)
   if(anchor.digest!==null&&(anchor.digest!==digest||balance!==anchor.payout))throw Error('Settlement mismatch')
 }
 return {balance,digest,number}
}
