import test from 'node:test'
import assert from 'node:assert/strict'
import {Account,Keypair,StrKey,xdr,SorobanDataBuilder,Address,Contract,nativeToScVal,scValToNative,TransactionBuilder} from '@stellar/stellar-sdk'
import {createBridge,validateEntries,network,nativeId,games,buildCall} from './index.js'
const sponsor=Keypair.random(), operatorKey=Keypair.random(),sessionKey=Keypair.random()
const player=StrKey.encodeContract(Buffer.alloc(32,2)),vault=StrKey.encodeContract(Buffer.alloc(32,3)),operator=operatorKey.publicKey()
const source=()=>new Account(sponsor.publicKey(),'140')
const session=sessionKey.publicKey()
const call=action=>buildCall({source:source(),vault,operator,action}).operations[0].func.invokeContract
const root=(fn,children=[])=>new xdr.SorobanAuthorizedInvocation({function:xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(fn),subInvocations:children})
function entry(key,fn,children=[]){
 return new xdr.SorobanAuthorizationEntry({credentials:xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({address:new Address(key).toScAddress(),nonce:10n,signatureExpirationLedger:0,signature:xdr.ScVal.scvVoid()})),rootInvocation:root(fn,children)})
}
test('all seven wager codes and strict value checks',()=>{
 games.forEach((game,i)=>assert.equal(scValToNative(call({type:'wager',game,stake:50,session,player}).args[1]),i))
 for(const amount of [-1,0,4.5,100000001])assert.throws(()=>call({type:'redeem',amount,player}))
 assert.throws(()=>call({type:'transfer'}))
 assert.throws(()=>call({type:'refund',id:'18446744073709551616'}))
})
test('purchase permits only an exact native transfer to the vault',()=>{
 const action={type:'buy',amount:200,player}
 const validate=(cash,target=vault)=>{
   const child=new Contract(nativeId).call('transfer',new Address(player).toScVal(),new Address(target).toScVal(),nativeToScVal(cash,{type:'i128'}))
   validateEntries({action,vault,operator,entries:[entry(player,call(action),[root(child.body.invokeHostFunctionOp.hostFunction.invokeContract)])]})
 }
 validate(2000000n)
 assert.throws(()=>validate(2000001n))
 assert.throws(()=>validate(2000000n,operator))
})
function mock(auth){
 return {
 getNetwork:async()=>({passphrase:network}),
 getAccount:async()=>source(),
 simulateTransaction:async()=>({_parsed:true,transactionData:new SorobanDataBuilder().setResourceFee(150n),minResourceFee:'150',latestLedger:1000,result:{auth,retval:xdr.ScVal.scvVoid()}}),
 sendTransaction:async()=>({status:'PENDING'}),
 getTransaction:async()=>({status:'SUCCESS',ledger:1002,returnValue:nativeToScVal(131n,{type:'u64'})})
 }
}
test('sponsored wager XDR with operator and ephemeral auth',async()=>{
 const action={type:'wager',player,session,game:'slots',stake:40}
 const server=mock([session,operator].map(key=>entry(key,call(action))))
 const bridge=createBridge({vault,sponsor,operator,server})
 await assert.rejects(bridge.sign(action,{operatorKey}),/gameplay key/)
 const signed=await bridge.sign(action,{operatorKey,sessionKey})
 const tx=TransactionBuilder.fromXDR(signed.envelope,network)
 assert.equal(tx.operations[0].auth.length,2)
 assert.equal(tx.fee,'250')
 assert.equal((await bridge.submit(signed)).status,'PENDING')
 assert.equal((await bridge.receipt(signed.hash)).value,131n)
})
test('only Testnet, no approval of altered entries',async()=>{
 const action={type:'claim',player}
 const server=mock([entry(player,call({...action,type:'revoke'}))])
 const b=createBridge({vault,sponsor,operator,server})
 await assert.rejects(b.sign(action),/authorization tree/)
 server.getNetwork=async()=>({passphrase:'Public Global Stellar Network ; September 2015'})
 await assert.rejects(b.sign(action),/Testnet/)
})
test('cashier approval invokes passkey callback with short deadline and resimulates before sponsorship',async()=>{
 const action={type:'redeem',player,amount:10000}
 const server=mock([entry(player,call(action))])
 const modes=[]
 const sim=server.simulateTransaction
 server.simulateTransaction=async(tx,limits,mode)=>{
    modes.push(mode)
    if(mode==='enforce')assert.equal(tx.operations[0].auth[0].credentials.address.signatureExpirationLedger,1024)
    return sim()
 }
 const bridge=createBridge({vault,sponsor,operator,server})
 const signAuth=async(e,deadline)=>{
   assert.equal(deadline,1024)
   const copy=xdr.SorobanAuthorizationEntry.fromXDR(e.toXDR('base64'),'base64')
   copy.credentials.address.signatureExpirationLedger=deadline
   copy.credentials.address.signature=xdr.ScVal.scvBytes(new Uint8Array([11]))
   return copy
 }
 const result=await bridge.sign(action,{signAuth})
 assert.equal(result.hash.length,64)
 assert.deepEqual(modes,[undefined,'enforce'])
 await assert.rejects(createBridge({vault,sponsor,operator,server,maxFee:200}).sign(action,{signAuth}),/fee cap/)
})
test('operator authorization is mandatory for settlement, no signer for timeout refund',async()=>{
 const action={type:'settle',id:3,payout:0}
 const b=createBridge({vault,sponsor,operator,server:mock([entry(operator,call(action))])})
 await assert.rejects(b.sign(action),/operator/)
 assert.ok((await b.sign(action,{operatorKey})).envelope)
 const c=createBridge({vault,sponsor,operator,server:mock([])})
 assert.ok((await c.sign({type:'refund',id:3})).envelope)
})
test('contract, native token, player, operator, gameplay and sponsor roles are distinct',async()=>{
 for(const wrong of [vault,nativeId,session])assert.throws(()=>call({type:'claim',player:wrong}))
 const play={type:'authorize_play',player,session,limit:100}
 for(const wrong of [player,vault,nativeId,operator])assert.throws(()=>call({...play,session:wrong}))
 const b=createBridge({vault,operator,sponsor,server:mock([])})
 await assert.rejects(b.sign({...play,session:sponsor.publicKey()}),/Sponsor cannot play/)
})
test('authorization callbacks cannot swap a nonce, root call or nested debit',async()=>{
 const action={type:'claim',player}
 for(const mutate of [
    e=>{e.credentials.address.nonce=999n},
    e=>{e.rootInvocation=root(call({type:'revoke',player}))},
    e=>{e.rootInvocation.subInvocations.push(root(call({type:'buy',player,amount:1})))}
 ]){
   const b=createBridge({vault,operator,sponsor,server:mock([entry(player,call(action))])})
   await assert.rejects(b.sign(action,{signAuth:async(e,deadline)=>{
     e.credentials.address.signatureExpirationLedger=deadline
     e.credentials.address.signature=xdr.ScVal.scvBytes(new Uint8Array([1]))
     mutate(e)
     return e
   }}),/nonce or deadline changed|authorization tree/)
 }
})
test('network mismatch blocks read, receipt and submission. Source substitution fails closed',async()=>{
 const server=mock([])
 const b=createBridge({vault,operator,sponsor,server})
 server.getAccount=async()=>new Account(operator,'100')
 await assert.rejects(b.read({type:'treasury'}),/sponsor account/)
 server.getNetwork=async()=>({passphrase:'Public Global Stellar Network ; September 2015'})
 await assert.rejects(b.read({type:'treasury'}),/Testnet/)
 await assert.rejects(b.receipt('a'.repeat(64)),/Testnet/)
 await assert.rejects(b.submit({}),/Testnet/)
})

