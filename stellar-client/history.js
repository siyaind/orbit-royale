import {scValToNative,xdr} from '@stellar/stellar-sdk'

// The vault emits the stake on placement and the gross return on close.
// Missing events are unknown, never a zero payment or proof of a pending bet.
export async function derbyHistory(server,vault,player){
 const {sequence}=await server.getLatestLedger()
 const symbol=name=>xdr.ScVal.scvSymbol(name).toXDR('base64')
 const filters=[{type:'contract',contractIds:[vault],topics:[[symbol('wager'),'*'],[symbol('closed'),'*','*']]}]
 const wagers=new Map(),limit=250
 let cursor
 for(let page=0;page<4;page++){
   const range=cursor?{cursor}:{startLedger:Math.max(1,sequence-5000)}
   const reply=await server.getEvents({...range,filters,limit})
   for(const event of reply.events){
     if(event.inSuccessfulContractCall===false)continue
     const [kind,n,owner]=event.topic.map(t=>scValToNative(t))
     const id=String(n),value=scValToNative(event.value)
     if(kind==='wager'&&value.player===player&&value.game===0){
       wagers.set(id,{id,stake:Number(value.stake),wager:event.txHash})
     }else if(kind==='closed'&&owner===player&&wagers.has(id)){
       Object.assign(wagers.get(id),{paid:Number(value),settlement:event.txHash})
     }
   }
   if(reply.events.length<limit||!reply.cursor)return [...wagers.values()].reverse().slice(0,12)
   cursor=reply.cursor
 }
 throw Error('Incomplete Derby history')
}
