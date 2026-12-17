import {Address, nativeToScVal,scValToNative as decode,xdr} from '@stellar/stellar-sdk'
import cup from './cup.json' with {type:'json'}
import {audit} from '../engine/jockey.js'
const address=new Address(cup.contract.value).toScAddress()
const symbol=xdr.ScVal.scvSymbol
function key(id){
 if(!/^[1-9][0-9]{0,19}$/.test(String(id))||BigInt(id)>=2n**64n)throw Error('Invalid Cup ID')
 return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
    contract:address,durability:xdr.ContractDataDurability.persistent,
    key:xdr.ScVal.scvVec([symbol('Room'),nativeToScVal(BigInt(id),{type:'u64'})])
 }))
}
export async function rooms(server,ids){
 if(!ids.length)return []
 const r=await server.getLedgerEntries(...ids.map(key))
 return r.entries.map(entry=>decode(entry.val.contractData.val))
}
export async function week(server,now=Date.now()){
 const {latestLedger,oldestLedger}=await server.getHealth()
 const start=Math.max(oldestLedger,latestLedger-151200,cup.contract.ledger)
 const since=Math.floor(now/86400000+3)-((Math.floor(now/86400000)+3)%7)-3
 const events=await server.getEvents({startLedger:start,filters:[{type:'contract',contractIds:[cup.contract.value],topics:[[symbol('cup_result').toXDR('base64'),'*']]}],limit:500})
 const ids=events.events.filter(e=>e.inSuccessfulContractCall!==false).map(e=>String(decode(e.topic[1])))
 const results=[]
 for(let i=0;i<ids.length;i+=40)results.push(...await rooms(server,ids.slice(i,i+40)))
 const leaders=new Map(),recent=[]
 for(const r of results){
   if(!r.listed||Number(r.end)<since*86400||!audit(r))continue
   recent.push({id:String(r.id),end:Number(r.end)})
   for(const row of r.riders){
     if(!row.pace)continue
     const entry=leaders.get(row.player)||{player:row.player,wins:0,points:0}
     entry.wins+=Number(row.paid>0n);entry.points+=row.points
     leaders.set(row.player,entry)
   }
 }
 return {recent:recent.sort((a,b)=>b.end-a.end).slice(0,4),leaders:[...leaders.values()].sort((a,b)=>b.wins-a.wins||b.points-a.points).slice(0,8)}
}
