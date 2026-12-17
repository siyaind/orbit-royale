import {Keypair,StrKey,Operation,Contract,Networks,TransactionBuilder,hash,authorizeEntry,scValToNative,xdr,rpc} from '@stellar/stellar-sdk'
import {setTimeout as wait} from 'node:timers/promises'
import {rpcServer,send,create,addr,native} from './network.mjs'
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
export function chain(origin,ask,emit){
 const {sponsor,operatorKey}=keys()
 const bridge=createBridge({vault,sponsor,server:rpcServer,operator:operatorKey.publicKey(),maxFee:10000000})
 const salt=id=>Buffer.concat([hash(Buffer.from(origin)),raw(id)])
 const address=id=>deriveContractAddress(salt(id),sponsor.publicKey(),Networks.TESTNET)
 let player,id,session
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
   return status()
 }
 async function status(){
   if(!player)throw Error('Sign in with a passkey')
   const [chips,xlm,claimed,t,pass]=await Promise.all(['balance','xlm','claimed','treasury','session'].map(read))
   return {player,vault,chips:Number(chips),xlm:Number(xlm)/1e7,claimed,session:session&&pass?.signer===session?pass:null,treasury:t}
 }
 async function signAuth(entry,expiry){
   return authorizeEntry(entry,async(_,digest)=>{
     const a=await ask({kind:'approval',options:{challenge:Buffer.from(digest).toString('base64url'),rpId:new URL(origin).hostname,userVerification:'required',allowCredentials:[{id,type:'public-key'}]}})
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
 async function commit(a){
  if(!player)throw Error('Sign in first')
  return serial(async()=>{
   const tx=await bridge.sign({...a,player},{signAuth,signSession,operatorKey})
   const r=await bridge.submit(tx)
   if(!['PENDING','DUPLICATE'].includes(r.status))throw Error('Stellar submission '+r.status)
   emit({type:'pending',action:a.type,hash:tx.hash})
   for(let n=0;n<40;n++){
     await wait(1300)
     const receipt=await rpcServer.getTransaction(tx.hash)
     if(receipt.status==='FAILED')throw Error('Transaction failed. Check the receipt.')
     if(receipt.status!=='SUCCESS')continue
     const value=receipt.returnValue?scValToNative(receipt.returnValue):null
     emit({type:'receipt',action:a.type,game:a.game,stake:a.stake,payout:a.payout,id:a.type==='wager'?String(value):a.id,hash:tx.hash,ledger:receipt.ledger})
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
     await commit({type:a.type,session:next,limit:10000})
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
 return {connect,status,cashier,get player(){return player},balance:async()=>Number(await read('balance')),
  wager:async(game,stake)=>{
    if(!session)throw Error('Enable Testnet gameplay first.')
    return String(await commit({type:'wager',game,stake,session}))
  },
  settle:(id,payout,game)=>commit({type:'settle',id,payout,game}),
  refund:async id=>{
    if(!/^[1-9][0-9]{0,19}$/.test(id))throw Error('Invalid wager ID')
    const b=await bridge.read({type:'pending',id})
    if(!b||b.player!==player)throw Error('No pending wager for this wallet')
    await commit({type:'refund',id})
    return status()
  }}
}
