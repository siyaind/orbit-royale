import {policy,reservePolicy} from '../engine/guard.js'
import {schedule} from './finish-job.js'
import {randomBytes} from 'node:crypto'
import {chainLink,deadline,engines,hash,proofResult,roundsMax,simulate,verify} from '../engine/fair.js'
import {stackStore} from './stack-store.js'

const hex=()=>randomBytes(32).toString('hex')
const digest=v=>Buffer.from(v).toString('hex')
const valid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const funds=b=>b.rounds.at(-1)?.receipt.final??b.stack
const active=s=>s&&!['closed','refunded','failed'].includes(s.phase)
const safe=x=>JSON.parse(JSON.stringify(x))
const viewFields=['type','rev','amount','stake','bet','side','line','field','spot','hand','race','horse','round']
function actionOf(input){
 if(!input||typeof input.type!=='string'||JSON.stringify(input).length>512)throw Error('Invalid action')
 return Object.fromEntries(Object.entries(input).filter(([k])=>viewFields.includes(k)))
}
export function hybridSession(net,store=stackStore()){
 let state,version
 async function load(){
   if(!net.player)throw Error('Connect your wallet.')
   const row=await store.read(net.player)
   state=row?.data;version=row?.version
 }
 async function save(next){
   version=await store.write(net.player,next,version)
   state=next
 }
 function info(){
   if(!state||state.phase==='failed')return null
   const {book:b,phase,deadline,live,openHash,closeHash}=state
   return {phase,deadline,scheduled:!!state.scheduled,openHash,closeHash,id:b.id,root:b.root,client:b.client,salt:b.salt,stack:b.stack,
     total:b.rounds.length,game:live?.game,chips:live?simulate(b,live).chips:funds(b)}
 }
 async function anchor(id){
   const r=await net.record(id)
   if(!r||r.player!==net.player)throw Error('Stellar session not found.')
   return {id,player:r.player,stack:Number(r.stack),root:digest(r.root),client:digest(r.client),
     deadline:Number(r.deadline),digest:r.digest==null?null:digest(r.digest),payout:r.payout==null?null:Number(r.payout)}
 }
 async function sync(){
   await load()
   if(!active(state))return info()
   if(state.phase==='opening'&&!state.book.id){
     if(!state.openHash){
       if(Date.now()-state.created>180000)await save({...state,phase:'failed'})
       return info()
     }
     const receipt=await net.wagerReceipt(state.openHash)
     state.book.id=receipt.id
   }
   const a=await anchor(state.book.id)
   if(a.root!==state.book.root||a.client!==state.book.client||a.stack!==state.book.stack)throw Error('Stellar commitment mismatch.')
   if(a.digest){
     if(state.book.salt)verify(state.book,a)
     else if(a.digest!==hash(state.book)||a.payout!==state.book.stack)throw Error('Incorrect release')
     await save({...state,phase:'closed'})
   }else if(Date.now()>=a.deadline*1000){
     if(!await net.pending(a.id))await save({...state,phase:'refunded',live:null})
     else if(state.phase!=='expired')await save({...state,phase:'expired',deadline:a.deadline})
   }else if(state.phase==='opening'){
     await save({...state,phase:'reserved',deadline:a.deadline})
   }
   return info()
 }
 async function limits(change){
   await load()
   const rule=policy(state?.rule,change)
   if(change){
     if(active(state))throw Error('Settle your stack before changing limits.')
     await save({...state,phase:state?.phase||'failed',rule})
   }
   return rule
 }
 async function open(stack,client){
   if(!Number.isSafeInteger(stack)||stack<10||stack>5000||!valid(client))throw Error('Choose 10–5,000 whole BAY.')
   await load()
   if(active(state))throw Error('An existing stack needs attention. Refresh the cashier.')
   const prev=state?.rule
   const pass=await net.grant?.()
   const rule=reservePolicy(prev,stack,Number(pass?.expires))
   const secret=hex()
   const book={version:1,stack,player:net.player,root:chainLink(secret,roundsMax),client,rounds:[]}
   await save({phase:'opening',rule,book,secret,created:Date.now()})
   try{
     const id=await net.reserve(stack,book.root,client,async openHash=>{await save({...state,openHash})})
     await save({...state,book:{...book,id}})
     return await sync()
   }catch(e){
     if(!state.openHash&&!state.book.id)await save({...state,rule:policy(prev),phase:'failed'})
     throw e
   }
 }
 async function activate(salt){
   await load()
   if(state?.phase!=='reserved'||!valid(salt)||chainLink(salt)!==state.book.client)throw Error('Use the original session seed or release this stack.')
   let scheduled=false
   if(process.env.VERCEL){
     try{await schedule(net.player,state.book.id,state.deadline);scheduled=true}
     catch(e){console.warn('Manual settlement required',e.name)}
   }
   await save({...state,book:{...state.book,salt},phase:'playing',scheduled})
   return info()
 }
 async function evidence(){
   await load()
   if(!state?.book.id)throw Error('No recorded session.')
   const record=await anchor(state.book.id)
   const book=state.book
   if(book.salt)verify(book,record)
   return {book,record,session:info()}
 }
 async function close(expected){
   await load()
   if(!['playing','reserved','closing'].includes(state?.phase)||state.live)throw Error('Finish your current round first.')
   const b=state.book
   const result=b.salt?verify(b):{balance:b.stack,digest:hash(b)}
   if(result.digest!==expected)throw Error('Receipt changed. Review the latest result.')
   if(state.phase==='closing'){
     await sync()
     if(state.phase==='closed')return info()
     if(Date.now()-state.closingAt<155000)throw Error('Settlement submitted. Refresh balances.')
   }
   if(Date.now()>=state.deadline*1000)throw Error('Stack expired. Check for a refund.')
   await save({...state,phase:'closing',closingAt:Date.now()})
   await net.closeStack(b.id,result.balance,result.digest,async closeHash=>{await save({...state,closeHash})})
   const record=await anchor(b.id)
   if(record.digest!==result.digest||record.payout!==result.balance)throw Error('Check the Stellar receipt before retrying.')
   await save({...state,phase:'closed'})
   return info()
 }
 async function join(game){
   await load()
   if(!Object.hasOwn(engines,game)||state?.phase!=='playing')throw Error('Open a hybrid stack in the cashier.')
   if(state.rule&&!state.rule.games.includes(game))throw Error('Table disabled in your play limits.')
   if(state.live&&state.live.game!==game)throw Error('Resume your '+state.live.game+' round first.')
   if(Date.now()>=state.deadline*1000)throw Error('Stack expired. Refresh the cashier.')
   let round,current,last='',shownUntil=0,prior,stale=false
   const timed=game==='derby'||game==='roulette'
   function start(now){
     const b=state.book
     const number=b.rounds.length+1
     round={game,start:now,number,rev:prior?.rev||0,initial:funds(b),race:(prior?.track?.race||0)+1,moves:[]}
     shownUntil=0
   }
   function show(out,now,proof){
     current={game,view:out.view,now,chips:out.chips,locked:!!state.live,pending:[],hybrid:info(),proof}
     return current
   }
   async function update(action){
     if(stale)throw Error('Reopen the cashier to refresh this session.')
     const b=state.book,now=Date.now()
     if(!state.live&&!action&&!timed&&current)return
     if(!state.live&&shownUntil>now&&!action)return
     if(timed&&action&&shownUntil&&now<shownUntil)throw Error('Wait for the next round.')
     if(!state.live&&(!round||shownUntil||(!action&&now>=deadline(round))))start(now)
     if(!state.live&&action){
       if(now>=state.deadline*1000-180000||b.rounds.length>=roundsMax)throw Error('Settle this stack before the next round.')

     }
     const r=structuredClone(state.live||round)
     if(action){
       if(!state.live)r.seed=chainLink(state.secret,roundsMax-r.number)
       r.moves.push([now,actionOf(action)])
     }
     const at=Math.min(now,deadline(r))
     const out=simulate(b,r,action?null:at)
     if(!action&&!state.live){
       if(!current||hash(out.view)!==last){last=hash(out.view);return show(out,now)}
       return
     }
     if(!action&&!out.done){
       if(hash(out.view)===last)return
       if(game!=='poker'||out.view.rev===simulate(b,r).view.rev){
         last=hash(out.view)
         return show(out,at)
       }
     }
     if(!action)r.moves.push([at,null])
     if(state.rule&&out.stake>state.rule.cap)throw Error('This exceeds your per-round limit.')
     if(!out.stake)throw Error('A funded move is required.')
     let next
     if(out.done){
       r.receipt=safe(proofResult(out))
       next={...state,book:{...b,rounds:[...b.rounds,r]},live:null}
     }else next={...state,live:r}
     try{await save(next)}catch(e){stale=true;throw e}
     last=hash(out.view)
     if(out.done){
       prior=out.view
       shownUntil=timed?now+(game==='derby'?8000:4000):0
       if(!timed)start(now)
     }
     return show(out,at,out.done?r:undefined)
   }
   if(!state.live)start(Date.now())
   if(state.live&&game!=='poker'&&!timed)show(simulate(state.book,state.live),Date.now())
   else await update()
   return {current:()=>current,locked:()=>!!state.live,act:async action=>{
     if(!action?.type)throw Error('Choose a move.')
     return update(action)
   },tick:()=>timed||game==='poker'&&state.live?update():undefined}
 }
 async function finishIdle(id){
   await load()
   if(state?.book.id!==id||!['playing','closing'].includes(state.phase))return
   if(Date.now()<(state.deadline-100)*1000)throw Error('Settlement is not due')
   if(Date.now()>=state.deadline*1000)return
   if(state.live){
     // After the final action window, stand on blackjack, roll the current
     // craps line without additional side bets and let the poker timer fold.
     const r=structuredClone(state.live)
     let out=simulate(state.book,r)
     for(let i=0;!out.done&&i<100;i++){
       const now=Math.min(deadline(r),Date.now(),out.view.until??Infinity)
       const action=r.game==='blackjack'?{type:'stand',rev:out.view.rev}:
         r.game==='craps'?{type:'roll',rev:out.view.rev}:null
       r.moves.push([now,action])
       const previous=out
       out=simulate(state.book,r)
       if(!out.done&&!action&&out.view.rev===previous.view.rev)throw Error('Awaiting timeout')
     }
     if(!out.done)throw Error('Round incomplete')
     r.receipt=safe(proofResult(out))
     await save({...state,live:null,book:{...state.book,rounds:[...state.book.rounds,r]}})
   }
   return close(hash(state.book))
 }
 return {limits,open,activate,sync,join,info,evidence,close,finishIdle}
}
