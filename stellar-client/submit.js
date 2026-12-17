import {setTimeout as delay} from 'node:timers/promises'

// Fresh simulations fetch the new sponsor sequence. Never replay an accepted
// or ambiguous submission. Passkey prompts are never repeated automatically.
export async function submitGameCall(bridge,action,signers,pause=delay){
 const automatic=['wager','settle','refund','open','close','enter','reveal','timeout'].includes(action.type)
 return submitSponsored(()=>bridge.sign(action,signers),tx=>bridge.submit(tx),automatic,pause)
}

export async function submitSponsored(build,submit,automatic,pause=delay){
 for(let attempt=0;;attempt++){
   const tx=await build()
   const r=await submit(tx)
   if(['PENDING','DUPLICATE'].includes(r.status))return tx
   const retry=r.status==='TRY_AGAIN_LATER'||(r.status==='ERROR'&&r.reason==='txBadSeq')
   if(!automatic||!retry||attempt>=3)throw Error('Stellar submission '+r.status)
   await pause(2000*(attempt+1)+Math.floor(Math.random()*1000))
 }
}
