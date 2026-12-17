import cup from './cup.json' with {type:'json'}
import {Address,Asset,Contract,Networks,TransactionBuilder,Operation,StrKey,authorizeEntry,nativeToScVal,scValToNative,rpc} from '@stellar/stellar-sdk'

import hybrid from './hybrid.json' with {type:'json'}
export const network=Networks.TESTNET
export const nativeId=Asset.native().contractId(network)
export const games=Object.freeze(['derby','slots','poker','blackjack','roulette','craps','baccarat'])
const addr=id=>new Address(id).toScVal()
function chips(n,min=1){
 if(!Number.isSafeInteger(n)||n<min||n>100000000)throw Error('Expected whole BAY within supply')
 return nativeToScVal(BigInt(n),{type:'i128'})
}
function bet(id){
 if(!/^[1-9]\d{0,19}$/.test(String(id))||typeof id==='number'&&!Number.isSafeInteger(id)||BigInt(id)>=2n**64n)throw Error('Invalid wager ID')
 return nativeToScVal(BigInt(id),{type:'u64'})
}
function spec(id,a,operator){
 if(!StrKey.isValidContract(id)||id===nativeId)throw Error('Expected vault contract')
 const account=()=>{if(!StrKey.isValidContract(a.player)||a.player===id||a.player===nativeId)throw Error('Expected passkey account');return addr(a.player)}
 const session=()=>{if(!StrKey.isValidEd25519PublicKey(a.session)||a.session===operator||a.session===a.player)throw Error('Invalid session key');return addr(a.session)}
 let args,children=[],signers=[],target=id,method=a.type,read=false
 switch(method){
 case 'board':case 'waiting':case 'race':case 'seat':case 'enter':case 'reveal':case 'timeout':{
   if(id!==cup.vault)throw Error('Different Cup deployment')
   target=cup.contract.value
   const seats=()=>{
     if(![2,4].includes(a.seats))throw Error('Choose a duel or four riders')
     return nativeToScVal(a.seats,{type:'u32'})
   }
   const fixed=(v,n)=>{
     if(typeof v!=='string'||v.length!==n*2||!/^[a-f0-9]+$/.test(v))throw Error('Invalid proof bytes')
     return nativeToScVal(Buffer.from(v,'hex'))
   }
   if(method==='enter'){
     if(typeof a.listed!=='boolean')throw Error('Missing room setting')
     args=[bet(a.id),account(),seats(),nativeToScVal(a.listed),fixed(a.lock,32)]
     session(); signers=[a.session]
   }else if(method==='reveal'){
     if(!Number.isInteger(a.pace)||a.pace<=0||a.pace>=2**21)throw Error('Invalid pace')
     args=[bet(a.id),account(),nativeToScVal(a.pace,{type:'u32'}),fixed(a.proof,256)]
   }else if(method==='timeout')args=[bet(a.id)]
   else {
     read=true
     args=method==='board'?[]:[method==='seat'?account():method==='race'?bet(a.id):seats()]
   }
   break
 }
 case 'treasury': args=[];read=true;break
 case 'xlm': target=nativeId;method='balance'
 // fall through
 case 'balance':case 'claimed':case 'session':args=[account()];read=true;break
 case 'pending':args=[bet(a.id)];read=true;break
 case 'claim':case 'revoke':args=[account()];signers=[a.player];break
 case 'buy':case 'redeem':
   args=[account(),chips(a.amount)]
   if(method==='buy')children.push(new Contract(nativeId).call('transfer',account(),addr(id),nativeToScVal(BigInt(a.amount)*10000n,{type:'i128'})))
   signers=[a.player];break
 case 'authorize_play':if(a.limit>10000)throw Error('Gameplay budget exceeds 10,000 BAY');args=[account(),session(),chips(a.limit)];signers=[a.player];break
 case 'record':case 'open':case 'close':{
   if(id!==hybrid.vault)throw Error('Hybrid contract belongs to another vault')
   target=hybrid.contract.value
   const digest=v=>{
     if(!/^[0-9a-f]{64}$/.test(v))throw Error('Invalid commitment')
     return nativeToScVal(Buffer.from(v,'hex'))
   }
   if(a.type==='record'){args=[bet(a.id)];read=true;break}
   if(a.type==='open'){
     args=[account(),session(),chips(a.stake),digest(a.root),digest(a.client)]
     signers=[a.session,operator]
     children=[new Contract(id).call('wager',account(),nativeToScVal(1,{type:'u32'}),chips(a.stake))]
   }else{
     args=[bet(a.id),chips(a.payout,0),digest(a.digest)]
     signers=[operator]
     children=[new Contract(id).call('settle',args[0],args[1])]
   }
   break
 }
 case 'wager':
   session()
   if(!games.includes(a.game))throw Error('Unknown game')
   args=[account(),nativeToScVal(games.indexOf(a.game),{type:'u32'}),chips(a.stake)]
   signers=[a.session,operator];break
 case 'settle':args=[bet(a.id),chips(a.payout,0)];signers=[operator];break
 case 'refund':args=[bet(a.id)];break
 default:throw Error('Unsupported vault operation')
 }
 return {op:new Contract(target).call(method,...args),signers,children,read}
}

