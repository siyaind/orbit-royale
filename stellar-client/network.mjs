import {rpc,Address,TransactionBuilder,Networks,Operation,scValToNative,Contract,Asset,nativeToScVal} from '@stellar/stellar-sdk'
import {setTimeout as delay} from 'node:timers/promises'
export const rpcServer=new rpc.Server('https://soroban-testnet.stellar.org')
// Retry read-only preflights when a public RPC worker is busy. Never replay a write.
const simulate=rpcServer.simulateTransaction.bind(rpcServer)
rpcServer.simulateTransaction=async(...args)=>{
 for(let attempt=0;;attempt++){
   try{
     const result=await simulate(...args)
     if(!/preflight queue full/i.test(result.error||'')||attempt>=4)return result
   }catch(e){if(attempt>=4||!/preflight queue full|fetch failed|503|502|429/i.test(e.message))throw e}
   await delay(800*(attempt+1))
 }
}
export const native=Asset.native().contractId(Networks.TESTNET)
export const addr=s=>new Address(s).toScVal()
export async function send(source,operation){
 if((await rpcServer.getNetwork()).passphrase!==Networks.TESTNET)throw Error('Wrong network')
 const tx=new TransactionBuilder(await rpcServer.getAccount(source.publicKey()),{networkPassphrase:Networks.TESTNET,fee:'10000'}).addOperation(operation).setTimeout(150).build()
 const sim=await rpcServer.simulateTransaction(tx,undefined,undefined,false)
 if(!rpc.Api.isSimulationSuccess(sim))throw Error(sim.error)
 const ready=rpc.assembleTransaction(tx,sim).build()
 console.log('Fee stroops',ready.fee);if(+ready.fee>500000000)throw Error('Fee limit')
 ready.sign(source)
 const hash=Buffer.from(ready.hash()).toString('hex')
 console.log('Submitting',hash)
 const res=await rpcServer.sendTransaction(ready)
 if(!['PENDING','DUPLICATE'].includes(res.status))throw Error(res.status+' '+res.errorResult?.toXdr('base64'))
 for(let i=0;i<35;i++){
  await delay(1600)
  const r=await rpcServer.getTransaction(hash)
  if(r.status==='SUCCESS')return {hash,ledger:r.ledger,value:r.returnValue&&scValToNative(r.returnValue)}
  if(r.status==='FAILED')throw Error('Failed '+hash)
 }
 throw Error('Check receipt before retrying '+hash)
}
export function create(source,wasmHash,salt,constructorArgs){
 return Operation.createCustomContract({address:new Address(source.publicKey()),wasmHash,salt,constructorArgs})
}
export function transfer(from,to,units){
 return new Contract(native).call('transfer',addr(from),addr(to),nativeToScVal(BigInt(units),{type:'i128'}))
}
