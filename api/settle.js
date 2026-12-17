import {queue,authentic} from '../stellar-client/finish-job.js'
import {chain} from '../stellar-client/chain.js'
import {hybridSession} from '../stellar-client/hybrid-table.js'

// A delivery can only finish the exact reserved session. Loading the newest
// version and comparing its ID makes late and duplicate deliveries harmless.
export default queue.handleNodeCallback(async job=>{
 if(!authentic(job))return
 if(Date.now()<job.due*1000)throw Error('Not due')
 const origin=process.env.ORBIT_ORIGIN||'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL
 const net=chain(origin,()=>{throw Error('Interactive approval forbidden')},()=>{},job.player)
 if(job.cup===true){
   const race=await net.championship({op:'race',id:job.id})
   if(race&&race.stage<2&&Number(race.due)+12===job.due)
     await net.championship({op:'timeout',id:job.id})
   return
 }
 await hybridSession(net).finishIdle(job.id)
},{retry:(_,m)=>m.deliveryCount<7?{afterSeconds:10}:{acknowledge:true}})