export function buildCall({vault,source,action,operator}){
 return new TransactionBuilder(source,{networkPassphrase:network,fee:'100'})
   .addOperation(spec(vault,action,operator).op).setTimeout(150).build()
}

function checkTree(node,op,children=[]){
 const fn=node.function.contractFn
 if(!fn||fn.toXdr('base64')!==op.body.invokeHostFunctionOp.hostFunction.invokeContract.toXdr('base64')||node.subInvocations.length!==children.length)throw Error('Unexpected authorization tree')
 children.forEach((child,i)=>checkTree(node.subInvocations[i],child))
}
function who(entry){
 const address=entry.credentials.address
 if(entry.credentials.type!=='sorobanCredentialsAddress'||!address)throw Error('Unsupported credential')
 return Address.fromScAddress(address.address).toString()
}
export function validateEntries({vault,operator,action,entries}){
 const {op,signers,children}=spec(vault,action,operator)
 const pending=new Set(signers)
 for(const entry of entries){
   if(!pending.delete(who(entry)))throw Error('Unexpected signer')
   checkTree(entry.rootInvocation,op,children)
 }
 if(pending.size)throw Error('Missing authorization')
}

function check(sim){
 if(!rpc.Api.isSimulationSuccess(sim)||sim.restorePreamble||!sim.result)throw Error(sim.error||'Simulation failed or archived data requires restoration')
 return sim.result
}