import {tickets} from './ticket.js'

test('resume and claim proofs are time-limited and bound to this site, vault and purpose',()=>{
 const secret=Buffer.alloc(32,1),origin='https://app.example'
 const codec=tickets(secret,origin,vault)
 const token=codec.seal('login',{id:'credential'},3600)
 assert.deepEqual(tickets(secret,origin,vault).open('login',token),{id:'credential'})
 assert.throws(()=>codec.open('claim',token))
 assert.throws(()=>codec.open('login','a'+token))
 assert.throws(()=>codec.open('login',codec.seal('login',{},-1)))
 assert.throws(()=>tickets(secret,origin,player).open('login',token))
 assert.throws(()=>tickets(secret,origin+'/other',vault).open('login',token))
 assert.throws(()=>tickets(Buffer.alloc(32),origin,vault).open('login',token))
})

test('reconnecting cannot change the planned claim into a different vault action',async()=>{
 const action={type:'claim',player}
 const b=createBridge({vault,sponsor,operator,server:mock([entry(player,call(action))])})
 const claimIntent=await b.claimIntent(player)
 assert.equal(claimIntent.deadline,1024)
 await assert.rejects(b.sign({...action,type:'revoke'},{claimIntent}),/welcome claim/)
 await assert.rejects(b.sign(action,{claimIntent:{...claimIntent,deadline:1000}}),/expired/)
 await assert.rejects(b.sign(action,{claimIntent:{...claimIntent,entry:entry(player,call({type:'revoke',player}))}}),/authorization tree/)
 await assert.rejects(b.sign(action,{claimIntent}),/Passkey approval required/)
})
