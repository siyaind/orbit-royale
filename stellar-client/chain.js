import {rooms,week} from './cup-board.js'
import {scheduleCup} from './finish-job.js'
import {recoveries} from './recovery.js'
import {derbyHistory} from './history.js'
import {roundCodec} from './round.js'
import {tickets} from './ticket.js'
import {buildAuthorizationEntryPreimage,Keypair,StrKey,Operation,Contract,Networks,TransactionBuilder,hash,authorizeEntry,scValToNative,xdr,rpc} from '@stellar/stellar-sdk'
import {setTimeout as wait} from 'node:timers/promises'
import {rpcServer,send,create,addr,native} from './network.mjs'
import {submitGameCall} from './submit.js'
import {createBridge} from './index.js'
import {identify,compactSignature,deriveContractAddress} from '../wallet/passkey.js'
import config from './testnet.json' with {type:'json'}

const bytes=x=>xdr.ScVal.scvBytes(x)
const raw=x=>Buffer.from(x,'base64url')
const vault=config.vault.value
let tail=Promise.resolve()
function serial(fn){
 const result=tail.then(fn)
 tail=result.catch(()=>{})
 return result
}
function keys(){
 const sponsor=Keypair.fromSecret(process.env.ORBIT_SPONSOR.trim())
 const operatorKey=Keypair.fromSecret(process.env.ORBIT_OPERATOR.trim())
 if(sponsor.publicKey()!==config.sponsor||operatorKey.publicKey()!==config.operator)throw Error('Wrong Testnet configuration')
 return {sponsor,operatorKey}
}
export function chain(origin,ask,emit,workerPlayer){
 const {sponsor,operatorKey}=keys()
 const ticket=tickets(sponsor.rawSecretKey(),origin,vault)
 const bridge=createBridge({vault,sponsor,server:rpcServer,operator:operatorKey.publicKey(),maxFee:10000000})
 const salt=id=>Buffer.concat([hash(Buffer.from(origin)),raw(id)])
 const address=id=>deriveContractAddress(salt(id),sponsor.publicKey(),Networks.TESTNET)
 let player=workerPlayer,id,session
 const read=type=>bridge.read({type,player})
 async function lookup(credential){
   const tx=new TransactionBuilder(await rpcServer.getAccount(sponsor.publicKey()),{fee:'100',networkPassphrase:Networks.TESTNET}).addOperation(new Contract(address(credential)).call('public_key')).setTimeout(60).build()
   const sim=await rpcServer.simulateTransaction(tx)
   if(!rpc.Api.isSimulationSuccess(sim)||!sim.result)throw Error('No account found for this passkey on this site.')
   return new Uint8Array(scValToNative(sim.result.retval))
 }
 async function connect(register){
   if(player)throw Error('Already signed in')
   const auth=await identify(ask,origin,register,lookup)
   const target=address(auth.id)
   if(register){
     const args=[bytes(auth.key),bytes(hash(Buffer.from(new URL(origin).hostname))),bytes(Buffer.from(origin)),addr(vault),addr(native)]
     const op=create(sponsor,Buffer.from(config.account.wasm,'hex'),hash(salt(auth.id)),args)
     const r=await serial(()=>send(sponsor,op))
     if(r.value!==target)throw Error('Account address mismatch')
     emit({type:'receipt',action:'account',hash:r.hash,ledger:r.ledger})
   }
   id=auth.id
   player=target
   return {...await status(),ticket:ticket.seal('login',{id},3600)}
 }
 function resume(token,publicKey){
   if(player)throw Error('Already signed in')
   id=ticket.open('login',token).id
   player=address(id)
   // Wagers still need the browser key signature and the vault checks its grant.
   if(publicKey&&raw(publicKey).length===32)session=StrKey.encodeEd25519PublicKey(raw(publicKey))
 }
 function approval(digest){
   return {challenge:Buffer.from(digest).toString('base64url'),rpId:new URL(origin).hostname,userVerification:'required',allowCredentials:[{id,type:'public-key'}]}
 }
 async function claimStep(body){
   resume(body.ticket,body.key)
   if(body.step==='recoveries')return {value:await recoveries(bridge,player,body.ids)}
   if(body.step==='history')return {value:await derbyHistory(rpcServer,vault,player)}
   if(body.step==='status'||await read('claimed'))return {value:await status()}
   if(body.step==='prepare'){
     const {entry,deadline}=await bridge.claimIntent(player)
     const digest=hash(buildAuthorizationEntryPreimage(entry,deadline,Networks.TESTNET).toXdr())
     const intent=ticket.seal('claim',{player,deadline,xdr:entry.toXdr('base64')},95)
     return {options:approval(digest),intent}
   }
   if(body.step!=='confirm')throw Error('Unknown claim step')
   const saved=ticket.open('claim',body.intent)
   if(saved.player!==player||body.approval?.id!==id)throw Error('Use the original passkey')
   const entry=xdr.SorobanAuthorizationEntry.fromXdr(saved.xdr,'base64')
   await commit({type:'claim'},{entry,deadline:saved.deadline})
   return {value:await status()}
 }
 async function status(){
   if(!player)throw Error('Sign in with a passkey')
   const [chips,xlm,claimed,t,pass]=await Promise.all(['balance','xlm','claimed','treasury','session'].map(read))
   return {player,vault,chips:Number(chips),xlm:Number(xlm)/1e7,claimed,session:session&&pass?.signer===session?pass:null,treasury:t}
 }
 async function signAuth(entry,expiry){
   return authorizeEntry(entry,async(_,digest)=>{
     const a=await ask({kind:'approval',options:approval(digest)})
     if(a.id!==id)throw Error('Use the original passkey')
     const r=a.response
     return {signatureScVal:xdr.ScVal.scvVec([bytes(raw(r.authenticatorData)),bytes(raw(r.clientDataJSON)),bytes(compactSignature(raw(r.signature)))])}
   },expiry,Networks.TESTNET)
 }
 async function signSession(entry,expiry){
   return authorizeEntry(entry,async(_,digest)=>{
      const reply=await ask({kind:'debit',challenge:Buffer.from(digest).toString('base64url')})
      return {publicKey:session,signature:raw(reply)}
   },expiry,Networks.TESTNET)
 }
 async function commit(a,claimIntent,savePending){
  if(!player)throw Error('Sign in first')
  return serial(async()=>{
   const tx=await submitGameCall(bridge,{...a,player},{signAuth,signSession,operatorKey,claimIntent})
   emit({type:'pending',action:a.type,hash:tx.hash,snapshot:await savePending?.(tx.hash)})
   for(let n=0;n<40;n++){
     await wait(1300)
     const receipt=await rpcServer.getTransaction(tx.hash)
     if(receipt.status==='FAILED')throw Error('Transaction failed. Check the receipt.')
     if(receipt.status!=='SUCCESS')continue
     const value=receipt.returnValue?scValToNative(receipt.returnValue):null
     emit({type:'receipt',action:a.type,game:a.game,stake:a.stake,payout:a.payout,id:['wager','open'].includes(a.type)?String(value):a.id,hash:tx.hash,ledger:receipt.ledger})
     return value
   }
   throw Error('Stellar confirmation delayed. Check the transaction before retrying.')
  })
 }
 async function cashier(a){
   if(!player)throw Error('Sign in first')
   if(a.type==='authorize_play'){
     if(raw(a.key).length!==32)throw Error('Invalid session key')
     const next=StrKey.encodeEd25519PublicKey(raw(a.key))
     await commit({type:a.type,session:next,limit:a.limit??10000})
     // A G-address must exist on Testnet for require_auth to verify it.
     // Only sponsor a fresh browser key after the passkey grant is final.
     await serial(async()=>{
       const tx=new TransactionBuilder(await rpcServer.getAccount(operatorKey.publicKey()),{fee:'10000',networkPassphrase:Networks.TESTNET})
         .addOperation(Operation.createAccount({destination:next,startingBalance:'1.1'})).setTimeout(90).build()
       tx.sign(operatorKey)
       const result=await rpcServer.sendTransaction(tx)
       if(result.status!=='PENDING')throw Error('Could not activate gameplay key.')
       for(let i=0;i<25;i++){
         await wait(1400)
         const r=await rpcServer.getTransaction(result.hash)
         if(r.status==='SUCCESS'){
           emit({type:'receipt',action:'session key',hash:result.hash,ledger:r.ledger});return
         }
         if(r.status==='FAILED')break
       }
       throw Error('Gameplay key was not confirmed.')
     })
     session=next
   }else if(a.type==='revoke'){
     await commit({type:a.type});session=null
   }else if(['claim','redeem','buy'].includes(a.type))await commit({type:a.type,amount:a.amount})
   else if(a.type!=='status')throw Error('Unknown operation')
   return status()
 }
 return {rounds:roundCodec(sponsor.rawSecretKey(),origin,vault),
  async championship({op,id,seats,listed,lock,proof,pace}){
    if(op==='week')return week(rpcServer)
    if(op==='reserves'){
      const [vault,cup]=await Promise.all([read('treasury'),read('board')])
      return {vault,cup,now:Date.now()}
    }
    if(op==='race'){
      const [race]=await rooms(rpcServer,[id])
      if(!race)return null
      return {...race,now:Date.now(),riders:race.riders.map(r=>({...r,lock:Buffer.from(r.lock).toString('hex')}))}
    }
    if(op==='waiting')return String(await bridge.read({type:'waiting',seats}))
    if(!player)throw Error('Connect your passkey first.')
    if(op==='seat')return String(await read('seat'))
    if(!['enter','reveal','timeout'].includes(op))throw Error('Unknown competition action')
    if(op==='enter'&&!session)throw Error('Enable play first.')
    let hash
    await commit({type:op,id,seats,listed,lock,proof,pace,session:op==='enter'?session:undefined},undefined,tx=>{hash=tx})
    if(op==='enter'&&process.env.VERCEL){
      try{
        const [r]=await rooms(rpcServer,[id])
        if(r&&r.stage<2)await scheduleCup(player,String(id),Number(r.due))
      }catch(e){console.warn('Cup timeout will need a manual check',e.name)}
    }
    return {hash}
  },
  grant:()=>read('session'),
  record:id=>bridge.read({type:'record',id}),
  async reserve(stake,root,client,remember){
    if(!session)throw Error('Enable gameplay first.')
    return String(await commit({type:'open',stake,session,root,client},undefined,remember))
  },
  closeStack:(id,payout,digest,remember)=>commit({type:'close',id,payout,digest},undefined,remember),
  pending:id=>bridge.read({type:'pending',id}),
  connect,resume,claimStep,status,cashier,get player(){return player},balance:async()=>Number(await read('balance')),
  // Only called with a hash authenticated by the server's round snapshot.
  async wagerReceipt(hash){
    for(let i=0;i<10;i++){
      const r=await bridge.receipt(hash)
      if(r.success)return {id:String(r.value),hash,ledger:r.ledger}
      if(r.status==='FAILED')throw Error('Wager failed on Stellar.')
      await wait(1150)
    }
    throw Error('Wager confirmation delayed.')
  },
  wager:async(game,stake,savePending)=>{
    if(!session)throw Error('Enable Testnet gameplay first.')
    return String(await commit({type:'wager',game,stake,session},undefined,savePending))
  },
  settle:(id,payout,game)=>commit({type:'settle',id,payout,game}),
  refund:async id=>{
    if(!/^[1-9][0-9]{0,19}$/.test(id))throw Error('Invalid wager ID')
    const [bet]=await recoveries(bridge,player,[id])
    if(!bet)throw Error('This wager is no longer pending.')
    if(bet.seconds)throw Error('This wager is still within its settlement window.')
    await commit({type:'refund',id})
    return status()
  }}
}