// Backend-only. Use a dedicated, prefunded source, distinct from the operator.
// Each call signs one bounded transaction. No endpoint accepts arbitrary XDR.
export function createBridge({vault,operator,sponsor,server=new rpc.Server('https://soroban-testnet.stellar.org'),maxFee=1000000}){
 const payer=sponsor.publicKey()
 if(!StrKey.isValidEd25519PublicKey(operator)||operator===payer||!Number.isSafeInteger(maxFee)||maxFee<100)throw Error('Invalid operator, sponsor or fee limit')
 async function checkNetwork(){
   if((await server.getNetwork()).passphrase!==network)throw Error('Only Stellar Testnet is supported')
 }
 async function prepare(a){
   await checkNetwork()
   if(a.session===payer)throw Error('Sponsor cannot play')
   const source=await server.getAccount(payer)
   if(source.accountId()!==payer)throw Error('Unexpected sponsor account')
   const tx=buildCall({vault,operator,source,action:a})
   const sim=await server.simulateTransaction(tx,undefined,undefined,false)
   return {tx,sim,result:check(sim)}
 }
 async function read(action){
   const a={...action}
   if(!spec(vault,a,operator).read)throw Error('Expected a read operation')
   return scValToNative((await prepare(a)).result.retval)
 }
 async function claimIntent(player){
   const action={type:'claim',player}
   const {result,sim}=await prepare(action)
   validateEntries({vault,operator,action,entries:result.auth})
   if(!Number.isSafeInteger(sim.latestLedger)||sim.latestLedger<=0||sim.latestLedger>0xffffffff-24)throw Error('Invalid simulation ledger')
   return {entry:result.auth[0],deadline:sim.latestLedger+24}
 }
 async function sign(action,{signAuth,signSession,sessionKey,operatorKey,claimIntent}={}){
   const a={...action}
   if(spec(vault,a,operator).read)throw Error('Read operations require no signatures')
   const {tx,result,sim}=await prepare(a)
   // A passkey can outlive the original connection. Keep its signed nonce
   // but get the sponsor sequence and current resource fees from a fresh simulation.
   if(claimIntent&&a.type!=='claim')throw Error('Expected a welcome claim')
   const entries=claimIntent?[claimIntent.entry]:result.auth
   validateEntries({vault,operator,action:a,entries})
   if(!Number.isSafeInteger(sim.latestLedger)||sim.latestLedger<=0||sim.latestLedger>0xffffffff-24)throw Error('Invalid simulation ledger')
   const deadline=claimIntent?.deadline??sim.latestLedger+24
   if(!Number.isSafeInteger(deadline)||deadline<=sim.latestLedger||deadline>sim.latestLedger+24)throw Error('Approval expired. Please try again.')
   const signed=[]
   for(const entry of entries){
     const key=who(entry), nonce=entry.credentials.address.nonce
     let auth
     if(key===a.session&&['wager','open','enter'].includes(a.type)&&signSession){
       auth=await signSession(entry,deadline)
     }else if(key===a.player&&key!==operator){
       if(typeof signAuth!=='function')throw Error('Passkey approval required')
       auth=await signAuth(entry,deadline)
     }else{
       const pair=key===operator?operatorKey:sessionKey
       if(pair?.publicKey()!==key)throw Error('Invalid operator or gameplay key')
       auth=await authorizeEntry(entry,pair,deadline,network)
     }
     if(who(auth)!==key||auth.credentials.address.signatureExpirationLedger!==deadline||auth.credentials.address.nonce!==nonce)throw Error('Signer, nonce or deadline changed')
     if(auth.credentials.address.signature.type==='scvVoid')throw Error('Missing signature')
     signed.push(auth)
   }
   validateEntries({vault,operator,action:a,entries:signed})
   const authorized=TransactionBuilder.cloneFrom(tx).clearOperations()
      .addOperation(Operation.invokeHostFunction({func:tx.operations[0].func,auth:signed})).build()
   const finalSim=await server.simulateTransaction(authorized,undefined,'enforce',false)
   check(finalSim)
   const ready=rpc.assembleTransaction(authorized,finalSim).build()
   if(ready.source!==payer||ready.networkPassphrase!==network||ready.operations.length!==1)throw Error('Invalid transaction source or network')
   validateEntries({vault,operator,action:a,entries:ready.operations[0].auth})
   if(BigInt(ready.fee)>BigInt(maxFee))throw Error('Sponsor fee cap exceeded')
   ready.sign(sponsor)
   return {hash:Buffer.from(ready.hash()).toString('hex'),envelope:ready.toXDR()}
 }
 async function receipt(hash){
   if(!/^[a-f0-9]{64}$/.test(hash))throw Error('Invalid transaction hash')
   await checkNetwork()
   const r=await server.getTransaction(hash)
   return {hash,status:r.status,ledger:r.ledger,success:r.status==='SUCCESS',value:r.status==='SUCCESS'&&r.returnValue?scValToNative(r.returnValue):undefined}
 }
 // Never call automatically. The application must explicitly enable any network writes.
 async function submit({hash,envelope}){
   await checkNetwork()
   const tx=TransactionBuilder.fromXDR(envelope,network)
   if(tx.source!==payer||Buffer.from(tx.hash()).toString('hex')!==hash||tx.signatures.length!==1||!sponsor.verify(tx.hash(),tx.signatures[0].signature.value))throw Error('Invalid sponsored envelope')
   const r=await server.sendTransaction(tx)
   return {hash,status:r.status,reason:r.errorResult?.result?.type}
 }
 return {read,sign,submit,receipt,claimIntent}
}
